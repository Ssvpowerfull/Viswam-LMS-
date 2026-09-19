import json, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
import cv2
from omr.omr_processor import OmrProcessor

root = Path('E:/Vishwam LMS/tmp/whatsapp-omr-real')
images = [p for p in sorted(root.glob('*.jpg')) if p.name != 'montage.jpg']
processor = OmrProcessor()

def one(image):
    item = {'file': image.name, 'dims': list(cv2.imread(str(image)).shape[:2][::-1])}
    t = time.perf_counter(); live = processor.detect_live(str(image)); item.update(liveStatus=live.get('status'), recognized=live.get('sheetRecognized'), liveCorners=live.get('cornersFound'), detectMs=round((time.perf_counter()-t)*1000))
    code = """import json,sys
from omr.omr_processor import OmrProcessor
p=OmrProcessor()
r=p.process(sys.argv[1], 'backend/scripts/omr/omr_template.json')
print(json.dumps(r))
"""
    t = time.perf_counter()
    try:
        proc = subprocess.run([sys.executable, '-c', code, str(image)], cwd='E:/Vishwam LMS', capture_output=True, text=True, timeout=20)
        lines = [line for line in proc.stdout.splitlines() if line.strip()]
        result = json.loads(lines[-1]) if lines else {'ok': False, 'error': f'no output exit={proc.returncode} stderr={proc.stderr[-300:]}' }
        item.update(ok=result.get('ok'), roll=result.get('rollNumber'), rollComplete=result.get('rollNumberComplete'), answered=result.get('answeredCount'), uncertain=len(result.get('uncertain') or []), scanConfidence=result.get('scanConfidence'), processMs=round((time.perf_counter()-t)*1000), scanStatus=result.get('status'), error=result.get('error') or result.get('message'))
    except subprocess.TimeoutExpired:
        item.update(ok=False, scanStatus='timeout', processMs=20000, error='per-sheet timeout')
    return item

rows=[]
with ThreadPoolExecutor(max_workers=4) as pool:
    for future in as_completed([pool.submit(one, image) for image in images]):
        row=future.result(); rows.append(row); print(json.dumps(row), flush=True)
rows.sort(key=lambda x:x['file']); (root/'isolated-report.json').write_text(json.dumps(rows,indent=2))
print('SUMMARY', json.dumps({'total':len(rows),'liveReady':sum(x.get('liveStatus')=='ready' for x in rows),'recognized':sum(x.get('recognized') is True for x in rows),'processedOk':sum(x.get('ok') is True for x in rows),'timeouts':sum(x.get('scanStatus')=='timeout' for x in rows),'avgProcessMs':round(sum(x.get('processMs',0) for x in rows)/len(rows))}))
