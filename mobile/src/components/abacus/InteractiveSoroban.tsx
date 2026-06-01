import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { colors, radius, spacing } from '@/src/theme';

const ROD_COUNT = 13;

export type RodState = {
  heaven: boolean;
  earth: number;
};

export type SorobanVariant = 'compact' | 'portrait' | 'landscape';

function rodValue(rod: RodState): number {
  return (rod.heaven ? 5 : 0) + rod.earth;
}

export function getSorobanTotal(rods: RodState[]): string {
  return rods.map(rodValue).join('').replace(/^0+/, '') || '0';
}

export function getSorobanNumeric(rods: RodState[]): number {
  return parseInt(getSorobanTotal(rods), 10) || 0;
}

function emptyRods(): RodState[] {
  return Array.from({ length: ROD_COUNT }, () => ({ heaven: false, earth: 0 }));
}

type Props = {
  onValueChange?: (value: number, display: string) => void;
  variant?: SorobanVariant;
  resetKey?: number;
  layoutWidth?: number;
  layoutHeight?: number;
  rods?: RodState[];
  onRodsChange?: (rods: RodState[]) => void;
  highlightRodIndex?: number | null;
  hideFooter?: boolean;
  hideTitle?: boolean;
  /** Flat layout when nested inside another card (teacher tool). */
  embedded?: boolean;
};

/** Web soroban frame ratio (rod height / rod width). */
const ROD_ASPECT = 260 / 52;

