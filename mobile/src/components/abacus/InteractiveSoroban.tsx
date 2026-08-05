import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type ViewStyle, 
} from 'react-native';
import { AbacusBeadCursor } from '@/src/components/abacus/AbacusBeadCursor';
import {
  BEAD_CURSOR_WOOD,
  beadCursorFill,
} from '@/src/components/abacus/bead-cursor-colors';
import { playBeadSound, preloadBeadSounds } from '@/src/lib/abacus/bead-sounds';
import { colors, radius, spacing } from '@/src/theme';
import { useAppAppearance } from '@/src/theme/useAppAppearance';

const ROD_COUNT = 13;

export type RodState = {
  heaven: boolean;
  earth: number;
};

export type SorobanVariant = 'compact' | 'portrait' | 'landscape';

function rodValue(rod: RodState): number {
  return (rod.heaven ? 5 : 0) + rod.earth;
}

export function getSorobanTotal(rods: RodState[], decimalPlaces = 0): string {
  const raw = rods.map(rodValue).join('');
  if (decimalPlaces <= 0) return raw.replace(/^0+/, '') || '0';
  const padded = raw.padStart(decimalPlaces + 1, '0');
  const split = padded.length - decimalPlaces;
  const whole = padded.slice(0, split).replace(/^0+(?=\d)/, '') || '0';
  const frac = padded.slice(split).replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : whole;
}

export function getSorobanNumeric(rods: RodState[], decimalPlaces = 0): number {
  if (decimalPlaces <= 0) return parseInt(getSorobanTotal(rods), 10) || 0;
  return parseFloat(getSorobanTotal(rods, decimalPlaces)) || 0;
}

function emptyRods(): RodState[] {
  return Array.from({ length: ROD_COUNT }, () => ({ heaven: false, earth: 0 }));
}

