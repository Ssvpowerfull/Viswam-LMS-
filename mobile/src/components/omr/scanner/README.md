# Mobile OMR scanner

The teacher/admin scanner uses the device camera and the existing authenticated
`/api/teacher/omr/detect-live` and `/api/teacher/omr/process` endpoints. Deploy the
mobile and backend changes together: automatic capture requires the backend's
`sheetRecognized` field and fails closed against an older backend.

## Capture flow

Camera permission → full-screen scanner → document contour + printed-template
validation → three stationary samples over at least 1.2 seconds → full-resolution
capture → fresh validation of that still → Retake / Use Image → perspective
correction, enhancement and bubble reading → corrected preview → Continue →
existing student, duplicate-roll and assessment validation → batch review.

Use Image runs the processing request. Continue accepts its already decoded
result; grading/submission remains the existing explicit batch action. A failed
scan remains visible until the teacher retakes or adjusts the corners. No raw
photo is presented as a successfully corrected document.

The server checks the page region for blur, exposure, complete boundaries and
printed-template evidence. Excessive foreshortening is rejected. Full processing
checks quality before enhancement and does not treat a canonical image size as
proof that the input is an OMR sheet. Manual corners must be finite, in bounds
and form a convex quadrilateral.

Detection uses sequential sampled stills, not an on-device video frame processor.
Internet and the Python/OpenCV backend are required. Poll uploads are deleted
from the device cache after each request. Detection has a 10-second deadline;
processing has a 45-second deadline. Closing a session invalidates late results.

Import Image uses the photo picker. Import File accepts JPEG, PNG, HEIC and WebP
image files up to 15 MB; PDF/multi-page documents are not accepted. Both imports
use the same review, correction and OMR validation flow. Full processing requires
an original image with a long edge of at least 1600 pixels.

## Automated verification

From the repository root, with mobile dependencies installed:

```sh
node mobile/scripts/test-omr-scanner.cjs
```

With backend Python dependencies and pytest installed:

```sh
cd backend
python -m pytest omr/tests/test_document_capture.py omr/tests/test_area_coverage.py omr/tests/test_confidence_contract.py -q
```

These tests cover stable capture, drift, missing metadata, rejected quality,
ordinary paper, dark/blurred/clipped/distant/washed-out frames, excessive tilt,
perspective preservation of every edge, invalid manual corners, and an actual
end-to-end read of a generated marked sheet. Synthetic fixtures do not replace
real-camera calibration.

## Device acceptance before release

- Check initial denial, permanent denial → Settings, and camera mount errors.
- Confirm the boundary overlays the physical sheet on small/tall phones and
  tablets; verify actual preview/still orientation and lens behavior.
- Move/remove the sheet during the shutter delay: the final validation must
  reject it. Test shadows, local glare, folds, partial header/bottom rows and
  several print qualities with known answer keys.
- Background/foreground while detecting; close/reopen during requests; lose
  connectivity and retry. There must be no stale capture or duplicate commit.
- Verify Retake, Use Image, corrected preview, Continue, both import pickers,
  duplicate/student validation, and final batch submission.

No Android device or emulator was connected during this implementation. Physical
camera alignment, permissions and real-sheet accuracy remain release checks.
