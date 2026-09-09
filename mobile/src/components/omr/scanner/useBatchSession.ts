import { useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { useAuth } from '@/src/lib/auth';
import { enqueueOmrJob, listOmrJobs, retryOmrJob } from '@/src/lib/omr-api';
import { BatchSession, type BatchSnapshot, type CapturedJob } from './BatchSession';

export function useBatchSession(assessmentId?: string, section?: string) {
  const { user } = useAuth();
  const [, render] = useState(0);
  const [batch, setBatch] = useState<BatchSession | null>(null);
  const [loadedScope, setLoadedScope] = useState('');
  const [error, setError] = useState('');
  const current = useRef<BatchSession | null>(null);
  const scope = `${user?.id || user?._id || ''}:${assessmentId || ''}:${section || ''}`;
  useEffect(() => {
    let stopped = false;
    const key = `omr-batch-v1:${scope}`;
    current.current = null; setBatch(null);
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(key);
        const stored = raw ? JSON.parse(raw) : null;
        let saved: BatchSnapshot | null = stored?.jobs ? stored : null;
        let jobFiles: Record<string, string> = stored?.jobFiles || {};
        if (stored?.jobFiles) {
          const rows: CapturedJob[] = [];
          for (const uri of Object.values(jobFiles)) rows.push(JSON.parse(await FileSystem.readAsStringAsync(uri)));
          saved = { sessionId: stored.sessionId, jobs: rows };
        }
        if (stored?.captureIds) {
          const rows = await AsyncStorage.multiGet(stored.captureIds.map((id: string) => `${key}:${stored.sessionId}:${id}`));
          if (rows.some(([, value]) => !value)) throw new Error('A saved capture is missing. Keep device data and contact support.');
          saved = { sessionId: stored.sessionId, jobs: rows.map(([, value]) => JSON.parse(value!)) };
        }
        if (stopped) return;
        const lastSaved = new Map<string, CapturedJob>();
        const session = new BatchSession(saved?.sessionId || `batch-${Date.now()}-${Math.random().toString(36).slice(2)}`, saved?.jobs || [], {
          save: async snapshot => {
            const dirty = snapshot.jobs.filter(job => {
              const old = lastSaved.get(job.captureId);
              return !old || Object.keys(job).some(field => job[field as keyof CapturedJob] !== old[field as keyof CapturedJob]);
            });
            // Results belong in document storage, avoiding Android's total
            // AsyncStorage quota as well as its per-entry size limit. Publish
            // a small manifest only after every new version is fully written.
            const directory = `${FileSystem.documentDirectory}omr-batches/${snapshot.sessionId}/`;
            await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
            const nextFiles = { ...jobFiles };
            const obsolete: string[] = [];
            const liveIds = new Set(snapshot.jobs.map(job => job.captureId));
            for (const job of dirty) {
              const uri = `${directory}${job.captureId}-${Date.now()}-${Math.random().toString(36).slice(2)}.json`;
              await FileSystem.writeAsStringAsync(uri, JSON.stringify(job));
              if (nextFiles[job.captureId]) obsolete.push(nextFiles[job.captureId]);
              nextFiles[job.captureId] = uri;
            }
            for (const [captureId, uri] of Object.entries(nextFiles)) {
              if (liveIds.has(captureId)) continue;
              obsolete.push(uri);
              delete nextFiles[captureId];
              const dropped = lastSaved.get(captureId);
              if (dropped?.uri) obsolete.push(dropped.uri);
              lastSaved.delete(captureId);
            }
            await AsyncStorage.setItem(key, JSON.stringify({ sessionId: snapshot.sessionId, jobFiles: nextFiles }));
            jobFiles = nextFiles;
            dirty.forEach(job => lastSaved.set(job.captureId, job));
            for (const uri of obsolete) await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
          },
          submit: job => enqueueOmrJob({ ...job, assessmentId, section }),
          poll: listOmrJobs, retry: retryOmrJob,
          change: () => { if (!stopped) render(n => n + 1); },
        });
        current.current = session; setBatch(session); setLoadedScope(scope); setError('');
        void session.pump(); void session.poll();
      } catch (e) { if (!stopped) setError(e instanceof Error ? e.message : 'Could not restore scanning session'); }
    })();
    const timer = setInterval(() => { void current.current?.poll(); }, 1200);
    return () => { stopped = true; current.current?.pause(); clearInterval(timer); };
  }, [scope]);
  const capture = async (uri: string, manualQuad?: number[][]) => {
    const session = current.current;
    if (!session) throw new Error('Scanning session is still opening');
    const info = await FileSystem.getInfoAsync(uri);
    if (!info.exists || (info.size ?? 0) > 15 * 1024 * 1024) throw new Error('Image must be readable and smaller than 15 MB.');
    const directory = `${FileSystem.documentDirectory}omr-batches/${session.sessionId}/`;
    await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
    const savedUri = `${directory}${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`;
    await FileSystem.copyAsync({ from: uri, to: savedUri });
    return session.add(savedUri, manualQuad);
  };
  return { batch: loadedScope === scope ? batch : null, capture, error };
}
