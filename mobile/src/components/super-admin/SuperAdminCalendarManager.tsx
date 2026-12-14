import { LoadErrorView } from '@/src/components/LoadErrorView';
import { loadErrorMessage } from '@/src/lib/http-error';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LoadingView } from '@/src/components/LoadingView';
import {
  ChipRow,
  SaButton,
  SaField,
  SaMessage,
  SectionTitle,
} from '@/src/components/super-admin/form-ui';
import {
  fetchSchoolAdmins,
  hydrateSchoolAdminsCache,
  peekSchoolAdminsCache,
  type SchoolAdmin,
} from '@/src/lib/super-admin/admins';
import { createCalendarEvent, fetchCalendarEvents } from '@/src/lib/super-admin/calendar';
import { colors, radius, spacing } from '@/src/theme';

const EVENT_KINDS = [
  { id: 'holiday', label: 'Holiday' },
  { id: 'exam', label: 'Exam' },
  { id: 'event', label: 'Event' },
  { id: 'other', label: 'Other' },
];

export function SuperAdminCalendarManager() {
  const [loading, setLoading] = useState(true);
  const [schools, setSchools] = useState<SchoolAdmin[]>([]);
  const [schoolId, setSchoolId] = useState('');
  const [events, setEvents] = useState<{ id: string; title: string; startDate: string }[]>([]);
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('17:00');
  const [eventKind, setEventKind] = useState('event');
  const [notes, setNotes] = useState('');

  const applyTime = (dateOnly: string, time: string) => {
    const [h, m] = time.split(':').map((x) => parseInt(x, 10));
    const d = new Date(`${dateOnly.trim()}T00:00:00`);
    if (Number.isNaN(d.getTime())) return null;
    d.setHours(Number.isFinite(h) ? h : 9, Number.isFinite(m) ? m : 0, 0, 0);
    return d;
  };

  // local calendar month, matching the date inputs; UTC slicing showed last month near local midnight (HUI-093)
  const now = new Date();
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  const [eventsError, setEventsError] = useState('');
  const loadEvents = useCallback(async () => {
    try {
      setEvents(await fetchCalendarEvents(month, schoolId || undefined));
      setEventsError('');
    } catch (err) {
      setEvents([]);
      setEventsError(loadErrorMessage(err, 'calendar events'));
    }
  }, [month, schoolId]);

  // Load school admins once - cached seed first, then background revalidate.
  useEffect(() => {
    let cancelled = false;
    const apply = (admins: SchoolAdmin[]) => {
      if (cancelled || !admins.length) return;
      setSchools(admins);
      setSchoolId((prev) => prev || admins[0]._id);
      setLoading(false);
    };
    void (async () => {
      const cached = peekSchoolAdminsCache() || (await hydrateSchoolAdminsCache());
      if (cached) apply(cached);
      try {
        apply(await fetchSchoolAdmins());
      } catch (err) {
        if (!cancelled && !cached) setMsg(loadErrorMessage(err, 'schools'));
      }
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!loading) void loadEvents();
  }, [loadEvents, loading]);

  const handleCreate = async () => {
    if (!title.trim() || !startDate.trim() || !schoolId) {
      setMsg('Title, start date (YYYY-MM-DD), and school required');
      return;
    }
    const start = applyTime(startDate, startTime);
    const endBase = endDate.trim() || startDate.trim();
    const end = applyTime(endBase, endTime);
    if (!start || !end) {
      setMsg('Invalid date or time');
      return;
    }
    if (end.getTime() <= start.getTime()) {
      setMsg('End time must be after start time');
      return;
    }
    setSaving(true);
    const res = await createCalendarEvent({
      title: title.trim(),
      schoolId,
      startDate: start.toISOString(),
      endDate: end.toISOString(),
      eventKind,
      description: notes.trim() ? `Priority: normal\n\n${notes.trim()}` : '',
    });
    setSaving(false);
    if (res.ok) {
      setTitle('');
      setNotes('');
      setMsg('Event created');
      await loadEvents();
    } else {
      setMsg(res.message || 'Create failed');
    }
  };

  if (loading) return <LoadingView label="Loading calendar…" />;

  const schoolChips = schools.map((s) => ({
    id: s._id,
    label: (s.schoolName || s.name || 'School').slice(0, 24),
  }));

  return (
    <View style={styles.wrap}>
      <SaMessage text={msg} type={msg.includes('fail') || msg.includes('required') ? 'error' : 'ok'} />
      {schoolChips.length ? (
        <>
          <Text style={styles.miniLabel}>School</Text>
          <ChipRow items={schoolChips} selected={schoolId} onSelect={setSchoolId} />
        </>
      ) : null}

      <View style={styles.panel}>
        <SectionTitle>Add event ({month})</SectionTitle>
        <SaField label="Title" value={title} onChangeText={setTitle} />
        <SaField label="Start date (YYYY-MM-DD)" value={startDate} onChangeText={setStartDate} />
        <SaField label="Start time (HH:MM)" value={startTime} onChangeText={setStartTime} placeholder="09:00" />
        <SaField label="End date (optional)" value={endDate} onChangeText={setEndDate} />
        <SaField label="End time (HH:MM)" value={endTime} onChangeText={setEndTime} placeholder="17:00" />
        <ChipRow items={EVENT_KINDS} selected={eventKind} onSelect={setEventKind} />
        <SaField label="Notes" value={notes} onChangeText={setNotes} multiline />
        <SaButton label="Create event" onPress={() => void handleCreate()} loading={saving} />
      </View>

      <SectionTitle>Events this month ({events.length})</SectionTitle>
      {events.map((e) => (
        <View key={e.id} style={styles.row}>
          <Text style={styles.rowTitle}>{e.title}</Text>
          <Text style={styles.rowSub}>
            {e.startDate
              ? new Date(e.startDate).toLocaleString(undefined, {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })
              : ''}
          </Text>
        </View>
      ))}
      {eventsError ? (
        <LoadErrorView message={eventsError} onRetry={() => void loadEvents()} />
      ) : !events.length ? (
        <Text style={styles.empty}>No events this month.</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: spacing.md, paddingBottom: spacing.xl },
  miniLabel: { fontSize: 11, fontWeight: '700', color: colors.textMuted, marginTop: 8 },
  panel: {
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.md,
  },
  row: {
    marginBottom: 8,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowTitle: { fontWeight: '700', color: colors.text },
  rowSub: { fontSize: 12, color: colors.textMuted, marginTop: 4 },
  empty: { textAlign: 'center', color: colors.textMuted, padding: spacing.lg },
});
