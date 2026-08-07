"""
Viswam Edutech OMR package — rebuilt from scratch (contour-based document
detection, perspective correction, enhancement, template alignment,
roll-number/bubble detection). See README.md for the pipeline overview.

Public API:
  from omr import OmrProcessor
  from omr.template_io import load_template
"""

from .constants import MIN_SCAN_CONFIDENCE, UNCERTAIN_CONFIDENCE, VALIDATION_MESSAGES
from .omr_processor import OmrProcessor
from .template_io import load_template, read_image_any

__all__ = [
    'OmrProcessor',
    'load_template',
    'read_image_any',
    'MIN_SCAN_CONFIDENCE',
    'UNCERTAIN_CONFIDENCE',
    'VALIDATION_MESSAGES',
]
