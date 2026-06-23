# VISWAM LMS Design System

Enterprise-grade UI for the React Native (Expo) app. AmenityForge brand colors: **Blue** (primary), **Green** (success), **Orange** (accent).

## Quick start

```tsx
import {
  ThemeProvider,
  useTheme,
  DsScreen,
  DsButton,
  DsKpiCard,
} from '@/src/design-system';

// Root: app/_layout.tsx wraps ThemeProvider

function MyScreen() {
  const { theme, toggleMode } = useTheme();
  return (
    <DsScreen title="Dashboard" subtitle="Enterprise">
      <DsKpiCard label="Students" value="1,240" icon="people" tone="primary" />
      <DsButton label="Toggle theme" onPress={toggleMode} variant="secondary" />
    </DsScreen>
  );
}
```

## Theme modes

| Mode | Background | Surface | Primary | Success | Accent | Text |
|------|------------|---------|---------|---------|--------|------|
| Light | `#F8FAFC` | `#FFFFFF` | `#2196F3` | `#10B981` | `#F59E0B` | `#0F172A` |
| Dark | `#0B0F14` | `rgba(255,255,255,0.06)` | `#38BDF8` | `#22C55E` | `#FB923C` | `#FFFFFF` |

- **Instant switch**: `toggleMode()` or `setPreference('light' | 'dark' | 'system')`
- Persisted in AsyncStorage (`viswam_theme_preference`)

## Preview gallery

Open route: **`/design-system`** in Expo Router (dev build).

## Components

| Component | Use case |
|-----------|----------|
| `DsAppShell` | Sidebar drawer + top bar + content |
| `DsTopBar` | Page header with menu/back/theme |
| `DsSidebar` | Enterprise navigation drawer |
| `DsKpiCard` | KPI / stat cards (glass) |
| `DsAnalyticsWidget` | Bar chart widget |
| `DsDataTable` | Scrollable data tables |
| `DsModal` | Bottom sheet modal |
| `DsInput` / `DsSwitch` | Forms |
| `DsSettingsGroup` | Settings sections |
| `DsCourseCard` | LMS course tiles |
| `DsVideoPlayerShell` | Video / OTT player layout |
| `DsGlassPanel` | Frosted panels (themed translucent surface) |
| `DsCard` | Standard elevated card |
| `DsButton` | Primary actions |
| `DsTabs` | Segmented tabs |
| `DsEmptyState` | Empty lists |

## Accessibility

- Minimum touch target **44pt** (`layout.minTouchTarget`)
- `accessibilityLabel` on interactive elements
- Semantic text variants with header roles where appropriate
- High-contrast dark theme for low-light use

## Migration from `@/src/theme`

Legacy `colors` in `src/theme.ts` maps to **light** tokens. New screens should use `useTheme().theme.colors`.
