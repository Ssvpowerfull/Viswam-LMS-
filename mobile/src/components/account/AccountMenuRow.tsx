import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Ionicons } from '@expo/vector-icons';

import { useAppAppearance } from '@/src/theme/useAppAppearance';



type Props = {

  icon: keyof typeof Ionicons.glyphMap;

  label: string;

  subtitle?: string;

  destructive?: boolean;

  onPress: () => void;

  isLast?: boolean;

};



export function AccountMenuRow({

  icon,

  label,

  subtitle,

  destructive = false,

  onPress,

  isLast = false,

}: Props) {

  const { colors } = useAppAppearance();



  return (

    <Pressable

      style={({ pressed }) => [

        styles.row,

        !isLast && { borderBottomWidth: 1, borderBottomColor: colors.border },

        pressed && styles.rowPressed,

      ]}

      onPress={onPress}

      accessibilityRole="button"

      accessibilityLabel={label}

    >

      <View

        style={[

          styles.iconWrap,

          {

            backgroundColor: destructive ? 'rgba(248, 113, 113, 0.12)' : colors.chipBg,

            borderColor: destructive ? 'rgba(248, 113, 113, 0.35)' : colors.border,

          },

        ]}

      >

        <Ionicons name={icon} size={20} color={destructive ? colors.danger : colors.accent} />

      </View>

      <View style={styles.textWrap}>

        <Text style={[styles.label, { color: destructive ? colors.danger : colors.text }]}>{label}</Text>

        {subtitle ? <Text style={[styles.subtitle, { color: colors.textMuted }]}>{subtitle}</Text> : null}

      </View>

      {!destructive ? (

        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />

      ) : null}

    </Pressable>

  );

}



const styles = StyleSheet.create({

  row: {

    flexDirection: 'row',

    alignItems: 'center',

    gap: 14,

    paddingVertical: 16,

    paddingHorizontal: 4,

  },

  rowPressed: {

    opacity: 0.75,

  },

  iconWrap: {

    width: 40,

    height: 40,

    borderRadius: 12,

    borderWidth: 1,

    alignItems: 'center',

    justifyContent: 'center',

  },

  textWrap: {

    flex: 1,

    gap: 2,

  },

  label: {

    fontSize: 16,

    fontWeight: '700',

  },

  subtitle: {

    fontSize: 12,

  },

});

