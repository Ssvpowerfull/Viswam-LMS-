import type { ReactNode } from 'react';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  OTHER_DISTRICT,
  STATE_OPTIONS,
  districtPickerItems,
  getDistrictsForState,
} from '@/src/lib/india-locations';
import { OttFilterDropdown } from '@/src/components/ott/OttFilterDropdown';
import { colors, radius, spacing } from '@/src/theme';

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTH_LABELS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function parseYmd(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || '').trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return dt;
}

function toYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDisplayDate(ymd: string): string {
  const dt = parseYmd(ymd);
  if (!dt) return ymd || 'Select date';
  return dt.toLocaleDateString(undefined, {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function daysInMonth(year: number, monthIndex: number) {
  return new Date(year, monthIndex + 1, 0).getDate();
}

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
  keyboardType?: 'default' | 'email-address' | 'numeric' | 'phone-pad' | 'number-pad';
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

/** JS calendar date field that stores YYYY-MM-DD (no native module). */
export function SaDateField({
  label,
  value,
  onChange,
  placeholder = 'Select date',
  minimumDate,
  maximumDate,
  allowClear = true,
}: {
  label: string;
  value: string;
  onChange: (ymd: string) => void;
  placeholder?: string;
  minimumDate?: Date;
  maximumDate?: Date;
  allowClear?: boolean;
}) {
  const selected = parseYmd(value);
  const initial = selected || new Date();
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(initial.getFullYear());
  const [viewMonth, setViewMonth] = useState(initial.getMonth());

  useEffect(() => {
    if (!open) return;
    const base = parseYmd(value) || new Date();
    setViewYear(base.getFullYear());
    setViewMonth(base.getMonth());
  }, [open, value]);

  const cells = useMemo(() => {
    const firstDow = new Date(viewYear, viewMonth, 1).getDay();
    const count = daysInMonth(viewYear, viewMonth);
    const out: Array<{ key: string; day: number | null; date?: Date }> = [];
    for (let i = 0; i < firstDow; i++) out.push({ key: `e-${i}`, day: null });
    for (let d = 1; d <= count; d++) {
      out.push({
        key: `d-${d}`,
        day: d,
        date: new Date(viewYear, viewMonth, d),
      });
    }
    while (out.length % 7 !== 0) out.push({ key: `t-${out.length}`, day: null });
    return out;
  }, [viewYear, viewMonth]);

  const shiftMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const isDisabled = (date: Date) => {
    const t = startOfDay(date);
    if (minimumDate && t < startOfDay(minimumDate)) return true;
    if (maximumDate && t > startOfDay(maximumDate)) return true;
    return false;
  };

  if (Platform.OS === 'web') {
    return (
      <View style={styles.field}>
        <Text style={styles.label}>{label}</Text>
        <TextInput
          style={styles.input}
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor={colors.textMuted}
          // @ts-expect-error react-native-web supports type="date"
          type="date"
        />
      </View>
    );
  }

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.dateBtn}>
        <Pressable
          style={styles.dateBtnMain}
          onPress={() => setOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={label}
        >
          <Ionicons name="calendar-outline" size={18} color={colors.navy} />
          <Text style={[styles.dateBtnText, !value && styles.dateBtnPlaceholder]} numberOfLines={1}>
            {value ? formatDisplayDate(value) : placeholder}
          </Text>
        </Pressable>
        {allowClear && value ? (
          <Pressable
            hitSlop={8}
            onPress={() => onChange('')}
            accessibilityLabel="Clear date"
            style={styles.dateClear}
          >
            <Ionicons name="close-circle" size={18} color={colors.textMuted} />
          </Pressable>
        ) : (
          <Pressable onPress={() => setOpen(true)} hitSlop={8} style={styles.dateClear}>
            <Ionicons name="chevron-down" size={16} color={colors.textMuted} />
          </Pressable>
        )}
      </View>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.dateOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
          <View style={styles.dateSheet}>
            <View style={styles.dateSheetHeader}>
              <Text style={styles.dateSheetTitle}>{label}</Text>
              <Pressable onPress={() => setOpen(false)}>
                <Text style={styles.dateDone}>Close</Text>
              </Pressable>
            </View>

            <View style={styles.calNav}>
              <Pressable style={styles.calNavBtn} onPress={() => shiftMonth(-1)} accessibilityLabel="Previous month">
                <Ionicons name="chevron-back" size={20} color={colors.navy} />
              </Pressable>
              <Text style={styles.calMonthLabel}>
                {MONTH_LABELS[viewMonth]} {viewYear}
              </Text>
              <Pressable style={styles.calNavBtn} onPress={() => shiftMonth(1)} accessibilityLabel="Next month">
                <Ionicons name="chevron-forward" size={20} color={colors.navy} />
              </Pressable>
            </View>

            <View style={styles.calWeekRow}>
              {WEEKDAYS.map((w) => (
                <Text key={w} style={styles.calWeekday}>
                  {w}
                </Text>
              ))}
            </View>

            <View style={styles.calGrid}>
              {cells.map((cell) => {
                if (cell.day == null || !cell.date) {
                  return <View key={cell.key} style={styles.calCell} />;
                }
                const disabled = isDisabled(cell.date);
                const selectedDay = selected && startOfDay(selected) === startOfDay(cell.date);
                const isToday = startOfDay(new Date()) === startOfDay(cell.date);
                return (
                  <Pressable
                    key={cell.key}
                    disabled={disabled}
                    style={[
                      styles.calCell,
                      styles.calDay,
                      selectedDay && styles.calDaySelected,
                      isToday && !selectedDay && styles.calDayToday,
                      disabled && styles.calDayDisabled,
                    ]}
                    onPress={() => {
                      onChange(toYmd(cell.date!));
                      setOpen(false);
                    }}
                  >
                    <Text
                      style={[
                        styles.calDayText,
                        selectedDay && styles.calDayTextSelected,
                        disabled && styles.calDayTextDisabled,
                      ]}
                    >
                      {cell.day}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      </Modal>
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
  variant?: 'primary' | 'secondary' | 'outline' | 'danger';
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
  dateBtn: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
  },
  dateBtnMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
  },
  dateClear: { paddingVertical: 4 },
  dateBtnText: { flex: 1, fontSize: 14, color: colors.text, fontWeight: '600' },
  dateBtnPlaceholder: { color: colors.textMuted, fontWeight: '500' },
  dateOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  dateSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingBottom: 24,
    paddingTop: 12,
  },
  dateSheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  dateSheetTitle: { fontSize: 15, fontWeight: '800', color: colors.navy },
  dateDone: { fontSize: 15, fontWeight: '700', color: colors.emerald },
  calNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    marginBottom: 8,
  },
  calNavBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F1F5F9',
  },
  calMonthLabel: { fontSize: 15, fontWeight: '800', color: colors.navy },
  calWeekRow: { flexDirection: 'row', paddingHorizontal: 8, marginBottom: 4 },
  calWeekday: {
    width: `${100 / 7}%`,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
  },
  calGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 8, paddingBottom: 8 },
  calCell: {
    width: `${100 / 7}%`,
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calDay: { borderRadius: 999 },
  calDaySelected: { backgroundColor: colors.navy },
  calDayToday: { borderWidth: 1, borderColor: colors.navy },
  calDayDisabled: { opacity: 0.35 },
  calDayText: { fontSize: 14, fontWeight: '600', color: colors.text },
  calDayTextSelected: { color: colors.white },
  calDayTextDisabled: { color: colors.textMuted },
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
