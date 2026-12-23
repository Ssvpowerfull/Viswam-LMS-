# OMR preview results

OpenCV 5.1.0, Python 3.9.7. OpenCV 4.11 was not available.

Private photographs were read locally and were not copied into Git.

## Preview

31 photographs. Live preview ready: 21/31. Mean preview time on this run: 507.4 ms. A before-change timing was not recorded in this workspace.

| Photo | Status | Guidance |
| --- | --- | --- |
| 02 | partial-corners | Show all four edges. Keep the phone parallel to the sheet. |
| 04 | low-quality | Show the complete OMR sheet, including its header and all answer bubbles. |
| 05 | low-quality | Show the complete OMR sheet, including its header and all answer bubbles. |
| 14 | low-quality | Show the complete OMR sheet, including its header and all answer bubbles. |
| 15 | partial-corners | Show all four edges. Keep the phone parallel to the sheet. |
| 16 | low-quality | Show the complete OMR sheet, including its header and all answer bubbles. |
| 19 | low-quality | Show the complete OMR sheet, including its header and all answer bubbles. |
| 22 | partial-corners | Show all four edges. Keep the phone parallel to the sheet. |
| 27 | low-quality | Show the complete OMR sheet, including its header and all answer bubbles. |
| 32 | low-quality | Show the complete OMR sheet, including its header and all answer bubbles. |

The recovery pass did not force these frames to ready. Rejection of incomplete framing remains the correct result.

## Recognition

Worker/process decode succeeded for 31/31 with the existing scanner. That is not manual ground truth.

Photo 03 is the only sheet with an independent manual reference. Roll matched. Q1–80 matched 80/80. Mismatches: 0. Uncertain: 0. Q81–100 is not in that manual reference.

The other 30 sheets have no independent Q1–80 labels, so those comparisons are PENDING.

## Regression

`test_document_capture.py` and `test_answer_registration.py`: 39 passed, 2 failed. The two failures are missing private fixtures `sheet_arjun_42.jpg` and `sheet_yashodha_49.jpg`.

Full `omr/tests` collection needs Python 3.10+ because one existing file uses `float | None`. This machine's working interpreter is Python 3.9.

Decisions kept: zero submitted photos still show `0.00 GB`; drift below 0.20 pitch stays uncorrected; one live near-edge corner is allowed and two corners on one edge stay rejected.
