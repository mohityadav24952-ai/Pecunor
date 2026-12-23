# Small API image: no PyTorch, no Spark, no training code.
FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements/server.txt .
RUN pip install --no-cache-dir -r server.txt
COPY muletrace/__init__.py muletrace/reasons.py muletrace/
COPY server server
RUN useradd --no-create-home app && chown app /app
USER app
ENV PORT=8000 OMP_NUM_THREADS=1
CMD ["sh", "-c", "exec uvicorn server.app:create_app --factory --host 0.0.0.0 --port ${PORT}"]
