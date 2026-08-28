"""Image enhancement for robust bubble reading under lighting/shadow/glare."""

from __future__ import annotations

import cv2
import numpy as np


def to_gray(bgr: np.ndarray) -> np.ndarray:
    if bgr.ndim == 2:
        return bgr
    return cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)


def auto_white_balance(bgr: np.ndarray) -> np.ndarray:
    """Gray-world white balance — helps phone flash / yellow classroom lights."""
    if bgr.ndim != 3:
        return bgr
    result = bgr.astype(np.float32)
    avg = result.mean(axis=(0, 1))
    avg = np.maximum(avg, 1.0)
    gray_mean = float(avg.mean())
    scale = gray_mean / avg
    result *= scale
    return np.clip(result, 0, 255).astype(np.uint8)


def clahe_enhance(gray: np.ndarray, clip_limit: float = 2.0, tile: int = 8) -> np.ndarray:
    clahe = cv2.createCLAHE(clipLimit=clip_limit, tileGridSize=(tile, tile))
    return clahe.apply(gray)


def local_contrast_enhance(gray: np.ndarray, amount: float = 0.35) -> np.ndarray:
    """Unsharp-style local contrast without oversharpening bubble rings."""
    blur = cv2.GaussianBlur(gray, (0, 0), 2.0)
    sharpened = cv2.addWeighted(gray, 1.0 + amount, blur, -amount, 0)
    return np.clip(sharpened, 0, 255).astype(np.uint8)


def remove_shadows(gray: np.ndarray, kernel_size: int = 35) -> np.ndarray:
    """Illumination correction: divide by large-kernel background."""
    k = kernel_size if kernel_size % 2 == 1 else kernel_size + 1
    # Morphological opening approximates paper illumination better than blur alone
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))
    bg = cv2.morphologyEx(gray, cv2.MORPH_DILATE, kernel)
    bg = cv2.GaussianBlur(bg, (0, 0), k / 6.0)
    bg = np.maximum(bg, 1)
    norm = (gray.astype(np.float32) / bg.astype(np.float32)) * 200.0
    return np.clip(norm, 0, 255).astype(np.uint8)


def detect_glare_mask(gray: np.ndarray) -> tuple[np.ndarray, float]:
    """Binary glare mask + fraction of overexposed pixels."""
    _, hot = cv2.threshold(gray, 245, 255, cv2.THRESH_BINARY)
    frac = float(np.mean(hot > 0))
    return hot, frac


def suppress_glare(gray: np.ndarray, mask: np.ndarray) -> np.ndarray:
    """Inpaint tiny specular spots so they don't dominate darkness scores."""
    if mask is None or not np.any(mask):
        return gray
    # Only inpaint small glare blobs (flash specular), not the whole page
    n_labels, labels, stats, _ = cv2.connectedComponentsWithStats(mask, connectivity=8)
    clean_mask = np.zeros_like(mask)
    h, w = gray.shape[:2]
    area_limit = (h * w) * 0.01
    for i in range(1, n_labels):
        area = stats[i, cv2.CC_STAT_AREA]
        if 8 <= area <= area_limit:
            clean_mask[labels == i] = 255
    if not np.any(clean_mask):
        return gray
    return cv2.inpaint(gray, clean_mask, 3, cv2.INPAINT_TELEA)


def denoise(gray: np.ndarray) -> np.ndarray:
    return cv2.fastNlMeansDenoising(gray, None, h=6, templateWindowSize=7, searchWindowSize=15)


def morphological_clean(binary: np.ndarray) -> np.ndarray:
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    opened = cv2.morphologyEx(binary, cv2.MORPH_OPEN, kernel, iterations=1)
    closed = cv2.morphologyEx(opened, cv2.MORPH_CLOSE, kernel, iterations=1)
    return closed


