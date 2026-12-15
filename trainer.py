"""PostgreSQL and HTTP adapter for the learner simulator."""

import argparse
from copy import deepcopy
from dataclasses import dataclass, field
from datetime import UTC, datetime
import gzip
from io import BytesIO
import json
import logging
from math import isfinite
from os import getenv
from pathlib import Path
import sys
import shutil
from threading import Event, Lock, Thread
from typing import Sequence, get_args
from uuid import uuid4

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, JSONResponse
import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field

from offline_simulator import simulation as engine
from offline_simulator.simulation import (
    CONCEPTS, CURRICULUM_ID, DKT_MAX_HIDDEN_LAYERS, DKT_MAX_HIDDEN_UNITS, KT_EARLY_STOPPING_PATIENCE, KT_EPOCHS,
    ExperimentRequest, KTTraining, NetworkArchitecture, QuestionBank, RewardMode, SimulationRequest, TrainingAlgorithm,
    experiment_elapsed_seconds, make_experiment,
)


RUNS_DIR = Path(__file__).resolve().parent / 'runs'
logger = logging.getLogger(__name__)


def load_question_bank(database_url: str, concept_ids: Sequence[int] | None = None) -> QuestionBank:
    scope = list(CONCEPTS if concept_ids is None else concept_ids)
    if not scope or len(scope) != len(set(scope)):
        raise ValueError('Choose at least one concept and include each concept once.')
    with psycopg.connect(database_url, connect_timeout=5, row_factory=dict_row) as conn:
        conn.read_only = True
        available = conn.execute('''
            SELECT concept_id, name FROM concepts WHERE curriculum_id = %s AND concept_id = ANY(%s)
        ''', (CURRICULUM_ID, scope)).fetchall()
        concept_names = {row['concept_id']: row['name'] for row in available}
        missing = set(scope) - concept_names.keys()
        if missing:
            raise ValueError(f'The curriculum has no concepts with IDs {", ".join(map(str, sorted(missing)))}.')
        questions = conn.execute("""
            SELECT question_id, concept_id, difficulty_tier, irt_difficulty_beta,
                   irt_discrimination_alpha, guessing_prob_c, expected_time_sec, is_assessment,
                   COALESCE((to_jsonb(q)->>'is_training_assessment')::boolean, FALSE) AS is_training_assessment
            FROM questions AS q
            WHERE curriculum_id = %s AND concept_id = ANY(%s)
            ORDER BY concept_id, difficulty_tier, question_id
        """, (CURRICULUM_ID, scope)).fetchall()
        edges = conn.execute("""
            SELECT concept_id, prerequisite_concept_id FROM concept_prerequisites
            WHERE curriculum_id = %s AND concept_id = ANY(%s) AND prerequisite_concept_id = ANY(%s)
            ORDER BY concept_id, prerequisite_concept_id
        """, (CURRICULUM_ID, scope, scope)).fetchall()

    return engine.assemble_question_bank(scope, concept_names, questions, edges)


def run_experiment(database_url, *, concept_ids: Sequence[int] | None = None, **settings):
    return engine.run_single_experiment(load_question_bank(database_url, concept_ids), **settings)


def archive_run(report, completed_at: datetime, checkpoint: Path | None = None, *, run_id: str | None = None):
    return engine.archive_run(report, completed_at, checkpoint, runs_dir=RUNS_DIR, run_id=run_id)


def experiment_file(experiment_id: str) -> Path:
    try:
        return engine.experiment_file(experiment_id, RUNS_DIR)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


class DecayRequest(BaseModel):
    starting_mastery: float = Field(ge=0, le=1, allow_inf_nan=False)


app = FastAPI(title='Knowledge Power Simulator')
training_state_lock = Lock()


@dataclass
class TrainingJob:
    batch: bool = False
    id: str = field(default_factory=lambda: uuid4().hex)
    cancelled: Event = field(default_factory=Event)
    finished: Event = field(default_factory=Event)
    experiment: dict | None = None
    saving: bool = False


active_training: TrainingJob | None = None
last_cancelled_experiment: dict | None = None


def claim_training(job: TrainingJob):
    global active_training
    with training_state_lock:
        if active_training is not None:
            raise HTTPException(status_code=409, detail='A simulator run or experiment is already in progress.')
        active_training = job


def begin_saving(job: TrainingJob):
    with training_state_lock:
        engine.check_training_cancelled()
        job.saving = True


