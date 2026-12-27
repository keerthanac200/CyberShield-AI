"""Lazy-loaded RapidOCR (ONNX Runtime CPU) service with safe Pillow decoding.

Designed for memory-constrained deployments (e.g., 512 MB containers):
- Bundled lightweight PP-OCR ONNX models (no runtime model downloads).
- No PyTorch/Torchvision/SciPy/scikit-image runtime dependency.
- Lazy thread-safe singleton initialization (never initialized on app startup).
- CPU-only ONNX Runtime with memory arena disabled and bounded concurrency.
- Preserves all existing public interfaces and error contracts.
"""

import asyncio
import gc
import io
import logging
import os
import re
import threading
import time
import warnings
import weakref
from typing import Any

from PIL import Image, UnidentifiedImageError

from app.models.schemas import MAX_MESSAGE_LENGTH

logger = logging.getLogger(__name__)

DEFAULT_OCR_LANGUAGES = ("en",)
DEFAULT_MAX_IMAGE_PIXELS = 25_000_000
DEFAULT_OCR_MAX_SIDE_PX = 1280
DEFAULT_OCR_MAX_CONCURRENCY = 1
DEFAULT_OCR_INTRA_OP_THREADS = 1
DEFAULT_OCR_INTER_OP_THREADS = 1
DEFAULT_OCR_REC_BATCH_NUM = 1
DEFAULT_OCR_DET_MAX_CANDIDATES = 200
MAX_IMAGE_DIMENSION = 10_000
_MIN_SIDE_PX = 320
_MAX_SIDE_PX_LIMIT = 4096
_MAX_CONCURRENCY_LIMIT = 8
_MAX_THREADS_LIMIT = 8
_MAX_REC_BATCH_LIMIT = 6
_MIN_DET_CANDIDATES = 50
_MAX_DET_CANDIDATES_LIMIT = 1000
_ALLOWED_PIL_FORMATS = frozenset({"JPEG", "PNG"})
# Only thumbnail before RGB conversion for modes that Pillow resizes without an
# extra full-resolution premultiplication copy (RGBA internally converts RGBA->RGBa).
_DIRECT_THUMBNAIL_MODES = frozenset({"RGB", "L"})
_SAFE_LANG_RE = re.compile(r"^[a-zA-Z_]{2,15}$")

_reader: Any | None = None
_reader_lock = threading.Lock()
_loop_semaphores: weakref.WeakKeyDictionary[asyncio.AbstractEventLoop, tuple[int, asyncio.Semaphore]] = (
    weakref.WeakKeyDictionary()
)


class InvalidImageError(Exception):
    """Raised when image bytes are corrupted, unsupported, or exceed safe dimensions."""

    def __init__(self, message: str, *, too_large: bool = False) -> None:
        super().__init__(message)
        self.message = message
        self.too_large = too_large


class OCRInitializationError(Exception):
    """Raised when the OCR engine fails to initialize."""


class OCRProcessingError(Exception):
    """Raised when the OCR engine fails while extracting text from an image."""


def get_ocr_languages() -> list[str]:
    """Read comma-separated OCR language codes from OCR_LANGUAGES (default: 'en')."""
    raw = os.getenv("OCR_LANGUAGES", "en").strip()
    langs = [item.strip() for item in raw.split(",") if _SAFE_LANG_RE.fullmatch(item.strip())]
    return langs or list(DEFAULT_OCR_LANGUAGES)


def get_ocr_gpu_enabled() -> bool:
    """Read OCR_GPU flag from environment variables (kept False / CPU-only for safety)."""
    return os.getenv("OCR_GPU", "false").strip().lower() in {"1", "true", "yes"}


def get_ocr_warmup_enabled() -> bool:
    """Read OCR_WARMUP_ON_STARTUP flag (defaults to False for fast, low-RAM startup)."""
    return os.getenv("OCR_WARMUP_ON_STARTUP", "false").strip().lower() in {"1", "true", "yes"}


def get_ocr_use_cls() -> bool:
    """Read OCR_USE_CLS flag (defaults to False to save RAM on upright screenshots)."""
    return os.getenv("OCR_USE_CLS", "false").strip().lower() in {"1", "true", "yes"}


def get_ocr_max_side_px() -> int:
    """Read OCR_MAX_SIDE_PX (default: 1280 px, bounded 320..4096)."""
    raw = os.getenv("OCR_MAX_SIDE_PX", str(DEFAULT_OCR_MAX_SIDE_PX)).strip()
    try:
        value = int(raw)
        if value < _MIN_SIDE_PX or value > _MAX_SIDE_PX_LIMIT:
            raise ValueError("Out of safe side-length range")
    except ValueError:
        return DEFAULT_OCR_MAX_SIDE_PX
    return value


