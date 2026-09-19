import json
from pathlib import Path
from omr.omr_processor import OmrProcessor
# Transcribed from the original photo, independently of scanner output.
rows = [
'D A B C B A B C B A B C A D B A B A B A B A A B A',
'B B D B C B C B C A C A A B A B D B A B C A B C D',
'D C B C B A C B A B A B C A C B C B C B C C B A B',
'C B B C B']
marks=' '.join(rows).split()
assert len(marks)==80
expected={str(i+1):[v] for i,v in enumerate(marks)}
expected.update({str(i):[] for i in range(81,101)})
r=OmrProcessor().process('tmp/whatsapp-omr-real/00000003-PHOTO-2026-09-02-21-54-06.jpg','backend/scripts/omr/omr_template.json',expected_total_questions=100,expected_roll_length=2,roll_alignment='right')
mismatches={q:{'expected':a,'actual':r.get('answers',{}).get(q)} for q,a in expected.items() if r.get('answers',{}).get(q)!=a}
report={'photo':'00000003-PHOTO-2026-09-02-21-54-06.jpg','reference':'Assistant visual transcription of original photo; not user-certified ground truth','ok':r.get('ok'),'expected':expected,'actual':r.get('answers'),'mismatches':mismatches,'rowsChecked':100,'matchingRows':100-len(mismatches)}
Path('tmp/omr-verified-photo.json').write_text(json.dumps(report,indent=2))
print(json.dumps({k:v for k,v in report.items() if k not in ('actual','expected')}))
assert r.get('ok') and not mismatches
