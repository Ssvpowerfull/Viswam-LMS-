# Merge audit notes

Branch `fix/omr-casting-dpad` from baseline `30e5801`. Changes are uncommitted. No merge to `main`.

## Automated

- Backend casting/relay/refresh tests: 9 passed.
- Client policy, renewal, and desktop cast tests: 9 passed.
- Electron cast tests: 28 passed.
- Mobile DLNA and display-policy tests: 9 passed.
- TV focus tests: 4 passed.
- Client and mobile TypeScript: passed.
- Client, TV, and Android Expo builds: passed.
- OMR targeted pytest: 39 passed, 2 failed because private fixture images are absent.
- Real-photo preview: 21/31 ready. Photo 03 manual comparison: 80/80.

## Not verified

- Physical casting.
- Cross-network SkillHour TV playback.
- OpenCV 4.11.
- Live authenticated API rejection with a running local database.

`OttWatchFromLink.tsx` has no diff.
