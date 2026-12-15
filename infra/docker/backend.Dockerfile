# Build context: the repo root (see compose.yaml). Used by the backend and loader services.
FROM python:3.14-slim

WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY backend ./backend
COPY scripts ./scripts

EXPOSE 8000
CMD ["uvicorn", "backend.controllers.app:app", "--host", "0.0.0.0", "--port", "8000"]
