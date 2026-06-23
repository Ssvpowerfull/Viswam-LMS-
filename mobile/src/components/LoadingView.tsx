import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Ionicons } from '@expo/vector-icons';

import { Colors } from '@/constants/Colors';

import { useAppAppearance } from '@/src/theme/useAppAppearance';



type Props = {

  label?: string;

  icon?: keyof typeof Ionicons.glyphMap;

  /** auto = follow Account appearance setting */

  variant?: 'light' | 'dark' | 'auto';

};



export function LoadingView({ label = 'Loading…', icon, variant = 'auto' }: Props) {

  const { isDark, colors } = useAppAppearance();

  const useDark = variant === 'dark' || (variant === 'auto' && isDark);

  const accent = useDark ? colors.accent : Colors.primary;

  const bg = useDark ? colors.bg : Colors.background;

  const textColor = useDark ? colors.textMuted : Colors.muted;



  return (

    <View style={[styles.wrap, { backgroundColor: bg }]}>

      {icon ? (

        <Ionicons name={icon} size={36} color={accent} style={styles.icon} />

      ) : null}

      <ActivityIndicator size="large" color={accent} />

      <Text style={[styles.label, { color: textColor }]}>{label}</Text>

    </View>

  );

}



const styles = StyleSheet.create({

  wrap: {

    flex: 1,

    alignItems: 'center',

    justifyContent: 'center',

    gap: 12,

  },

  icon: { opacity: 0.45, marginBottom: 4 },

  label: { fontSize: 14 },

});


