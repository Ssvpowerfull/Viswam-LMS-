import cProfile,pstats,time,json
from omr.omr_processor import OmrProcessor
p=OmrProcessor();profile=cProfile.Profile();t=time.perf_counter()
profile.enable()
r=p.process('tmp/omr-real-photos/00000003-PHOTO-2026-09-02-21-54-06.jpg','backend/scripts/omr/omr_template.json',expected_roll_length=2,roll_alignment='right',expected_total_questions=80,save_corrected_path='tmp/omr-real-photos/profile-corrected.jpg',progress_hook=lambda pct,stage:print(round(time.perf_counter()-t,2),pct,stage,flush=True))
profile.disable();profile.dump_stats('tmp/omr-real-profile.prof')
with open('tmp/omr-real-profile.txt','w') as f:pstats.Stats(profile,stream=f).sort_stats('cumulative').print_stats(45)
with open('tmp/omr-real-profile-result.json','w') as f:json.dump(r,f,indent=2)
print('RESULT',r.get('ok'),r.get('rollNumber'),r.get('answeredCount'),time.perf_counter()-t)