def finish_training(job: TrainingJob, cancelled_experiment: dict | None = None):
    global active_training, last_cancelled_experiment
    with training_state_lock:
        if cancelled_experiment is not None:
            last_cancelled_experiment = cancelled_experiment
        active_training = None
        job.finished.set()


@app.get('/training/active')
def get_active_training():
    with training_state_lock:
        job = active_training
        return {'single_run_id': job.id if job is not None and not job.batch else None}


@app.post('/training/{job_id}/stop')
def stop_training(job_id: str):
    with training_state_lock:
        job = active_training
        if job is None or job.id != job_id:
            raise HTTPException(status_code=409, detail='Training has already ended.')
        if job.saving:
            raise HTTPException(status_code=409, detail='Training finished and its results are being saved.')
        job.cancelled.set()
    job.finished.wait()
    return {'status': 'cancelled'}


def simulator_database_url():
    load_dotenv()
    database_url = getenv('DATABASE_URL')
    if not database_url:
        raise HTTPException(status_code=503, detail='Set DATABASE_URL for the simulator service.')
    return database_url


def archived_report_path(relative_path: str) -> Path | None:
    if '\x00' in relative_path:
        return None
    relative = Path(relative_path)
    if relative.is_absolute() or '..' in relative.parts or relative.suffix.lower() != '.json':
        return None
    if relative.parts[0] == 'experiments':
        return None
    candidate = RUNS_DIR / relative
    # A report must stay inside the archive without following symlinks.
    if candidate.resolve() != candidate or not candidate.is_file():
        return None
    return candidate


@app.get('/runs')
def list_saved_runs():
    reports = []
    try:
        for file in RUNS_DIR.rglob('*'):
            relative_path = file.relative_to(RUNS_DIR).as_posix()
            if archived_report_path(relative_path) is None:
                continue
            try:
                modified_at = datetime.fromtimestamp(file.stat().st_mtime, UTC)
            except FileNotFoundError:
                continue
            reports.append({'path': relative_path, 'modified_at': modified_at})
    except OSError as exc:
        raise HTTPException(status_code=503, detail='The runs folder is unavailable.') from exc
    reports.sort(key=lambda report: (report['modified_at'], report['path']), reverse=True)
    return {'reports': reports}


@app.get('/runs/report')
def open_saved_run(path: str):
    try:
        file = archived_report_path(path)
    except OSError as exc:
        raise HTTPException(status_code=503, detail='The runs folder is unavailable.') from exc
    if file is None:
        raise HTTPException(status_code=404, detail='Run report not found.')
    return FileResponse(file, media_type='application/json', headers={'Cache-Control': 'no-store'})


class PendingBatchArchive(engine.BatchArchive):
    """Keep outputs in memory while training can still be cancelled."""

    def __init__(self, runs_dir: Path, job: TrainingJob):
        super().__init__(runs_dir)
        self.job = job
        self.checkpoints: dict[Path, bytes] = {}
        self.reports: dict[Path, bytes] = {}

    def save_progress(self, experiment):
        engine.update_experiment_time(experiment)
        snapshot = deepcopy(experiment)
        snapshot['training_id'] = self.job.id
        with training_state_lock:
            self.job.experiment = snapshot

    def save_checkpoint(self, model, concept_index, path):
        engine.check_training_cancelled()
        checkpoint = BytesIO()
        engine.save_kt_checkpoint(model, concept_index, checkpoint)
        self.checkpoints[path] = checkpoint.getvalue()

    def load_checkpoint(self, path, concepts):
        if path in self.checkpoints:
            return engine.load_knowledge_tracer(BytesIO(self.checkpoints[path]), concepts)
        return super().load_checkpoint(path, concepts)

    def write_report(self, path, report):
        data = json.dumps(report, indent=2, allow_nan=False) + '\n'
        self.reports[path] = gzip.compress(data.encode('utf-8'), compresslevel=1)

    def publish(self, experiment):
        for path, checkpoint in self.checkpoints.items():
            with engine.atomic_output(path, mode='wb') as file:
                file.write(checkpoint)
        for path, report in self.reports.items():
            with engine.atomic_output(path, mode='wb') as file, gzip.GzipFile(fileobj=BytesIO(report)) as data:
                shutil.copyfileobj(data, file)
        engine.save_experiment(experiment, self.runs_dir)


