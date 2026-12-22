"""Uniform, bounded handling of ink crossing an answer bubble's printed edge.

Use the registered bubble centre, never a search for the darkest neighbour.
Solid overlapping fills can be answers. Hollow circles outside the printed
ring require review because the student's intended answer is ambiguous.
"""
import cv2
import numpy as np


def boundary_mark_evidence(gray, cx, cy, radius, max_extent=None):
    radius = float(radius)
    extent = min(radius * 1.8, max_extent or radius * 1.8)
    half = int(np.ceil(extent))
    cx, cy = int(round(cx)), int(round(cy))
    if radius < 5 or cx - half < 0 or cy - half < 0 or cx + half >= gray.shape[1] or cy + half >= gray.shape[0]:
        return 'none'
    patch = gray[cy-half:cy+half+1, cx-half:cx+half+1]
    yy, xx = np.mgrid[-half:half+1, -half:half+1]
    distance = xx * xx + yy * yy
    paper = float(np.percentile(patch, 85))
    binary = ((patch < paper - max(22., paper * .15)) & (distance < extent**2)).astype(np.uint8) * 255
    core = distance < (radius * .82)**2
    core_coverage = float(np.mean(binary[core] > 0))
    contours, _ = cv2.findContours(binary, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    for contour in contours:
        area = cv2.contourArea(contour)
        perimeter = cv2.arcLength(contour, True)
        if area < np.pi * radius**2 * .35 or perimeter <= 0:
            continue
        circularity = 4 * np.pi * area / perimeter**2
        x, y, width, height = cv2.boundingRect(contour)
        if min(width, height) / max(width, height) < .55 or circularity < .50:
            continue
        moments = cv2.moments(contour)
        dx = moments['m10'] / moments['m00'] - half
        dy = moments['m01'] / moments['m00'] - half
        if np.hypot(dx, dy) > radius * .8:
            continue
        enclosed = np.zeros_like(binary)
        cv2.drawContours(enclosed, [contour], -1, 255, -1)
        occupied = enclosed > 0
        ink_coverage = float(np.mean(binary[occupied] > 0))
        # No invented answer from a ring, tick, dot or detached scribble.
        if core_coverage >= .36 and ink_coverage >= .68:
            return 'filled'
    # A broad outside arc/ring must not be silently read differently by row.
    outer = (distance >= (radius * 1.22)**2) & (distance < (radius * 1.72)**2)
    sectors = ((np.arctan2(yy, xx) + np.pi) / (2 * np.pi) * 8).astype(int) % 8
    occupied_sectors = sum(float(np.mean(binary[outer & (sectors == n)] > 0)) > .16 for n in range(8))
    if core_coverage < .36 and occupied_sectors >= 6:
        return 'review'
    return 'none'


def _needs_review(bubble, radius, selected, strongest):
    """Reject conflicting evidence without promoting a stray stroke to an answer."""
    shape = bubble.get('shape') or {}
    if not shape:
        return False
    reasons = bubble.get('shapeReasons') or []
    if not selected:
        return (not strongest and 'dot-or-speck-mark' in reasons and shape.get('coreCoverage', 0) > .9
                and shape.get('areaRatio', 0) > .25 and bubble.get('fillRatio', 0) > .7)
    if 'hollow-core-not-filled' in reasons or 'tick-or-slash-mark' in reasons:
        return True
    # A small stroke can win the local ink search beside genuine solid fills.
    # Keep such a mixed row out of automatic grading, even if the stroke is round.
    if (strongest >= 1 and bubble.get('boundaryMark') == 'none'
            and shape.get('areaRatio', 1) < .4 * strongest):
        return True
    return (shape.get('solidity', 1) < .7 or
            (shape.get('coreCoverage', 1) < .6 and shape.get('positionOffsetPx', 0) > .35 * radius))


def reconcile_boundary_marks(gray, centers, radius, decision):
    """Apply identical geometry/ink criteria to every question and every option."""
    if not centers:
        return decision
    distances = [np.hypot(ax-bx, ay-by) for i, (_, ax, ay) in enumerate(centers) for _, bx, by in centers[i+1:]]
    max_extent = min(distances) * .44 if distances else radius * 1.8
    filled, review = [], []
    strongest = max(((decision['bubbles'].get(label, {}).get('shape') or {}).get('areaRatio', 0)
                     for label in decision.get('marked') or []), default=0)
    for label, cx, cy in centers:
        evidence = boundary_mark_evidence(gray, cx, cy, radius, max_extent)
        decision['bubbles'].setdefault(label, {})['boundaryMark'] = evidence
        selected = evidence == 'filled' or label in (decision.get('marked') or [])
        if _needs_review(decision['bubbles'][label], radius, selected, strongest):
            decision['bubbles'][label]['boundaryMark'] = 'review'
            review.append(label)
        elif evidence == 'filled':
            filled.append(label)
        elif evidence == 'review':
            review.append(label)
    if review:
        decision.update(status='uncertain', marked=[], answer=None, confidence=.25, candidate=','.join(review))
    elif filled:
        marks = list(dict.fromkeys(list(decision.get('marked') or []) + filled))
        decision.update(status='answered' if len(marks) == 1 else 'multi', marked=marks,
                        answer=marks[0] if len(marks) == 1 else None)
        if float(decision.get('confidence', 0)) < .7:
            decision['confidence'] = .7
    return decision
