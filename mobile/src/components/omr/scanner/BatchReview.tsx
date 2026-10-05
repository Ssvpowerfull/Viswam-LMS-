import { useEffect, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import type { OmrScanResult } from '@/src/lib/omr-api';
import { omrStudentLabel } from '@/src/lib/omr-api';
import { resolveMediaUrl } from '@/src/lib/media-url';
import { withEditedRoll } from './rollNumberEdit';
import type { BatchSession, CapturedJob } from './BatchSession';

const ink = { color: '#F8FAFC' };
function Action({ title, onPress }: { title: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={{ padding: 12, backgroundColor: '#155E75', borderRadius: 10, marginVertical: 4 }}><Text style={ink}>{title}</Text></Pressable>;
}
export function BatchReview({ batch, onClose, onCommit, onRetake, rolls }: {
  batch: BatchSession; onClose: () => void; onCommit: (result: OmrScanResult, uri: string) => void;
  onRetake: () => void; rolls: string[];
}) {
  const [selected, select] = useState<CapturedJob | null>(null);
  const [roll, setRoll] = useState('');
  const [answers, setAnswers] = useState<OmrScanResult['answers']>({});
  const [edited, setEdited] = useState(false);
  useEffect(() => {
    if (!edited && selected) { setRoll(selected.result?.rollNumber || ''); setAnswers(selected.result?.answers || {}); }
  }, [selected?.result, selected?.captureId, edited]);
  const open = (job: CapturedJob) => { select(job); setEdited(false); setRoll(job.result?.rollNumber || ''); setAnswers(job.result?.answers || {}); };
  const save = async () => {
    if (!selected?.result) return;
    if (!roll.trim() || rolls.some(r => r.trim().toUpperCase() === roll.trim().toUpperCase()) ||
      batch.jobs.some(j => j !== selected && j.delivered && j.result?.rollNumber?.toUpperCase() === roll.trim().toUpperCase())) {
      Alert.alert('Check roll number', 'Enter a roll number that is not already in this batch or submitted.'); return;
    }
    selected.result = { ...withEditedRoll(selected.result, roll.trim()), answers, manuallyVerified: true };
    try { await batch.deliver(selected, onCommit); select(null); }
    catch (e) { Alert.alert('Could not save review', String(e)); }
  };
  return <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: '64%', backgroundColor: '#0F172A', padding: 18, zIndex: 30 }}>
    <Action title="Close Review · Camera continues scanning" onPress={onClose} />
    <Text style={ink}>Scanning session · {batch.jobs.length} captured · {batch.jobs.filter(job => job.delivered).length} added to batch</Text>
    {batch.error ? <Text style={{ color: '#FBBF24' }}>{batch.error} · Status will reconnect automatically.</Text> : null}
    <ScrollView>
      {selected ? <>
        <Action title="All sheets" onPress={() => select(null)} />
        <Text style={ink}>{selected.state} · {selected.progress}% · {selected.stage}</Text>
        <Text style={ink}>{omrStudentLabel({ rollNumber: roll, studentName: roll === selected.result?.rollNumber ? selected.result?.studentName : null })}</Text>
        <Text style={{ color: '#FBBF24' }}>{selected.error || selected.result?.message || ''}</Text>
        <Image source={{ uri: resolveMediaUrl(selected.result?.correctedImageUrl || '') || selected.uri }} style={{ height: 260, width: '100%' }} resizeMode="contain" />
        <Text style={ink}>Confidence: {selected.result?.scanConfidence == null ? 'Unavailable' : `${Math.round(selected.result.scanConfidence * 100)}%`}</Text>
        <Text style={ink}>{selected.result?.warnings?.join('\n')}</Text>
        <Text style={ink}>{selected.result?.alreadyScanned ? 'Roll already submitted. Verify identity before adding.' : ''}</Text>
        <Text style={ink}>{selected.result?.programMismatch || selected.result?.testNameMismatch ? 'Assessment header mismatch — verify selected examination.' : ''}</Text>
        <TextInput accessibilityLabel="Reviewed roll number" value={roll} onChangeText={value => { setEdited(true); setRoll(value); }} editable={!selected.delivered} placeholder="Roll number" placeholderTextColor="#94A3B8" style={{ ...ink, padding: 12, borderWidth: 1, borderColor: '#64748B' }} />
        {Object.entries(answers || {}).map(([question, marks]) => <View key={question} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text style={ink}>Q{question} · {selected.result?.answerDetails?.[question]?.status || ''}</Text>
          <TextInput accessibilityLabel={`Question ${question} answers`} value={marks.join(',')} editable={!selected.delivered}
            onChangeText={value => { setEdited(true); setAnswers(prev => ({ ...prev, [question]: [...new Set(value.toUpperCase().split(/[^A-D]+/).filter(Boolean))] })); }}
            style={{ ...ink, flex: 1, padding: 10, borderBottomWidth: 1, borderColor: '#475569' }} />
        </View>)}
        {!selected.delivered && selected.result?.ok && selected.result.correctedImageUrl ? <Action title="I verified roll, assessment and answers · Add to batch" onPress={() => void save()} /> : null}
        {!selected.delivered && ['FAILED', 'NEEDS_REVIEW'].includes(selected.state) ? <Action title="Retry processing" onPress={() => void batch.retry(selected).catch(e => Alert.alert('Retry failed', String(e)))} /> : null}
        <Action title="Retake · Remove this paper, then place it again" onPress={onRetake} />
        {selected.delivered ? <Text style={ink}>Added to the batch. Use the existing batch editor to change answers before Submit & grade.</Text> : null}
      </> : batch.jobs.map((job, i) => <Action key={job.captureId}
        title={`Sheet ${String(i + 1).padStart(3, '0')} · ${job.state.replace(/_/g, ' ')} · ${job.progress}%${job.delivered ? ' · Added' : ''}\n${omrStudentLabel(job.result || {})}\n${job.stage}${job.error ? `\n${job.error}` : ''}`}
        onPress={() => open(job)} />)}
    </ScrollView>
  </View>;
}
