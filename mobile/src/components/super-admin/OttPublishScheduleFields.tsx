import { StyleSheet, Text, View } from 'react-native';
import { OttFilterDropdown } from '@/src/components/ott/OttFilterDropdown';
import { MultiChipRow, SaDateField, SaField } from '@/src/components/super-admin/form-ui';
import {
  DEFAULT_OTT_PUBLISH_FORM,
  OTT_PUBLISH_MODE_OPTIONS,
  OTT_WEEKDAY_LABELS,
  type OttPublishMode,
  type OttPublishScheduleForm,
} from '@/src/lib/ott-publish-schedule';
import { colors } from '@/src/theme';

// Same choices as the web/Windows "Publish schedule" box.
export function OttPublishScheduleFields({
  value,
  onChange,
}: {
  value: OttPublishScheduleForm;
  onChange: (next: OttPublishScheduleForm) => void;
}) {
  const set = (patch: Partial<OttPublishScheduleForm>) => onChange({ ...value, ...patch });
  return (
    <View style={styles.box}>
      <Text style={styles.title}>Publish schedule</Text>
      <Text style={styles.hint}>
        Students see this video only inside the scheduled window. Super Admin can always preview.
      </Text>
      <OttFilterDropdown
        label="When"
        value={value.mode}
        options={OTT_PUBLISH_MODE_OPTIONS}
        onChange={(mode) => onChange({ ...DEFAULT_OTT_PUBLISH_FORM, mode: mode as OttPublishMode })}
      />
      {value.mode === 'once' ? (
        <>
          <SaDateField label="Go live on" value={value.publishDate} onChange={(d) => set({ publishDate: d })} />
          <SaField label="Go live at (HH:MM)" value={value.publishTime} onChangeText={(t) => set({ publishTime: t })} placeholder="09:00" keyboardType="numbers-and-punctuation" />
          <SaDateField label="Hide after (optional)" value={value.unpublishDate} onChange={(d) => set({ unpublishDate: d })} />
          {value.unpublishDate ? (
            <SaField label="Hide at (HH:MM)" value={value.unpublishTime} onChangeText={(t) => set({ unpublishTime: t })} placeholder="23:59" keyboardType="numbers-and-punctuation" />
          ) : null}
        </>
      ) : null}
      {value.mode === 'weekly' ? (
        <>
          <Text style={styles.label}>Days</Text>
          <MultiChipRow
            items={OTT_WEEKDAY_LABELS.map((label, day) => ({ id: String(day), label }))}
            selectedIds={value.daysOfWeek.map(String)}
            onToggle={(id) => {
              const day = Number(id);
              set({
                daysOfWeek: value.daysOfWeek.includes(day)
                  ? value.daysOfWeek.filter((d) => d !== day)
                  : [...value.daysOfWeek, day].sort((a, b) => a - b),
              });
            }}
          />
          <SaField label="Start time IST (HH:MM)" value={value.startTime} onChangeText={(t) => set({ startTime: t })} placeholder="09:00" keyboardType="numbers-and-punctuation" />
          <SaField label="End time IST (HH:MM)" value={value.endTime} onChangeText={(t) => set({ endTime: t })} placeholder="10:30" keyboardType="numbers-and-punctuation" />
          <SaDateField label="Active from (optional)" value={value.effectiveFrom} onChange={(d) => set({ effectiveFrom: d })} />
          <SaDateField label="Active until (optional)" value={value.effectiveUntil} onChange={(d) => set({ effectiveUntil: d })} />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 12, marginVertical: 8 },
  title: { fontSize: 14, fontWeight: '700', color: colors.text },
  hint: { fontSize: 11, color: colors.textMuted, marginTop: 2, marginBottom: 8 },
  label: { fontSize: 11, fontWeight: '700', color: colors.textMuted, marginBottom: 4, textTransform: 'uppercase' },
});
