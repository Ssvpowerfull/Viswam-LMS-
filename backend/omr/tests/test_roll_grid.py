"""Geometry, blank, dot, repeated-zero and ambiguity regressions."""
import sys
from pathlib import Path
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import cv2
import numpy as np
from omr.roll_grid import read_roll_grid, read_labeled_grid
from omr.confidence import finalize_roll_number


def sheet(marks=(), dots=(), shift=(0, 0), missing_row=None):
    image = np.full((520, 620, 3), 240, np.uint8)
    template = {'rollNumber': []}
    for ci in range(10):
        options = []
        for ri in range(10):
            x, y = 65 + ci * 50, 65 + ri * 40
            options.append({'digit': ri, 'x': x / 620, 'y': y / 520})
            center = (x + shift[0], y + shift[1])
            if ri != missing_row:
                cv2.circle(image, center, 10, (100, 100, 100), 2, cv2.LINE_AA)
            if (ci, ri) in marks:
                cv2.circle(image, center, 9, (30, 30, 30), -1, cv2.LINE_AA)
            if (ci, ri) in dots:
                cv2.circle(image, center, 2, (10, 10, 10), -1)
        template['rollNumber'].append({'position': ci, 'options': options})
    return image, template


class RollGridTests(unittest.TestCase):
    def test_blank_never_becomes_zeros(self):
        result = read_roll_grid(*sheet())
        self.assertIsNotNone(result)
        self.assertEqual(result[0], ['_'] * 10)

    def test_tiny_dot_not_a_digit(self):
        result = read_roll_grid(*sheet(dots=[(9, 3)]))
        self.assertIsNotNone(result)
        self.assertEqual(result[0], ['_'] * 10)

    def test_shifted_grid_preserves_repeated_zeros(self):
        result = read_roll_grid(*sheet(marks=[(7, 0), (8, 0), (9, 7)], shift=(10, 11)))
        self.assertIsNotNone(result)
        self.assertEqual(result[0], ['_'] * 7 + ['0', '0', '7'])
        info = finalize_roll_number(*result[:3], .5)
        self.assertEqual(info['rollNumber'], '007')
        self.assertTrue(info['complete'])

    def test_multi_digit_requires_review(self):
        result = read_roll_grid(*sheet(marks=[(9, 2), (9, 8)]))
        self.assertIsNotNone(result)
        self.assertIn(10, result[2])
        self.assertEqual(result[0][9], '_')

    def test_missing_printed_row_does_not_shift_digit_labels(self):
        self.assertIsNone(read_roll_grid(*sheet(missing_row=0)))

    def test_all_leading_zeros_are_data(self):
        result = finalize_roll_number(list('0000000001'), [1.] * 10, [], .5)
        self.assertEqual(result['rollNumber'], '0000000001')
        self.assertTrue(result['complete'])

    def test_weak_leading_zero_is_reviewed_not_deleted(self):
        result = finalize_roll_number(list('01'), [.1, 1.], [], .5)
        self.assertEqual(result['rollNumber'], '01')
        self.assertFalse(result['complete'])

    def test_tilted_program_column_is_read_from_bubbles(self):
        image = np.full((600, 500, 3), 240, np.uint8)
        entries = []
        for index in range(6):
            x, y = 278 + 5 * index, 100 + index * 65
            entries.append({'label': str(index), 'x': 290 / 500, 'y': y / 600})
            cv2.circle(image, (x, y), 14, (100, 100, 100), 2, cv2.LINE_AA)
            if index == 1:
                cv2.circle(image, (x, y), 13, (25, 25, 25), -1, cv2.LINE_AA)
        result = read_labeled_grid(image, entries)
        self.assertIsNotNone(result)
        self.assertEqual(result[0], '1')
        self.assertFalse(result[2])


if __name__ == '__main__':
    unittest.main()
