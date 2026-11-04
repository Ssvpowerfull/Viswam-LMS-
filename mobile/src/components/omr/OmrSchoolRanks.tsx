import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import type { OmrSchoolRank } from '@/src/lib/omr-api';
import { useAppAppearance } from '@/src/theme/useAppAppearance';

export function OmrSchoolRanks({ schools = [] }: { schools?: OmrSchoolRank[] }) {
  const [state, setState] = useState('');
  const { colors } = useAppAppearance();
  if (!schools.length) return null;
  const states = [...new Set(schools.map(s => s.state).filter((s): s is string => Boolean(s)))].sort();
  return <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 14, gap: 12 }}>
    <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>School rankings</Text>
    <Text style={{ color: colors.textMuted }}>Average percentage for this assessment. Equal averages share a rank. Missing states have a national rank only.</Text>
    <ScrollView horizontal><View style={{ flexDirection: 'row', gap: 8 }}>{['', ...states].map(s =>
      <Pressable key={s} accessibilityRole="button" accessibilityState={{ selected: state === s }} onPress={() => setState(s)}
        style={{ padding: 10, borderWidth: 1, borderRadius: 10, borderColor: state === s ? colors.accent : colors.border }}>
        <Text style={{ color: colors.text }}>{s || 'All India'}</Text>
      </Pressable>)}</View></ScrollView>
    {schools.filter(s => !state || s.state === state).map(s => <View key={s.schoolAdminId} style={{ gap: 4 }}>
      <Text style={{ color: colors.text, fontWeight: '700' }}>{s.schoolName} · {s.state || 'State not set'}</Text>
      <Text style={{ color: colors.text }}>{s.averagePercentage}% · {s.sheetsCount} students</Text>
      <Text style={{ color: colors.textMuted }}>
        State {s.stateRankReleased === false && s.rankState == null ? 'not released' : `#${s.rankState ?? '—'}`} · National {s.nationalRankReleased === false && s.rankNational == null ? 'not released' : `#${s.rankNational ?? '—'}`}
      </Text>
    </View>)}
  </View>;
}
