import type { ReactNode } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius, spacing } from '@/src/theme';

type Accent = 'emerald' | 'navy' | 'gold' | 'sky';

const valueStyle: Record<Accent, { color: string }> = {
  emerald: { color: colors.emerald },
  navy: { color: colors.navy },
  gold: { color: '#b45309' },
  sky: { color: '#0369a1' },
};

const iconBgStyle: Record<Accent, { backgroundColor: string }> = {
  emerald: { backgroundColor: 'rgba(0,168,107,0.12)' },
  navy: { backgroundColor: 'rgba(11,31,58,0.08)' },
  gold: { backgroundColor: 'rgba(212,175,55,0.15)' },
  sky: { backgroundColor: 'rgba(14,165,233,0.12)' },
};

export function SaPageHeader({
  eyebrow,
  title,
  subtitle,
  badge,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  badge?: string;
}) {
  return (
    <View style={styles.pageHeader}>
      {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
      {badge ? (
        <View style={styles.liveBadge}>
          <View style={styles.liveDot} />
          <Text style={styles.liveText}>{badge}</Text>
        </View>
      ) : null}
      <Text style={styles.pageTitle}>{title}</Text>
      {subtitle ? <Text style={styles.pageSub}>{subtitle}</Text> : null}
    </View>
  );
}

export function SaStatCard({
  label,
  value,
  hint,
  icon,
  accent = 'navy',
  valueSingleLine = false,
  fullWidth = false,
  largeValue = false,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon: keyof typeof Ionicons.glyphMap;
  accent?: Accent;
  /** Shrink text to stay on one line (mobile stat tiles). */
  valueSingleLine?: boolean;
  /** Full-width row (teacher dashboard). */
  fullWidth?: boolean;
  /** Bigger value text (Practice access row). */
  largeValue?: boolean;
}) {
  const accentColor = valueStyle[accent].color;
  const valueStr = String(value);
  const isLongValue =
    !valueSingleLine && (valueStr.length > 12 || valueStr.includes(','));

  return (
    <View
      style={[
        styles.statCard,
        valueSingleLine ? styles.statCardCompact : null,
        fullWidth ? styles.statCardFullWidth : null,
      ]}
    >
      <View style={styles.statTop}>
        <View style={styles.statText}>
          <Text
            style={[styles.statLabel, valueSingleLine ? styles.statLabelCompact : null]}
            numberOfLines={1}
            adjustsFontSizeToFit={valueSingleLine}
            minimumFontScale={valueSingleLine ? 0.85 : 1}
            ellipsizeMode={valueSingleLine ? 'tail' : undefined}
          >
            {label}
          </Text>
          <Text
            style={[
              valueSingleLine
                ? largeValue
                  ? styles.statValueSingleLineLarge
                  : styles.statValueSingleLine
                : styles.statValue,
              valueStyle[accent],
              isLongValue ? styles.statValueLong : null,
            ]}
            numberOfLines={largeValue ? 2 : valueSingleLine ? 1 : isLongValue ? 4 : 1}
            adjustsFontSizeToFit={!largeValue && (valueSingleLine || !isLongValue)}
            minimumFontScale={valueSingleLine && !largeValue ? 0.55 : 0.8}
            ellipsizeMode={valueSingleLine || !isLongValue ? 'tail' : undefined}
          >
            {valueStr}
          </Text>
          {hint ? (
            <Text
              style={[styles.statHint, valueSingleLine ? styles.statHintSingleLine : null]}
              numberOfLines={1}
              ellipsizeMode="tail"
              adjustsFontSizeToFit={valueSingleLine}
              minimumFontScale={valueSingleLine ? 0.85 : 1}
            >
              {hint}
            </Text>
          ) : null}
        </View>
        <View
          style={[
            styles.statIcon,
            iconBgStyle[accent],
            valueSingleLine ? styles.statIconCompact : null,
          ]}
        >
          <Ionicons name={icon} size={valueSingleLine ? 22 : 20} color={accentColor} />
        </View>
      </View>
    </View>
  );
}

export function SaActionTile({
  title,
  subtitle,
  icon,
  accent = 'emerald',
  onPress,
}: {
  title: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
  accent?: Accent;
  onPress: () => void;
}) {
  const accentColor = valueStyle[accent].color;
  return (
    <Pressable style={styles.actionTile} onPress={onPress}>
      <View style={[styles.actionIcon, iconBgStyle[accent]]}>
        <Ionicons name={icon} size={24} color={accentColor} />
      </View>
      <View style={styles.actionBody}>
        <Text style={styles.actionTitle}>{title}</Text>
        <Text style={styles.actionSub}>{subtitle}</Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
    </Pressable>
  );
}

export function SaPanel({
  title,
  subtitle,
  children,
}: {
  title?: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.panel}>
      {title ? (
        <View style={styles.panelHead}>
          <Text style={styles.panelTitle}>{title}</Text>
          {subtitle ? <Text style={styles.panelSub}>{subtitle}</Text> : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function SaSegmentTabs({
  tabs,
  active,
  onChange,
}: {
  tabs: { id: string; label: string; icon?: keyof typeof Ionicons.glyphMap }[];
  active: string;
  onChange: (id: string) => void;
}) {
  return (
    <View style={styles.segmentWrap}>
      {tabs.map((tab) => {
        const on = active === tab.id;
        return (
          <Pressable
            key={tab.id}
            style={[styles.segment, on ? styles.segmentOn : null]}
            onPress={() => onChange(tab.id)}
          >
            {tab.icon ? (
              <Ionicons
                name={tab.icon}
                size={16}
                color={on ? colors.white : colors.textMuted}
                style={styles.segmentIcon}
              />
            ) : null}
            <Text style={[styles.segmentText, on ? styles.segmentTextOn : null]}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SaEmptyState({ title, description }: { title: string; description: string }) {
  return (
    <View style={styles.empty}>
      <Ionicons name="folder-open-outline" size={40} color={colors.textMuted} />
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptySub}>{description}</Text>
    </View>
  );
}

type CatalogAction = {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  danger?: boolean;
  disabled?: boolean;
};

export function SaCatalogRow({
  title,
  subtitle,
  active,
  actions,
}: {
  title: string;
  subtitle?: string;
  active?: boolean;
  actions: CatalogAction[];
}) {
  return (
    <View style={[styles.catalogRow, active ? styles.catalogRowActive : null]}>
      <View style={styles.catalogBody}>
        <Text style={styles.catalogTitle} numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.catalogSub} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <View style={styles.catalogActions}>
        {actions.map((action) => (
          <Pressable
            key={action.label}
            style={[
              styles.catalogActionBtn,
              action.danger ? styles.catalogActionDanger : null,
              action.disabled ? styles.catalogActionDisabled : null,
            ]}
            onPress={action.onPress}
            disabled={action.disabled}
            accessibilityRole="button"
            accessibilityLabel={action.label}
          >
            <Ionicons
              name={action.icon}
              size={18}
              color={action.disabled ? colors.textMuted : action.danger ? colors.danger : colors.navy}
            />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function SaLinkTile({
  title,
  subtitle,
  icon = 'chevron-forward',
  onPress,
}: {
  title: string;
  subtitle?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
}) {
  return (
    <Pressable style={styles.linkTile} onPress={onPress}>
      <View style={styles.linkTileBody}>
        <Text style={styles.linkTileTitle}>{title}</Text>
        {subtitle ? <Text style={styles.linkTileSub}>{subtitle}</Text> : null}
      </View>
      <Ionicons name={icon} size={20} color={colors.emerald} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pageHeader: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderMint,
    backgroundColor: colors.bgGradientTop,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.emerald,
    marginBottom: 6,
  },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(0,168,107,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(0,168,107,0.35)',
    marginBottom: 8,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.emerald,
    marginRight: 6,
  },
  liveText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.emerald,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  pageTitle: {
    fontSize: 26,
    fontWeight: '700',
    color: colors.navy,
  },
  pageSub: { marginTop: 6, fontSize: 14, color: colors.textMuted, lineHeight: 20 },
  statCard: {
    flexGrow: 1,
    flexShrink: 0,
    flexBasis: '47%',
    minWidth: 0,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 8,
    overflow: 'hidden',
  },
  statCardCompact: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
  },
  statCardFullWidth: {
    flexBasis: '100%',
    flexGrow: 0,
    width: '100%',
  },
  statTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  statText: { flex: 1, minWidth: 0 },
  statLabel: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    color: colors.textMuted,
  },
  statLabelCompact: {
    fontSize: 11,
    letterSpacing: 0.3,
    marginBottom: 4,
  },
  statValue: { fontSize: 22, fontWeight: '700', marginTop: 4, lineHeight: 26 },
  statValueSingleLine: {
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '700',
    marginTop: 4,
    width: '100%',
  },
  statValueSingleLineLarge: {
    fontSize: 20,
    lineHeight: 25,
    fontWeight: '700',
    marginTop: 6,
    width: '100%',
  },
  statHintSingleLine: {
    fontSize: 13,
    lineHeight: 16,
    marginTop: 6,
  },
  statValueLong: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '700',
    marginTop: 4,
  },
  statHint: { fontSize: 11, color: colors.textMuted, marginTop: 4, lineHeight: 14 },
  statIcon: {
    width: 40,
    height: 40,
    flexShrink: 0,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statIconCompact: {
    width: 40,
    height: 40,
  },
  actionTile: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 10,
  },
  actionIcon: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  actionBody: { flex: 1 },
  actionTitle: { fontSize: 16, fontWeight: '700', color: colors.navy },
  actionSub: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  panel: {
    marginHorizontal: spacing.md,
    marginBottom: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  panelHead: { marginBottom: spacing.sm },
  panelTitle: { fontSize: 16, fontWeight: '700', color: colors.navy },
  panelSub: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  segmentWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: spacing.md,
    marginBottom: spacing.md,
    padding: 4,
    backgroundColor: '#f1f5f9',
    borderRadius: radius.lg,
  },
  segment: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    marginRight: 4,
    marginBottom: 4,
  },
  segmentOn: { backgroundColor: colors.emerald },
  segmentIcon: { marginRight: 6 },
  segmentText: { fontSize: 13, fontWeight: '700', color: colors.textMuted },
  segmentTextOn: { color: colors.white },
  empty: {
    alignItems: 'center',
    padding: spacing.xl,
    marginHorizontal: spacing.md,
  },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: colors.navy, marginTop: 12 },
  emptySub: {
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 20,
  },
  catalogRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    marginBottom: 8,
  },
  catalogRowActive: {
    borderColor: colors.emerald,
    backgroundColor: colors.surfaceMint,
  },
  catalogBody: { flex: 1, minWidth: 0, gap: 3 },
  catalogTitle: { fontSize: 14, fontWeight: '700', color: colors.text, lineHeight: 19 },
  catalogSub: { fontSize: 11, color: colors.textMuted, lineHeight: 15 },
  catalogActions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  catalogActionBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgGradientTop,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catalogActionDanger: {
    borderColor: 'rgba(220,38,38,0.25)',
    backgroundColor: '#fef2f2',
  },
  catalogActionDisabled: { opacity: 0.45 },
  linkTile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: spacing.md,
    backgroundColor: colors.surfaceMint,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.borderMint,
    marginBottom: spacing.md,
  },
  linkTileBody: { flex: 1, gap: 3 },
  linkTileTitle: { fontWeight: '800', color: colors.navy, fontSize: 15 },
  linkTileSub: { fontSize: 12, color: colors.textMuted },
});
