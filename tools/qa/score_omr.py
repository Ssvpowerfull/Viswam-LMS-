"""Score OMR batch results (dir of <photo>/result.json) against manual-ground-truth.json."""
import json, re, sys
from pathlib import Path

out, gt_file = Path(sys.argv[1]), Path(sys.argv[2])
gt = json.loads(gt_file.read_text())
truth = {q: set(v) for q, v in gt['answers'].items()}
rows = []
for res in sorted(out.glob('*/result.json')):
    d = json.loads(res.read_text())
    ans = {q: set(v or []) for q, v in (d.get('answers') or {}).items()}
    correct = sum(1 for q, t in truth.items() if ans.get(q, set()) == t)
    extra = sum(1 for q, v in ans.items() if q not in truth and v)
    res_m = next((re.search(r'res=([\d.]+)', w) for w in d.get('warnings') or [] if 'ring-align:' in w), None)
    rows.append({
        'photo': res.parent.name[:8], 'ok': d.get('ok'), 'status': d.get('status') or d.get('error'),
        'correct': correct, 'extraMarks': extra, 'roll': d.get('rollNumber'), 'rollOk': d.get('rollNumber') == gt['rollNumber'],
        'conf': d.get('scanConfidence'), 'ringRes': float(res_m.group(1)) if res_m else None,
        'sec': d.get('evaluationSeconds'),
    })
for r in rows:
    print(f"{r['photo']} ok={r['ok']!s:5} correct={r['correct']:>2}/80 extra={r['extraMarks']} roll={r['roll']!s:>5} rollOk={r['rollOk']!s:5} conf={r['conf']} ringRes={r['ringRes']} {r['sec']}s {r['status'] or ''}")
done = [r for r in rows if r['ok']]
perfect = sum(1 for r in done if r['correct'] == 80 and r['extraMarks'] == 0)
print(f"\nphotos={len(rows)} read={len(done)} perfect={perfect} rollOk={sum(r['rollOk'] for r in rows)} "
      f"wrongButConfident(conf>=0.7 & <80)={sum(1 for r in done if (r['conf'] or 0) >= 0.7 and r['correct'] < 80)}")
