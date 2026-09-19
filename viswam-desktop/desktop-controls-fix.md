# Dropdown and dialog layers (1.0.4)

Shared select menus, action menus and popovers previously used layer 50,
while Abacus fullscreen screens and some management panels use layer 100.
Electron screenshots confirmed an open dropdown was invisible behind the
fullscreen panel. Its callbacks could still fire because Radix disables
pointer events on the background; click-only tests did not catch the problem.

Shared dialogs and their overlays now use layer 150; shared popup menus use
layer 200. The desktop filter dropdown follows the same popup layer. Existing
custom layout classes and inline dialogs retain their behavior. This fixes
visibility above fullscreen content and keeps dialog dropdowns above dialogs.
No backend changes were needed for these control fixes.

The synthetic browser fixture uses real shared components with no login or
application API access. `scripts/test-desktop-controls.cjs` runs a hidden
Electron window, checks visual stacking even when background pointer events
are disabled, sends mouse clicks, and checks selected values/action counters.
Coverage: fullscreen select, action menu, ordinary button, dialog select,
desktop report filter inside a dialog, dialog close cleanup, and popover action.
All passed without renderer errors. It needs the local client Vite server at
127.0.0.1:5179. Exact user screen/button information was requested but not supplied.

Install the rebuilt Windows 1.0.4 package. Web users need the updated client
deployed. These checks do not establish that every authenticated screen and
server-dependent action works; no live school records were changed.
