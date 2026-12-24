# Production-ready container image for CyberShield AI Backend
# Matches the tested Python 3.14 runtime and uses CPU-only PyTorch wheels.
FROM python:3.14-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    APP_HOST=0.0.0.0 \
    APP_PORT=8000 \
    OCR_GPU=false \
    EASYOCR_MODULE_PATH=/home/appuser/.EasyOCR

# Minimal runtime system libraries required for headless OpenCV / PyTorch CPU
RUN apt-get update \
    && apt-get install -y --no-install-recommends libglib2.0-0 libgomp1 \
    && rm -rf /var/lib/apt/lists/*

# Create a non-root user and prepare writable cache directory for optional first-use OCR weights
RUN useradd --create-home --shell /bin/sh appuser \
    && mkdir -p /app /home/appuser/.EasyOCR \
    && chown -R appuser:appuser /app /home/appuser/.EasyOCR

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
