import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { darkAppearance } from '@/src/theme/app-appearance';

type Props = {
  children: React.ReactNode;
  /** Kept for API compatibility with keyboard-open callers. */
  hideDecorations?: boolean;
};

/**
 * Premium dark auth canvas - navy base, soft gold/blue ambient glow.
 * Login is always dark (Super Admin uses ForceLightMode separately).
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
    outputRange: [0.35, 0.65],
  });

  return (
    <View style={styles.root}>
      <LinearGradient
        colors={['#0C1628', '#101B2D', '#15243A', '#101B2D']}
        locations={[0, 0.35, 0.72, 1]}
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
            opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.25, 0.45] }),
            transform: [{ translateY: Animated.multiply(orbShift, -1) }],
          },
        ]}
      />

      <LinearGradient
        colors={['rgba(255,255,255,0.04)', 'transparent', 'rgba(0,0,0,0.35)']}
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
    backgroundColor: darkAppearance.bg,
  },
  orb: {
    position: 'absolute',
    borderRadius: 999,
  },
  orbGold: {
    width: 300,
    height: 300,
    top: -100,
    right: -80,
    backgroundColor: 'rgba(212, 175, 90, 0.14)',
  },
  orbBlue: {
    width: 340,
    height: 340,
    bottom: -140,
    left: -110,
    backgroundColor: 'rgba(91, 143, 212, 0.12)',
  },
  vignette: {
    ...StyleSheet.absoluteFillObject,
  },
});
