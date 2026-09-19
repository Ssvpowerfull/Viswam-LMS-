import json, time
from pathlib import Path
import cv2
from omr.omr_processor import OmrProcessor

root = Path('E:/Vishwam LMS/tmp/whatsapp-omr-real')
out = root / 'corrected'; out.mkdir(exist_ok=True)
processor = OmrProcessor(); rows = []
for image in sorted(root.glob('*.jpg')):
    if image.name == 'montage.jpg':
        continue
    item = {'file': image.name}
    try:
        shape = cv2.imread(str(image)).shape
        item['dims'] = [shape[1], shape[0]]
        started = time.perf_counter()
        live = processor.detect_live(str(image))
        item.update(liveStatus=live.get('status'), liveCorners=live.get('cornersFound'), recognized=live.get('sheetRecognized'), detectMs=round((time.perf_counter()-started)*1000))
        started = time.perf_counter()
        result = processor.process(str(image), 'backend/scripts/omr/omr_template.json', save_corrected_path=str(out / f'{image.stem}.jpg'))
        item.update(ok=result.get('ok'), scanStatus=result.get('status'), roll=result.get('rollNumber'), rollComplete=result.get('rollNumberComplete'), answered=result.get('answeredCount'), uncertain=len(result.get('uncertain') or []), scanConfidence=result.get('scanConfidence'), processMs=round((time.perf_counter()-started)*1000), error=result.get('error') or result.get('message'))
    except Exception as error:
        item['error'] = repr(error)
    rows.append(item); print(json.dumps(item), flush=True)
(root / 'report.json').write_text(json.dumps(rows, indent=2))
print('SUMMARY', json.dumps({'total': len(rows), 'liveReady': sum(x.get('liveStatus') == 'ready' for x in rows), 'recognized': sum(x.get('recognized') is True for x in rows), 'processedOk': sum(x.get('ok') is True for x in rows), 'avgProcessMs': round(sum(x.get('processMs', 0) for x in rows) / len(rows))}))
