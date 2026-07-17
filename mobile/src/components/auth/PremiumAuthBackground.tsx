import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

type Props = {
  children: React.ReactNode;
  /** Kept for API compatibility with keyboard-open callers. */
  hideDecorations?: boolean;
};

/**
 * Premium light SkillHour auth canvas -
 * warm ivory base, soft navy/orange ambient glow (streaming-style depth).
 */
export function PremiumAuthBackground({ children }: Props) {
  const drift = useRef(new Animated.Value(0)).current;
  const glow = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const driftLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(drift, {
          toValue: 1,
          duration: 11000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(drift, {
          toValue: 0,
          duration: 11000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    const glowLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(glow, {
          toValue: 1,
          duration: 5200,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(glow, {
          toValue: 0,
          duration: 5200,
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
    outputRange: [0, 14],
  });
  const glowOpacity = glow.interpolate({
    inputRange: [0, 1],
    outputRange: [0.4, 0.72],
  });

  return (
    <View style={styles.root}>
      <LinearGradient
        colors={['#FAF8F4', '#F5F1EA', '#EEF2F8', '#F8F6F1']}
        locations={[0, 0.35, 0.72, 1]}
        style={StyleSheet.absoluteFill}
      />

      <Animated.View
        style={[
          styles.orb,
          styles.orbOrange,
          { opacity: glowOpacity, transform: [{ translateY: orbShift }] },
        ]}
      />
      <Animated.View
        style={[
          styles.orb,
          styles.orbNavy,
          {
            opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.28, 0.48] }),
            transform: [{ translateY: Animated.multiply(orbShift, -1) }],
          },
        ]}
      />

      <LinearGradient
        colors={['rgba(255,255,255,0.55)', 'transparent', 'rgba(26,53,87,0.04)']}
        locations={[0, 0.45, 1]}
        style={styles.vignette}
        pointerEvents="none"
      />

      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#F8F6F1',
  },
  orb: {
    position: 'absolute',
    borderRadius: 999,
  },
  orbOrange: {
    width: 300,
    height: 300,
    top: -100,
    right: -80,
    backgroundColor: 'rgba(232, 140, 48, 0.16)',
  },
  orbNavy: {
    width: 340,
    height: 340,
    bottom: -140,
    left: -110,
    backgroundColor: 'rgba(26, 53, 87, 0.1)',
  },
  vignette: {
    ...StyleSheet.absoluteFillObject,
  },
});
