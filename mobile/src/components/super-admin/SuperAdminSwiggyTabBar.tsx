import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from 'expo-router';
import type { BottomTabBarProps } from "expo-router/js-tabs";
import { activateBottomTab, tabDescriptorNav } from '@/src/navigation/activate-tab';
import { Colors } from '@/constants/Colors';

/** Classical light tab bar - ivory + navy + gold accent */
export function SuperAdminSwiggyTabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps & Pick<Parameters<typeof activateBottomTab>[0], 'emitter' | 'navigateToTab'>) {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, 8);

  return (
    <View style={[styles.wrap, { paddingBottom: bottom }]}>
      <View style={styles.bar}>
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const label =
            options.tabBarLabel !== undefined
              ? String(options.tabBarLabel)
              : options.title !== undefined
                ? String(options.title)
                : route.name;

          const isFocused = state.index === index;
          const color = isFocused ? Colors.primary : Colors.muted;

          const onPress = () => {
            activateBottomTab({
              route,
              isFocused,
              emitter,
              navigateToTab,
              navigation: tabDescriptorNav(descriptors, route.key) ?? navigation,
            });
          };

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              style={[styles.item, isFocused && styles.itemActive]}
              accessibilityRole="button"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={label}
            >
              {options.tabBarIcon?.({
                focused: isFocused,
                color,
                size: 22,
              })}
              <Text style={[styles.label, { color }, isFocused && styles.labelActive]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: Colors.background,
    paddingTop: 6,
    paddingHorizontal: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.border,
  },
  bar: {
    flexDirection: 'row',
    backgroundColor: Colors.surface,
    borderRadius: 14,
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderWidth: 1,
    borderColor: Colors.border,
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.07,
    shadowRadius: 8,
    elevation: 3,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    borderRadius: 10,
    gap: 2,
  },
  itemActive: {
    backgroundColor: Colors.accentLight,
  },
  label: {
    fontSize: 10,
    fontWeight: '600',
  },
  labelActive: {
    fontWeight: '800',
  },
});
