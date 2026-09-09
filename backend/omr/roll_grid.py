"""Locate the full printed roll lattice without using the student's answers.

All ten rows and columns must be supported by circles before decoding. This
prevents independent ink searches from assigning a mark to an adjacent digit.
"""
from __future__ import annotations
import cv2
import numpy as np
from .bubble_detector import ink_emphasis_gray, _metrics_at


def _clusters(values, tolerance):
    groups = []
    for value in sorted(values):
        if not groups or value - float(np.mean(groups[-1])) > tolerance:
            groups.append([value])
        else:
            groups[-1].append(value)
    return [float(np.median(g)) for g in groups if len(g) >= 4]


def _pick_lattice_axis(centres, values, radii, pitch, nominal, count=10):
    """Choose the `count` consecutive cluster centres that form the printed lattice.

    The handwritten digits in the boxes above the grid are round enough for
    HoughCircles to return them as an extra row whenever the warp leaves the
    block a little low in the search window, and a roll such as 0002607001
    has six of them. Requiring exactly ten clusters then discarded the whole
    read, and the sheet came back with no roll at all (measured on gallery
    photos where the sheet fills only part of the frame). Keep every
    pitch-consistent window of `count` clusters and take the one with the
    most circle support, breaking ties toward the template's own positions:
    a printed ring row carries ~10 circles, a row of handwriting far fewer.
    Only circles the size of the printed rings count as support, so a row of
    large or uneven handwritten loops cannot outvote a printed row.
    """
    if len(centres) < count:
        return None
    values = np.asarray(values, dtype=float)
    radii = np.asarray(radii, dtype=float)
    nominal = np.asarray(nominal, dtype=float)
    ring = float(np.median(radii)) if len(radii) else 0.0
    values = values[np.abs(radii - ring) <= ring * .35] if ring > 0 else values
    best = None
    for start in range(0, len(centres) - count + 1):
        window = np.asarray(centres[start:start + count], dtype=float)
        if not np.all(np.abs(np.diff(window) / pitch - 1) < .18):
            continue
        support = int(np.sum(np.min(np.abs(values[:, None] - window[None, :]), axis=1) <= pitch * .35))
        drift = float(np.mean(np.abs(window - nominal)))
        key = (support, -drift)
        if best is None or key > best[0]:
            best = (key, [float(v) for v in window])
    return best[1] if best else None


def locate_roll_grid(bgr, template, vote_threshold=14):
    gray = ink_emphasis_gray(bgr)
    h, w = gray.shape
    columns = sorted(template['rollNumber'], key=lambda p: p['position'])
    points = np.array([[(o['x'] * w, o['y'] * h) for o in sorted(c['options'], key=lambda o: o['digit'])] for c in columns])
    if points.shape != (10, 10, 2):
        return None
    px = float(np.median(np.diff(points[:, :, 0].mean(axis=1))))
    py = float(np.median(np.diff(points[:, :, 1].mean(axis=0))))
    x0, y0 = np.maximum(0, np.floor(points.min(axis=(0, 1)) - [px * .7, py * .7])).astype(int)
    x1, y1 = np.minimum([w, h], np.ceil(points.max(axis=(0, 1)) + [px * .7, py * .7])).astype(int)
    crop = cv2.GaussianBlur(gray[y0:y1, x0:x1], (3, 3), 0)
    circles = cv2.HoughCircles(crop, cv2.HOUGH_GRADIENT, dp=1, minDist=py * .55,
                               param1=60, param2=vote_threshold, minRadius=max(3, round(py * .16)),
                               maxRadius=max(5, round(py * .40)))
    if circles is None:
        return None
    circles = circles[0]
    circles[:, 0] += x0
    circles[:, 1] += y0
    xs = _pick_lattice_axis(_clusters(circles[:, 0], px * .28), circles[:, 0], circles[:, 2], px, points[:, :, 0].mean(axis=1))
    ys = _pick_lattice_axis(_clusters(circles[:, 1], py * .28), circles[:, 1], circles[:, 2], py, points[:, :, 1].mean(axis=0))
    if xs is None or ys is None:
        return None
    indices, observed = [], []
    for x, y, r in circles:
        ci, ri = int(np.argmin(np.abs(np.array(xs) - x))), int(np.argmin(np.abs(np.array(ys) - y)))
        if abs(xs[ci] - x) <= px * .35 and abs(ys[ri] - y) <= py * .35:
            indices.append((ci, ri))
            observed.append((x, y))
    matrix, inliers = cv2.estimateAffine2D(np.float32(indices), np.float32(observed), ransacReprojThreshold=4)
    if matrix is None or inliers is None:
        return None
    accepted = np.array(indices)[inliers.ravel().astype(bool)]
    if len(accepted) < 60 or any(np.sum(accepted[:, axis] == i) < 4 for axis in (0, 1) for i in range(10)):
        return None
    grid = np.array([[matrix @ np.array([ci, ri, 1.]) for ri in range(10)] for ci in range(10)])
    return grid, float(np.median(circles[:, 2])), int(len(accepted))


