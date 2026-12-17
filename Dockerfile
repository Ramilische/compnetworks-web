# syntax=docker/dockerfile:1

# ---------- Этап 1: сборка frontend ----------
FROM node:24-alpine AS frontend-build

WORKDIR /build/frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ ./

# Сайт размещается по /compnetworks/, API — по /compnetworks/api/.
ARG VITE_BASE_PATH=/compnetworks/
ARG VITE_API_URL=/compnetworks/api/
ENV VITE_BASE_PATH=${VITE_BASE_PATH} \
    VITE_API_URL=${VITE_API_URL}

RUN npm run build

# ---------- Этап 2: production-образ (backend + собранный frontend) ----------
FROM python:3.14-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

RUN pip install --no-cache-dir uv

WORKDIR /app/backend

COPY backend/pyproject.toml backend/uv.lock backend/.python-version ./
COPY backend/app ./app

RUN uv sync --frozen --no-dev \
    && mkdir -p app/schemes

COPY --from=frontend-build /build/frontend/dist /app/frontend/dist

ENV FRONTEND_DIST=/app/frontend/dist

EXPOSE 8000

# --forwarded-allow-ips=* безопасен при публикации порта только на 127.0.0.1:
# до контейнера может достучаться только локальный nginx, который сам выставляет
# X-Forwarded-For из реального адреса клиента.
CMD ["/app/backend/.venv/bin/uvicorn", "app.production:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--forwarded-allow-ips=*"]