/** Real soroban bead - biconical (two cones joined at the waist). */
function BiconicalBead({
  width,
  height,
  color,
  top,
  centerX,
  onPress,
  onPressIn,
}: {
  width: number;
  height: number;
  color: string;
  top: number;
  centerX: number;
  onPress: () => void;
  onPressIn?: () => void;
}) {
  const half = height / 2;
  const outerR = width / 2;
  const pinchR = Math.max(1, Math.round(width * 0.14));

  return (
    <Pressable
      onPress={onPress}
      onPressIn={onPressIn}
      style={[
        styles.biconicalBead,
        Platform.OS === 'web' && styles.biconicalBeadWeb,
        {
          width,
          height,
          top,
          left: centerX,
          marginLeft: -width / 2,
        },
      ]}
    >
      <View
        style={[
          styles.biconicalHalf,
          {
            width,
            height: half,
            backgroundColor: color,
            borderTopLeftRadius: outerR,
            borderTopRightRadius: outerR,
            borderBottomLeftRadius: pinchR,
            borderBottomRightRadius: pinchR,
          },
        ]}
      />
      <View
        style={[
          styles.biconicalHalf,
          styles.biconicalHalfBottom,
          {
            width,
            height: half,
            backgroundColor: color,
            borderBottomLeftRadius: outerR,
            borderBottomRightRadius: outerR,
            borderTopLeftRadius: pinchR,
            borderTopRightRadius: pinchR,
          },
        ]}
      />
      <View
        pointerEvents="none"
        style={[
          styles.biconicalRidge,
          {
            top: half - 0.5,
            width: width * 0.5,
            marginLeft: -(width * 0.25),
          },
        ]}
      />
    </Pressable>
  );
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
  /** Fractional rods on the right (shows a decimal point marker). */
  decimalPlaces?: number;
  /** Override rod digit color (use on light boards when app theme text is light). */
  rodValueColor?: string;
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
  decimalPlaces = 0,
  rodValueColor,
}: Props) {
  const { width: screenW, height: screenH } = useWindowDimensions();
  const { colors: appearance } = useAppAppearance();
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
  const [cursorFill, setCursorFill] = useState(BEAD_CURSOR_WOOD);
  const [cursorPos, setCursorPos] = useState({ x: 0, y: 0 });
  const [cursorVisible, setCursorVisible] = useState(false);
  const [cursorPressed, setCursorPressed] = useState(false);
  const onValueChangeRef = useRef(onValueChange);
  onValueChangeRef.current = onValueChange;

  const isLandscape = variant === 'landscape';
  const isWeb = Platform.OS === 'web';

  useEffect(() => {
    void preloadBeadSounds();
  }, []);

  useEffect(() => {
    if (!isWeb || typeof window === 'undefined') return;
    const onMouseUp = () => setCursorPressed(false);
    window.addEventListener('mouseup', onMouseUp);
    return () => window.removeEventListener('mouseup', onMouseUp);
  }, [isWeb]);

  const feedbackBead = useCallback((direction: 'up' | 'down') => {
    playBeadSound(direction);
    setCursorFill(beadCursorFill(direction));
  }, []);

  const onCursorPressIn = useCallback(() => {
    if (isWeb) setCursorPressed(true);
  }, [isWeb]);

  useEffect(() => {
    if (isControlled) return;
    setInternalRods(emptyRods());
  }, [resetKey, isControlled]);

  useEffect(() => {
    const display = getSorobanTotal(rods, decimalPlaces);
    onValueChangeRef.current?.(getSorobanNumeric(rods, decimalPlaces), display);
  }, [rods, decimalPlaces]);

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

  const pressHeaven = (rodIndex: number) => {
    const wasActive = rods[rodIndex].heaven;
    feedbackBead(wasActive ? 'down' : 'up');
    toggleHeaven(rodIndex);
  };

  const pressEarth = (rodIndex: number, beadIndex: number) => {
    const wasActive = beadIndex < rods[rodIndex].earth;
    feedbackBead(wasActive ? 'down' : 'up');
    tapEarth(rodIndex, beadIndex);
  };

  const onBoardMouseMove = useCallback(
    (e: { nativeEvent: { clientX?: number; clientY?: number } }) => {
      const { clientX, clientY } = e.nativeEvent;
      if (clientX == null || clientY == null) return;
      setCursorPos({ x: clientX, y: clientY });
    },
    [],
  );

  const clearBoard = () => {
    setRods(emptyRods());
  };

  const totalDisplay = useMemo(
    () => getSorobanTotal(rods, decimalPlaces),
    [rods, decimalPlaces],
  );

  const onWrapLayout = (e: { nativeEvent: { layout: { width: number } } }) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && (!isLandscape || embedded)) setContainerWidth(w);
  };

  const landscapePaneWidth =
    isLandscape && embedded ? containerWidth || layoutWidth : layoutWidth;

  const fitWidth = isLandscape
    ? landscapePaneWidth > 0
      ? embedded
        ? landscapePaneWidth
        : landscapePaneWidth - spacing.sm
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
    const landscapeFrameInset = 24;

    let rw = Math.max(embedded ? 16 : 20, Math.floor((fitWidth - boardPadding) / ROD_COUNT));
    let bw = rw * ROD_COUNT + boardPadding;

    if (bw > fitWidth && fitWidth > 0) {
      rw = Math.max(embedded ? 14 : 18, Math.floor((fitWidth - boardPadding) / ROD_COUNT));
      bw = rw * ROD_COUNT + boardPadding;
    }

    if (isLandscape && embedded && fitWidth > 0) {
      rw = Math.max(14, (fitWidth - landscapeFrameInset) / ROD_COUNT);
      bw = fitWidth;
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
  const fillLandscapePane = isLandscape && embedded;
  const contentShiftX = embedded && !isLandscape ? -8 : 0;
  const beadCenterX = rodWidth / 2;

  const kitContent = (
    <>
      <View
        style={[
          styles.board,
          isLandscape && styles.boardLandscape,
          fillLandscapePane && styles.boardLandscapeEmbedded,
          fitWidth > 0
            ? fillLandscapePane
              ? { width: '100%', maxWidth: fitWidth }
              : { width: boardWidth, maxWidth: fitWidth }
            : undefined,
          contentShiftX ? { marginLeft: contentShiftX } : undefined,
        ]}
        {...(isWeb
          ? {
              onMouseMove: onBoardMouseMove,
              onMouseEnter: () => setCursorVisible(true),
              onMouseLeave: () => setCursorVisible(false),
            }
          : {})}
      >
        {rods.map((rod, rodIndex) => {
          // Ones rod = rightmost integer place; decimal mark sits on that unit point.
          const onesIndex =
            decimalPlaces > 0 ? ROD_COUNT - 1 - decimalPlaces : ROD_COUNT - 1;
          const isUnitMarker = (ROD_COUNT - 1 - rodIndex) % 3 === 0;
          const showDecimal = decimalPlaces > 0 && rodIndex === onesIndex;
          // Yellow decimal replaces the white unit dot on the ones marker.
          const showUnitDot = isUnitMarker && !showDecimal;

          return (
          <View
            key={rodIndex}
            style={[
              styles.rod,
              fillLandscapePane
                ? { flex: 1, minWidth: 0, height: rodHeight }
                : { width: rodWidth, height: rodHeight },
              highlightRodIndex === rodIndex && styles.rodHighlight,
            ]}
          >
            {showDecimal ? (
              <View
                pointerEvents="none"
                style={[
                  styles.decimalMark,
                  { top: barTop - 3 },
                  embedded && styles.decimalMarkEmbedded,
                ]}
              />
            ) : null}
            <View
              style={[
                styles.rodLine,
                embedded && styles.rodLineEmbedded,
              ]}
            />
            {showUnitDot ? (
              <View
                style={[
                  styles.unitDot,
                  { top: barTop - 2 },
                  embedded && styles.unitDotEmbedded,
                ]}
              />
            ) : null}
            <View style={[styles.unitBar, { top: barTop }]} />

            <BiconicalBead
              width={beadW}
              height={beadH}
              color={colors.abacus.heavenBead}
              centerX={beadCenterX}
              top={rod.heaven ? barTop - beadH : 0}
              onPress={() => pressHeaven(rodIndex)}
              onPressIn={onCursorPressIn}
            />

            {[0, 1, 2, 3].map((beadIndex) => {
              const bottomStart = rodHeight - 4 * beadH;
              const activeStart = barTop + 2;
              const isActive = beadIndex < rod.earth;
              const top = isActive
                ? activeStart + beadIndex * beadH
                : bottomStart + beadIndex * beadH;
              return (
                <BiconicalBead
                  key={beadIndex}
                  width={beadW}
                  height={beadH}
                  color={colors.abacus.earthBead}
                  centerX={beadCenterX}
                  top={top}
                  onPress={() => pressEarth(rodIndex, beadIndex)}
                  onPressIn={onCursorPressIn}
                />
              );
            })}
          </View>
          );
        })}
      </View>

      <View
        style={[
          styles.valuesRow,
          fillLandscapePane && styles.valuesRowLandscapeEmbedded,
          fillLandscapePane
            ? { width: '100%', maxWidth: fitWidth || undefined, paddingHorizontal: rowInset }
            : {
                width: boardWidth,
                maxWidth: fitWidth || undefined,
                paddingHorizontal: rowInset,
              },
          contentShiftX ? { marginLeft: contentShiftX } : undefined,
        ]}
      >
        {rods.map((rod, i) => (
          <View
            key={i}
            style={[
              styles.rodValueBox,
              fillLandscapePane ? { flex: 1, minWidth: 0 } : { width: rodWidth },
            ]}
          >
            <Text
              style={[
                styles.rodValueText,
                // Landscape practice sits on dark surfaceElevated — navy is invisible there.
                // Teacher tutorial keeps a light board; pass rodValueColor={colors.navy}.
                {
                  color:
                    rodValueColor ??
                    (isLandscape || embedded ? appearance.text : colors.navy),
                },
                isLandscape && styles.rodValueTextLg,
                fillLandscapePane && styles.rodValueTextLandscapeEmbedded,
                embedded && rodWidth < 22 && styles.rodValueTextSm,
              ]}
            >
              {rodValue(rod)}
            </Text>
          </View>
        ))}
      </View>
    </>
  );

  return (
    <View
      style={[
        styles.wrap,
        isLandscape && styles.wrapLandscape,
        embedded && styles.wrapEmbedded,
        fillLandscapePane && styles.wrapLandscapeEmbedded,
      ]}
      onLayout={onWrapLayout}
    >
      {!isLandscape && !hideTitle ? <Text style={styles.title}>Interactive Soroban</Text> : null}

      {fillLandscapePane ? <View style={styles.kitBundle}>{kitContent}</View> : kitContent}

      {isWeb ? (
        <AbacusBeadCursor
          x={cursorPos.x}
          y={cursorPos.y}
          fill={cursorFill}
          pressed={cursorPressed}
          visible={cursorVisible}
        />
      ) : null}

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
  wrapLandscapeEmbedded: {
    alignItems: 'flex-start',
    alignSelf: 'stretch',
    justifyContent: 'center',
    padding: 0,
  },
  kitBundle: {
    width: '100%',
    alignSelf: 'flex-start',
    alignItems: 'flex-start',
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
    backgroundColor: colors.abacus.frame,
    borderWidth: 5,
    borderColor: colors.abacus.frameBorder,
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
  boardLandscapeEmbedded: {
    alignSelf: 'flex-start',
    paddingHorizontal: 4,
  },
  valuesRowLandscapeEmbedded: {
    alignSelf: 'flex-start',
    width: '100%',
  },
  rod: { position: 'relative' },
  rodHighlight: { backgroundColor: colors.abacus.highlight, borderRadius: 4 },
  rodLine: {
    position: 'absolute',
    left: '50%',
    marginLeft: -2,
    width: 4,
    height: '100%',
    backgroundColor: colors.abacus.rod,
  },
  rodLineEmbedded: {
    marginLeft: -3,
  },
  unitBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 5,
    backgroundColor: colors.abacus.rod,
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
  decimalMark: {
    position: 'absolute',
    left: '50%',
    marginLeft: -5,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#F5C96A',
    zIndex: 6,
  },
  unitDotEmbedded: {
    marginLeft: -5,
  },
  decimalMarkEmbedded: {
    marginLeft: -6,
  },
  biconicalBead: {
    position: 'absolute',
    zIndex: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.22,
    shadowRadius: 1.5,
    elevation: 2,
  },
  biconicalBeadWeb: {
    cursor: 'none',
  } as unknown as ViewStyle,
  biconicalHalf: {
    overflow: 'hidden',
  },
  biconicalHalfBottom: {
    marginTop: -0.5,
  },
  biconicalRidge: {
    position: 'absolute',
    left: '50%',
    height: 1,
    backgroundColor: 'rgba(0,0,0,0.12)',
    borderRadius: 1,
  },
  valuesRow: {
    flexDirection: 'row',
    marginTop: 6,
    alignSelf: 'center',
  },
  rodValueBox: { alignItems: 'center' },
  rodValueText: { fontSize: 14, fontWeight: '800', color: colors.navy },
  rodValueTextSm: { fontSize: 11 },
  rodValueTextLg: { fontSize: 15 },
  rodValueTextLandscapeEmbedded: {
    fontWeight: '800',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  footerLandscape: { marginTop: spacing.xs },
  valueBox: {
    backgroundColor: colors.abacus.valueBox,
    borderWidth: 1,
    borderColor: colors.abacus.borderLight,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.md,
  },
  valueLabel: { fontSize: 16, fontWeight: '600', color: colors.navy },
  valueLabelLg: { fontSize: 16 },
  valueNumber: { fontWeight: '800', color: colors.abacus.accent },
  clearBtn: {
    backgroundColor: colors.abacus.panelQuestion,
    borderWidth: 1,
    borderColor: colors.abacus.border,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: radius.md,
  },
  clearText: { color: colors.abacus.accentDark, fontWeight: '700', fontSize: 14 },
});
