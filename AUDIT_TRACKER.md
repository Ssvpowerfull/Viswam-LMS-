# Gate 2 resolution
- TYPE client 200 and mobile 93 diagnostics resolved. Both strict no-emit checks passed. See f309ed2.
- OMR fixtures backend/omr/tests/test_document_capture.py:187 passed on both original photos. No grading or test changes.
- OMR preview backend/omr/document_detector.py:136–172 prefers a fully framed sheet, then allows isolated near-edge corners only in live preview. Two corners against one edge remain blocked.
- OMR UI client/src/components/super-admin/omr-assessment-management.tsx:2169 zero submitted sheets shows 0.00 GB. Local bytes remain in tooltip.
- CAST client/src/components/ott/PlayerChrome.tsx:19 supports the Windows Cast action. Sender, refresh, simulated relay and focus checks passed.
- Device smoke and remaining 30 independently labeled sheets pending. See MERGE_AUDIT.md.