def get_ocr_max_concurrency() -> int:
    """Read OCR_MAX_CONCURRENCY (default: 1 for CPU/memory safety, bounded 1..8)."""
    raw = os.getenv("OCR_MAX_CONCURRENCY", str(DEFAULT_OCR_MAX_CONCURRENCY)).strip()
    try:
        value = int(raw)
        if value < 1 or value > _MAX_CONCURRENCY_LIMIT:
            raise ValueError("Out of safe concurrency range")
    except ValueError:
        return DEFAULT_OCR_MAX_CONCURRENCY
    return value


def get_ocr_intra_op_threads() -> int:
    """Read OCR_INTRA_OP_THREADS for ONNX Runtime CPU (default: 1, bounded 1..8)."""
    raw = os.getenv("OCR_INTRA_OP_THREADS", str(DEFAULT_OCR_INTRA_OP_THREADS)).strip()
    try:
        value = int(raw)
        if value < 1 or value > _MAX_THREADS_LIMIT:
            raise ValueError("Out of safe thread range")
    except ValueError:
        return DEFAULT_OCR_INTRA_OP_THREADS
    return value


def get_ocr_inter_op_threads() -> int:
    """Read OCR_INTER_OP_THREADS for ONNX Runtime CPU (default: 1, bounded 1..8)."""
    raw = os.getenv("OCR_INTER_OP_THREADS", str(DEFAULT_OCR_INTER_OP_THREADS)).strip()
    try:
        value = int(raw)
        if value < 1 or value > _MAX_THREADS_LIMIT:
            raise ValueError("Out of safe thread range")
    except ValueError:
        return DEFAULT_OCR_INTER_OP_THREADS
    return value


def get_ocr_rec_batch_num() -> int:
    """Read OCR_REC_BATCH_NUM for RapidOCR text recognition (default: 1, bounded 1..6)."""
    raw = os.getenv("OCR_REC_BATCH_NUM", str(DEFAULT_OCR_REC_BATCH_NUM)).strip()
    try:
        value = int(raw)
        if value < 1 or value > _MAX_REC_BATCH_LIMIT:
            raise ValueError("Out of safe rec batch range")
    except ValueError:
        return DEFAULT_OCR_REC_BATCH_NUM
    return value


def get_ocr_det_max_candidates() -> int:
    """Read OCR_DET_MAX_CANDIDATES for RapidOCR detection (default: 200, bounded 50..1000)."""
    raw = os.getenv("OCR_DET_MAX_CANDIDATES", str(DEFAULT_OCR_DET_MAX_CANDIDATES)).strip()
    try:
        value = int(raw)
        if value < _MIN_DET_CANDIDATES or value > _MAX_DET_CANDIDATES_LIMIT:
            raise ValueError("Out of safe det candidate range")
    except ValueError:
        return DEFAULT_OCR_DET_MAX_CANDIDATES
    return value


def get_max_image_pixels() -> int:
    """Read OCR_MAX_IMAGE_PIXELS from environment variables with safe bounds."""
    raw = os.getenv("OCR_MAX_IMAGE_PIXELS", str(DEFAULT_MAX_IMAGE_PIXELS)).strip()
    try:
        value = int(raw)
        if value < 10_000 or value > 100_000_000:
            raise ValueError("Out of safe pixel range")
    except ValueError:
        return DEFAULT_MAX_IMAGE_PIXELS
    return value


def is_reader_initialized() -> bool:
    """Return True if the lazy RapidOCR engine has already been initialized."""
    return _reader is not None


def _get_concurrency_semaphore() -> asyncio.Semaphore:
    """Return an asyncio.Semaphore bound to the active event loop."""
    loop = asyncio.get_running_loop()
    limit = get_ocr_max_concurrency()
    cached = _loop_semaphores.get(loop)
    if cached is not None and cached[0] == limit:
        return cached[1]
    semaphore = asyncio.Semaphore(limit)
    _loop_semaphores[loop] = (limit, semaphore)
    return semaphore