def run_batch_experiment(database_url, request, experiment, job: TrainingJob):
    archive = PendingBatchArchive(RUNS_DIR, job)
    initial = job.experiment
    cancelled_experiment = None
    token = engine.training_cancel_event.set(job.cancelled)
    try:
        try:
            engine.check_training_cancelled()
            bank = load_question_bank(database_url, experiment['concept_order'])
            engine.execute_batch(bank, request, experiment, RUNS_DIR, archive=archive)
        except engine.TrainingCancelled:
            raise
        except Exception as error:
            logger.exception('Batch experiment %s failed', experiment['id'])
            experiment['status'] = 'failed'
            experiment['error'] = str(error) if isinstance(error, ValueError) else 'The experiment stopped. Check the simulator log and resume.'
        begin_saving(job)
        try:
            archive.publish(experiment)
        except OSError:
            logger.exception('Could not save experiment %s', experiment['id'])
    except engine.TrainingCancelled:
        cancelled_experiment = {**initial, 'status': 'cancelled', 'error': None}
        cancelled_experiment.pop('training_id', None)
        engine.update_experiment_time(cancelled_experiment)
        archive.checkpoints.clear()
        archive.reports.clear()
    finally:
        engine.training_cancel_event.reset(token)
        finish_training(job, cancelled_experiment)


def read_experiment(experiment_id: str):
    with training_state_lock:
        snapshot = active_training.experiment if active_training is not None else None
        cancelled = last_cancelled_experiment
    if snapshot is not None and snapshot['id'] == experiment_id:
        return snapshot
    try:
        experiment = json.loads(experiment_file(experiment_id).read_text(encoding='utf-8'))
    except FileNotFoundError as exc:
        if cancelled is not None and cancelled['id'] == experiment_id:
            return cancelled
        raise HTTPException(status_code=404, detail='Experiment not found.') from exc
    except (OSError, ValueError) as exc:
        raise HTTPException(status_code=503, detail='The experiment report is unavailable.') from exc
    if experiment['status'] == 'running':
        experiment['status'] = 'interrupted'
    return experiment


def experiment_summary(experiment):
    summary = {key: experiment[key] for key in ('id', 'created_at', 'updated_at', 'status', 'progress', 'config', 'error')}
    as_of = datetime.now(UTC) if experiment['status'] == 'running' else None
    return {**summary, 'elapsed_seconds': experiment_elapsed_seconds(experiment, as_of),
            'training_id': experiment.get('training_id')}


def start_batch_experiment(settings: ExperimentRequest | str):
    database_url = simulator_database_url()
    job = TrainingJob(batch=True)
    claim_training(job)
    started = False
    try:
        if isinstance(settings, str):
            experiment = read_experiment(settings)
            if experiment['status'] not in ('failed', 'interrupted'):
                raise HTTPException(status_code=409, detail='Only an interrupted or failed experiment can be resumed.')
            config = experiment['config']
            if config.get('dkt_early_stopping'):
                # Older batches used a fixed patience of three epochs.
                config.setdefault('dkt_early_stopping_patience', 3)
            request = ExperimentRequest.model_validate(config)
            experiment['elapsed_seconds'] = experiment_elapsed_seconds(experiment)
            experiment['updated_at'] = datetime.now(UTC).isoformat()
        else:
            request = settings
            experiment = make_experiment(request)
        experiment['status'] = 'running'
        experiment['error'] = None
        snapshot = {**deepcopy(experiment), 'training_id': job.id}
        summary = experiment_summary(snapshot)
        with training_state_lock:
            job.experiment = snapshot
        Thread(target=run_batch_experiment, args=(database_url, request, experiment, job), daemon=True).start()
        started = True
        return summary
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail='The experiment could not start.') from exc
    finally:
        if not started:
            finish_training(job)


@app.post('/experiments', status_code=202)
def create_experiment(request: ExperimentRequest):
    return start_batch_experiment(request)


@app.get('/experiments')
def list_experiments():
    with training_state_lock:
        active = active_training.experiment if active_training is not None else None
    ids = {path.parent.name for path in (RUNS_DIR / 'experiments').glob('*/experiment.json')}
    if active is not None:
        ids.add(active['id'])
    experiments = []
    for experiment_id in ids:
        try:
            experiment = read_experiment(experiment_id)
        except HTTPException as error:
            logger.warning('Skipping unreadable experiment %s: %s', experiment_id, error.detail)
            continue
        if experiment['status'] != 'cancelled':
            experiments.append(experiment_summary(experiment))
    experiments.sort(key=lambda item: item['created_at'], reverse=True)
    return {'experiments': experiments}


