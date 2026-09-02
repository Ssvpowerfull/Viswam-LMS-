#!/usr/bin/env python3
"""
Debug driver for a single OMR sheet — NOT part of the request-serving path.

Runs the exact same omr.scanner.scan() pipeline the app uses, but wires
debug_hook / header_debug_hook to dump every intermediate artifact needed to
diagnose alignment/coordinate problems:

  01_original.jpg              - raw capture, as read off disk
  02_corrected_raw.jpg         - perspective-corrected warp (pre-enhance)
  03_corrected_enhanced.jpg    - same, after clarity boost (what bubbles are
                                  actually sampled from)
  04_answer_grid_overlay.jpg   - every expected A/B/C/D bubble center drawn,
                                  colored green/red/yellow by decision
                                  (via omr.debug_render.render_debug_sheet)
  05_header_overlay.jpg        - every roll/program/testName sample point
                                  drawn on the header plane, green if it
                                  cleared header_threshold else red
  05a_roll_region.jpg          - tight crop of just the roll-number block
  result.json                  - full scan() result payload

Plus stderr logs: [omr-template], [omr-original], [omr-corrected],
[omr-grid] (per answer-column geometry), [omr-header]/[omr-roll]/
[omr-program]/[omr-testname] (sample scores), [omr-result].

Usage:
  python debug_scan.py <image_path> [--template PATH] [--out DIR]
"""

from __future__ import annotations

import argparse
import json
import os
import sys

_HERE = os.path.dirname(os.path.abspath(__file__))
_BACKEND = os.path.dirname(os.path.dirname(_HERE))
if _BACKEND not in sys.path:
    sys.path.insert(0, _BACKEND)

import cv2  # noqa: E402
import numpy as np  # noqa: E402

from omr.scanner import scan  # noqa: E402
from omr.debug_render import render_debug_sheet  # noqa: E402
from omr.grid_offset import ANSWER_COLUMNS  # noqa: E402
from omr.template_loader import load_template, read_image_any, template_size  # noqa: E402

DEFAULT_TEMPLATE = os.path.join(_HERE, 'omr_template.json')


