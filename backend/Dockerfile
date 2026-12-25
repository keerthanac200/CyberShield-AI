# Production-ready container image for CyberShield AI Backend
# Uses RapidOCR + ONNX Runtime CPU (bundled PP-OCRv6 models; no PyTorch/downloads).
FROM python:3.14-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    APP_HOST=0.0.0.0 \
    APP_PORT=8000 \
    OCR_GPU=false \
    OCR_MAX_SIDE_PX=1280 \
    OCR_USE_CLS=false \
    OCR_INTRA_OP_THREADS=1 \
    OCR_INTER_OP_THREADS=1 \
    OCR_MAX_CONCURRENCY=1 \
    OCR_WARMUP_ON_STARTUP=false

# Minimal runtime system libraries required for headless OpenCV / ONNX Runtime CPU
RUN apt-get update \
    && apt-get install -y --no-install-recommends libglib2.0-0 libgomp1 \
    && rm -rf /var/lib/apt/lists/*

RUN useradd --create-home --shell /bin/sh appuser \
    && mkdir -p /app \
    && chown -R appuser:appuser /app

WORKDIR /app

COPY requirements.txt ./
RUN pip install --only-binary :all: -r requirements.txt

COPY --chown=appuser:appuser app ./app

USER appuser

EXPOSE 8000

# Lightweight health check using Python stdlib (no curl needed, no AI/OCR calls)
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD python -c "import os, urllib.request; port = os.getenv('PORT') or os.getenv('APP_PORT', '8000'); urllib.request.urlopen(f'http://127.0.0.1:{port}/health', timeout=4).read()" || exit 1

# Supports platforms injecting PORT or custom APP_HOST/APP_PORT without --reload
CMD ["sh", "-c", "exec uvicorn app.main:app --host ${APP_HOST:-0.0.0.0} --port ${PORT:-${APP_PORT:-8000}} --proxy-headers"]
