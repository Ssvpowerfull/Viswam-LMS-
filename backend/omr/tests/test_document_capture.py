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
    assert len(result['markSignature']) == 400


@pytest.mark.parametrize(('marks', 'statuses', 'roll', 'answer_marked'), [
    ([(8, 4), (9, 7)], ['confident', 'confident'], '47', True),
    ([(9, 7)], ['unmarked', 'confident'], '7', True),
    ([(8, 4)], ['confident', 'unmarked'], '4', True),
    ([(8, 4), (9, 3), (9, 7)], ['confident', 'ambiguous'], '4', True),
    ([], ['unmarked', 'unmarked'], '', False),
])
def test_configured_roll_review_keeps_readable_answers(
    processor, sheet, tmp_path, marks, statuses, roll, answer_marked,
):
    page = sheet.copy()
    h, w = page.shape[:2]
    template = processor.live_template

    def fill(option):
        center = (round(option['x'] * w), round(option['y'] * h))
        cv2.circle(page, center, 10, (0, 0, 0), -1)

    if answer_marked:
        fill(template['questions'][0]['options'][0])
    for column, digit in marks:
        fill(template['rollNumber'][column]['options'][digit])

    path = tmp_path / 'marked-sheet.png'
    assert cv2.imwrite(str(path), page)
    result = processor.process(
        str(path), str(ROOT / 'scripts/omr/omr_template.json'),
        expected_roll_length=2, roll_alignment='right',
    )

    assert result['ok'], result
    assert result['answers']['1'] == (['A'] if answer_marked else [])
    assert result['answeredCount'] == int(answer_marked)
    assert result['rollNumber'] == roll
    assert [digit['status'] for digit in result['rollNumberDigits']] == statuses
    assert result['rollNumberAmbiguousPositions'] == [
        i for i, status in enumerate(statuses, 1) if status == 'ambiguous'
    ]
    complete = all(status == 'confident' for status in statuses)
    assert result['rollNumberComplete'] is complete
    assert ('roll-number-incomplete-teacher-may-edit' in result['warnings']) is not complete


def test_live_signature_distinguishes_marks_but_not_exposure(processor, sheet, tmp_path):
    pages = []
    h, w = sheet.shape[:2]
    for choice in (0, 1):
        marked = sheet.copy()
        for question in processor.live_template['questions']:
            option = question['options'][choice]
            cv2.circle(marked, (round(option['x'] * w), round(option['y'] * h)), 10, (0, 0, 0), -1)
        pages.append(marked)
    results = [detect(processor, tmp_path, frame(page)) for page in pages]
    results.append(detect(processor, tmp_path, frame((pages[0] * .80).astype(np.uint8))))
    assert all(result['status'] == 'ready' for result in results), results
    def differences(a, b):
        return sum({x, y} == {'0', '2'} for x, y in zip(a, b))
    a, b, dimmed = [result['markSignature'] for result in results]
    assert differences(a, b) >= 24
    assert differences(a, dimmed) < 24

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

def test_glare_over_blank_rows_is_flagged_not_silently_blank(processor, sheet, tmp_path):
    """NEW-OMR-03: a washed-out row must go to teacher review; plain blank rows must not."""
    marked = sheet.copy()
    h, w = marked.shape[:2]
    template = processor.live_template
    for q in template['questions'][:10]:
        option = q['options'][0]
        cv2.circle(marked, (round(option['x']*w), round(option['y']*h)), 10, (0,0,0), -1)
    for column, digit in zip(template['rollNumber'], [1,2,3,4,5,6,7,8,9,0]):
        option = next(o for o in column['options'] if o['digit'] == digit)
        cv2.circle(marked, (round(option['x']*w), round(option['y']*h)), 10, (0,0,0), -1)
    q = template['questions'][59]  # a blank row in the middle of the answer grid
    cx = round(sum(o['x'] for o in q['options']) / len(q['options']) * w)
    cy = round(q['options'][0]['y'] * h)
    marked = (marked.astype(np.float32) * 0.82).astype(np.uint8)  # phone-photo paper (~210), not pure white
    yy, xx = np.mgrid[0:h, 0:w]
    blob = np.exp(-(((xx - cx) / (w * 0.08)) ** 2 + ((yy - cy) / (h * 0.03)) ** 2))
    glared = np.clip(marked.astype(np.float32) + 255 * blob[..., None], 0, 255).astype(np.uint8)
    flags = {}
    for name, image in (('clean', marked), ('glare', glared)):
        path = tmp_path / f'{name}.jpg'
        cv2.imwrite(str(path), image)
        result = processor.process(str(path), str(ROOT / 'scripts/omr/omr_template.json'))
        assert result['ok'], result.get('error')
        flags[name] = [x for x in result.get('warnings', []) if x.endswith('-glare-review')]
    assert flags['clean'] == []
    assert flags['glare'], 'washed-out blank rows were not flagged for review'

@pytest.mark.parametrize('question_count', [80, 100])
def test_every_assessment_answer_row_is_read(processor, sheet, tmp_path, question_count):
    marked = sheet.copy()
    h, w = marked.shape[:2]
    expected = {}
    for question in processor.live_template['questions']:
        number = question['number']
        choice = (number - 1) % 4
        option = question['options'][choice]
        cv2.circle(marked, (round(option['x'] * w), round(option['y'] * h)), 10, (0, 0, 0), -1)
        if number <= question_count:
            expected[str(number)] = ['ABCD'[choice]]
    source = tmp_path / 'all-rows.jpg'
    cv2.imwrite(str(source), marked)
    result = processor.process(str(source), str(ROOT / 'scripts/omr/omr_template.json'),
                               expected_total_questions=question_count)
    assert result['ok'], result.get('error')
    assert result['answers'] == expected
    assert set(result['answerDetails']) == set(expected)
    assert result['answeredCount'] == question_count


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

@pytest.mark.parametrize('name', ['sheet_arjun_42.jpg', 'sheet_yashodha_49.jpg'])
def test_patterned_background_does_not_merge_with_paper(processor, name):
    photo = ROOT / 'scripts/omr/_test_fixtures/user_sheets' / name
    if not photo.exists():
        # Real student sheets are kept out of git; this runs only where they were copied in.
        pytest.skip(f'private fixture {name} not present')
    result = processor.detect_live(str(photo))
    assert result['status'] == 'ready', result
    assert result['sheetRecognized'] and result['allCornersFound']

def test_slight_rotation_keeps_complete_document(processor, sheet, tmp_path):
    image = frame(sheet)
    h, w = image.shape[:2]
    matrix = cv2.getRotationMatrix2D((w/2, h/2), 4, 1)
    rotated = cv2.warpAffine(image, matrix, (w,h), borderValue=(80,80,80))
    result = detect(processor, tmp_path, rotated)
    assert result['status'] == 'ready', result

def test_dark_obstruction_cannot_be_hidden_by_bright_page(processor, sheet, tmp_path):
    blocked = sheet.copy()
    h, w = blocked.shape[:2]
    cv2.rectangle(blocked, (int(w*.3), int(h*.4)), (int(w*.7), int(h*.65)), (15,15,15), -1)
    assert detect(processor, tmp_path, frame(blocked))['status'] != 'ready'
