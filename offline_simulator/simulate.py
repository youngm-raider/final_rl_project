"""Run the Knowledge Power tutor from a JSON curriculum on the command line."""

import argparse
from datetime import UTC, datetime
from graphlib import TopologicalSorter
import json
from math import isfinite
from pathlib import Path
import sys
from typing import get_args

from pydantic import BaseModel, Field, model_validator

if __package__:
    from . import simulation
else:
    import simulation


DEFAULT_BANK = Path(__file__).with_name('question_bank.json')


class Concept(BaseModel):
    concept_id: int = Field(ge=0, strict=True)
    name: str = Field(min_length=1)
    prerequisite_ids: list[int] = Field(default_factory=list)


class Choice(BaseModel):
    option_idx: int = Field(ge=0, le=3, strict=True)
    option_text: str = Field(min_length=1)


class Question(BaseModel):
    question_id: int = Field(ge=0, strict=True)
    concept_id: int = Field(ge=0, strict=True)
    difficulty_tier: int = Field(ge=1, strict=True)
    prompt_text: str = Field(min_length=1)
    irt_difficulty_beta: float = Field(ge=-2.5, le=2.5)
    irt_discrimination_alpha: float = Field(ge=0.6, le=2.0)
    guessing_prob_c: float = Field(ge=0.05, le=0.25)
    expected_time_sec: float = Field(gt=0, allow_inf_nan=False)
    is_assessment: bool = Field(strict=True)
    is_training_assessment: bool = Field(default=False, strict=True)
    correct_option_idx: int = Field(ge=0, le=3, strict=True)
    options: list[Choice] = Field(min_length=4, max_length=4)

    @model_validator(mode='after')
    def validate_item(self):
        if self.is_training_assessment and not self.is_assessment:
            raise ValueError('Training assessment items must also be marked as assessment items.')
        if {choice.option_idx for choice in self.options} != set(range(4)):
            raise ValueError('Answer indices must be 0 through 3, each used once.')
        return self


class Curriculum(BaseModel):
    curriculum_id: int = Field(ge=1)
    concepts: list[Concept] = Field(min_length=1)
    questions: list[Question] = Field(min_length=1)

    @model_validator(mode='after')
    def validate_references(self):
        concepts = {concept.concept_id for concept in self.concepts}
        if len(concepts) != len(self.concepts):
            raise ValueError('Each concept ID must be unique.')
        if len({question.question_id for question in self.questions}) != len(self.questions):
            raise ValueError('Each question ID must be unique.')
        if any(question.concept_id not in concepts for question in self.questions):
            raise ValueError('Every question must reference a concept in the curriculum.')
        graph = {concept.concept_id: set(concept.prerequisite_ids) for concept in self.concepts}
        if any(parents - concepts for parents in graph.values()):
            raise ValueError('Every prerequisite must reference a concept in the curriculum.')
        tuple(TopologicalSorter(graph).static_order())
        return self

    def bank(self, scope: list[int]) -> simulation.QuestionBank:
        selected = set(scope)
        concept_names = {concept.concept_id: concept.name for concept in self.concepts if concept.concept_id in selected}
        missing = selected - concept_names.keys()
        if missing:
            raise ValueError(f'Question bank does not contain concept IDs {", ".join(map(str, sorted(missing)))}.')
        questions = [question.model_dump() for question in self.questions if question.concept_id in selected]
        edges = [
            {'concept_id': concept.concept_id, 'prerequisite_concept_id': parent}
            for concept in sorted(self.concepts, key=lambda concept: concept.concept_id) if concept.concept_id in selected
            for parent in sorted(set(concept.prerequisite_ids) & selected)
        ]
        return simulation.assemble_question_bank(scope, concept_names, questions, edges)


