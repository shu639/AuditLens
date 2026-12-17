FROM node:24-bookworm-slim AS frontend
WORKDIR /code
COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM python:3.12-slim
WORKDIR /srv
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 QUOTA_DB=/state/quota.db FASTEMBED_CACHE_PATH=/state/embeddings
COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt fastembed && useradd --create-home audit && mkdir /state && chown audit /state
COPY --from=frontend /code/out ./frontend/out
COPY backend/ ./backend/
USER audit
CMD ["uvicorn","backend.main:app","--host","0.0.0.0","--port","8000","--forwarded-allow-ips=172.29.48.2"]