def _build_rapidocr_params() -> dict[str, Any]:
    """Build memory-conscious CPU-only configuration for RapidOCR (ONNX Runtime)."""
    max_side_px = get_ocr_max_side_px()
    return {
        "Global.log_level": "warning",
        "Global.use_det": True,
        "Global.use_cls": get_ocr_use_cls(),
        "Global.use_rec": True,
        "Global.max_side_len": max_side_px,
        # Prevent DetPreProcess from upscaling tall/narrow screenshots above max_side_px
        # (RapidOCR defaults to limit_type="min", limit_side_len=736).
        "Det.limit_type": "max",
        "Det.limit_side_len": max_side_px,
        "Det.max_candidates": get_ocr_det_max_candidates(),
        # Avoid allocating large padded [6, 3, 48, W] recognition batches on 512 MB CPU hosts.
        "Rec.rec_batch_num": get_ocr_rec_batch_num(),
        "EngineConfig.onnxruntime.use_cuda": False,
        "EngineConfig.onnxruntime.intra_op_num_threads": get_ocr_intra_op_threads(),
        "EngineConfig.onnxruntime.inter_op_num_threads": get_ocr_inter_op_threads(),
        "EngineConfig.onnxruntime.enable_cpu_mem_arena": False,
    }


def _create_reader(languages: list[str], gpu: bool) -> Any:
    """Import RapidOCR lazily and construct a CPU-only engine instance.

    Note: languages/gpu parameters are retained for interface compatibility;
    RapidOCR's bundled PP-OCRv6 models run CPU-only via ONNX Runtime.
    """
    from rapidocr import RapidOCR

    try:
        import cv2

        cv2.setNumThreads(get_ocr_intra_op_threads())
    except Exception:
        logger.debug("Unable to configure OpenCV thread limit.", exc_info=True)

    if gpu:
        logger.warning("OCR_GPU=true ignored; RapidOCR runs CPU-only via ONNX Runtime.")
    _ = languages
    return RapidOCR(params=_build_rapidocr_params())


def _get_reader() -> Any:
    """Return the cached RapidOCR engine, initializing it lazily and thread-safely."""
    global _reader
    if _reader is not None:
        return _reader

    with _reader_lock:
        if _reader is not None:
            return _reader

        languages = get_ocr_languages()
        gpu = get_ocr_gpu_enabled()
        logger.info(
            "Initializing RapidOCR engine (backend=onnxruntime, cpu_only=True, max_side_px=%d, use_cls=%s).",
            get_ocr_max_side_px(),
            get_ocr_use_cls(),
        )
        try:
            _reader = _create_reader(languages, gpu)
        except Exception as exc:
            logger.error("RapidOCR initialization failed.")
            raise OCRInitializationError("OCR engine failed to initialize.") from exc

    return _reader


def warmup_ocr_reader() -> bool:
    """Initialize RapidOCR during startup when OCR_WARMUP_ON_STARTUP is enabled.

    Returns True if warm-up succeeded, False if disabled or initialization failed.
    """
    if not get_ocr_warmup_enabled():
        return False
    try:
        _get_reader()
        return True
    except OCRInitializationError:
        logger.warning("OCR startup warm-up failed; will retry on first screenshot request.")
        return False


def _prepare_pil_image(image_bytes: bytes) -> tuple[Image.Image, tuple[int, int], tuple[int, int]]:
    """Safely validate, decode, and optionally downscale image bytes to an RGB PIL Image.

    - Preserves aspect ratio and never upscales smaller screenshots.
    - Avoids redundant RGB conversion when image is already in RGB mode.
    - Protects against corrupted files and decompression bombs without saving to disk.
    - Returning a PIL.Image allows RapidOCR to handle RGB->BGR conversion internally
      without creating an extra NumPy copy in this service.
    """
    max_pixels = get_max_image_pixels()
    max_side_px = get_ocr_max_side_px()

    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            img = Image.open(io.BytesIO(image_bytes))
            try:
                if img.format not in _ALLOWED_PIL_FORMATS:
                    raise InvalidImageError("Unsupported image format. Only JPG and PNG are allowed.")

                orig_width, orig_height = img.size
                if orig_width <= 0 or orig_height <= 0:
                    raise InvalidImageError("Uploaded image has invalid dimensions.")
                if orig_width > MAX_IMAGE_DIMENSION or orig_height > MAX_IMAGE_DIMENSION:
                    raise InvalidImageError(
                        "Uploaded image dimensions exceed the maximum allowed limit.",
                        too_large=True,
                    )
                if orig_width * orig_height > max_pixels:
                    raise InvalidImageError(
                        "Uploaded image pixel count exceeds the maximum allowed limit.",
                        too_large=True,
                    )

                # For large JPEGs, ask libjpeg to DCT-subsample during decode before full allocation.
                if img.format == "JPEG" and max(orig_width, orig_height) > max_side_px:
                    img.draft("RGB", (max_side_px, max_side_px))

                img.load()

                # Downscale before RGB conversion only for modes that avoid Pillow's hidden
                # full-resolution premultiplication copy (e.g. RGBA -> RGBa during LANCZOS).
                if img.mode in _DIRECT_THUMBNAIL_MODES:
                    if max(img.size) > max_side_px:
                        img.thumbnail(
                            (max_side_px, max_side_px),
                            Image.Resampling.LANCZOS,
                        )
                    if img.mode != "RGB":
                        rgb_img = img.convert("RGB")
                        img.close()
                    else:
                        rgb_img = img
                else:
                    rgb_img = img.convert("RGB")
                    img.close()
                    if max(rgb_img.size) > max_side_px:
                        rgb_img.thumbnail(
                            (max_side_px, max_side_px),
                            Image.Resampling.LANCZOS,
                        )

                return rgb_img, (orig_width, orig_height), rgb_img.size
            except Exception:
                img.close()
                raise
    except InvalidImageError:
        raise
    except (Image.DecompressionBombError, Image.DecompressionBombWarning) as exc:
        raise InvalidImageError(
            "Uploaded image exceeds safe decompression limits.",
            too_large=True,
        ) from exc
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError) as exc:
        raise InvalidImageError("Uploaded file is corrupted or cannot be decoded as an image.") from exc