def adaptive_threshold_variants(gray: np.ndarray) -> list[tuple[str, np.ndarray]]:
    blurred = cv2.GaussianBlur(gray, (5, 5), 0)
    variants = []
    _, otsu = cv2.threshold(blurred, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
    variants.append(('otsu', otsu))
    for block, c in ((25, 5), (31, 7), (51, 9), (71, 11)):
        adapt = cv2.adaptiveThreshold(
            blurred, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, block, c
        )
        variants.append((f'adapt_{block}_{c}', adapt))
    return variants


def score_threshold(binary: np.ndarray, expected_ink_frac: tuple[float, float] = (0.02, 0.35)) -> float:
    ink = float(np.mean(binary > 0))
    lo, hi = expected_ink_frac
    if ink < lo or ink > hi:
        return -abs(ink - 0.12) * 10.0
    n_labels, _ = cv2.connectedComponents(binary)
    comp_score = 1.0 - abs(n_labels - 400) / 2000.0
    return float(ink * 2.0 + max(0.0, comp_score))


def best_threshold(gray: np.ndarray) -> tuple[str, np.ndarray]:
    best_name, best_bin, best_score = 'otsu', None, -1e9
    for name, binary in adaptive_threshold_variants(gray):
        cleaned = morphological_clean(binary)
        sc = score_threshold(cleaned)
        if sc > best_score:
            best_name, best_bin, best_score = name, cleaned, sc
    assert best_bin is not None
    return best_name, best_bin


def upscale_for_omr(bgr: np.ndarray, *, target_long_edge: int = 2800) -> tuple[np.ndarray, float]:
    """Upscale small phone stills so corner/bubble detectors have enough pixels.

    In-app Expo captures are often ~1200–1600px on the long edge. Without
    upscaling, ring-anchor matching and bubble sampling fail even when the
    sheet is clearly visible. Returns (image, scale_applied).
    """
    if bgr is None or bgr.size == 0:
        return bgr, 1.0
    h, w = int(bgr.shape[0]), int(bgr.shape[1])
    long_edge = max(h, w)
    if long_edge <= 0 or long_edge >= target_long_edge:
        return bgr, 1.0
    scale = float(target_long_edge) / float(long_edge)
    # Cap extreme blow-ups of tiny thumbnails (chat screenshots).
    scale = min(scale, 2.75)
    if scale <= 1.05:
        return bgr, 1.0
    out = cv2.resize(bgr, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
    return out, scale


def clarity_boost_bgr(bgr: np.ndarray, *, strong: bool = False) -> np.ndarray:
    """Extra clarity pass for phone captures before bubble reading.

    - Mild denoise (sensor noise)
    - Local contrast / unsharp so filled bubbles stand out from rings
    Does not invent marks — keeps absolute darkness usable for scoring.

    `strong=True` for low-res in-app stills (~1200–2000px) where soft focus
    otherwise collapses bubble contrast.
    """
    if bgr is None or bgr.size == 0:
        return bgr
    amount = 0.40 if strong else 0.28
    out = auto_white_balance(bgr) if bgr.ndim == 3 else bgr
    if out.ndim == 3:
        # Denoise in luminance only so chroma noise doesn't smear ink edges.
        lab = cv2.cvtColor(out, cv2.COLOR_BGR2LAB)
        l, a, b = cv2.split(lab)
        h, w = l.shape[:2]
        # Full-resolution non-local-means costs several seconds per phone
        # photo. A small Gaussian removes sensor speckle sufficiently here;
        # actual fill validity is still decided later from bubble geometry.
        l = cv2.GaussianBlur(l, (3, 3), 0)
        l = local_contrast_enhance(l, amount=amount)
        out = cv2.cvtColor(cv2.merge([l, a, b]), cv2.COLOR_LAB2BGR)
    else:
        out = local_contrast_enhance(cv2.GaussianBlur(out, (3, 3), 0), amount=amount)
    return out


def enhance_for_bubbles(
    bgr_or_gray: np.ndarray,
    compute_binary: bool = False,
    compute_diagnostics: bool = True,
) -> dict:
    """
    Full enhancement stack.
    Returns:
      gray — near-raw (deglare only) for bubble sampling — CLAHE invents false fills
      enhancedGray — stronger pipeline for quality / diagnostics
      binary — best adaptive threshold (None unless compute_binary; it costs
      seconds and the scanner never reads it)
    """
    if bgr_or_gray.ndim == 3:
        balanced = auto_white_balance(bgr_or_gray)
        raw_gray = to_gray(balanced)
        bgr = balanced
    else:
        raw_gray = bgr_or_gray
        bgr = None

    glare_mask, glare_frac = detect_glare_mask(raw_gray)
    # Connected-component glare inpainting walks and rewrites the full page
    # and costs ~3 seconds on a canonical scan. Production recognition already
    # uses local bubble contrast, so reserve inpainting for diagnostic mode.
    deglared = suppress_glare(raw_gray, glare_mask) if compute_diagnostics else raw_gray

    # Bubble path: preserve absolute darkness. Printed rings must stay below
    # ink thresholds; CLAHE / heavy local-contrast inflate empty bubbles.
    mild = cv2.GaussianBlur(deglared, (3, 3), 0)

    # Stronger path is only needed by offline diagnostics. Production bubble
    # recognition reads the near-raw `gray` plane, so do not spend seconds on
    # full-page shadow removal/CLAHE for every camera capture.
    if compute_diagnostics:
        shadowed = remove_shadows(deglared, kernel_size=31)
        strong = clahe_enhance(shadowed, clip_limit=2.4, tile=8)
        strong = local_contrast_enhance(strong, amount=0.3)
        h, w = strong.shape[:2]
        if h * w > 1654 * 2339 * 1.2:
            strong = denoise(strong)
        else:
            strong = cv2.GaussianBlur(strong, (3, 3), 0)
    else:
        strong = mild

    if compute_binary:
        thr_name, binary = best_threshold(strong)
    else:
        thr_name, binary = None, None

    return {
        'gray': mild,
        'enhancedGray': strong,
        'binary': binary,
        'thresholdName': thr_name,
        'rawGray': raw_gray,
        'glareFraction': round(glare_frac, 4),
        'bgr': bgr,
    }


def enhance_pipeline(bgr: np.ndarray) -> dict:
    """Alias used by docs / callers expecting a named pipeline."""
    return enhance_for_bubbles(bgr)
