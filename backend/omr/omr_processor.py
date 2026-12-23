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
import numpy as np
import cv2

from .document_detector import DocumentDetector
from .geometry import denormalize_quad, normalize_quad, order_quad_points
from .perspective_correction import warp_to_document
from .quality_validator import QualityValidator, ValidationResult
from .constants import VALIDATION_MESSAGES
from .scanner import scan
from .template_loader import load_template, read_image_any, template_size, bubble_radius_px
from .template_io import write_jpeg
from .grid_align import build_alignment
from .bubble_detector import ink_emphasis_gray


def live_mark_signature(gray, template, alignment):
    """Coarse bubble appearance for page replacement, never answer grading."""
    if alignment is None:
        return None
    cw, ch = template_size(template)
    radius = max(2, int(bubble_radius_px(template) * 0.45))
    h, w = gray.shape[:2]
    marks = []
    for question in template.get('questions', []):
        for option in question.get('options', []):
            x, y = alignment.map_point(option['x'] * cw, option['y'] * ch)
            outer = radius * 3
            if x < outer or y < outer or x + outer >= w or y + outer >= h:
                marks.append('1')
                continue
            center = gray[y-radius:y+radius+1, x-radius:x+radius+1]
            patch = gray[y-outer:y+outer+1, x-outer:x+outer+1]
            background = float(np.percentile(patch, 85))
            contrast = (background - float(center.mean())) / max(background, 1)
            marks.append('2' if contrast >= 0.40 else '0' if contrast <= 0.15 else '1')
    return ''.join(marks)


def _preview_alignment(gray, template):
    # A perspective warp can leave the header outside the initial search.
    # Retry a partial lock once, below half the answer pitch. If the first fit
    # matches neither the grid nor the header, allow one bounded recovery fit.
    # Never combine evidence from different fits or relax the acceptance checks.
    recovered = False
    for search in (16, 24):
        field, evidence = build_alignment(gray, template, search=search)
        grid = int(evidence.get('inliers') or 0) >= 40
        header = int(evidence.get('programFieldAnchors') or 0) >= 2
        if grid and header and field is not None:
            return field
        if field is None or not (grid or header):
            if recovered:
                break
            recovered = True
            continue
    return None


class OmrProcessor:
    def __init__(self):
        self.document_detector = DocumentDetector()
        self.quality_validator = QualityValidator()
        self.live_template = load_template(os.path.join(
            os.path.dirname(__file__), '..', 'scripts', 'omr', 'omr_template.json'))

    def detect_live(self, image_path: str) -> dict:
        img = read_image_any(image_path)
        if img is None:
            return {'ok': False, 'status': 'error', 'message': 'Could not read image'}
        h, w = img.shape[:2]

        detection = self.document_detector.detect_live(img)
        # Measure the sheet itself: a sharp desk or bright background must not
        # hide blurred bubbles or a shadow across the page.
        page = img
        if detection.quad is not None:
            page = warp_to_document(img, detection.quad, 480, 680)
        validation = self.quality_validator.validate_live(
            page, corners_found=detection.corners_found, fill_fraction=detection.fill_fraction,
        )
        # A rectangular piece of paper is not sufficient evidence of an OMR
        # sheet. Verify the bubble grid before claiming a lock, and retain its
        # coarse signature so a quick sheet swap can rearm automatic capture.
        recognized = False
        signature = None
        if validation.ok and detection.quad is not None:
            cw, ch = template_size(self.live_template)
            corrected = warp_to_document(img, detection.quad, cw, ch)
            gray = ink_emphasis_gray(corrected)
            alignment = _preview_alignment(gray, self.live_template)
            recognized = alignment is not None
            if recognized:
                signature = live_mark_signature(gray, self.live_template, alignment)
            else:
                validation = ValidationResult(status='low-quality', ok=False,
                    message='Show the complete OMR sheet, including its header and all answer bubbles.')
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
            'sheetRecognized': recognized,
            'markSignature': signature,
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
        progress_hook=None,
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
                points = np.asarray(manual_quad, dtype=float)
                if (points.shape != (4, 2) or not np.isfinite(points).all()
                        or (points < 0).any() or (points > 1).any()
                        or not cv2.isContourConvex(points.astype(np.float32))):
                    return {'ok': False, 'status': 'partial-corners',
                            'message': 'Place four non-crossing corners inside the complete sheet.'}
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
                strict_quality=True,
                progress_hook=progress_hook,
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