@app.get('/experiments/{experiment_id}')
def get_experiment(experiment_id: str, summary: bool = False):
    experiment = read_experiment(experiment_id)
    return experiment_summary(experiment) if summary else experiment


@app.post('/experiments/{experiment_id}/resume', status_code=202)
def resume_experiment(experiment_id: str):
    return start_batch_experiment(experiment_id)


@app.get('/learners/{learner_id}/latest')
def latest_simulation(learner_id: int):
    try:
        with psycopg.connect(simulator_database_url(), connect_timeout=5, row_factory=dict_row) as conn:
            row = conn.execute('''
                SELECT result.completed_at, result.report
                FROM learners
                LEFT JOIN learner_simulation_results AS result USING (learner_id)
                WHERE learner_id = %s
            ''', (learner_id,)).fetchone()
    except psycopg.Error as exc:
        raise HTTPException(status_code=503, detail='Saved simulator reports are unavailable.') from exc
    if row is None:
        raise HTTPException(status_code=404, detail='Learner not found.')
    return {'result': row if row['report'] is not None else None}


@app.post('/runs', status_code=201)
def start_simulation(request: SimulationRequest):
    if request.use_kt_checkpoint and request.kt_training is not None:
        raise HTTPException(status_code=422, detail='Choose a DKT checkpoint or train a new DKT model.')
    database_url = simulator_database_url()
    checkpoint = None
    if request.use_kt_checkpoint:
        configured_path = getenv('SIMULATOR_KT_CHECKPOINT')
        if not configured_path or not Path(configured_path).is_file():
            raise HTTPException(status_code=422, detail='Set SIMULATOR_KT_CHECKPOINT to a saved model on the simulator host.')
        checkpoint = Path(configured_path)

    job = TrainingJob()
    claim_training(job)
    token = engine.training_cancel_event.set(job.cancelled)
    try:
        learner_id = request.learner_id
        if learner_id is not None:
            with psycopg.connect(database_url, connect_timeout=5) as conn:
                if conn.execute('SELECT 1 FROM learners WHERE learner_id = %s', (learner_id,)).fetchone() is None:
                    raise HTTPException(status_code=404, detail='Learner not found.')

        engine.check_training_cancelled()
        parameters = request.model_dump(exclude={'learner_id', 'use_kt_checkpoint'})
        report = run_experiment(database_url, **parameters, kt_checkpoint=checkpoint)
        begin_saving(job)
        completed_at = datetime.now(UTC)
        try:
            report = archive_run(report, completed_at, checkpoint)
        except OSError as exc:
            raise HTTPException(status_code=500, detail='Could not write the report to the runs folder.') from exc
        if learner_id is not None:
            with psycopg.connect(database_url, connect_timeout=5) as conn:
                conn.execute('''
                    INSERT INTO learner_simulation_results (learner_id, completed_at, report)
                    VALUES (%s, %s, %s)
                    ON CONFLICT (learner_id) DO UPDATE
                    SET completed_at = EXCLUDED.completed_at, report = EXCLUDED.report
                ''', (learner_id, completed_at, Jsonb(report)))
        return {'completed_at': completed_at, 'report': report}
    except engine.TrainingCancelled:
        return JSONResponse({'status': 'cancelled'})
    except psycopg.errors.ForeignKeyViolation as exc:
        raise HTTPException(status_code=404, detail='Learner not found.') from exc
    except psycopg.Error as exc:
        raise HTTPException(status_code=503, detail='The simulator could not access the database.') from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    finally:
        engine.training_cancel_event.reset(token)
        finish_training(job)


