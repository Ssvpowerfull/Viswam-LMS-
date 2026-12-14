# TV brands A–Z — how each one gets SkillHour

**Company answer (11 Dec 2026):** casting must support all TV brands, from both the **mobile app** and the
**Windows app**. There is no SkillHour website; the product is the Windows app (EXE) and the mobile app.

A TV gets SkillHour in one of these ways:

| Route | What the user does | Status in the code |
|---|---|---|
| **Cast** | Taps Cast in the phone or Windows app; the video plays on the TV (Google Cast). | Phone: built, being fixed in Phase 2 (C-01…S-02). **Windows app: not built yet** (new work, see below). |
| **AirPlay** | iPhone → TV that supports AirPlay. | Code exists for iPhone; not yet tested on a device. |
| **TV app** | Installs SkillHour on the TV and signs in there. | Android TV app (same as mobile build), Samsung app (`client/tv/samsung`), LG app (`client/tv/lg`). |
| **Stick** | Plugs a Google TV Streamer / Chromecast into the HDMI port, then uses **Cast**. | Works with any TV that has HDMI, smart or not. |

The table shows the system **most** models of each brand use in India. Brands change systems between models
and years, so for a specific TV check *Settings → About* (or the box) for "Google TV", "Android TV",
"Chromecast built-in", "Fire TV", "Tizen", "webOS", "VIDAA" etc.

| Brand | Usual TV system (typical, unverified — confirm per model) | How SkillHour works on it |
|---|---|---|
| Acer | Google TV | Cast, TV app (Android) |
| Akai | Android TV (older models: own system) | Cast, TV app (Android); older models: Stick |
| Blaupunkt | Google TV / Android TV | Cast, TV app (Android) |
| BPL | Android TV (some own-system models) | Cast, TV app (Android); others: Stick |
| Coocaa | Coolita OS on many models | Stick ⚠ |
| Haier | Google TV / Android TV | Cast, TV app (Android) |
| Hisense | VIDAA on many models, Google TV on some | Google TV models: Cast, TV app; VIDAA: Stick ⚠ |
| iFFALCON | Google TV | Cast, TV app (Android) |
| Kodak | Android TV / Google TV | Cast, TV app (Android) |
| LG | webOS | **Cast on 2024+ models** (and some 2022–23 after update); LG TV app; AirPlay on newer models; or Stick |
| Lloyd | Android TV / Google TV | Cast, TV app (Android) |
| Motorola | Android TV | Cast, TV app (Android) |
| Nokia | Android TV | Cast, TV app (Android) |
| OnePlus | Android TV / Google TV | Cast, TV app (Android) |
| Onida | Fire TV edition / Android TV | Android models: Cast, TV app; Fire TV: see ⚠ Fire TV |
| Panasonic | Android TV / Google TV (some own-system models) | Cast, TV app (Android); others: Stick |
| Philips | Google TV / Android TV (some Saphi models) | Cast, TV app (Android); Saphi: Stick ⚠ |
| Realme | Android TV | Cast, TV app (Android) |
| Redmi / Xiaomi (Mi) | Android TV / Google TV (some Fire TV editions) | Cast, TV app; Fire TV editions: see ⚠ Fire TV |
| Samsung | Tizen | **Cast on 2026 models and some 2023–25 after the April 2026 update**; Samsung TV app; AirPlay on newer models; or Stick |
| Sansui | Android TV / Google TV | Cast, TV app (Android) |
| Sony | Google TV / Android TV | Cast, TV app (Android) |
| TCL | Google TV / Android TV | Cast, TV app (Android) |
| Thomson | Android TV / Google TV | Cast, TV app (Android) |
| Toshiba | VIDAA / Fire TV edition / Google TV, by model | Google TV: Cast, TV app; VIDAA: Stick ⚠; Fire TV: see ⚠ |
| Vu | Google TV / Android TV | Cast, TV app (Android) |
| **Apple TV** (box) | tvOS | AirPlay from iPhone |
| **Amazon Fire TV** (TVs and sticks) | Fire OS | ⚠ No Google Cast. See below. |
| **Any non-smart TV** | — | Stick |

**Update 11 Dec 2026:** Samsung and LG added Google Cast to newer TVs, and a "Send to my TV" pairing route is
proposed for the rest. See [CASTING_ALL_TVS_RESEARCH.md](CASTING_ALL_TVS_RESEARCH.md).

## Gaps — what "all brands" still needs (new work, not in the audit PDF)

1. **Windows app casting** — Electron (the Windows app) has no built-in Cast button, unlike Chrome. It needs a
   Cast sender added to the app (talking Google Cast to the TV from the Windows app, sending the HTTPS video
   link; downloaded/offline videos also need a small local server like the phone already uses). Estimate and
   approach to be agreed before building.
2. **Fire TV models** (Fire OS — some Onida, Redmi, Toshiba and all Amazon Fire TV sticks) — no Google Cast. Our
   Android TV app can run on Fire OS but has to be published on the **Amazon Appstore** and tested there.
   **Included (user, 11 Dec 2026):** planned as FT-01 in [CASTING_PLAN.md](CASTING_PLAN.md).
3. **VIDAA (Hisense/Toshiba), Coolita (Coocaa), Saphi (Philips)** — no Cast and no SkillHour app for these
   systems. Today they need a Stick. A native app per system is possible but is separate work per platform.
4. **Screen mirroring** (Miracast/Smart View/Screen Share) is not a route: protected OTT videos block screen
   capture, so mirrored video shows black.

**Testing:** none of these routes can be proven in a browser. Each needs a real TV of that system plus a phone
and a Windows PC — marked [DEVICE] in the tracker.
