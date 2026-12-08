FROM python:3.13-slim

WORKDIR /app

RUN python -m pip install --no-cache-dir fastapi httpx uvicorn

COPY tutor.py ./services/tutor/

CMD ["python", "-m", "services.tutor.tutor"]
