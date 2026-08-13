"""Assemble enterprise + backward-compatible scan JSON payloads."""

from __future__ import annotations

from .confidence import to_enterprise_answer


def build_success_payload(
    *,
    roll_number: str,
    roll_mean_conf: float,
    program_label,
    program_conf: float,
    testname_label,
    testname_conf: float,
    answers: dict,
    answer_details: dict,
    decisions: dict,
    warnings: list,
    overall_confidence: float,
    quality: float,
    blur_var: float,
    threshold: float,
    aligned: bool,
    method: str,
    save_corrected_path: str | None,
    multi_marked: list,
    skipped: list,
    uncertain: list,
    quality_checks: dict | None = None,
    roll_number_complete: bool = True,
    roll_ambiguous_positions: list | None = None,
    roll_number_digits: list | None = None,
):
    enterprise_answers = [
        to_enterprise_answer(int(q), decisions[int(q)])
        for q in sorted(decisions.keys())
    ]

    corrected_ok = bool(save_corrected_path)
    try:
        import os

        corrected_ok = bool(save_corrected_path) and os.path.exists(save_corrected_path)
    except Exception:
        corrected_ok = False

    return {
        'ok': True,
        'aligned': aligned,
        'localizationMethod': method,
        'cornersVerified': True,
        'blurVariance': round(blur_var, 1),
        'threshold': round(float(threshold), 2),
        'rollNumber': roll_number,
        'rollNumberComplete': bool(roll_number_complete),
        'rollNumberConfidence': round(roll_mean_conf, 3),
        'rollNumberAmbiguousPositions': list(roll_ambiguous_positions or []),
        'rollNumberDigits': list(roll_number_digits or []),
        'program': program_label,
        'programConfidence': round(program_conf, 3),
        'testName': testname_label,
        'testNameConfidence': round(testname_conf, 3),
        # Backward-compatible map used by Node grading / mobile submit
        'answers': answers,
        'answerDetails': answer_details,
        # Enterprise schema
        'answersDetailed': enterprise_answers,
        'warnings': warnings,
        'qualityScore': round(float(quality), 1),
        'qualityChecks': quality_checks or {},
        'scanConfidence': round(overall_confidence, 3),
        'questionConfidenceMean': round(
            float(
                sum(d.get('confidence', 0) for d in decisions.values()) / max(len(decisions), 1)
            ),
            3,
        ),
        'answeredCount': len([1 for a in answers.values() if a]),
        'multiMarked': multi_marked,
        'multiMarkedQuestions': multi_marked,
        'skipped': skipped,
        'skippedQuestions': skipped,
        'uncertain': uncertain,
        'correctedImageSaved': corrected_ok,
    }
