import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';

const PRODUCTS = [
  'EEL',
  'IIT Prime',
  'IIT Risers',
  'IIT Winners',
  'Financial Literacy & Entrepreneurship',
  'Reasoning & Aptitude',
];

const FLOAT_ICONS: Array<{ name: keyof typeof Ionicons.glyphMap; top: `${number}%`; left: `${number}%` }> = [
  { name: 'book-outline', top: '12%', left: '8%' },
  { name: 'school-outline', top: '22%', left: '82%' },
  { name: 'bulb-outline', top: '68%', left: '10%' },
  { name: 'calculator-outline', top: '78%', left: '86%' },
  { name: 'planet-outline', top: '44%', left: '92%' },
];

type Props = {
  children: React.ReactNode;
  /** Hide bottom product chips when the keyboard is open. */
  hideDecorations?: boolean;
};

/** Cinematic dark backdrop with soft gradients and educational motifs. */
export function PremiumAuthBackground({ children, hideDecorations = false }: Props) {
  const drift = useRef(new Animated.Value(0)).current;
  const glow = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const driftLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(drift, {
          toValue: 1,
          duration: 9000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(drift, {
          toValue: 0,
          duration: 9000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    const glowLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(glow, {
          toValue: 1,
          duration: 4200,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(glow, {
          toValue: 0,
          duration: 4200,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    );
    driftLoop.start();
    glowLoop.start();
    return () => {
      driftLoop.stop();
      glowLoop.stop();
    };
  }, [drift, glow]);

  const orbShift = drift.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 18],
  });
  const glowOpacity = glow.interpolate({
    inputRange: [0, 1],
    outputRange: [0.35, 0.65],
  });

  return (
    <View style={styles.root}>
      <LinearGradient
        colors={['#050A14', '#0C1830', '#142847', '#0A1220']}
        locations={[0, 0.35, 0.7, 1]}
        style={StyleSheet.absoluteFill}
      />

      <Animated.View
        style={[
          styles.orb,
          styles.orbGold,
          { opacity: glowOpacity, transform: [{ translateY: orbShift }] },
        ]}
      />
      <Animated.View
        style={[
          styles.orb,
          styles.orbBlue,
          {
            opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.25, 0.5] }),
            transform: [{ translateY: Animated.multiply(orbShift, -1) }],
          },
        ]}
      />

      <View style={styles.grid} pointerEvents="none">
        {Array.from({ length: 6 }).map((_, row) => (
          <View key={`row-${row}`} style={styles.gridRow}>
            {Array.from({ length: 4 }).map((__, col) => (
              <View key={`cell-${row}-${col}`} style={styles.gridCell} />
            ))}
          </View>
        ))}
      </View>

      {FLOAT_ICONS.map((icon) => (
        <View key={icon.name} style={[styles.floatIcon, { top: icon.top, left: icon.left }]}>
          <Ionicons name={icon.name} size={28} color="rgba(255,255,255,0.06)" />
        </View>
      ))}

      {!hideDecorations ? (
        <View style={styles.productRail} pointerEvents="none">
          {PRODUCTS.map((product) => (
            <View key={product} style={styles.productChip}>
              <Text style={styles.productText}>{product}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#050A14',
  },
  orb: {
    position: 'absolute',
    borderRadius: 999,
  },
  orbGold: {
    width: 280,
    height: 280,
    top: -80,
    right: -60,
    backgroundColor: 'rgba(184, 151, 58, 0.22)',
  },
  orbBlue: {
    width: 320,
    height: 320,
    bottom: -120,
    left: -100,
    backgroundColor: 'rgba(46, 120, 200, 0.18)',
  },
  grid: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0.04,
    justifyContent: 'space-evenly',
    paddingHorizontal: 24,
  },
  gridRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  gridCell: {
    width: 1,
    height: 48,
    backgroundColor: '#fff',
  },
  floatIcon: {
    position: 'absolute',
  },
  productRail: {
    position: 'absolute',
    bottom: 24,
    left: 16,
    right: 16,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    opacity: 0.4,
  },
  productChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  productText: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
});
