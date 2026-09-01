#!/usr/bin/env python3
"""End-to-end OMR regression checks against the repository's known fixtures."""

from __future__ import annotations

import os
import sys

BACKEND = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
if BACKEND not in sys.path:
    sys.path.insert(0, BACKEND)

from omr.scanner import _align_trusted, scan  # noqa: E402

OMR_DIR = os.path.join(BACKEND, 'scripts', 'omr')
FIXTURES = os.path.join(OMR_DIR, '_test_fixtures')
TEMPLATE = os.path.join(OMR_DIR, 'omr_template.json')

passed: list[str] = []
failed: list[str] = []


def check(name: str, condition: bool, detail='') -> None:
    if condition:
        passed.append(name)
        print(f'PASS: {name}')
    else:
        failed.append(name)
        print(f'FAIL: {name} {detail}')


def fixture(name: str, roll_length: int = 10):
    return scan(
        os.path.join(FIXTURES, name),
        TEMPLATE,
        expected_roll_length=roll_length,
        roll_alignment='left',
    )


def run() -> bool:
    # A repetitive bubble grid can produce many internally consistent ring
    # matches one full option pitch away. It must never be accepted merely
    # because its inlier count is high; that maps most B answers to A, D to C,
    # and so on across an otherwise plausible-looking sheet.
    check(
        'alignment/reject-neighbor-option-alias',
        not _align_trusted({
            'anchors': 220,
            'inliers': 190,
            'fieldAnchors': 190,
            'medianResidual': 1.2,
            'medianOffset': 54.0,
        }),
    )
    check(
        'alignment/accept-small-coherent-correction',
        _align_trusted({
            'anchors': 220,
            'inliers': 190,
            'fieldAnchors': 190,
            'medianResidual': 1.2,
            'medianOffset': 8.0,
        }),
    )

    expected = {'1': ['A'], '2': ['B'], '3': ['C'], '4': ['D'], '5': ['A'], '50': ['B'], '100': ['D']}

    direct = fixture('direct.png')
    check('direct/ok', direct.get('ok') is True, direct.get('error'))
    check('direct/roll', direct.get('rollNumber') == '0102030405', direct.get('rollNumber'))
    check('direct/roll-complete', direct.get('rollNumberComplete') is True)
    check('direct/answered-count', direct.get('answeredCount') == 7, direct.get('answeredCount'))
    check('direct/exact-answers', all(direct.get('answers', {}).get(q) == a for q, a in expected.items()))
    check('direct/all-other-blank', all(v == [] for q, v in direct.get('answers', {}).items() if q not in expected))

    photo = fixture('photo.png')
    check('photo/ok', photo.get('ok') is True, photo.get('error'))
    check('photo/roll', photo.get('rollNumber') == '0102030405', photo.get('rollNumber'))
    check('photo/answered-count', photo.get('answeredCount') == 7, photo.get('answeredCount'))
    check('photo/exact-answers', all(photo.get('answers', {}).get(q) == a for q, a in expected.items()))

    short = fixture('short_roll.png', roll_length=2)
    check('short/ok', short.get('ok') is True, short.get('error'))
    check('short/roll', short.get('rollNumber') == '45', short.get('rollNumber'))
    check('short/complete', short.get('rollNumberComplete') is True)
    check('short/two-columns', len(short.get('rollNumberDigits') or []) == 2)
    check('short/exact-answers', short.get('answers', {}).get('1') == ['A'] and short.get('answers', {}).get('2') == ['B'])
    check('short/answered-count', short.get('answeredCount') == 2, short.get('answeredCount'))

    multi = fixture('multimark.png')
    check('multi/ok', multi.get('ok') is True, multi.get('error'))
    check('multi/exact', sorted(multi.get('answers', {}).get('7') or []) == ['A', 'C'], multi.get('answers', {}).get('7'))
    check('multi/only-question', multi.get('answeredCount') == 1, multi.get('answeredCount'))
    check('multi/flagged', multi.get('multiMarkedQuestions') == [7], multi.get('multiMarkedQuestions'))

    no_program = fixture('no_program.png')
    check('no-program/ok', no_program.get('ok') is True, no_program.get('error'))
    check('no-program/none', no_program.get('program') is None, no_program.get('program'))
    check('no-program/warning', 'program-unmarked' in (no_program.get('warnings') or []))

    print(f'\n{len(passed)} passed, {len(failed)} failed')
    return not failed


if __name__ == '__main__':
    raise SystemExit(0 if run() else 1)
