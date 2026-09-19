import sys, time, cv2, numpy as np
from omr.omr_processor import OmrProcessor
from omr.template_loader import read_image_any, template_size
from omr.perspective_correction import warp_to_document
from omr.bubble_detector import ink_emphasis_gray
from omr.grid_align import build_alignment
from omr.detector import localize_sheet
p=OmrProcessor(); cw,ch=template_size(p.live_template)
sheet=read_image_any('backend/scripts/omr/omr_template_reference.png'); h,w=sheet.shape[:2]
frame=np.full((h+460,w+346,3),80,np.uint8);frame[230:230+h,173:173+w]=sheet
for name,img in [('clipped',frame[500:]),('arjun',read_image_any('backend/scripts/omr/_test_fixtures/user_sheets/sheet_arjun_42.jpg')),('yashodha',read_image_any('backend/scripts/omr/_test_fixtures/user_sheets/sheet_yashodha_49.jpg'))]:
 t=time.perf_counter(); d=p.document_detector.detect_live(img); warped=warp_to_document(img,d.quad,cw,ch)
 _,e=build_alignment(ink_emphasis_gray(warped),p.live_template)
 print(name,'quad',d.quad.tolist(),'direct',e)
 loc=localize_sheet(img,p.live_template,mode='legacy')
 if loc.get('ok'):
  _,e=build_alignment(ink_emphasis_gray(loc['warped']),p.live_template); print(name,'localized',e)
 print('seconds',time.perf_counter()-t)