export function InteractiveSoroban({
  onValueChange,
  variant = 'portrait',
  resetKey = 0,
  layoutWidth = 0,
  layoutHeight = 0,
  rods: controlledRods,
  onRodsChange,
  highlightRodIndex = null,
  hideFooter = false,
  hideTitle = false,
  embedded = false,
}: Props) {
  const { width: screenW, height: screenH } = useWindowDimensions();
  const [internalRods, setInternalRods] = useState<RodState[]>(emptyRods);
  const isControlled = controlledRods != null;
  const rods = isControlled ? controlledRods : internalRods;

  const setRods = (next: RodState[] | ((prev: RodState[]) => RodState[])) => {
    const current = isControlled ? controlledRods! : internalRods;
    const resolved = typeof next === 'function' ? next(current) : next;
    if (isControlled) onRodsChange?.(resolved);
    else setInternalRods(resolved);
  };

  const [containerWidth, setContainerWidth] = useState(0);
  const onValueChangeRef = useRef(onValueChange);
  onValueChangeRef.current = onValueChange;

  const isLandscape = variant === 'landscape';

  useEffect(() => {
    if (isControlled) return;
    setInternalRods(emptyRods());
  }, [resetKey, isControlled]);

  useEffect(() => {
    const display = getSorobanTotal(rods);
    onValueChangeRef.current?.(parseInt(display, 10) || 0, display);
  }, [rods]);

  const toggleHeaven = (index: number) => {
    setRods((prev) => prev.map((r, i) => (i === index ? { ...r, heaven: !r.heaven } : r)));
  };

  const tapEarth = (rodIndex: number, beadIndex: number) => {
    setRods((prev) => {
      const rod = prev[rodIndex];
      const nextEarth = beadIndex < rod.earth ? beadIndex : beadIndex + 1;
      return prev.map((r, i) => (i === rodIndex ? { ...r, earth: nextEarth } : r));
    });
  };

  const clearBoard = () => {
    setRods(emptyRods());
  };

  const totalDisplay = useMemo(() => getSorobanTotal(rods), [rods]);

  const onWrapLayout = (e: { nativeEvent: { layout: { width: number } } }) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && !isLandscape) setContainerWidth(w);
  };

  const fitWidth = isLandscape
    ? layoutWidth > 0
      ? layoutWidth - spacing.sm
      : 0
    : layoutWidth > 0
      ? layoutWidth - (embedded ? 4 : spacing.sm * 2)
      : containerWidth > 0
        ? containerWidth - (embedded ? 4 : spacing.sm * 2)
        : screenW * 0.92;

  const { rodWidth, rodHeight, boardWidth } = useMemo(() => {
    if (isLandscape && fitWidth <= 0) {
      return { rodWidth: 28, rodHeight: 180, boardWidth: 28 * ROD_COUNT + 12 };
    }

    const boardPadding = embedded ? 8 : 12;
    let rw = Math.max(embedded ? 16 : 20, Math.floor((fitWidth - boardPadding) / ROD_COUNT));
    let bw = rw * ROD_COUNT + boardPadding;

    if (bw > fitWidth && fitWidth > 0) {
      rw = Math.max(embedded ? 14 : 18, Math.floor((fitWidth - boardPadding) / ROD_COUNT));
      bw = rw * ROD_COUNT + boardPadding;
    }

    const availableH = isLandscape
      ? layoutHeight > 0
        ? layoutHeight - 72
        : screenH - 40
      : embedded
        ? Math.min(Math.max(Math.floor(rw * ROD_ASPECT), 200), Math.floor(screenH * 0.38))
        : variant === 'compact'
          ? 180
          : 220;

    const rh = isLandscape
      ? Math.min(Math.max(140, availableH), Math.floor(rw * ROD_ASPECT))
      : embedded
        ? availableH
        : variant === 'compact'
          ? 180
          : 220;

    return { rodWidth: rw, rodHeight: rh, boardWidth: bw };
  }, [embedded, fitWidth, isLandscape, layoutHeight, screenH, variant]);

  const barTop = rodHeight * (52 / 260);
  const beadH = rodHeight * (24 / 260);
  const beadW = rodWidth * 0.8;
  const boardBorder = 5;
  const boardPadH = 6;
  const rowInset = boardBorder + boardPadH;
  const contentShiftX = embedded ? -8 : 0;
  const beadPos = { width: beadW, left: '50%' as const, marginLeft: -beadW / 2 };

  return (
    <View
      style={[
        styles.wrap,
        isLandscape && styles.wrapLandscape,
        embedded && styles.wrapEmbedded,
      ]}
      onLayout={onWrapLayout}
    >
      {!isLandscape && !hideTitle ? <Text style={styles.title}>Interactive Soroban</Text> : null}

      <View
        style={[
          styles.board,
          isLandscape && styles.boardLandscape,
          fitWidth > 0 ? { width: boardWidth, maxWidth: fitWidth } : undefined,
          contentShiftX ? { marginLeft: contentShiftX } : undefined,
        ]}
      >
        {rods.map((rod, rodIndex) => (
          <View
            key={rodIndex}
            style={[
              styles.rod,
              { width: rodWidth, height: rodHeight },
              highlightRodIndex === rodIndex && styles.rodHighlight,
            ]}
          >
            <View
              style={[
                styles.rodLine,
                embedded && styles.rodLineEmbedded,
              ]}
            />
            {rodIndex % 3 === 0 ? (
              <View
                style={[
                  styles.unitDot,
                  { top: barTop - 2 },
                  embedded && styles.unitDotEmbedded,
                ]}
              />
            ) : null}
            <View style={[styles.unitBar, { top: barTop }]} />

            <Pressable
              onPress={() => toggleHeaven(rodIndex)}
              style={[
                styles.bead,
                styles.heavenBead,
                beadPos,
                { height: beadH, top: rod.heaven ? barTop - beadH : 0 },
              ]}
            />

            {[0, 1, 2, 3].map((beadIndex) => {
              const bottomStart = rodHeight - 4 * beadH;
              const activeStart = barTop + 2;
              const isActive = beadIndex < rod.earth;
              const top = isActive
                ? activeStart + beadIndex * beadH
                : bottomStart + beadIndex * beadH;
              return (
                <Pressable
                  key={beadIndex}
                  onPress={() => tapEarth(rodIndex, beadIndex)}
                  style={[styles.bead, styles.earthBead, beadPos, { height: beadH, top }]}
                />
              );
            })}
          </View>
        ))}
      </View>

      <View
        style={[
          styles.valuesRow,
          {
            width: boardWidth,
            maxWidth: fitWidth || undefined,
            paddingHorizontal: rowInset,
          },
          contentShiftX ? { marginLeft: contentShiftX } : undefined,
        ]}
      >
        {rods.map((rod, i) => (
          <View key={i} style={[styles.rodValueBox, { width: rodWidth }]}>
            <Text
              style={[
                styles.rodValueText,
                isLandscape && styles.rodValueTextLg,
                embedded && rodWidth < 22 && styles.rodValueTextSm,
              ]}
            >
              {rodValue(rod)}
            </Text>
          </View>
        ))}
      </View>

      {!hideFooter ? (
        <View style={[styles.footer, isLandscape && styles.footerLandscape]}>
          <View style={styles.valueBox}>
            <Text style={[styles.valueLabel, isLandscape && styles.valueLabelLg]}>
              Value: <Text style={styles.valueNumber}>{totalDisplay}</Text>
            </Text>
          </View>
          <Pressable style={styles.clearBtn} onPress={clearBoard}>
            <Text style={styles.clearText}>Clear</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm,
    marginBottom: spacing.md,
  },
  wrapLandscape: {
    flex: 1,
    width: '100%',
    maxWidth: '100%',
    marginBottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 0,
    backgroundColor: 'transparent',
    padding: spacing.xs,
    overflow: 'hidden',
  },
  wrapEmbedded: {
    width: '100%',
    alignSelf: 'stretch',
    borderWidth: 0,
    marginBottom: 0,
    backgroundColor: 'transparent',
    paddingHorizontal: 0,
    paddingVertical: spacing.xs,
  },
  title: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.navy,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: spacing.sm,
    paddingHorizontal: 4,
  },
  board: {
    flexDirection: 'row',
    backgroundColor: '#8f5d2b',
    borderWidth: 5,
    borderColor: '#734515',
    borderRadius: radius.lg,
    paddingHorizontal: 6,
    paddingVertical: 4,
    alignSelf: 'center',
  },
  boardLandscape: {
    borderWidth: 6,
    borderRadius: 20,
    paddingVertical: 6,
  },
  rod: { position: 'relative' },
  rodHighlight: { backgroundColor: '#ffeaa7', borderRadius: 4 },
  rodLine: {
    position: 'absolute',
    left: '50%',
    marginLeft: -2,
    width: 4,
    height: '100%',
    backgroundColor: '#5c3d1e',
  },
  rodLineEmbedded: {
    marginLeft: -3,
  },
  unitBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 5,
    backgroundColor: '#5c3d1e',
    zIndex: 2,
  },
  unitDot: {
    position: 'absolute',
    left: '50%',
    marginLeft: -4,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#fff',
    zIndex: 3,
  },
  unitDotEmbedded: {
    marginLeft: -5,
  },
  bead: {
    position: 'absolute',
    borderRadius: radius.pill,
    zIndex: 5,
  },
  heavenBead: { backgroundColor: '#ff9966' },
  earthBead: { backgroundColor: '#4da6ff' },
  valuesRow: {
    flexDirection: 'row',
    marginTop: 6,
    alignSelf: 'center',
  },
  rodValueBox: { alignItems: 'center' },
  rodValueText: { fontSize: 14, fontWeight: '800', color: colors.navy },
  rodValueTextSm: { fontSize: 11 },
  rodValueTextLg: { fontSize: 15 },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  footerLandscape: { marginTop: spacing.xs },
  valueBox: {
    backgroundColor: '#dbe6f3',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.md,
  },
  valueLabel: { fontSize: 16, fontWeight: '600', color: colors.navy },
  valueLabelLg: { fontSize: 16 },
  valueNumber: { fontWeight: '800', color: colors.emerald },
  clearBtn: {
    backgroundColor: colors.surfaceMint,
    borderWidth: 1,
    borderColor: colors.borderMint,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: radius.md,
  },
  clearText: { color: colors.emerald, fontWeight: '700', fontSize: 14 },
});
