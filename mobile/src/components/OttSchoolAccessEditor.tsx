import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { colors, radius, spacing } from '@/src/theme';
import {
  type OttRestrictionsPayload,
  type OttRestrictionRule,
  newRuleId,
  isVideoHidden,
  isClassHidden,
  toggleInList,
  groupVideosByClass,
  type VideoForAccess,
} from '@/src/lib/ott-restrictions';

type Props = {
  restrictions: OttRestrictionsPayload;
  videos: VideoForAccess[];
  onChange: (next: OttRestrictionsPayload) => void;
};

export function OttSchoolAccessEditor({ restrictions, videos, onChange }: Props) {
  const ca = restrictions.contentAccess || {};
  const rules = restrictions.rules || [];
  const sections = useMemo(() => groupVideosByClass(videos), [videos]);

  const patchCA = (patch: Partial<typeof ca>) => {
    onChange({ ...restrictions, contentAccess: { ...ca, mode: 'blocklist', ...patch } });
  };

  const toggleVideo = (id: string, hide: boolean) => {
    patchCA({ hiddenVideos: toggleInList(ca.hiddenVideos || [], id, hide) });
  };

  const toggleClass = (classKey: string, hide: boolean) => {
    const section = sections.find((s) => s.classKey === classKey);
    let hiddenVideos = [...(ca.hiddenVideos || [])];
    if (section) {
      for (const v of section.videos) {
        hiddenVideos = toggleInList(hiddenVideos, v._id, hide);
      }
      if (!hide) {
        hiddenVideos = hiddenVideos.filter(
          (id) => !section.videos.some((v) => String(v._id) === String(id)),
        );
      }
    }
    patchCA({
      hiddenClasses: toggleInList(ca.hiddenClasses || [], classKey, hide),
      hiddenVideos,
    });
  };

  const addRule = () => {
    const next: OttRestrictionRule = {
      id: newRuleId(),
      name: `Rule ${rules.length + 1}`,
      enabled: true,
      hiddenVideoIds: [],
      hiddenClassNumbers: [],
      hiddenSubjectIds: [],
    };
    onChange({ ...restrictions, rules: [...rules, next] });
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.hint}>
        <Text style={styles.hintTitle}>Hide content from this school</Text>
        <Text style={styles.hintSub}>
          Only videos for this school&apos;s licensed products and classes are listed. Hide a class or
          video to block students from seeing it.
        </Text>
      </View>

      {sections.map((section) => {
        const classHidden = isClassHidden(section.classKey, ca, rules);
        return (
          <View key={section.classKey} style={styles.section}>
            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>{section.label}</Text>
              <Pressable
                style={[styles.chipBtn, classHidden && styles.chipBtnDanger]}
                onPress={() => toggleClass(section.classKey, !classHidden)}
              >
                <Text style={[styles.chipBtnText, classHidden && styles.chipBtnTextOn]}>
                  {classHidden ? 'Unhide class' : 'Hide class'}
                </Text>
              </Pressable>
            </View>
            {section.videos.map((v) => {
              const hidden = classHidden || isVideoHidden(v._id, ca, rules);
              return (
                <View key={v._id} style={styles.row}>
                  <Text style={[styles.rowTitle, hidden && styles.rowHidden]} numberOfLines={2}>
                    {v.title}
                  </Text>
                  <Pressable
                    style={[styles.miniBtn, hidden && styles.miniBtnDanger]}
                    onPress={() => toggleVideo(v._id, !hidden)}
                    disabled={classHidden}
                  >
                    <Text style={styles.miniBtnText}>{hidden ? 'Hidden' : 'Visible'}</Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        );
      })}

      <Pressable style={styles.addRule} onPress={addRule}>
        <Text style={styles.addRuleText}>+ Add restriction rule</Text>
      </Pressable>

      {rules.map((rule) => (
        <View key={rule.id} style={styles.ruleCard}>
          <TextInput
            style={styles.ruleInput}
            value={rule.name}
            onChangeText={(name) =>
              onChange({
                ...restrictions,
                rules: rules.map((r) => (r.id === rule.id ? { ...r, name } : r)),
              })
            }
            placeholder="Rule name"
            placeholderTextColor={colors.textMuted}
          />
          <View style={styles.ruleRow}>
            <Text style={styles.ruleLabel}>Active</Text>
            <Switch
              value={rule.enabled}
              onValueChange={(enabled) =>
                onChange({
                  ...restrictions,
                  rules: rules.map((r) => (r.id === rule.id ? { ...r, enabled } : r)),
                })
              }
              trackColor={{ true: colors.emerald }}
            />
          </View>
          <Text style={styles.ruleVideoHint}>Tap videos to hide under this rule:</Text>
          <View style={styles.pillWrap}>
            {videos.map((v) => {
              const hid = (rule.hiddenVideoIds || []).includes(String(v._id));
              return (
                <Pressable
                  key={`${rule.id}-${v._id}`}
                  style={[styles.pill, hid && styles.pillOn]}
                  onPress={() =>
                    onChange({
                      ...restrictions,
                      rules: rules.map((r) =>
                        r.id === rule.id
                          ? {
                              ...r,
                              hiddenVideoIds: toggleInList(r.hiddenVideoIds || [], v._id, !hid),
                            }
                          : r,
                      ),
                    })
                  }
                >
                  <Text style={[styles.pillText, hid && styles.pillTextOn]} numberOfLines={2}>
                    {v.title || 'Untitled'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  hint: {
    backgroundColor: '#ecfdf5',
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: '#a7f3d0',
  },
  hintTitle: { fontWeight: '700', color: '#065f46', fontSize: 14 },
  hintSub: { color: '#475569', fontSize: 12, marginTop: 4, lineHeight: 18 },
  section: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: '#d1fae5',
    overflow: 'hidden',
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
    backgroundColor: '#ecfdf5',
  },
  sectionTitle: { fontWeight: '700', color: colors.navy, fontSize: 15 },
  chipBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.emerald,
  },
  chipBtnDanger: { backgroundColor: '#fecaca', borderColor: '#f87171' },
  chipBtnText: { fontSize: 12, fontWeight: '600', color: colors.emeraldDark },
  chipBtnTextOn: { color: '#991b1b' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
  },
  rowTitle: { flex: 1, fontSize: 13, color: colors.navy },
  rowHidden: { color: '#b91c1c', textDecorationLine: 'line-through' },
  miniBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  miniBtnDanger: { backgroundColor: '#fecaca', borderColor: '#f87171' },
  miniBtnText: { fontSize: 11, fontWeight: '600' },
  addRule: {
    padding: 14,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.emerald,
    alignItems: 'center',
  },
  addRuleText: { color: colors.emeraldDark, fontWeight: '700' },
  ruleCard: {
    backgroundColor: colors.white,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    gap: 8,
  },
  ruleInput: {
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 8,
    padding: 10,
    color: colors.navy,
  },
  ruleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  ruleLabel: { color: colors.textMuted, fontSize: 12 },
  ruleVideoHint: { fontSize: 11, color: colors.textMuted, marginTop: 4 },
  pillWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: '#f1f5f9',
    maxWidth: '48%',
  },
  pillOn: { backgroundColor: '#fecaca' },
  pillText: { fontSize: 11, color: '#64748b' },
  pillTextOn: { color: '#991b1b' },
});