def read_roll_grid(bgr, template, expected_length=None, alignment='left'):
    found = locate_roll_grid(bgr, template)
    # JPEG blur can weaken edge votes. Retry geometry detection, never the
    # digit labels or ink threshold, with the same complete-lattice checks.
    for votes in (12, 16, 10):
        if found is not None:
            break
        found = locate_roll_grid(bgr, template, vote_threshold=votes)
    if found is None:
        return None
    grid, radius, anchors = found
    gray = ink_emphasis_gray(bgr)
    digits, confidences, ambiguous = [], [], []
    chosen = list(range(10))
    if expected_length:
        chosen = chosen[-expected_length:] if alignment == 'right' else chosen[:expected_length]
    for position, ci in enumerate(chosen):
        scores = []
        for ri, (x, y) in enumerate(grid[ci]):
            fill, dark, contrast = _metrics_at(gray, round(x), round(y), radius * 1.35)
            # Distributed ink and paper-relative contrast, never absolute
            # darkness alone (a shaded blank page is also dark).
            scores.append((ri, fill * contrast if fill >= .38 and contrast >= .25 else 0.))
        ranked = sorted(scores, key=lambda item: -item[1])
        top, second = ranked[:2]
        if top[1] < .20:
            digits.append('_')
            confidences.append(0.)
        elif second[1] >= max(.20, top[1] * .65):
            digits.append('_')
            confidences.append(0.)
            ambiguous.append(position + 1)
        else:
            digits.append(str(top[0]))
            confidences.append(float(np.clip((top[1] - second[1]) / .5, 0., 1.)))
    return digits, confidences, ambiguous, anchors


def read_labeled_grid(bgr, entries):
    for votes in (12, 10, 14):
        result = _read_labeled_grid(bgr, entries, votes)
        if result is not None:
            return result
    return None


def _read_labeled_grid(bgr, entries, votes):
    """Read a complete, regularly spaced single-column header circle grid.

    Returns None when geometry cannot be established; (None, 0, False) for
    an observed but blank grid; ambiguity is explicit for multiple marks.
    """
    if len(entries) < 3:
        return None
    gray = ink_emphasis_gray(bgr)
    h, w = gray.shape
    ordered = sorted(entries, key=lambda e: e['y'])
    expected = np.array([[e['x'] * w, e['y'] * h] for e in ordered])
    pitch = float(np.median(np.diff(expected[:, 1])))
    x0, y0 = np.maximum(0, np.floor(expected.min(axis=0) - [pitch * .45, pitch * .45])).astype(int)
    x1, y1 = np.minimum([w, h], np.ceil(expected.max(axis=0) + [pitch * .45, pitch * .45])).astype(int)
    crop = cv2.GaussianBlur(gray[y0:y1, x0:x1], (3, 3), 0)
    circles = cv2.HoughCircles(crop, cv2.HOUGH_GRADIENT, 1, pitch * .55,
                              param1=60, param2=votes, minRadius=max(4, round(pitch * .13)),
                              maxRadius=max(6, round(pitch * .35)))
    if circles is None or len(circles[0]) != len(ordered):
        return None
    circles = sorted(circles[0], key=lambda c: c[1])
    measured = np.array([[c[0] + x0, c[1] + y0] for c in circles])
    # A phone warp can leave a slight, coherent tilt. Validate deviation
    # from a straight column rather than demanding identical x coordinates.
    slope, intercept = np.polyfit(measured[:, 1], measured[:, 0], 1)
    residual = np.abs(measured[:, 0] - (slope * measured[:, 1] + intercept))
    if (np.any(np.abs(np.diff(measured[:, 1]) / pitch - 1) > .20)
            or abs(slope) > .25 or float(residual.max()) > pitch * .12):
        return None
    radius = float(np.median([c[2] for c in circles]))
    scores = []
    for e, (x, y) in zip(ordered, measured):
        fill, dark, contrast = _metrics_at(gray, round(x), round(y), radius * 1.35)
        score = fill * contrast if fill >= .38 and contrast >= .25 else 0.
        scores.append((e['label'], score))
    ranked = sorted(scores, key=lambda item: -item[1])
    if ranked[0][1] < .20:
        return None, 0., False
    if ranked[1][1] >= max(.20, ranked[0][1] * .65):
        return None, 0., True
    return ranked[0][0], float(np.clip((ranked[0][1] - ranked[1][1]) / .5, 0., 1.)), False
