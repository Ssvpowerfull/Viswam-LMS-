# Feature release checks

- Keep work on `fix/omr-casting-dpad`. Do not push `main` or deploy.
- Casting permission is `features.allowCasting`, independent of `features.screenProtection`.
- Cloud casting uses the existing SkillHour TV receiver. Do not fake cloud discovery for LAN-only TVs.
- Windows offline casting stays LAN-only. Leave `OttWatchFromLink.tsx` unchanged.
- Renew signed URLs before expiry. Refresh must not consume another view.
- OMR: keep the 0.00 GB zero-photo badge, the 0.20 pitch drift floor, and one live near-edge corner. One recovery preview fit is allowed only when the first fit matches neither grid nor header.
- Physical device sign-off is still required before calling casting verified.
