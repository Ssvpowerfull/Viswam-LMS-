"""
OmrProcessor — the pipeline orchestrator (item 6): Processed Image ->
Template Alignment -> Roll Number Detection -> Bubble Detection ->
Validation -> Results. Two entry points:

- detect_live(): cheap, no file writes — drives the live camera overlay.
- process(): the full pipeline (detect/manual-quad -> perspective-correct
  -> template-align -> quality-gate -> enhance -> roll/bubble read ->
  results), used identically for camera captures and gallery uploads —
  there is no camera/gallery branching anywhere in this file.
"""

from __future__ import annotations

from .bubble_detector import BubbleDetector
from .constants import VALIDATION_MESSAGES
from .document_detector import DocumentDetector
from .geometry import denormalize_quad, normalize_quad, order_quad_points
from .image_enhancer import enhance
from .perspective_correction import add_minimal_margin, warp_to_document
from .quality_validator import QualityValidator, ValidationResult
from .results import build_failure_payload, build_success_payload
from .roll_number_detector import RollNumberDetector
from .sheet_reader import SheetReader
from .template_alignment import TemplateAlignment
from .template_io import read_image_any, template_size, write_jpeg


class OmrProcessor:
    def __init__(self):
        self.document_detector = DocumentDetector()
        self.quality_validator = QualityValidator()
        self.template_alignment = TemplateAlignment()
        bubble_detector = BubbleDetector()
        self.roll_number_detector = RollNumberDetector(bubble_detector)
        self.sheet_reader = SheetReader(bubble_detector)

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
        template: dict,
        *,
        manual_quad: list[list[float]] | None = None,
        save_corrected_path: str | None = None,
    ) -> dict:
        img = read_image_any(image_path)
        if img is None:
            return {'ok': False, 'status': 'error', 'message': 'Could not read image'}
        h, w = img.shape[:2]

        if manual_quad:
            quad = order_quad_points(denormalize_quad(manual_quad, w, h))
            corners_found = 4
        else:
            detection = self.document_detector.detect(img)
            if detection.quad is None:
                status = 'partial-corners' if detection.reason == 'partial-corners' else 'no-document'
                validation = ValidationResult(
                    status=status, message=VALIDATION_MESSAGES.get(status, ''), ok=False, scores={},
                )
                return build_failure_payload(validation)
            quad = detection.quad
            corners_found = detection.corners_found

        canonical_w, canonical_h = template_size(template)
        warped = warp_to_document(img, quad, canonical_w, canonical_h)
        warped = add_minimal_margin(warped)

        alignment = self.template_alignment.align(warped, template)

        validation = self.quality_validator.validate_full(
            alignment.bgr,
            alignment_confidence=alignment.confidence,
            all_corners_found=alignment.all_corners_found or corners_found == 4,
        )
        if not validation.ok:
            corrected_saved = bool(save_corrected_path) and write_jpeg(save_corrected_path, alignment.bgr)
            return build_failure_payload(validation, extra={'correctedImageSaved': corrected_saved})

        enhanced = enhance(alignment.bgr)
        corrected_saved = bool(save_corrected_path) and write_jpeg(save_corrected_path, enhanced.bgr)

        roll = self.roll_number_detector.read(enhanced.gray, enhanced.binary, template)
        sheet = self.sheet_reader.read(enhanced.gray, enhanced.binary, template)

        return build_success_payload(
            roll=roll,
            sheet=sheet,
            validation=validation,
            alignment_confidence=alignment.confidence,
            all_corners_found=alignment.all_corners_found,
            save_corrected_path=save_corrected_path if corrected_saved else None,
        )
