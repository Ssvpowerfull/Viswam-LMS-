"""
OmrProcessor — thin orchestrator used by omr_scanner.py / omr_worker.py.

- detect_live(): cheap DocumentDetector + QualityValidator for the camera overlay
- process(): the production-tuned `scan()` pipeline (ring align, grid offsets,
  header/roll recovery). The simplified rewrite was not accurate enough on
  real phone photos; process always goes through scanner.scan().
"""

from __future__ import annotations

import os
import sys
import tempfile

from .document_detector import DocumentDetector
from .geometry import denormalize_quad, normalize_quad, order_quad_points
from .perspective_correction import warp_to_document
from .quality_validator import QualityValidator, ValidationResult
from .constants import VALIDATION_MESSAGES
from .scanner import scan
from .template_loader import load_template, read_image_any, template_size
from .template_io import write_jpeg


class OmrProcessor:
    def __init__(self):
        self.document_detector = DocumentDetector()
        self.quality_validator = QualityValidator()

    def detect_live(self, image_path: str) -> dict:
        img = read_image_any(image_path)
        if img is None:
            return {'ok': False, 'status': 'error', 'message': 'Could not read image'}
        h, w = img.shape[:2]

        detection = self.document_detector.detect_live(img)
        validation = self.quality_validator.validate_live(
            img, corners_found=detection.corners_found, fill_fraction=detection.fill_fraction,
        )

        overlay = None
        if detection.quad is not None:
            overlay = {
                'imageWidth': w,
                'imageHeight': h,
                'documentQuad': normalize_quad(detection.quad, w, h),
            }

        return {
            'ok': True,
            'status': validation.status,
            'message': validation.message,
            'cornersFound': detection.corners_found,
            'allCornersFound': detection.corners_found == 4,
            'confidence': round(detection.confidence, 3),
            'fillFraction': round(detection.fill_fraction, 3),
            'overlay': overlay,
        }

    def process(
        self,
        image_path: str,
        template,
        *,
        manual_quad: list[list[float]] | None = None,
        save_corrected_path: str | None = None,
        expected_roll_length: int | None = None,
        roll_alignment: str = 'left',
        expected_total_questions: int | None = None,
    ) -> dict:
        """`template` may be a path (str) or an already-loaded dict."""
        if isinstance(template, dict):
            # scan() needs a path; write a temp copy only if we must warp first.
            template_path = getattr(self, '_template_path', None)
            if not template_path or not os.path.exists(str(template_path)):
                # Caller passed a dict without a path — persist briefly for scan().
                fd, template_path = tempfile.mkstemp(suffix='.json')
                os.close(fd)
                import json

                with open(template_path, 'w', encoding='utf-8') as f:
                    json.dump(template, f)
                cleanup_template = True
            else:
                cleanup_template = False
            template_dict = template
        else:
            template_path = str(template)
            template_dict = load_template(template_path)
            cleanup_template = False

        scan_input = image_path
        tmp_warped = None
        try:
            if manual_quad:
                img = read_image_any(image_path)
                if img is None:
                    return {'ok': False, 'status': 'error', 'message': 'Could not read image'}
                h, w = img.shape[:2]
                quad = order_quad_points(denormalize_quad(manual_quad, w, h))
                cw, ch = template_size(template_dict)
                # The scanner template is calibrated to this exact canonical
                # canvas. Padding after the warp changed 1654x2339 into
                # 1720x2433, so scan() no longer recognized it as canonical,
                # localized/cropped it a second time, and shifted bubble
                # samples. Besides producing wrong answers, that duplicate
                # localization was the main fast-path delay.
                warped = warp_to_document(img, quad, cw, ch)
                fd, tmp_warped = tempfile.mkstemp(suffix='.jpg')
                os.close(fd)
                write_jpeg(tmp_warped, warped)
                scan_input = tmp_warped

            print(f'[omr-debug] PROCESS_START image={scan_input}', file=sys.stderr, flush=True)
            result = scan(
                scan_input,
                template_path,
                save_corrected_path=save_corrected_path,
                expected_roll_length=expected_roll_length,
                roll_alignment=roll_alignment,
                expected_total_questions=expected_total_questions,
            )
            print(
                f"[omr-debug] SCAN_RAW_RESULT ok={result.get('ok')} status={result.get('status', '-')} "
                f"error={result.get('error', '-')} missingCorners={result.get('missingCorners', [])}",
                file=sys.stderr,
                flush=True,
            )
            # Normalize legacy error shape for the mobile client.
            if not result.get('ok') and result.get('error') and not result.get('message'):
                had_status = bool(result.get('status'))
                result = {
                    **result,
                    'status': result.get('status') or 'error',
                    'message': result.get('error'),
                }
                if not had_status:
                    print(
                        f"[omr-debug] STATUS_DEFAULTED_TO_ERROR original_status=None -> 'error' "
                        f"(scan() failure branch did not set a status field; backendError=\"{result.get('error')}\" "
                        f"is being discarded client-side in favor of the generic 'error' status message)",
                        file=sys.stderr,
                        flush=True,
                    )
            return result
        finally:
            if tmp_warped and os.path.exists(tmp_warped):
                try:
                    os.remove(tmp_warped)
                except OSError:
                    pass
            if cleanup_template and template_path and os.path.exists(template_path):
                try:
                    os.remove(template_path)
                except OSError:
                    pass
