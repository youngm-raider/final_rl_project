FROM python:3.13-slim

WORKDIR /app

RUN python -m pip install --no-cache-dir \
    fastapi httpx pydantic "psycopg[binary]" python-dotenv uvicorn

COPY question.py question_db.py question_model.py ./services/question/

CMD ["uvicorn", "services.question.question:app", "--host", "0.0.0.0", "--port", "9700"]
