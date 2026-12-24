"""Lazy-loaded EasyOCR service with safe Pillow decoding and CPU optimizations."""

import asyncio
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
DEFAULT_OCR_MAX_SIDE_PX = 1600
DEFAULT_OCR_MAX_CONCURRENCY = 1
MAX_IMAGE_DIMENSION = 10_000
_MIN_SIDE_PX = 320
_MAX_SIDE_PX_LIMIT = 4096
_MAX_CONCURRENCY_LIMIT = 8
_ALLOWED_PIL_FORMATS = frozenset({"JPEG", "PNG"})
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
    """Raised when EasyOCR fails to initialize."""


class OCRProcessingError(Exception):
    """Raised when EasyOCR fails while extracting text from an image."""


def get_ocr_languages() -> list[str]:
    """Read comma-separated OCR language codes from OCR_LANGUAGES (default: 'en')."""
    raw = os.getenv("OCR_LANGUAGES", "en").strip()
    langs = [item.strip() for item in raw.split(",") if _SAFE_LANG_RE.fullmatch(item.strip())]
    return langs or list(DEFAULT_OCR_LANGUAGES)


def get_ocr_gpu_enabled() -> bool:
    """Read OCR_GPU flag from environment variables (defaults to False / CPU mode)."""
    return os.getenv("OCR_GPU", "false").strip().lower() in {"1", "true", "yes"}


def get_ocr_warmup_enabled() -> bool:
    """Read OCR_WARMUP_ON_STARTUP flag (defaults to False for fast dev startup)."""
    return os.getenv("OCR_WARMUP_ON_STARTUP", "false").strip().lower() in {"1", "true", "yes"}


def get_ocr_max_side_px() -> int:
    """Read OCR_MAX_SIDE_PX (default: 1600 px, bounded 320..4096)."""
    raw = os.getenv("OCR_MAX_SIDE_PX", str(DEFAULT_OCR_MAX_SIDE_PX)).strip()
    try:
        value = int(raw)
        if value < _MIN_SIDE_PX or value > _MAX_SIDE_PX_LIMIT:
            raise ValueError("Out of safe side-length range")
    except ValueError:
        return DEFAULT_OCR_MAX_SIDE_PX
    return value


def get_ocr_max_concurrency() -> int:
    """Read OCR_MAX_CONCURRENCY (default: 1 for CPU safety, bounded 1..8)."""
    raw = os.getenv("OCR_MAX_CONCURRENCY", str(DEFAULT_OCR_MAX_CONCURRENCY)).strip()
    try:
        value = int(raw)
        if value < 1 or value > _MAX_CONCURRENCY_LIMIT:
            raise ValueError("Out of safe concurrency range")
    except ValueError:
        return DEFAULT_OCR_MAX_CONCURRENCY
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
    """Return True if the lazy EasyOCR Reader has already been initialized."""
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


def _create_reader(languages: list[str], gpu: bool) -> Any:
    """Import EasyOCR lazily and construct a Reader instance."""
    import easyocr

    return easyocr.Reader(languages, gpu=gpu, verbose=False)


def _get_reader() -> Any:
    """Return the cached EasyOCR Reader, initializing it lazily and thread-safely."""
    global _reader
    if _reader is not None:
        return _reader

    with _reader_lock:
        if _reader is not None:
            return _reader

        languages = get_ocr_languages()
        gpu = get_ocr_gpu_enabled()
        logger.info("Initializing EasyOCR reader (languages=%s, gpu=%s).", languages, gpu)
        try:
            _reader = _create_reader(languages, gpu)
        except Exception as exc:
            logger.error("EasyOCR initialization failed.")
            raise OCRInitializationError("OCR engine failed to initialize.") from exc

    return _reader


def warmup_ocr_reader() -> bool:
    """Initialize EasyOCR during startup when OCR_WARMUP_ON_STARTUP is enabled.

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


def _prepare_image_for_ocr(image_bytes: bytes) -> tuple[Any, tuple[int, int], tuple[int, int]]:
    """Safely validate, decode, optionally resize, and convert image to RGB NumPy array.

    - Preserves aspect ratio and never upscales smaller screenshots.
    - Avoids redundant RGB conversion when image is already in RGB mode.
    - Protects against corrupted files and decompression bombs without saving to disk.
    """
    import numpy as np

    max_pixels = get_max_image_pixels()
    max_side_px = get_ocr_max_side_px()

    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(image_bytes)) as img:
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

                img.load()

                # Avoid allocating a duplicate buffer when already in RGB mode.
                needs_convert = img.mode != "RGB"
                rgb_img = img.convert("RGB") if needs_convert else img
                try:
                    if max(orig_width, orig_height) > max_side_px:
                        rgb_img.thumbnail(
                            (max_side_px, max_side_px),
                            Image.Resampling.LANCZOS,
                        )
                    proc_size = rgb_img.size
                    array = np.asarray(rgb_img)
                finally:
                    if needs_convert:
                        rgb_img.close()

                return array, (orig_width, orig_height), proc_size
    except InvalidImageError:
        raise
    except (Image.DecompressionBombError, Image.DecompressionBombWarning) as exc:
        raise InvalidImageError(
            "Uploaded image exceeds safe decompression limits.",
            too_large=True,
        ) from exc
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError) as exc:
        raise InvalidImageError("Uploaded file is corrupted or cannot be decoded as an image.") from exc


def _decode_image_to_rgb_array(image_bytes: bytes) -> Any:
    """Backward-compatible helper returning only the prepared RGB NumPy array."""
    array, _, _ = _prepare_image_for_ocr(image_bytes)
    return array


def _normalize_ocr_output(raw_results: Any) -> str:
    """Join EasyOCR text segments cleanly and cap length for AI analysis."""
    if not raw_results:
        return ""

    parts: list[str] = []
    for item in raw_results:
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
    """Decode/resize safely, run EasyOCR with tuned canvas_size, and log safe timings."""
    t_start = time.perf_counter()

    t_prep = time.perf_counter()
    image_array, orig_size, proc_size = _prepare_image_for_ocr(image_bytes)
    preprocess_ms = (time.perf_counter() - t_prep) * 1000.0

    canvas_size = min(get_ocr_max_side_px(), 2560)
    reader = _get_reader()

    t_ocr = time.perf_counter()
    try:
        raw_results = reader.readtext(
            image_array,
            detail=0,
            paragraph=True,
            canvas_size=canvas_size,
        )
    except Exception as exc:
        logger.error("EasyOCR text extraction failed.")
        raise OCRProcessingError("OCR text extraction failed.") from exc

    extracted_text = _normalize_ocr_output(raw_results)
    ocr_ms = (time.perf_counter() - t_ocr) * 1000.0
    total_ms = (time.perf_counter() - t_start) * 1000.0

    # Safe structured timing log: never logs image contents or extracted text.
    logger.info(
        "ocr_metrics preprocess_ms=%.1f ocr_ms=%.1f total_ms=%.1f orig=%dx%d proc=%dx%d canvas_size=%d extracted_chars=%d",
        preprocess_ms,
        ocr_ms,
        total_ms,
        orig_size[0],
        orig_size[1],
        proc_size[0],
        proc_size[1],
        canvas_size,
        len(extracted_text),
    )
    return extracted_text


async def extract_text_from_image(image_bytes: bytes) -> str:
    """Extract text in a worker thread with bounded concurrency and non-blocking event loop."""
    semaphore = _get_concurrency_semaphore()
    async with semaphore:
        return await asyncio.to_thread(_run_ocr_sync, image_bytes)
