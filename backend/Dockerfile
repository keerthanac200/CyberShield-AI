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

# Remove unused setuptools, pip, and ensurepip bundled by python:3.14-slim
# (not required at runtime; also removes pip's vendored CycloneDX SBOM reference to setuptools 70.3.0)
RUN set -eux; \
    find /usr/local /usr/lib -maxdepth 6 \( -iname 'setuptools*' -o -iname 'pkg_resources*' \); \
    pip uninstall -y setuptools; \
    rm -rf \
        /usr/local/lib/python3.14/ensurepip/_bundled/setuptools-*.whl \
        /usr/local/lib/python3.14/site-packages/setuptools \
        /usr/local/lib/python3.14/site-packages/setuptools-*.dist-info \
        /usr/local/lib/python3.14/site-packages/setuptools-*.egg-info \
        /usr/local/lib/python3.14/site-packages/_distutils_hack \
        /usr/local/lib/python3.14/site-packages/distutils-precedence.pth \
        /usr/local/lib/python3.14/site-packages/pkg_resources; \
    remaining="$(find /usr/local/lib/python3.14 -maxdepth 4 -not -path '*/pip/_vendor/*' \( -iname 'setuptools*' -o -iname 'pkg_resources*' \))"; \
    test -z "$remaining" || { echo "Unexpected remaining standalone setuptools artifacts: $remaining" >&2; exit 1; }; \
    pip --version; \
    python -m pip uninstall -y pip; \
    rm -rf \
        /usr/local/lib/python3.14/ensurepip \
        /usr/local/lib/python3.14/site-packages/pip \
        /usr/local/lib/python3.14/site-packages/pip-*.dist-info \
        /usr/local/lib/python3.14/site-packages/pip-*.egg-info \
        /usr/local/bin/pip \
        /usr/local/bin/pip3 \
        /usr/local/bin/pip3.14; \
    remaining_pkg="$(find /usr/local/lib/python3.14 -maxdepth 4 \( -iname 'setuptools*' -o -iname 'pkg_resources*' -o -name 'pip' -o -name 'pip-*.dist-info' -o -name 'pip-*.egg-info' -o -name 'pip-*.whl' -o -name 'ensurepip' -o -name 'ensurepip-*' \))"; \
    test -z "$remaining_pkg" || { echo "Unexpected remaining packaging artifacts: $remaining_pkg" >&2; exit 1; }; \
    remaining_bin="$(find /usr/local/bin -maxdepth 1 \( -type f -o -type l \) \( -name 'pip' -o -name 'pip[0-9]*' \))"; \
    test -z "$remaining_bin" || { echo "Unexpected remaining pip executables: $remaining_bin" >&2; exit 1; }; \
    python -c "import importlib.util; leftover = [m for m in ('pip', 'ensurepip', 'setuptools', 'pkg_resources') if importlib.util.find_spec(m) is not None]; assert not leftover, f'Packaging modules still importable: {leftover}'; import fastapi, uvicorn, pydantic, httpx, psycopg, PIL.Image, cv2, numpy, onnxruntime, rapidocr; print('setuptools, pkg_resources, pip, and ensurepip removed; runtime imports ok')"

COPY --chown=appuser:appuser app ./app

USER appuser

EXPOSE 8000

# Lightweight health check using Python stdlib (no curl needed, no AI/OCR calls)
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD python -c "import os, urllib.request; port = os.getenv('PORT') or os.getenv('APP_PORT', '8000'); urllib.request.urlopen(f'http://127.0.0.1:{port}/health', timeout=4).read()" || exit 1

# Supports platforms injecting PORT or custom APP_HOST/APP_PORT without --reload
CMD ["sh", "-c", "exec uvicorn app.main:app --host ${APP_HOST:-0.0.0.0} --port ${PORT:-${APP_PORT:-8000}} --proxy-headers"]
