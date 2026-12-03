/**
 * Hide a route from the tab bar without `href: null`.
 * Expo Router 58 maps `href: null` to `hidden: true` and redirects away
 * if that screen is focused — so Account → OMR / reports never stays open.
 */
export const HIDDEN_TAB_ITEM = {
  tabBarButton: () => null,
  tabBarItemStyle: { display: 'none' as const },
};
