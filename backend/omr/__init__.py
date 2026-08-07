"""
Viswam Edutech enterprise OMR package (offline OpenCV).

Public API:
  from omr.scanner import scan, quick_check
  from omr.template_loader import load_template
"""

from .constants import (
    MIN_SCAN_CONFIDENCE,
    ROLL_NUMBER_REJECT_ERROR,
    WARP_VERIFICATION_ERROR,
    UNCERTAIN_CONFIDENCE,
)
from .confidence import pick_winner, pick_single
from .scanner import scan, quick_check
from .template_loader import load_template, read_image_any

__all__ = [
    'scan',
    'quick_check',
    'load_template',
    'read_image_any',
    'pick_winner',
    'pick_single',
    'MIN_SCAN_CONFIDENCE',
    'ROLL_NUMBER_REJECT_ERROR',
    'WARP_VERIFICATION_ERROR',
    'UNCERTAIN_CONFIDENCE',
]