def _prepare_image_for_ocr(image_bytes: bytes) -> tuple[Any, tuple[int, int], tuple[int, int]]:
    """Return prepared RGB NumPy array alongside original and processed dimensions.

    Retained for backward compatibility with existing callers/tests.
    """
    import numpy as np

    pil_img, orig_size, proc_size = _prepare_pil_image(image_bytes)
    try:
        return np.asarray(pil_img), orig_size, proc_size
    finally:
        pil_img.close()


def _decode_image_to_rgb_array(image_bytes: bytes) -> Any:
    """Backward-compatible helper returning only the prepared RGB NumPy array."""
    array, _, _ = _prepare_image_for_ocr(image_bytes)
    return array


def _normalize_ocr_output(raw_results: Any) -> str:
    """Normalize RapidOCR output objects, string lists, or tuples into clean text."""
    if raw_results is None:
        return ""

    # RapidOCROutput exposes .txts (tuple[str, ...] | None).
    if hasattr(raw_results, "txts"):
        txts = getattr(raw_results, "txts", None)
        if not txts:
            return ""
        items = txts
    elif isinstance(raw_results, (list, tuple)):
        items = raw_results
    else:
        return ""

    parts: list[str] = []
    for item in items:
        if isinstance(item, str):
            text = item.strip()
        elif isinstance(item, (list, tuple)) and len(item) >= 2 and isinstance(item[1], str):
            text = item[1].strip()
        else:
            continue
        if text:
            parts.append(text)

    combined = " ".join(parts)
    combined = re.sub(r"\s+", " ", combined).strip()
    return combined[:MAX_MESSAGE_LENGTH]


def _run_ocr_sync(image_bytes: bytes) -> str:
    """Decode/resize safely, run RapidOCR (CPU ONNX), release buffers, and log timings."""
    t_start = time.perf_counter()

    t_prep = time.perf_counter()
    pil_img, orig_size, proc_size = _prepare_pil_image(image_bytes)
    preprocess_ms = (time.perf_counter() - t_prep) * 1000.0

    # Release caller reference inside this frame once decoded.
    del image_bytes

    max_side_px = get_ocr_max_side_px()
    reader = _get_reader()

    t_ocr = time.perf_counter()
    raw_results: Any = None
    try:
        # Pass PIL.Image (RGB) directly so RapidOCR converts RGB->BGR internally once.
        raw_results = reader(pil_img)
    except Exception as exc:
        logger.error("RapidOCR text extraction failed.")
        raise OCRProcessingError("OCR text extraction failed.") from exc
    finally:
        pil_img.close()
        del pil_img

    extracted_text = _normalize_ocr_output(raw_results)
    del raw_results
    gc.collect()

    ocr_ms = (time.perf_counter() - t_ocr) * 1000.0
    total_ms = (time.perf_counter() - t_start) * 1000.0

    # Safe structured timing log: never logs image contents or extracted text.
    logger.info(
        "ocr_metrics engine=rapidocr preprocess_ms=%.1f ocr_ms=%.1f total_ms=%.1f orig=%dx%d proc=%dx%d max_side_px=%d extracted_chars=%d",
        preprocess_ms,
        ocr_ms,
        total_ms,
        orig_size[0],
        orig_size[1],
        proc_size[0],
        proc_size[1],
        max_side_px,
        len(extracted_text),
    )
    return extracted_text


async def extract_text_from_image(image_bytes: bytes) -> str:
    """Extract text in a worker thread with bounded concurrency and non-blocking event loop."""
    semaphore = _get_concurrency_semaphore()
    async with semaphore:
        return await asyncio.to_thread(_run_ocr_sync, image_bytes)