@app.post('/mastery/decay')
def simulate_decay(request: DecayRequest):
    return engine.mastery_decay(request.starting_mastery)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--algorithm', choices=get_args(TrainingAlgorithm), default='dqn',
                        help='Policy training algorithm (default: %(default)s)')
    parser.add_argument('--architecture', choices=get_args(NetworkArchitecture), default='standard',
                        help='Network architecture for both online and target models (default: %(default)s)')
    parser.add_argument('--reward-mode', choices=get_args(RewardMode), default='mastery-change',
                        help='Reward for policy training (default: %(default)s)')
    parser.add_argument('--episodes', type=int, default=300,
                        help='Number of simulated training learners (default: %(default)s)')
    parser.add_argument('--eval-learners', type=int, default=60,
                        help='Number of held-out learners scored by each policy (default: %(default)s)')
    parser.add_argument('--practice-steps', type=int, default=12,
                        help='Maximum practice questions per learner (default: %(default)s)')
    parser.add_argument('--delay-hours', type=float, default=24.0,
                        help='Simulated hours between practice and assessment (default: %(default)s)')
    parser.add_argument('--seed', type=int, default=42,
                        help='Seed for learner generation and policy training (default: %(default)s)')
    parser.add_argument('--eval-seed', type=int, default=42,
                        help='Seed for the held-out evaluation cohort (default: %(default)s)')
    scope = parser.add_mutually_exclusive_group()
    scope.add_argument('--concept-ids', type=int, nargs='+', help='Curriculum concept IDs in model order')
    scope.add_argument('--all-concepts', action='store_true', help='Train on the entire curriculum')
    kt = parser.add_mutually_exclusive_group()
    kt.add_argument('--kt-checkpoint', type=Path, help='Path to a trained ForgettingAwareDKT checkpoint')
    kt.add_argument('--train-kt', dest='kt_training', choices=get_args(KTTraining),
                    help='Train a fresh DKT on simulated histories, with or without IRT difficulty')
    parser.add_argument('--dkt-epochs', type=int, default=KT_EPOCHS,
                        help='Epochs for a fresh DKT fit (default: %(default)s)')
    parser.add_argument('--dkt-early-stopping', action='store_true',
                        help='Stop DKT when validation log loss stops improving and restore the best weights')
    parser.add_argument('--dkt-early-stopping-patience', type=int, default=KT_EARLY_STOPPING_PATIENCE,
                        help='Epochs without a lower validation log loss before stopping (default: %(default)s)')
    parser.add_argument('--dkt-gru-layers', type=int, choices=(1, 2), default=1,
                        help='Number of DKT GRU layers (default: %(default)s)')
    parser.add_argument('--dkt-hidden-layers', type=int, nargs='+', default=(), metavar='UNITS',
                        help='Units in each added DKT ReLU layer, in order (requires --train-kt)')
    args = parser.parse_args()
    if min(args.episodes, args.eval_learners, args.practice_steps) < 1:
        parser.error('Episodes, evaluation learners, and practice steps must be positive.')
    if args.algorithm == 'ppo' and args.architecture != 'standard':
        parser.error('PPO uses the standard actor-critic architecture.')
    if args.dkt_epochs < 1:
        parser.error('DKT epochs must be positive.')
    if args.dkt_early_stopping and args.kt_training is None:
        parser.error('--dkt-early-stopping requires --train-kt.')
    if args.dkt_early_stopping_patience < 1:
        parser.error('DKT early stopping patience must be positive.')
    if args.dkt_hidden_layers and args.kt_training is None:
        parser.error('--dkt-hidden-layers requires --train-kt.')
    if args.dkt_gru_layers == 2 and args.kt_training is None:
        parser.error('A second DKT GRU layer requires --train-kt.')
    if len(args.dkt_hidden_layers) > DKT_MAX_HIDDEN_LAYERS or any(
        not 1 <= units <= DKT_MAX_HIDDEN_UNITS for units in args.dkt_hidden_layers
    ):
        parser.error(f'Use up to {DKT_MAX_HIDDEN_LAYERS} DKT hidden layers with 1–{DKT_MAX_HIDDEN_UNITS} units per layer.')
    if not isfinite(args.delay_hours) or args.delay_hours < 0:
        parser.error('The assessment delay must be finite and nonnegative.')

    load_dotenv()
    database_url = getenv('DATABASE_URL')
    if not database_url:
        parser.error('Set DATABASE_URL to the local PostgreSQL connection string.')
    if vars(args).pop('all_concepts'):
        with psycopg.connect(database_url, connect_timeout=5) as conn:
            args.concept_ids = [row[0] for row in conn.execute('''
                SELECT concept_id FROM concepts WHERE curriculum_id = %s ORDER BY concept_id
            ''', (CURRICULUM_ID,))]
    report = run_experiment(database_url, **vars(args))
    try:
        report = archive_run(report, datetime.now(UTC), args.kt_checkpoint)
    except OSError as exc:
        parser.exit(1, f'Could not write the report to the runs folder. {exc}\n')
    print(f'Saved report to {report["archive"]["path"]}', file=sys.stderr)
    print(json.dumps(report, indent=2, allow_nan=False))


if __name__ == '__main__':
    main()
