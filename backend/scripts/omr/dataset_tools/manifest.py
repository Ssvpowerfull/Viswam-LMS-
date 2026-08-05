"""
Dataset manifest: stable sheet IDs + a seeded dev/val/test split over the
real-photo answer-bubble dataset (backend/scripts/omr/real_samples/raw/).
"""

from __future__ import annotations

import json
import os
import random

_IMAGE_EXTS = ('.jpg', '.jpeg', '.png')


def _atomic_write_json(path: str, data: dict) -> None:
    os.makedirs(os.path.dirname(path) or '.', exist_ok=True)
    tmp_path = f'{path}.tmp'
    with open(tmp_path, 'w', encoding='utf-8') as f:
        json.dump(data, f, indent=2, sort_keys=True)
    os.replace(tmp_path, path)


def build_manifest(
    raw_dir: str,
    out_path: str,
    seed: int = 42,
    dev_frac: float = 0.6,
    val_frac: float = 0.25,
) -> dict:
    """
    Scans raw_dir for images, assigns stable IDs (sheet_001, sheet_002, ...,
    sorted by filename for reproducibility), and a seeded shuffle-based split
    into dev / val / test(final-regression). Remaining fraction after
    dev_frac + val_frac goes to test. Writes and returns the manifest.
    """
    if not (0 < dev_frac < 1 and 0 <= val_frac < 1 and dev_frac + val_frac <= 1):
        raise ValueError(f'invalid split fractions: dev={dev_frac} val={val_frac}')

    filenames = sorted(
        f for f in os.listdir(raw_dir)
        if os.path.splitext(f)[1].lower() in _IMAGE_EXTS
    )
    if not filenames:
        raise FileNotFoundError(f'no images found in {raw_dir}')

    ids = [f'sheet_{i + 1:03d}' for i in range(len(filenames))]
    sheets = {sid: {'file': fname} for sid, fname in zip(ids, filenames)}

    shuffled = list(ids)
    random.Random(seed).shuffle(shuffled)
    n = len(shuffled)
    n_dev = round(n * dev_frac)
    n_val = round(n * val_frac)
    n_dev = min(n_dev, n)
    n_val = min(n_val, n - n_dev)

    dev_ids = sorted(shuffled[:n_dev])
    val_ids = sorted(shuffled[n_dev:n_dev + n_val])
    test_ids = sorted(shuffled[n_dev + n_val:])

    for sid in dev_ids:
        sheets[sid]['split'] = 'dev'
    for sid in val_ids:
        sheets[sid]['split'] = 'val'
    for sid in test_ids:
        sheets[sid]['split'] = 'test'

    manifest = {
        'schemaVersion': 1,
        'rawDir': raw_dir,
        'seed': seed,
        'splitFractions': {'dev': dev_frac, 'val': val_frac, 'test': round(1 - dev_frac - val_frac, 4)},
        'counts': {'total': n, 'dev': len(dev_ids), 'val': len(val_ids), 'test': len(test_ids)},
        'notes': (
            "User referred to the dataset as '45 sheets'; the supplied zip actually "
            f'contained {n} JPEGs. All {n} are used; this discrepancy is intentional '
            'and documented here, not silently dropped or padded.'
        ),
        'sheets': sheets,
    }
    _atomic_write_json(out_path, manifest)
    return manifest


def load_manifest(path: str) -> dict:
    with open(path, 'r', encoding='utf-8') as f:
        return json.load(f)


def sheets_in_split(manifest: dict, split: str) -> list[str]:
    return sorted(
        sid for sid, info in manifest['sheets'].items()
        if info.get('split') == split
    )


def sheet_path(manifest: dict, sheet_id: str) -> str:
    return os.path.join(manifest['rawDir'], manifest['sheets'][sheet_id]['file'])


def main(argv=None):
    import argparse

    here = os.path.dirname(os.path.abspath(__file__))
    default_raw = os.path.join(os.path.dirname(here), 'real_samples', 'raw')
    default_out = os.path.join(os.path.dirname(here), 'real_samples', 'manifest.json')

    parser = argparse.ArgumentParser(description='Build the real-photo dataset manifest')
    parser.add_argument('--raw-dir', default=default_raw)
    parser.add_argument('--out', default=default_out)
    parser.add_argument('--seed', type=int, default=42)
    parser.add_argument('--dev-frac', type=float, default=0.6)
    parser.add_argument('--val-frac', type=float, default=0.25)
    args = parser.parse_args(argv)

    manifest = build_manifest(args.raw_dir, args.out, args.seed, args.dev_frac, args.val_frac)
    print(json.dumps(manifest['counts'], indent=2))
    print(f'Wrote {args.out}')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
