import { TvFocusablePressable as Pressable } from '@/src/components/tv/TvFocusablePressable';
import { useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '@/constants/Colors';

export type OttFilterOption = {
  value: string;
  label: string;
};

type Props = {
  label: string;
  value: string;
  options: OttFilterOption[];
  onChange: (value: string) => void;
  variant?: 'light' | 'dark';
};

export function OttFilterDropdown({ label, value, options, onChange, variant = 'light' }: Props) {
  const isDark = variant === 'dark';
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const selected = options.find((o) => o.value === value) ?? options[0];

  const sheetMaxHeight = windowHeight * 0.68;
  const headerHeight = 52;
  const bottomPad = Math.max(insets.bottom, 12);
  const listMaxHeight = Math.max(160, sheetMaxHeight - headerHeight - bottomPad - 8);

  const pick = (next: string) => {
    onChange(next);
    setOpen(false);
  };

  return (
    <View style={styles.wrap}>
      <Text style={[styles.label, isDark && styles.labelDark]}>{label}</Text>
      <Pressable
        style={[styles.trigger, isDark && styles.triggerDark]}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${selected?.label || 'All'}`}
      >
        <Text style={[styles.triggerText, isDark && styles.triggerTextDark]} numberOfLines={1}>
          {selected?.label || 'All'}
        </Text>
        <Ionicons name="chevron-down" size={16} color={isDark ? '#94a3b8' : Colors.muted} />
      </Pressable>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFillObject} onPress={() => setOpen(false)} />
          <View style={[styles.sheet, { maxHeight: sheetMaxHeight, paddingBottom: bottomPad }]}>
            <View style={styles.sheetHead}>
              <Text style={styles.sheetTitle}>{label}</Text>
              <Pressable onPress={() => setOpen(false)} hitSlop={10}>
                <Ionicons name="close" size={22} color={Colors.textSecondary} />
              </Pressable>
            </View>
            <ScrollView
              style={{ maxHeight: listMaxHeight }}
              contentContainerStyle={styles.sheetListContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator
              nestedScrollEnabled
              bounces
            >
              {options.map((opt) => {
                const active = opt.value === value;
                return (
                  <Pressable
                    key={`${label}-${opt.value}`}
                    style={[styles.option, active && styles.optionActive]}
                    onPress={() => pick(opt.value)}
                  >
                    <Text style={[styles.optionText, active && styles.optionTextActive]} numberOfLines={2}>
                      {opt.label}
                    </Text>
                    {active ? <Ionicons name="checkmark" size={18} color={Colors.primary} /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    minWidth: 0,
    gap: 4,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  labelDark: { color: '#94a3b8' },
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    minHeight: 42,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  triggerDark: {
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  triggerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: Colors.text,
  },
  triggerTextDark: { color: '#fff' },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: Colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  sheetTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: Colors.text,
  },
  sheetListContent: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 12,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 10,
    marginBottom: 4,
  },
  optionActive: {
    backgroundColor: Colors.surfaceSubtle,
  },
  optionText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '500',
    color: Colors.text,
  },
  optionTextActive: {
    fontWeight: '700',
    color: Colors.primary,
  },
});
