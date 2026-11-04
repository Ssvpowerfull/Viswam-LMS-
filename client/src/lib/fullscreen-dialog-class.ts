/**
 * Full-viewport DialogContent overrides.
 * Default DialogContent keeps `sm:max-w-lg` / `lg:max-w-2xl` unless those
 * breakpoints are cleared — otherwise the surface sits as a narrow side panel.
 * Inherit DialogContent's layer so the player never sits below its overlay.
 */
export const FULLSCREEN_DIALOG_SHELL =
  "!fixed !inset-0 !left-0 !top-0 flex !h-[100dvh] !max-h-[100dvh] !w-screen " +
  "!max-w-none sm:!max-w-none lg:!max-w-none !translate-x-0 !translate-y-0 " +
  "flex-col gap-0 overflow-hidden !rounded-none sm:!rounded-none border-0 " +
  "p-0 shadow-none";

/** Full-bleed player (black stage). Hides default X — players use an in-bar Back control. */
export const FULLSCREEN_PLAYER_DIALOG = `${FULLSCREEN_DIALOG_SHELL} bg-black [&>button]:hidden`;

/** Full-bleed document preview (white stage). Prominent red close (X) for dark EXE/TV. */
export const FULLSCREEN_DOCUMENT_DIALOG =
  `${FULLSCREEN_DIALOG_SHELL} media-preview-light bg-white ` +
  "[&>button]:!opacity-100 [&>button]:flex [&>button]:h-10 [&>button]:w-10 [&>button]:items-center [&>button]:justify-center " +
  "[&>button]:rounded-full [&>button]:border [&>button]:border-red-300 [&>button]:bg-red-50 [&>button]:text-red-600 " +
  "[&>button]:shadow-md hover:[&>button]:bg-red-100 hover:[&>button]:text-red-700 " +
  "[&>button_svg]:!h-5 [&>button_svg]:!w-5";
