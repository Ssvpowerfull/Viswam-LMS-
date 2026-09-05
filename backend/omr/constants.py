"""OMR pipeline constants — enterprise offline scanner."""

# Winner-take-all / ambiguity (0..1 confidence scale)
AMBIGUITY_CONFIDENCE_MARGIN = 0.12
# Loosened from 0.38 — was flagging clearly-filled bubbles on good-quality
# scans as blank/uncertain. Needs re-validation against real scan data.
MIN_OPTION_CONFIDENCE = 0.32
MIN_SCAN_CONFIDENCE = 0.45
MIN_ROLL_CONFIDENCE = 0.50

# Enterprise rule: do not guess below this — mark UNCERTAIN
UNCERTAIN_CONFIDENCE = 0.80

# Bubble ink sampling
BUBBLE_INK_VALUE = 140
FALLBACK_ABS_THRESHOLD = 60.0
MIN_REL_MARGIN = 12.0

# Minimum fraction of the WHOLE bubble interior that must be inked for a mark
# to count as an answer (see bubble_detector.bubble_area_coverage). The
# intensity pass samples only the inner 55% of the radius, so a centre dot or
# a small unintended pen touch could pass every intensity gate. A genuinely
# filled bubble measures ~0.7-1.0 here; dots / ticks / specks stay below ~0.35.
MIN_ANSWER_AREA_COVERAGE = 0.42
# Softer floor for low-resolution phone captures where JPEG blur thins the
# edge of a real fill.
MIN_ANSWER_AREA_COVERAGE_LOW_RES = 0.38

# Minimum printed-bubble-ring anchors (out of ~440 on the sheet) that must be
# found somewhere on the warped page before a localization is trusted at all.
# Corner-square detection can be fooled by cluttered backgrounds (e.g. a
# keyboard's keys look like small dark registration squares) into reporting a
# confident but geometrically bogus warp; near-zero ring anchors is decisive
# evidence the warped image isn't actually the sheet, regardless of warpLock.
# Floor of 2 (was 3) — distant phone stills often only lock a couple rings
# after upscale; scanner soft-continues when warpLock is still healthy.
RING_ANCHOR_PLAUSIBILITY_FLOOR = 2

# Document detection
DOC_MIN_AREA_FRAC = 0.08
DOC_MAX_ASPECT_DIFF = 0.45
CORNER_SEARCH_RADIUS_FACTOR = 0.6
CORNER_ORDER = ['tl', 'tr', 'br', 'bl']

# Quick-check quality gates
QUICK_MIN_BLUR_VAR = 25.0
QUICK_DARK_MEAN = 50.0
QUICK_GLARE_FRACTION = 0.90
QUICK_BRIGHT_MEAN = 248.0

# ArUco (optional on printed sheets — IDs for TL,TR,BR,BL)
ARUCO_DICT_NAME = 'DICT_4X4_50'
ARUCO_CORNER_IDS = {'tl': 0, 'tr': 1, 'br': 2, 'bl': 3}

LOW_SCAN_CONFIDENCE_ERROR = (
    'Scan confidence too low. Retake with better lighting, focus, and the sheet fully in frame.'
)
LOW_RES_INPUT_ERROR = (
    'Photo is hard to read (low resolution). Retake closer with good light, '
    'or upload a clearer full-size photo of the sheet.'
)
ROLL_NUMBER_REJECT_ERROR = (
    'Roll number not clear. Retake with all roll-number bubbles clearly and uniquely filled.'
)
WARP_VERIFICATION_ERROR = (
    'Could not lock onto the sheet corners. Flatten the paper, keep all 4 black '
    'corner squares clearly in frame, and retake (or upload a clearer photo).'
)
SHEET_INCOMPLETE_ERROR = (
    'Sheet incomplete — not all corners are visible. Move the full sheet inside the frame.'
)
FOLDED_SHEET_ERROR = (
    'Sheet appears folded or creased. Flatten the sheet on a flat surface and retake.'
)
MOTION_BLUR_ERROR = (
    'Motion blur detected. Hold the phone steady and wait for focus before capturing.'
)

# --- Live detect / new CLI overlay (DocumentDetector + QualityValidator) ---
# Aliases kept so detect-live keeps working while process uses the tuned scan().
DOC_MIN_AREA_FRACTION = 0.10
DOC_MAX_AREA_FRACTION = 0.97
LIVE_MIN_FILL_FRACTION = 0.35
LIVE_MIN_BLUR_VARIANCE = 28.0
LIVE_MIN_BRIGHTNESS = 60.0
LIVE_MAX_BRIGHTNESS = 248.0
# White paper naturally contains large saturated regions. Reject global
# washout here; template evidence rejects local loss of printed content.
LIVE_MAX_GLARE_FRACTION = 0.90
LIVE_READY_STABILITY_TICKS = 2
FULL_MIN_BLUR_VARIANCE = 30.0
FULL_MIN_BRIGHTNESS = 60.0
FULL_MAX_BRIGHTNESS = 248.0
FULL_MAX_GLARE_FRACTION = 0.90
FULL_MIN_CONTRAST = 18.0
CORNER_SEARCH_FACTOR = 1.6
CORNER_MIN_CONFIDENCE = 0.55
BUBBLE_SEARCH_RADIUS_FACTOR = 0.6
BUBBLE_RING_INNER_FACTOR = 0.75
BUBBLE_RING_OUTER_FACTOR = 1.4
AMBIGUITY_MARGIN = AMBIGUITY_CONFIDENCE_MARGIN
STATUS_NO_DOCUMENT = 'no-document'
STATUS_TOO_FAR = 'too-far'
STATUS_PARTIAL_CORNERS = 'partial-corners'
STATUS_BLURRY = 'blurry'
STATUS_UNSTABLE = 'unstable'
STATUS_DARK = 'dark'
STATUS_GLARE = 'glare'
STATUS_LOW_QUALITY = 'low-quality'
STATUS_READY = 'ready'
STATUS_ERROR = 'error'
VALIDATION_MESSAGES = {
    STATUS_NO_DOCUMENT: 'Searching for document…',
    STATUS_TOO_FAR: 'Move closer',
    STATUS_PARTIAL_CORNERS: 'Show all four edges. Keep the phone parallel to the sheet.',
    STATUS_BLURRY: 'Image is blurry. Hold steady and let the camera focus.',
    STATUS_UNSTABLE: 'Hold steady',
    STATUS_DARK: 'Too dark. Move to even, brighter lighting.',
    STATUS_GLARE: 'Reduce glare',
    STATUS_LOW_QUALITY: 'Scan quality is too low. Please scan again.',
    STATUS_READY: 'Ready',
    STATUS_ERROR: 'Could not check photo',
}
