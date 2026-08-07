"""
Fresh threshold values for the rebuilt OMR pipeline.

These are engineering-judgment starting points, not re-derived calibration
against real scanned sheets — the previous engine's thresholds came from
extensive production tuning this rewrite intentionally does not carry
forward. Expect to revisit these numbers after testing against real
printed sheets.
"""

from __future__ import annotations

# --- Document detection -----------------------------------------------
# A detected quad must cover at least this fraction of the frame to be
# considered "the document" rather than background clutter.
DOC_MIN_AREA_FRACTION = 0.10
# ...and at most this much — a quad covering ~all of the frame is almost
# always the detector giving up and returning the photo's own border.
DOC_MAX_AREA_FRACTION = 0.97

# --- Live detection loop (fast, per-frame) ------------------------------
LIVE_MIN_FILL_FRACTION = 0.45  # "too-far" below this even with 4 corners
LIVE_MIN_BLUR_VARIANCE = 35.0  # Laplacian variance floor for "sharp enough"
LIVE_MIN_BRIGHTNESS = 70.0
LIVE_MAX_BRIGHTNESS = 245.0
LIVE_MAX_GLARE_FRACTION = 0.12  # overexposed-pixel fraction
LIVE_READY_STABILITY_TICKS = 2  # consecutive good ticks required to fire

# --- Full post-capture quality gate -------------------------------------
FULL_MIN_BLUR_VARIANCE = 45.0
FULL_MIN_BRIGHTNESS = 80.0
FULL_MAX_BRIGHTNESS = 245.0
FULL_MAX_GLARE_FRACTION = 0.10
FULL_MIN_CONTRAST = 20.0

# --- Template alignment --------------------------------------------------
# Corner marker search window as a fraction of the marker's own size —
# absorbs small warp/perspective residual error without drifting onto
# printed content nearby.
CORNER_SEARCH_FACTOR = 1.6
CORNER_MIN_CONFIDENCE = 0.55

# --- Bubble detection ------------------------------------------------
BUBBLE_SEARCH_RADIUS_FACTOR = 0.6  # sample radius as a fraction of template bubble radius
BUBBLE_RING_INNER_FACTOR = 0.75
BUBBLE_RING_OUTER_FACTOR = 1.4
MIN_OPTION_CONFIDENCE = 0.35
AMBIGUITY_MARGIN = 0.12
MIN_SCAN_CONFIDENCE = 0.45
MIN_ROLL_CONFIDENCE = 0.50
# Enterprise rule: never silently guess below this — mark the question
# 'uncertain' instead of trusting a low-margin winner-take-all decision.
UNCERTAIN_CONFIDENCE = 0.80

# --- Shared validation status vocabulary --------------------------------
# The single source of truth for status codes returned by both detect_live
# and process — the mobile QualityValidator maps these 1:1 to display text,
# so a status added here must be added there too.
STATUS_NO_DOCUMENT = 'no-document'  # "Paper not detected"
STATUS_TOO_FAR = 'too-far'  # "Move closer"
STATUS_PARTIAL_CORNERS = 'partial-corners'  # "Align the sheet / fit all 4 corners"
STATUS_BLURRY = 'blurry'  # "Hold steady"
STATUS_UNSTABLE = 'unstable'  # "Hold steady"
STATUS_DARK = 'dark'  # "Too dark"
STATUS_GLARE = 'glare'  # "Reduce glare"
STATUS_LOW_QUALITY = 'low-quality'  # generic post-capture reject
STATUS_READY = 'ready'
STATUS_ERROR = 'error'

VALIDATION_MESSAGES: dict[str, str] = {
    STATUS_NO_DOCUMENT: 'Paper not detected',
    STATUS_TOO_FAR: 'Move closer',
    STATUS_PARTIAL_CORNERS: 'Fit all 4 corners in frame',
    STATUS_BLURRY: 'Hold steady',
    STATUS_UNSTABLE: 'Hold steady',
    STATUS_DARK: 'Too dark',
    STATUS_GLARE: 'Reduce glare',
    STATUS_LOW_QUALITY: 'Scan quality is too low. Please scan again.',
    STATUS_READY: 'Ready',
    STATUS_ERROR: 'Could not check photo',
}
