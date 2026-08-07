"""results — assembles the final JSON payload for a successful `process()`
call. Field names match what omrController.js and the mobile app already
consume (see backend/omr/README.md) so the grading/submission/results layer
needed zero changes for this rewrite."""

from __future__ import annotations

import os

import numpy as np

from .quality_validator import ValidationResult
from .roll_number_detector import RollNumberResult
from .sheet_reader import SheetReadResult


def build_success_payload(
    *,
    roll: RollNumberResult,
    sheet: SheetReadResult,
    validation: ValidationResult,
    alignment_confidence: float,
    all_corners_found: bool,
    save_corrected_path: str | None,
) -> dict:
    corrected_ok = bool(save_corrected_path) and os.path.exists(save_corrected_path or '')
    overall_confidence = float(np.mean([roll.confidence, sheet.mean_confidence])) if sheet.answers else roll.confidence

    return {
        'ok': True,
        'aligned': bool(all_corners_found),
        'localizationMethod': 'contour+corner-markers',
        'cornersVerified': bool(all_corners_found),
        'rollNumber': roll.roll_number,
        'rollNumberComplete': bool(roll.complete),
        'rollNumberConfidence': round(roll.confidence, 3),
        'rollNumberAmbiguousPositions': list(roll.ambiguous_positions),
        'program': sheet.program.label,
        'programConfidence': round(sheet.program.confidence, 3),
        'testName': sheet.test_name.label,
        'testNameConfidence': round(sheet.test_name.confidence, 3),
        'answers': sheet.answers,
        'answerDetails': sheet.answer_details,
        'answeredCount': sheet.answered_count,
        'multiMarked': sheet.multi_marked,
        'multiMarkedQuestions': sheet.multi_marked,
        'skipped': sheet.skipped,
        'skippedQuestions': sheet.skipped,
        'uncertain': sheet.uncertain,
        'scanConfidence': round(overall_confidence, 3),
        'questionConfidenceMean': round(sheet.mean_confidence, 3),
        'qualityScore': round(_quality_score(validation), 1),
        'qualityChecks': validation.scores,
        'alignmentConfidence': round(alignment_confidence, 3),
        'correctedImageSaved': corrected_ok,
    }


def build_failure_payload(validation: ValidationResult, *, extra: dict | None = None) -> dict:
    payload = {
        'ok': False,
        'status': validation.status,
        'error': validation.message,
        'message': validation.message,
        'qualityScores': validation.scores,
    }
    if extra:
        payload.update(extra)
    return payload


def _quality_score(validation: ValidationResult) -> float:
    """Rough 0..100 rollup of the full-gate scores, for UI display only —
    the actual accept/reject decision already happened in QualityValidator."""
    scores = validation.scores
    blur = min(100.0, (scores.get('blurVariance', 0) / 120.0) * 100.0)
    brightness = scores.get('brightness', 0)
    brightness_score = 100.0 - abs(brightness - 210.0) * 0.5
    contrast = min(100.0, (scores.get('contrast', 0) / 60.0) * 100.0)
    alignment = scores.get('alignmentConfidence', 0) * 100.0
    parts = [blur, brightness_score, contrast, alignment]
    return float(np.clip(np.mean(parts), 0, 100))
