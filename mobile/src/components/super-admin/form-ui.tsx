import type { ReactNode } from 'react';
import { useEffect } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  OTHER_DISTRICT,
  STATE_OPTIONS,
  districtPickerItems,
  getDistrictsForState,
} from '@/src/lib/india-locations';
import { OttFilterDropdown } from '@/src/components/ott/OttFilterDropdown';
import { colors, radius, spacing } from '@/src/theme';

export function SaField({
  label,
  value,
  onChangeText,
  placeholder,
  secureTextEntry,
  multiline,
  keyboardType,
  autoCapitalize,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  secureTextEntry?: boolean;
  multiline?: boolean;
  keyboardType?: 'default' | 'email-address' | 'numeric';
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.input, multiline && styles.inputMulti]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        secureTextEntry={secureTextEntry}
        multiline={multiline}
        keyboardType={keyboardType}
        autoCapitalize={
          autoCapitalize ?? (keyboardType === 'email-address' ? 'none' : 'sentences')
        }
      />
    </View>
  );
}

export function SaButton({
  label,
  onPress,
  variant = 'primary',
  disabled,
  loading,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'outline' | 'danger';
  disabled?: boolean;
  loading?: boolean;
}) {
  const vStyle =
    variant === 'danger'
      ? styles.btnDanger
      : variant === 'outline'
        ? styles.btnOutline
        : styles.btnPrimary;
  const tStyle =
    variant === 'outline'
      ? styles.btnTextOutline
      : variant === 'danger'
        ? styles.btnTextDanger
        : styles.btnTextPrimary;
  return (
    <Pressable
      style={[styles.btn, vStyle, (disabled || loading) && styles.btnDisabled]}
      onPress={onPress}
      disabled={disabled || loading}
    >
      {loading ? (
        <ActivityIndicator color={variant === 'outline' ? colors.emerald : colors.white} />
      ) : (
        <Text style={tStyle}>{label}</Text>
      )}
    </Pressable>
  );
}

export function MultiChipRow({
  items,
  selectedIds,
  onToggle,
}: {
  items: { id: string; label: string; key?: string }[];
  selectedIds: string[];
  onToggle: (id: string) => void;
}) {
  const set = new Set(selectedIds);
  return (
    <View style={styles.chipRow}>
      {items.map((item, index) => {
        const active = set.has(item.id);
        const reactKey = item.key ?? `${item.id}__${index}`;
        return (
          <Pressable
            key={reactKey}
            style={[styles.chip, active && styles.chipActive]}
            onPress={() => onToggle(item.id)}
          >
            <Text style={[styles.chipText, active && styles.chipTextActive]}>{item.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ChipRow({
  items,
  selected,
  onSelect,
}: {
  items: { id: string; label: string; key?: string }[];
  selected: string;
  onSelect: (id: string) => void;
}) {
  return (
    <View style={styles.chipRow}>
      {items.map((item, index) => {
        const active = selected === item.id;
        const reactKey = item.key ?? `${item.id}__${index}`;
        return (
          <Pressable
            key={reactKey}
            style={[styles.chip, active && styles.chipActive]}
            onPress={() => onSelect(item.id)}
          >
            <Text style={[styles.chipText, active && styles.chipTextActive]}>{item.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SaMessage({ text, type = 'info' }: { text: string; type?: 'info' | 'error' | 'ok' }) {
  if (!text) return null;
  const bg =
    type === 'error' ? '#fef2f2' : type === 'ok' ? '#ecfdf5' : '#eff6ff';
  const fg =
    type === 'error' ? colors.danger : type === 'ok' ? colors.emeraldDark : '#1e3a5f';
  return (
    <View style={[styles.msg, { backgroundColor: bg }]}>
      <Text style={{ color: fg, fontSize: 13 }}>{text}</Text>
    </View>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <Text style={styles.section}>{children}</Text>;
}

export function SaLocationFields({
  state,
  onStateChange,
  district,
  onDistrictChange,
  customDistrict,
  onCustomDistrictChange,
  city,
  onCityChange,
}: {
  state: string;
  onStateChange: (value: string) => void;
  district: string;
  onDistrictChange: (value: string) => void;
  customDistrict: string;
  onCustomDistrictChange: (value: string) => void;
  city: string;
  onCityChange: (value: string) => void;
}) {
  const districtItems = districtPickerItems(state);
  const showCustomDistrict = district === OTHER_DISTRICT || (!districtItems.length && !!state);
  const hasDistrictList = districtItems.length > 0;

  useEffect(() => {
    if (!state) return;
    if (!district) return;
    if (district === OTHER_DISTRICT) return;
    const list = getDistrictsForState(state);
    if (list.length && !list.includes(district)) {
      onDistrictChange('');
    }
  }, [state, district, onDistrictChange]);

  return (
    <>
      <Text style={styles.sectionHeadInline}>Location (required)</Text>
      <OttFilterDropdown
        label="State *"
        value={state}
        options={STATE_OPTIONS.map((s) => ({ value: s, label: s }))}
        onChange={(next) => {
          onStateChange(next);
          onDistrictChange('');
          onCustomDistrictChange('');
        }}
      />
      {state && hasDistrictList ? (
        <OttFilterDropdown
          label="District *"
          value={district}
          options={districtItems.map((d) => ({ value: d.id, label: d.label }))}
          onChange={onDistrictChange}
        />
      ) : null}
      {showCustomDistrict ? (
        <SaField
          label={hasDistrictList ? 'District name *' : 'District *'}
          value={customDistrict}
          onChangeText={onCustomDistrictChange}
          placeholder="Enter district name"
        />
      ) : null}
      <SaField label="City *" value={city} onChangeText={onCityChange} placeholder="e.g. Hyderabad" />
    </>
  );
}

const styles = StyleSheet.create({
  field: { marginBottom: spacing.sm },
  label: { fontSize: 11, fontWeight: '700', color: colors.textMuted, marginBottom: 4, textTransform: 'uppercase' },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  inputMulti: { minHeight: 72, textAlignVertical: 'top' },
  btn: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: radius.md,
    alignItems: 'center',
    marginTop: 4,
  },
  btnPrimary: { backgroundColor: colors.navy },
  btnOutline: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  btnDanger: { backgroundColor: colors.danger, borderWidth: 1, borderColor: colors.danger },
  btnTextDanger: { color: colors.white, fontWeight: '700', fontSize: 14 },
  btnDisabled: { opacity: 0.5 },
  btnTextPrimary: { color: colors.white, fontWeight: '700', fontSize: 14 },
  btnTextOutline: { color: colors.navy, fontWeight: '700', fontSize: 14 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderMint,
    backgroundColor: colors.surface,
    shadowColor: colors.navy,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  chipActive: {
    backgroundColor: colors.navy,
    borderColor: colors.navy,
    shadowOpacity: 0.12,
  },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.text },
  chipTextActive: { color: colors.white },
  msg: {
    marginVertical: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
  },
  section: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.navy,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  sectionHeadInline: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.navy,
    marginTop: spacing.sm,
    marginBottom: 4,
  },
  miniLabel: { fontSize: 11, fontWeight: '700', color: colors.textMuted, marginTop: 4 },
});
