type Props = {
  /** When false, nothing is rendered. */
  visible?: boolean;
};

/**
 * Formerly showed a "Screenshot blocked" pill on OTT players.
 * Hidden because it overlapped the video duration / seek controls.
 * Screen-capture blocking itself still runs via `useOttScreenProtection`.
 */
export function OttScreenProtectionBadge(_props: Props) {
  return null;
}
