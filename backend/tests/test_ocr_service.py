"""Tests for the lazy-loaded RapidOCR (ONNX Runtime CPU) service and screenshot endpoint."""

import asyncio
import io
import threading
import time
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi.testclient import TestClient
from PIL import Image, JpegImagePlugin

from app.main import app
from app.models.schemas import AnalysisProvider, RiskLevel, ScamAnalysisResult
from app.services import ocr_service
from app.services.ocr_service import (
    InvalidImageError,
    OCRInitializationError,
    OCRProcessingError,
)
from app.services.rule_engine import UNCERTAINTY_DISCLAIMER


def _make_image_bytes(fmt: str = "PNG", size: tuple[int, int] = (64, 32)) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", size, color=(255, 255, 255)).save(buffer, format=fmt)
    return buffer.getvalue()


class TestOCRServiceUnit(unittest.TestCase):
    """Unit tests for safe decoding, lazy caching, config, and error handling in ocr_service."""

    def setUp(self) -> None:
        self._original_reader = ocr_service._reader
        ocr_service._reader = None

    def tearDown(self) -> None:
        ocr_service._reader = self._original_reader

    def test_reader_initializes_only_once_across_concurrent_calls(self) -> None:
        fake_reader = MagicMock()
        create_mock = MagicMock(return_value=fake_reader)
        barrier = threading.Barrier(5)
        results: list[object] = []

        def worker() -> None:
            barrier.wait()
            results.append(ocr_service._get_reader())

        with patch("app.services.ocr_service._create_reader", create_mock):
            threads = [threading.Thread(target=worker) for _ in range(5)]
            for thread in threads:
                thread.start()
            for thread in threads:
                thread.join()

        self.assertEqual(create_mock.call_count, 1)
        self.assertTrue(all(item is fake_reader for item in results))

    def test_rapidocr_params_are_cpu_only_and_memory_conscious(self) -> None:
        with patch.dict(
            "os.environ",
            {
                "OCR_MAX_SIDE_PX": "1280",
                "OCR_USE_CLS": "false",
                "OCR_INTRA_OP_THREADS": "1",
                "OCR_INTER_OP_THREADS": "1",
            },
        ):
            params = ocr_service._build_rapidocr_params()

        self.assertFalse(params["EngineConfig.onnxruntime.use_cuda"])
        self.assertFalse(params["EngineConfig.onnxruntime.enable_cpu_mem_arena"])
        self.assertEqual(params["EngineConfig.onnxruntime.intra_op_num_threads"], 1)
        self.assertEqual(params["EngineConfig.onnxruntime.inter_op_num_threads"], 1)
        self.assertEqual(params["Global.max_side_len"], 1280)
        self.assertEqual(params["Det.limit_type"], "max")
        self.assertEqual(params["Det.limit_side_len"], 1280)
        self.assertEqual(params["Det.max_candidates"], 200)
        self.assertEqual(params["Rec.rec_batch_num"], 1)
        self.assertFalse(params["Global.use_cls"])
        self.assertTrue(params["Global.use_det"])
        self.assertTrue(params["Global.use_rec"])

    def test_ocr_memory_param_bounds_fallback_to_safe_defaults(self) -> None:
        with patch.dict(
            "os.environ",
            {
                "OCR_REC_BATCH_NUM": "99",
                "OCR_DET_MAX_CANDIDATES": "5",
            },
        ):
            self.assertEqual(ocr_service.get_ocr_rec_batch_num(), 1)
            self.assertEqual(ocr_service.get_ocr_det_max_candidates(), 200)

        with patch.dict(
            "os.environ",
            {
                "OCR_REC_BATCH_NUM": "2",
                "OCR_DET_MAX_CANDIDATES": "300",
            },
        ):
            self.assertEqual(ocr_service.get_ocr_rec_batch_num(), 2)
            self.assertEqual(ocr_service.get_ocr_det_max_candidates(), 300)

    def test_grayscale_large_image_thumbnails_before_rgb_convert(self) -> None:
        buffer = io.BytesIO()
        Image.new("L", (2000, 1000), color=255).save(buffer, format="PNG")
        gray_bytes = buffer.getvalue()

        call_order: list[str] = []
        orig_thumbnail = Image.Image.thumbnail
        orig_convert = Image.Image.convert

        def tracked_thumbnail(self_img: Image.Image, *args, **kwargs):
            call_order.append(f"thumbnail:{self_img.mode}:{self_img.size[0]}x{self_img.size[1]}")
            return orig_thumbnail(self_img, *args, **kwargs)

        def tracked_convert(self_img: Image.Image, mode=None, *args, **kwargs):
            call_order.append(f"convert:{self_img.mode}->{mode}:{self_img.size[0]}x{self_img.size[1]}")
            return orig_convert(self_img, mode, *args, **kwargs)

        with patch.dict("os.environ", {"OCR_MAX_SIDE_PX": "640"}), patch.object(
            Image.Image, "thumbnail", tracked_thumbnail
        ), patch.object(
            Image.Image, "convert", tracked_convert
        ):
            pil_img, orig_size, proc_size = ocr_service._prepare_pil_image(gray_bytes)
            pil_img.close()

        self.assertEqual(orig_size, (2000, 1000))
        self.assertEqual(proc_size, (640, 320))
        self.assertEqual(
            call_order,
            ["thumbnail:L:2000x1000", "convert:L->RGB:640x320"],
        )

    def test_rgba_large_image_converts_without_premultiplied_rgba_copy(self) -> None:
        buffer = io.BytesIO()
        Image.new("RGBA", (2000, 1000), color=(255, 255, 255, 255)).save(buffer, format="PNG")
        rgba_bytes = buffer.getvalue()

        conversions: list[str] = []
        orig_convert = Image.Image.convert

        def tracked_convert(self_img: Image.Image, mode=None, *args, **kwargs):
            conversions.append(f"{self_img.mode}->{mode}")
            return orig_convert(self_img, mode, *args, **kwargs)

        with patch.dict("os.environ", {"OCR_MAX_SIDE_PX": "640"}), patch.object(
            Image.Image, "convert", tracked_convert
        ):
            pil_img, orig_size, proc_size = ocr_service._prepare_pil_image(rgba_bytes)
            pil_img.close()

        self.assertEqual(orig_size, (2000, 1000))
        self.assertEqual(proc_size, (640, 320))
        self.assertEqual(conversions, ["RGBA->RGB"])

    def test_large_jpeg_uses_draft_before_load_and_preserves_orig_size(self) -> None:
        buffer = io.BytesIO()
        Image.new("RGB", (2400, 1200), color=(240, 240, 240)).save(buffer, format="JPEG")
        jpg_bytes = buffer.getvalue()

        draft_calls: list[tuple[str, tuple[int, int]]] = []
        orig_draft = JpegImagePlugin.JpegImageFile.draft

        def tracked_draft(self_img: Image.Image, mode, size):
            draft_calls.append((mode, size))
            return orig_draft(self_img, mode, size)

        with patch.dict("os.environ", {"OCR_MAX_SIDE_PX": "640"}), patch.object(
            JpegImagePlugin.JpegImageFile, "draft", tracked_draft
        ):
            pil_img, orig_size, proc_size = ocr_service._prepare_pil_image(jpg_bytes)
            pil_img.close()

        # Pillow's thumbnail() may call draft() internally after load; verify our explicit call ran first.
        self.assertGreaterEqual(len(draft_calls), 1)
        self.assertEqual(draft_calls[0], ("RGB", (640, 640)))
        self.assertEqual(orig_size, (2400, 1200))
        self.assertLessEqual(max(proc_size), 640)

    def test_palette_image_converts_safely_and_resizes(self) -> None:
        buffer = io.BytesIO()
        Image.new("P", (1500, 800)).save(buffer, format="PNG")
        p_bytes = buffer.getvalue()

        with patch.dict("os.environ", {"OCR_MAX_SIDE_PX": "640"}):
            pil_img, orig_size, proc_size = ocr_service._prepare_pil_image(p_bytes)
            mode = pil_img.mode
            pil_img.close()

        self.assertEqual(mode, "RGB")
        self.assertEqual(orig_size, (1500, 800))
        self.assertEqual(proc_size, (640, 341))

    def test_corrupted_image_raises_invalid_image_error(self) -> None:
        corrupted = b"\x89PNG\r\n\x1a\nnot-a-valid-png-body"
        with self.assertRaises(InvalidImageError) as ctx:
            ocr_service._decode_image_to_rgb_array(corrupted)
        self.assertFalse(ctx.exception.too_large)

    def test_pixel_limit_exceeded_raises_too_large_error(self) -> None:
        png_bytes = _make_image_bytes("PNG", size=(200, 200))
        with patch("app.services.ocr_service.get_max_image_pixels", return_value=10_000):
            with self.assertRaises(InvalidImageError) as ctx:
                ocr_service._decode_image_to_rgb_array(png_bytes)
        self.assertTrue(ctx.exception.too_large)

    def test_ocr_initialization_failure_raises_clean_error(self) -> None:
        with patch(
            "app.services.ocr_service._create_reader",
            side_effect=RuntimeError("secret model init trace"),
        ):
            with self.assertRaises(OCRInitializationError):
                ocr_service._get_reader()

    def test_ocr_processing_failure_raises_clean_error(self) -> None:
        fake_reader = MagicMock(side_effect=RuntimeError("internal onnxruntime crash"))
        ocr_service._reader = fake_reader
        png_bytes = _make_image_bytes("PNG")
        with self.assertRaises(OCRProcessingError):
            ocr_service._run_ocr_sync(png_bytes)

    def test_normalize_ocr_output_handles_rapidocr_object_strings_and_tuples(self) -> None:
        self.assertEqual(
            ocr_service._normalize_ocr_output(SimpleNamespace(txts=("Line one", "  line two  "))),
            "Line one line two",
        )
        self.assertEqual(ocr_service._normalize_ocr_output(SimpleNamespace(txts=None)), "")
        self.assertEqual(ocr_service._normalize_ocr_output(SimpleNamespace(txts=())), "")
        self.assertEqual(ocr_service._normalize_ocr_output(["Hello", "  world  "]), "Hello world")
        self.assertEqual(
            ocr_service._normalize_ocr_output([([[0, 0]], "Share OTP", 0.99)]),
            "Share OTP",
        )
        self.assertEqual(ocr_service._normalize_ocr_output([]), "")
        self.assertEqual(ocr_service._normalize_ocr_output(None), "")

    def test_small_image_is_not_upscaled(self) -> None:
        small_bytes = _make_image_bytes("PNG", size=(600, 250))
        with patch.dict("os.environ", {"OCR_MAX_SIDE_PX": "1280"}):
            array, orig_size, proc_size = ocr_service._prepare_image_for_ocr(small_bytes)
        self.assertEqual(orig_size, (600, 250))
        self.assertEqual(proc_size, (600, 250))
        self.assertEqual(array.shape, (250, 600, 3))

    def test_large_image_resized_preserving_aspect_ratio(self) -> None:
        large_bytes = _make_image_bytes("PNG", size=(1080, 2400))
        with patch.dict("os.environ", {"OCR_MAX_SIDE_PX": "1600"}):
            array, orig_size, proc_size = ocr_service._prepare_image_for_ocr(large_bytes)
        self.assertEqual(orig_size, (1080, 2400))
        self.assertEqual(proc_size, (720, 1600))
        self.assertEqual(array.shape, (1600, 720, 3))
        orig_ratio = orig_size[0] / orig_size[1]
        proc_ratio = proc_size[0] / proc_size[1]
        self.assertAlmostEqual(orig_ratio, proc_ratio, places=2)

    def test_rgb_image_avoids_redundant_convert_copy(self) -> None:
        rgb_bytes = _make_image_bytes("PNG", size=(200, 100))
        with patch.object(
            Image.Image,
            "convert",
            side_effect=AssertionError("convert() should not be called on RGB"),
        ):
            array, _, _ = ocr_service._prepare_image_for_ocr(rgb_bytes)
        self.assertEqual(array.shape, (100, 200, 3))

    def test_engine_receives_rgb_pil_image_and_logs_safe_metrics(self) -> None:
        seen_modes: list[str] = []

        def fake_call(img: Image.Image) -> SimpleNamespace:
            self.assertIsInstance(img, Image.Image)
            seen_modes.append(img.mode)
            return SimpleNamespace(txts=("SECRET_OTP_123456",))

        fake_reader = MagicMock(side_effect=fake_call)
        ocr_service._reader = fake_reader
        png_bytes = _make_image_bytes("PNG", size=(400, 200))

        with patch.dict("os.environ", {"OCR_MAX_SIDE_PX": "1280"}), self.assertLogs(
            "app.services.ocr_service", level="INFO"
        ) as logs:
            text = ocr_service._run_ocr_sync(png_bytes)

        self.assertEqual(text, "SECRET_OTP_123456")
        self.assertEqual(seen_modes, ["RGB"])

        joined_logs = "\n".join(logs.output)
        self.assertIn("ocr_metrics engine=rapidocr", joined_logs)
        self.assertIn("preprocess_ms=", joined_logs)
        self.assertIn("ocr_ms=", joined_logs)
        self.assertIn("total_ms=", joined_logs)
        self.assertNotIn("SECRET_OTP_123456", joined_logs)

    def test_empty_ocr_result_returns_empty_string(self) -> None:
        fake_reader = MagicMock(return_value=SimpleNamespace(txts=()))
        ocr_service._reader = fake_reader
        png_bytes = _make_image_bytes("PNG", size=(100, 50))
        self.assertEqual(ocr_service._run_ocr_sync(png_bytes), "")

    def test_warmup_configuration(self) -> None:
        create_mock = MagicMock(return_value=MagicMock())
        with patch("app.services.ocr_service._create_reader", create_mock):
            with patch.dict("os.environ", {"OCR_WARMUP_ON_STARTUP": "false"}):
                self.assertFalse(ocr_service.warmup_ocr_reader())
            self.assertEqual(create_mock.call_count, 0)

            with patch.dict("os.environ", {"OCR_WARMUP_ON_STARTUP": "true"}):
                self.assertTrue(ocr_service.warmup_ocr_reader())
            self.assertEqual(create_mock.call_count, 1)

    def test_concurrent_ocr_calls_are_serialized_by_default(self) -> None:
        active = 0
        max_active = 0
        counter_lock = threading.Lock()

        def slow_fake_ocr(_image_bytes: bytes) -> str:
            nonlocal active, max_active
            with counter_lock:
                active += 1
                max_active = max(max_active, active)
            time.sleep(0.05)
            with counter_lock:
                active -= 1
            return "ok"

        async def run_concurrent() -> list[str]:
            return await asyncio.gather(
                ocr_service.extract_text_from_image(b"1"),
                ocr_service.extract_text_from_image(b"2"),
                ocr_service.extract_text_from_image(b"3"),
            )

        with patch.dict("os.environ", {"OCR_MAX_CONCURRENCY": "1"}), patch(
            "app.services.ocr_service._run_ocr_sync",
            side_effect=slow_fake_ocr,
        ):
            results = asyncio.run(run_concurrent())

        self.assertEqual(results, ["ok", "ok", "ok"])
        self.assertEqual(max_active, 1)


