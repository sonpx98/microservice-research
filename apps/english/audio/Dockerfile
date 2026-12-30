# Build context = apps/english. Renders listening lessons with Kokoro (offline once built).
FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg curl ca-certificates && rm -rf /var/lib/apt/lists/*

# Optional company root certificate, see certs/.gitignore.
COPY certs/ /usr/local/share/ca-certificates/
RUN update-ca-certificates
ENV PIP_CERT=/etc/ssl/certs/ca-certificates.crt

# Kokoro-82M (Apache-2.0), the export that also returns phoneme durations. Pinned to one revision.
ENV KOKORO_DIR=/models
RUN set -e; base=https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX-timestamped/resolve/dd4401a9add81ac692d20e240d22ec9dda82cc29; \
  mkdir -p /models/voices; \
  curl -fsSL --retry 3 -o /models/model.onnx $base/onnx/model.onnx; \
  curl -fsSL --retry 3 -o /models/tokenizer.json $base/tokenizer.json; \
  for v in af_alloy af_aoede af_bella af_heart af_jessica af_kore af_nicole af_nova af_river af_sarah af_sky \
           am_adam am_echo am_eric am_fenrir am_liam am_michael am_onyx am_puck \
           bf_alice bf_emma bf_isabella bf_lily bm_daniel bm_fable bm_george bm_lewis; do \
    curl -fsSL --retry 3 -o /models/voices/$v.bin $base/voices/$v.bin; done

WORKDIR /app
COPY audio/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt \
  && pip install --no-cache-dir https://github.com/explosion/spacy-models/releases/download/en_core_web_sm-3.8.0/en_core_web_sm-3.8.0-py3-none-any.whl

COPY audio/*.py ./
ENV PYTHONUNBUFFERED=1 DATA_DIR=/data
CMD ["python", "render.py", "--watch"]
