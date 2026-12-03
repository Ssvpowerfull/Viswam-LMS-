import { StackActions } from 'expo-router/react-navigation';
import type { Href } from 'expo-router';

export type TabActivateRoute = {
  key: string;
  name: string;
  params?: object;
  state?: { key?: string; index?: number };
};

type TabNav = {
  emit?: (event: {
    type: 'tabPress';
    target: string;
    canPreventDefault: true;
  }) => { defaultPrevented?: boolean };
  navigate?: (name: string, params?: object) => void;
  dispatch?: (action: object) => void;
};

/** Expo Router 58 tab bars may pass `emitter`/`navigateToTab`, older ones `navigation`. */
export function tabDescriptorNav(descriptors: object, routeKey: string): TabNav | undefined {
  const descriptor = (descriptors as Record<string, { navigation?: TabNav } | undefined>)[routeKey];
  return descriptor?.navigation;
}

export function activateBottomTab(opts: {
  route: TabActivateRoute;
  isFocused: boolean;
  emitter?: { emit?: TabNav['emit'] } | null;
  navigateToTab?: ((routeKey: string) => void) | null;
  navigation?: object | null;
  routerNavigate?: (href: Href) => void;
  resetTab?: (tabName: string) => void;
}) {
  const { route, isFocused } = opts;
  const nav = opts.navigation as TabNav | undefined;
  const event =
    (typeof opts.emitter?.emit === 'function'
      ? opts.emitter.emit({
          type: 'tabPress',
          target: route.key,
          canPreventDefault: true,
        })
      : undefined) ??
    (typeof nav?.emit === 'function'
      ? nav.emit({
          type: 'tabPress',
          target: route.key,
          canPreventDefault: true,
        })
      : undefined);

  if (event?.defaultPrevented) return;

  if (!isFocused) {
    if (typeof opts.navigateToTab === 'function') {
      opts.navigateToTab(route.key);
    } else if (typeof nav?.navigate === 'function') {
      nav.navigate(route.name, route.params);
    } else {
      opts.routerNavigate?.(route.name as Href);
    }
  }

  const nested = route.state;
  if (nested?.key && typeof nested.index === 'number' && nested.index > 0) {
    nav?.dispatch?.({ ...StackActions.popToTop(), target: nested.key });
  }
  opts.resetTab?.(route.name);
}
