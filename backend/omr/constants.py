"""OMR pipeline constants — enterprise offline scanner."""

# Winner-take-all / ambiguity (0..1 confidence scale)
AMBIGUITY_CONFIDENCE_MARGIN = 0.12
MIN_OPTION_CONFIDENCE = 0.38
MIN_SCAN_CONFIDENCE = 0.45
MIN_ROLL_CONFIDENCE = 0.50

# Enterprise rule: do not guess below this — mark UNCERTAIN
UNCERTAIN_CONFIDENCE = 0.80

# Bubble ink sampling
BUBBLE_INK_VALUE = 140
FALLBACK_ABS_THRESHOLD = 60.0
MIN_REL_MARGIN = 12.0

# Minimum printed-bubble-ring anchors (out of ~440 on the sheet) that must be
# found somewhere on the warped page before a localization is trusted at all.
# Corner-square detection can be fooled by cluttered backgrounds (e.g. a
# keyboard's keys look like small dark registration squares) into reporting a
# confident but geometrically bogus warp; near-zero ring anchors is decisive
# evidence the warped image isn't actually the sheet, regardless of warpLock.
RING_ANCHOR_PLAUSIBILITY_FLOOR = 3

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
