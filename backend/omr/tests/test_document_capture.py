from pathlib import Path
import cv2
import numpy as np
import pytest
from omr.omr_processor import OmrProcessor
from omr.template_loader import read_image_any
from omr.perspective_correction import warp_to_document

ROOT = Path(__file__).resolve().parents[2]
@pytest.fixture(scope='module')
def processor():
    return OmrProcessor()

@pytest.fixture(scope='module')
def sheet():
    return read_image_any(str(ROOT / 'scripts/omr/omr_template_reference.png'))

def frame(sheet, background=80):
    h, w = sheet.shape[:2]
    canvas = np.full((h + 460, w + 346, 3), background, np.uint8)
    canvas[230:230+h, 173:173+w] = sheet
    return canvas

def detect(processor, tmp_path, image):
    path = tmp_path / 'frame.jpg'
    cv2.imwrite(str(path), image)
    return processor.detect_live(str(path))

def test_complete_omr_is_ready(processor, sheet, tmp_path):
    result = detect(processor, tmp_path, frame(sheet))
    assert result['status'] == 'ready', result
    assert result['sheetRecognized']
    assert len(result['overlay']['documentQuad']) == 4

@pytest.mark.parametrize('condition', ['blank', 'dark', 'blur', 'clipped', 'distant', 'glare'])
def test_unsafe_frames_never_ready(processor, sheet, tmp_path, condition):
    image = frame(sheet)
    if condition == 'blank': image = frame(np.full_like(sheet, 235))
    elif condition == 'dark': image = (image * .16).astype(np.uint8)
    elif condition == 'blur': image = cv2.GaussianBlur(image, (101, 101), 30)
    elif condition == 'clipped': image = image[500:, :]
    elif condition == 'distant':
        image = np.full((2800, 2000, 3), 80, np.uint8)
        image[800:1800, 650:1357] = cv2.resize(sheet, (707, 1000))
    elif condition == 'glare': image = frame(np.full_like(sheet, 255))
    result = detect(processor, tmp_path, image)
    assert result['status'] != 'ready', (condition, result)
    assert not result['sheetRecognized']

def test_perspective_preserves_full_sheet(sheet):
    h, w = sheet.shape[:2]
    canvas = np.full((3000, 2300, 3), 70, np.uint8)
    corners = np.float32([[260, 200], [2050, 340], [1900, 2780], [180, 2650]])
    source = np.float32([[0, 0], [w-1, 0], [w-1, h-1], [0, h-1]])
    transform = cv2.getPerspectiveTransform(source, corners)
    projected = cv2.warpPerspective(sheet, transform, (2300, 3000), borderValue=(70,70,70))
    corrected = warp_to_document(projected, corners, w, h)
    assert corrected.shape == sheet.shape
    # Header and bottom answer rows must survive the warp, not just the center.
    for area in [np.s_[:400, :], np.s_[-400:, :], np.s_[:, :180], np.s_[:, -180:]]:
        assert np.mean(np.abs(corrected[area].astype(float) - sheet[area])) < 12

def test_marked_sheet_end_to_end(processor, sheet, tmp_path):
    marked = sheet.copy()
    h, w = marked.shape[:2]
    template = processor.live_template
    for q in template['questions'][:10]:
        option = q['options'][0]
        cv2.circle(marked, (round(option['x']*w), round(option['y']*h)), 10, (0,0,0), -1)
    for column, digit in zip(template['rollNumber'], [1,2,3,4,5,6,7,8,9,0]):
        option = next(o for o in column['options'] if o['digit'] == digit)
        cv2.circle(marked, (round(option['x']*w), round(option['y']*h)), 10, (0,0,0), -1)
    source, corrected = tmp_path / 'marked.jpg', tmp_path / 'corrected.jpg'
    cv2.imwrite(str(source), marked)
    result = processor.process(str(source), str(ROOT / 'scripts/omr/omr_template.json'), save_corrected_path=str(corrected))
    assert result['ok'], result.get('error')
    assert result['rollNumber'] == '1234567890'
    assert all(result['answers'][str(q)] == ['A'] for q in range(1,11))
    assert all(not result['answers'][str(q)] for q in range(11,101))
    assert read_image_any(str(corrected)).shape == sheet.shape

@pytest.mark.parametrize('corners', [
    [[0,0],[1,1],[1,0],[0,1]],
    [[-1,0],[1,0],[1,1],[0,1]],
    [[0,0],[1,0],[1,float('nan')],[0,1]],
])
def test_manual_corners_cannot_bypass_validation(processor, corners):
    result = processor.process('unused.jpg', str(ROOT / 'scripts/omr/omr_template.json'), manual_quad=corners)
    assert not result['ok']
    assert result['status'] == 'partial-corners'

def test_excessive_tilt_never_ready(processor, sheet, tmp_path):
    h,w = sheet.shape[:2]
    src = np.float32([[0,0],[w-1,0],[w-1,h-1],[0,h-1]])
    dst = np.float32([[850,250],[1150,250],[1900,2600],[100,2600]])
    image = cv2.warpPerspective(sheet, cv2.getPerspectiveTransform(src,dst), (2000,2800), borderValue=(80,80,80))
    assert detect(processor,tmp_path,image)['status'] != 'ready'
