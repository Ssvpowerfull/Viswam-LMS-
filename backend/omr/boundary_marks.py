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


def reconcile_boundary_marks(gray, centers, radius, decision):
    """Apply identical geometry/ink criteria to every question and every option."""
    if not centers:
        return decision
    distances = [np.hypot(ax-bx, ay-by) for i, (_, ax, ay) in enumerate(centers) for _, bx, by in centers[i+1:]]
    max_extent = min(distances) * .44 if distances else radius * 1.8
    filled, review = [], []
    already = set(decision.get('marked') or [])
    for label, cx, cy in centers:
        evidence = boundary_mark_evidence(gray, cx, cy, radius, max_extent)
        bubble = decision['bubbles'].setdefault(label, {})
        bubble['boundaryMark'] = evidence
        if evidence == 'filled':
            # Ink here, but neither the fill reading nor the shape check accepted it
            # (tick, cross, hollow ring, or a grid that landed off the bubbles):
            # the teacher decides instead of this pass turning it into an answer.
            if label not in already and bubble.get('finalState', 'filled') != 'filled':
                bubble['boundaryReview'] = 'ink-not-a-valid-fill'
                review.append(label)
            else:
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


def changed_answer_candidate(decision, solid_core=0.85, hollow_core=0.5):
    """For a multi-mark row of exactly one solid fill plus hollow rings, return the solid
    label (likely the child's final answer); otherwise None."""
    if decision.get('status') != 'multi':
        return None
    cores = {}
    for label in decision.get('marked') or []:
        core = ((decision.get('bubbles') or {}).get(label) or {}).get('shape', {}).get('coreCoverage')
        if core is None:
            return None
        cores[label] = float(core)
    solid = [label for label, core in cores.items() if core >= solid_core]
    hollow = [label for label, core in cores.items() if core < hollow_core]
    if len(solid) == 1 and hollow and len(solid) + len(hollow) == len(cores):
        return solid[0]
    return None
