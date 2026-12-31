# Build context = apps/english. Reads lines with Chatterbox Nano; separate from audio/ because its numpy and torch
# pins clash with Kokoro's. Models are fetched once into the data folder, see worker.py.
FROM python:3.11-slim
RUN apt-get update && apt-get install -y --no-install-recommends libsndfile1 ca-certificates gcc g++ && rm -rf /var/lib/apt/lists/*
COPY certs/ /usr/local/share/ca-certificates/
RUN update-ca-certificates
ENV PIP_CERT=/etc/ssl/certs/ca-certificates.crt
WORKDIR /app
COPY nano/requirements.txt .
RUN --mount=type=cache,target=/root/.cache/pip pip install --timeout 90 --retries 10 -r requirements.txt
COPY audio/takes.py nano/*.py ./
ENV PYTHONUNBUFFERED=1 DATA_DIR=/data
CMD ["python", "worker.py"]
