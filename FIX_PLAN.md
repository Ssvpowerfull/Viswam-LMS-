# Feature release checks
- Resolved upstream type issues separately in f309ed2. Leave strict checks enabled.
- Run backend OMR pytest under Python 3.12 with ignored private input files. No changes to expected results.
- Validate both detect and process on 31 originals, two-digit right-aligned rolls and 80 questions. Compare 03 to manual-ground-truth.json.
- Keep cloud relay simulated. Verify physical Samsung casting and remote navigation before hardware sign-off.
- Publish only fix/omr-casting-dpad after complete diff scan, merge simulation and successful dry-run. No main push or Railway deployment.