def _to_bgr(gray_or_bgr: np.ndarray) -> np.ndarray:
    if gray_or_bgr.ndim == 2:
        return cv2.cvtColor(gray_or_bgr, cv2.COLOR_GRAY2BGR)
    return gray_or_bgr.copy()


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description='Dump OMR debug artifacts for one sheet')
    parser.add_argument('image_path')
    parser.add_argument('--template', default=DEFAULT_TEMPLATE)
    parser.add_argument('--out', default=None, help='Output dir (default: uploads/omr/debug-report/<stem>)')
    parser.add_argument('--roll-length', type=int, default=None)
    parser.add_argument('--roll-alignment', choices=['left', 'right'], default='left')
    args = parser.parse_args(argv)

    out_dir = args.out or os.path.join(
        _BACKEND, 'uploads', 'omr', 'debug-report',
        os.path.splitext(os.path.basename(args.image_path))[0],
    )
    out_dir = os.path.abspath(out_dir)
    os.makedirs(out_dir, exist_ok=True)

    template = load_template(args.template)
    tw, th = template_size(template)
    print(f'[omr-template] templateWidth={tw} templateHeight={th} aspectRatio={tw / th:.4f}', file=sys.stderr)

    img = read_image_any(args.image_path)
    if img is not None:
        ih, iw = img.shape[:2]
        print(f'[omr-original] width={iw} height={ih} aspectRatio={iw / ih:.4f}', file=sys.stderr)
        cv2.imwrite(os.path.join(out_dir, '01_original.jpg'), img)
    else:
        print(f'[omr-original] FAILED to read {args.image_path}', file=sys.stderr)

    def debug_hook(payload: dict) -> None:
        warped = payload['warped']
        cv2.imwrite(os.path.join(out_dir, '03_corrected_enhanced.jpg'), warped)
        wh, ww = warped.shape[:2]
        print(f'[omr-corrected] width={ww} height={wh} aspectRatio={ww / wh:.4f}', file=sys.stderr)

        render_debug_sheet(
            warped,
            payload['question_centers'],
            payload['question_metrics'],
            payload['decisions'],
            payload['radius_px'],
            os.path.join(out_dir, '04_answer_grid_overlay.jpg'),
        )

        centers = payload['question_centers']
        for (a, b) in ANSWER_COLUMNS:
            rows = [(q, centers[q]) for q in range(a, b + 1) if q in centers and centers[q]]
            if not rows:
                continue
            first_q, first_opts = rows[0]
            last_q, last_opts = rows[-1]
            first_y = first_opts[0][2]
            last_y = last_opts[0][2]
            row_spacing = (last_y - first_y) / max(1, (len(rows) - 1))
            xs_by_label = {}
            for label, cx, _cy in first_opts:
                xs_by_label[label] = cx
            ax = xs_by_label.get('A', '-')
            bx = xs_by_label.get('B', '-')
            cxv = xs_by_label.get('C', '-')
            dxv = xs_by_label.get('D', '-')
            print(
                f'[omr-grid] group={a}-{b} questions={first_q}-{last_q} '
                f'firstRowY={first_y} lastRowY={last_y} rowSpacing={row_spacing:.1f} '
                f'A_x={ax} B_x={bx} C_x={cxv} D_x={dxv}',
                file=sys.stderr,
            )

        # Full per-question CSV — every option's darkness score, threshold,
        # and final status, for offline near-miss analysis (not capped).
        decisions = payload['decisions']
        metrics = payload['question_metrics']
        thr = payload.get('threshold')
        with open(os.path.join(out_dir, 'question_scores.csv'), 'w', encoding='utf-8') as f:
            f.write('question,status,marked,A,B,C,D,topScore,threshold,margin\n')
            for qnum in sorted(decisions.keys()):
                d = decisions[qnum]
                opts = {label: dark for label, fr, dark, lc in metrics[qnum]}
                top = max(opts.values()) if opts else 0.0
                margin = (top - thr) if thr is not None else 0.0
                f.write(
                    f"{qnum},{d.get('status')},{'|'.join(d.get('marked') or [])},"
                    f"{opts.get('A', 0):.1f},{opts.get('B', 0):.1f},{opts.get('C', 0):.1f},"
                    f"{opts.get('D', 0):.1f},{top:.1f},{thr:.1f},{margin:.1f}\n"
                )

        # Sample-window inspection for the first 10 questions that have a
        # confident decision either way (answered or clearly blank) plus
        # every uncertain one, capped at 10 total, per STEP 5 of the request.
        logged = 0
        for qnum in sorted(decisions.keys()):
            if logged >= 12:
                break
            d = decisions[qnum]
            opts = {label: (fr, dark, lc) for label, fr, dark, lc in metrics[qnum]}
            scores = ' '.join(f'{label}={dark:.1f}' for label, (fr, dark, lc) in opts.items())
            print(
                f"[omr-bubble] Q{qnum} status={d.get('status')} marked={d.get('marked')} "
                f"confidence={d.get('confidence', 0):.2f} scores: {scores}",
                file=sys.stderr,
            )
            logged += 1

    def header_debug_hook(payload: dict) -> None:
        canvas = _to_bgr(payload['header_gray'])
        thr = payload['header_threshold']

        def draw(cx, cy, label, score):
            color = (0, 200, 0) if score >= thr else (0, 0, 220)
            cv2.circle(canvas, (cx, cy), 8, color, 2, cv2.LINE_AA)
            cv2.putText(canvas, str(label), (cx + 10, cy + 4), cv2.FONT_HERSHEY_SIMPLEX, 0.38, color, 1, cv2.LINE_AA)

        roll_xs, roll_ys = [], []
        for col_idx, pix in enumerate(payload['roll_pixel_positions']):
            scores = dict(payload['roll_positions'][col_idx])
            for digit, cx, cy in pix:
                draw(cx, cy, digit, scores.get(digit, 0.0))
                roll_xs.append(cx)
                roll_ys.append(cy)

        for label, cx, cy in payload['program_pixel_positions']:
            score = dict(payload['program_opts']).get(label, 0.0)
            draw(cx, cy, label, score)

        for label, cx, cy in payload['testname_pixel_positions']:
            score = dict(payload['testname_opts']).get(label, 0.0)
            draw(cx, cy, label, score)

        cv2.imwrite(os.path.join(out_dir, '05_header_overlay.jpg'), canvas)

        if roll_xs and roll_ys:
            pad = 35
            x0, x1 = max(0, min(roll_xs) - pad), min(canvas.shape[1], max(roll_xs) + pad)
            y0, y1 = max(0, min(roll_ys) - pad), min(canvas.shape[0], max(roll_ys) + pad)
            crop = canvas[y0:y1, x0:x1]
            if crop.size:
                cv2.imwrite(os.path.join(out_dir, '05a_roll_region.jpg'), crop)

        print(
            f"[omr-header] threshold={thr:.1f} answerThreshold={payload['answer_threshold']:.1f} "
            f"alignTrusted={payload['align_trusted']} warpLock={payload['warp_lock']:.3f} "
            f"zoneAligned={payload['zone_aligned']}",
            file=sys.stderr,
        )
        for col_idx, opts in enumerate(payload['roll_positions']):
            ranked = sorted(opts, key=lambda t: -t[1])
            top3 = ', '.join(f'{d}={s:.1f}' for d, s in ranked[:3])
            print(f'[omr-roll] col={col_idx} top3={top3} clearsThreshold={ranked[0][1] >= thr}', file=sys.stderr)
        print(
            '[omr-program] ' + ', '.join(f'{l}={s:.1f}' for l, s in sorted(payload['program_opts'], key=lambda t: -t[1])),
            file=sys.stderr,
        )
        print(
            '[omr-testname] ' + ', '.join(f'{l}={s:.1f}' for l, s in sorted(payload['testname_opts'], key=lambda t: -t[1])),
            file=sys.stderr,
        )

    result = scan(
        args.image_path,
        args.template,
        save_corrected_path=os.path.join(out_dir, '02_corrected_raw.jpg'),
        expected_roll_length=args.roll_length,
        roll_alignment=args.roll_alignment,
        debug_hook=debug_hook,
        header_debug_hook=header_debug_hook,
    )

    with open(os.path.join(out_dir, 'result.json'), 'w', encoding='utf-8') as f:
        json.dump(result, f, indent=2, default=str)

    print(
        f"[omr-result] ok={result.get('ok')} status={result.get('status', '-')} "
        f"error={result.get('error', '-')} rollNumber={result.get('rollNumber')} "
        f"rollComplete={result.get('rollNumberComplete')} program={result.get('program')} "
        f"testName={result.get('testName')} answeredCount={result.get('answeredCount')} "
        f"uncertainCount={len(result.get('uncertain') or [])} scanConfidence={result.get('scanConfidence')} "
        f"warpLock={result.get('warpLock')} localizationMethod={result.get('localizationMethod')}",
        file=sys.stderr,
    )
    print(f'[omr-debug] artifacts written to {out_dir}', file=sys.stderr)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