def add_training_options(parser: argparse.ArgumentParser, *, batch: bool):
    parser.add_argument('--bank', type=Path, default=DEFAULT_BANK, help='Curriculum and question bank JSON')
    parser.add_argument('--config', type=Path, help='Training settings JSON. Command-line options take precedence.')
    parser.add_argument('--output-dir', type=Path, default=Path('runs'), help='Archive directory (default: runs)')
    parser.add_argument('--algorithm', choices=get_args(simulation.TrainingAlgorithm))
    parser.add_argument('--architecture', choices=get_args(simulation.NetworkArchitecture))
    parser.add_argument('--reward-mode', choices=('mastery-change', 'terminal-assessment', 'compare-both') if batch
                        else get_args(simulation.RewardMode))
    parser.add_argument('--episodes', type=int, help='Training learner episodes per policy fit')
    parser.add_argument('--eval-learners', type=int)
    parser.add_argument('--practice-steps', type=int)
    parser.add_argument('--delay-hours', type=float)
    parser.add_argument('--seed', type=int)
    parser.add_argument('--eval-seed', type=int)
    parser.add_argument('--dkt-epochs', type=int)
    scope = parser.add_mutually_exclusive_group()
    scope.add_argument('--concept-ids', nargs='+', type=int)
    scope.add_argument('--all-concepts', action='store_true')
    if not batch:
        tracer = parser.add_mutually_exclusive_group()
        tracer.add_argument('--train-kt', dest='kt_training', choices=get_args(simulation.KTTraining))
        tracer.add_argument('--kt-checkpoint', type=Path)


def training_settings(args: argparse.Namespace, curriculum: Curriculum):
    model = simulation.ExperimentRequest if args.command == 'batch' else simulation.SingleRunSettings
    config = {} if args.config is None else json.loads(args.config.read_text(encoding='utf-8'))
    if not isinstance(config, dict):
        raise ValueError('Training settings JSON must contain an object.')
    unknown = config.keys() - model.model_fields.keys()
    if unknown:
        raise ValueError(f'Unknown training settings: {", ".join(sorted(unknown))}.')
    config.update({key: value for key, value in vars(args).items() if key in model.model_fields and value is not None})
    if args.all_concepts:
        config['concept_ids'] = sorted(concept.concept_id for concept in curriculum.concepts)
    return model.model_validate(config)


def run_training(args: argparse.Namespace):
    curriculum = Curriculum.model_validate_json(args.bank.read_text(encoding='utf-8'))
    settings = training_settings(args, curriculum)
    bank = curriculum.bank(settings.concept_ids or list(simulation.CONCEPTS))
    runs_dir = args.output_dir.resolve()
    if args.command == 'run':
        report = simulation.run_single_experiment(
            bank, **settings.model_dump(exclude={'concept_ids'}), kt_checkpoint=args.kt_checkpoint, collect_metrics=True,
        )
        report = simulation.archive_run(report, datetime.now(UTC), args.kt_checkpoint, runs_dir=runs_dir)
        path = runs_dir / Path(report['archive']['path']).relative_to(runs_dir.name)
    else:
        report = simulation.make_experiment(settings)
        path = simulation.experiment_file(report['id'], runs_dir)
        simulation.save_experiment(report, runs_dir)
        print(f'Running batch {report["id"]}. Progress is saved to {path}', file=sys.stderr)
        try:
            simulation.execute_batch(bank, settings, report, runs_dir, collect_metrics=True)
        except (Exception, KeyboardInterrupt) as exc:
            report['status'] = 'interrupted' if isinstance(exc, KeyboardInterrupt) else 'failed'
            report['error'] = str(exc) or None
            raise
        finally:
            simulation.save_experiment(report, runs_dir)
    print(f'Saved report to {path}', file=sys.stderr)
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    add_training_options(commands.add_parser('run', help='Train and score one policy'), batch=False)
    add_training_options(commands.add_parser('batch', help='Run a matched-seed experiment'), batch=True)
    decay = commands.add_parser('decay', help='Print the Simulator’s 24-hour mastery projection')
    decay.add_argument('--starting-mastery', type=float, required=True, help='Mastery probability from zero to one')
    args = parser.parse_args()
    try:
        if args.command == 'decay':
            if not isfinite(args.starting_mastery) or not 0 <= args.starting_mastery <= 1:
                raise ValueError('Starting mastery must be between 0 and 1.')
            report = simulation.mastery_decay(args.starting_mastery)
        else:
            report = run_training(args)
    except (OSError, ValueError) as exc:
        parser.error(str(exc))
    except KeyboardInterrupt:
        parser.exit(130, 'Simulation interrupted.\n')
    print(json.dumps(report, indent=2, allow_nan=False))


if __name__ == '__main__':
    main()