class TestScreenshotEndpointIntegration(unittest.TestCase):
    """Integration tests for POST /api/v1/analyze/screenshot with mocked OCR and AI."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app)

    def setUp(self) -> None:
        from app.utils.rate_limit import reset_rate_limiter

        reset_rate_limiter()

    def test_scam_screenshot_with_rule_based_fallback(self) -> None:
        png_bytes = _make_image_bytes("PNG")
        scam_text = "URGENT: Your bank account is blocked. Share your OTP immediately!"
        with patch(
            "app.api.routes.screenshot.extract_text_from_image",
            new=AsyncMock(return_value=scam_text),
        ), patch.dict(
            "os.environ",
            {"GEMINI_API_KEY": "", "GEMINI_MODEL": "", "AI_PROVIDER": "auto"},
        ):
            response = self.client.post(
                "/api/v1/analyze/screenshot",
                files={"file": ("scam.png", png_bytes, "image/png")},
            )

        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertTrue(body["success"])
        self.assertFalse(body["is_placeholder"])
        self.assertEqual(body["extracted_text"], scam_text)
        self.assertEqual(body["analysis_provider"], "rule_based")
        self.assertTrue(body["is_fallback"])
        self.assertIn(body["risk_level"], {"high", "critical"})
        self.assertGreaterEqual(body["risk_score"], 50)
        self.assertTrue(body["disclaimer"])

    def test_harmless_screenshot_analyzed_with_gemini_mock(self) -> None:
        png_bytes = _make_image_bytes("PNG")
        harmless_text = "See you at lunch around 1 PM today."
        mocked_ai = ScamAnalysisResult(
            risk_level=RiskLevel.LOW,
            risk_score=5,
            suspicious_indicators=[],
            explanation="No strong scam indicators found in the extracted text.",
            recommended_actions=["Verify sender if unexpected."],
            analysis_provider=AnalysisProvider.GEMINI,
            is_fallback=False,
            disclaimer=UNCERTAINTY_DISCLAIMER,
        )
        with patch(
            "app.api.routes.screenshot.extract_text_from_image",
            new=AsyncMock(return_value=harmless_text),
        ), patch(
            "app.api.routes.screenshot.analyze_text",
            new=AsyncMock(return_value=mocked_ai),
        ):
            response = self.client.post(
                "/api/v1/analyze/screenshot",
                files={"file": ("chat.png", png_bytes, "image/png")},
            )

        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertFalse(body["is_placeholder"])
        self.assertEqual(body["extracted_text"], harmless_text)
        self.assertEqual(body["analysis_provider"], "gemini")
        self.assertFalse(body["is_fallback"])
        self.assertEqual(body["risk_level"], "low")
        self.assertEqual(body["risk_score"], 5)

    def test_screenshot_with_no_readable_text_not_marked_safe(self) -> None:
        png_bytes = _make_image_bytes("PNG")
        with patch(
            "app.api.routes.screenshot.extract_text_from_image",
            new=AsyncMock(return_value=""),
        ):
            response = self.client.post(
                "/api/v1/analyze/screenshot",
                files={"file": ("blank.png", png_bytes, "image/png")},
            )

        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertTrue(body["success"])
        self.assertFalse(body["is_placeholder"])
        self.assertEqual(body["extracted_text"], "")
        self.assertIsNone(body["risk_level"])
        self.assertIsNone(body["risk_score"])
        self.assertIsNone(body["analysis_provider"])
        self.assertIn("cannot be classified as safe", body["explanation"].lower())
        self.assertTrue(any("message analyzer" in act.lower() for act in body["recommended_actions"]))

    def test_corrupted_image_returns_400(self) -> None:
        corrupted = b"\x89PNG\r\n\x1a\ncorrupted-payload"
        response = self.client.post(
            "/api/v1/analyze/screenshot",
            files={"file": ("broken.png", corrupted, "image/png")},
        )
        self.assertEqual(response.status_code, 400)
        self.assertNotIn("Traceback", response.text)

    def test_ocr_init_failure_returns_503_safely(self) -> None:
        png_bytes = _make_image_bytes("PNG")
        with patch(
            "app.api.routes.screenshot.extract_text_from_image",
            new=AsyncMock(side_effect=OCRInitializationError("secret detail")),
        ):
            response = self.client.post(
                "/api/v1/analyze/screenshot",
                files={"file": ("test.png", png_bytes, "image/png")},
            )
        self.assertEqual(response.status_code, 503)
        self.assertNotIn("secret detail", response.text)

    def test_ocr_processing_failure_returns_500_safely(self) -> None:
        png_bytes = _make_image_bytes("PNG")
        with patch(
            "app.api.routes.screenshot.extract_text_from_image",
            new=AsyncMock(side_effect=OCRProcessingError("onnx internal error")),
        ):
            response = self.client.post(
                "/api/v1/analyze/screenshot",
                files={"file": ("test.png", png_bytes, "image/png")},
            )
        self.assertEqual(response.status_code, 500)
        self.assertNotIn("onnx internal error", response.text)


if __name__ == "__main__":
    unittest.main()
