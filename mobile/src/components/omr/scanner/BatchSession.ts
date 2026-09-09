import type { OmrJob, OmrScanResult } from '@/src/lib/omr-api';

export type CapturedJob = OmrJob & {
  uri: string;
  manualQuad?: number[][];
  delivered?: boolean;
  /** Teacher removed this capture from the batch list — never auto-restore. */
  discarded?: boolean;
};
export type BatchSnapshot = { sessionId: string; jobs: CapturedJob[] };
export const terminalJob = (job: OmrJob) => ['COMPLETED', 'NEEDS_REVIEW', 'FAILED'].includes(job.state);
type Dependencies = {
  save: (snapshot: BatchSnapshot) => Promise<void>;
  submit: (job: CapturedJob) => Promise<OmrJob>;
  poll: (sessionId: string, ids?: string[]) => Promise<OmrJob[]>;
  retry: (id: string) => Promise<OmrJob>;
  change: () => void;
};

/** Durable capture journal, bounded uploads and independent polling. No camera
 * state lives here and no worker is held while a teacher reviews a result. */
export class BatchSession {
  jobs: CapturedJob[];
  error = '';
  private uploads = new Set<string>();
  private polling = false;
  private saving: Promise<void> = Promise.resolve();
  private paused = false;
  pause() { this.paused = true; }
  constructor(public sessionId: string, jobs: CapturedJob[], private deps: Dependencies) { this.jobs = jobs; }
  private async changed() {
    this.deps.change();
    // Results are replaced, never mutated. Snapshot the small job envelopes
    // without serializing every answer in a 100+ sheet batch on the UI thread.
    const snapshot = { sessionId: this.sessionId, jobs: this.jobs.map(job => ({ ...job })) };
    const write = this.saving.catch(() => {}).then(() => this.deps.save(snapshot));
    this.saving = write;
    await write;
  }
  async add(uri: string, manualQuad?: number[][]) {
    if (this.jobs.length >= 1000) throw new Error('Session limit reached. Finish this batch before starting another.');
    const captureId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const job: CapturedJob = { id: '', captureId, sessionId: this.sessionId, uri, manualQuad,
      state: 'CAPTURED', progress: 5, stage: 'Photo saved on device' };
    this.jobs = [...this.jobs, job];
    try { await this.changed(); }
    catch (error) {
      job.state = 'FAILED'; job.error = 'Could not save capture journal. Free device storage and retry.';
      this.deps.change(); throw error;
    }
    void this.pump();
    return job;
  }
  async pump() {
    if (this.paused) return;
    for (const job of this.jobs) {
      if (this.uploads.size >= 2) break;
      if (job.discarded || job.state !== 'CAPTURED' || this.uploads.has(job.captureId)) continue;
      this.uploads.add(job.captureId);
      void (async () => {
        try {
          await this.saving;
          if (job.discarded) return;
          job.stage = 'Uploading image';
          job.progress = Math.max(job.progress || 0, 15);
          this.deps.change();
          const remote = await this.deps.submit(job);
          const discarded = job.discarded;
          Object.assign(job, remote);
          if (discarded) {
            job.discarded = true;
            job.delivered = true;
            job.stage = 'Removed from captured list';
          } else if (!terminalJob(job) && (job.progress || 0) < 20) {
            job.progress = 20;
            job.stage = job.stage || 'Queued for OMR read';
          }
        } catch (error) {
          if (job.discarded) return;
          job.state = 'FAILED'; job.error = error instanceof Error ? error.message : 'Upload failed';
          job.stage = 'Upload failed — retry uses the same capture ID';
        } finally {
          this.uploads.delete(job.captureId);
          await this.changed().catch(() => { this.error = 'Could not persist batch updates'; this.deps.change(); });
          void this.pump();
        }
      })();
    }
  }
  async poll() {
    if (this.polling || !this.jobs.some(j => j.id && !j.discarded && !terminalJob(j))) return;
    this.polling = true;
    try {
      const remote = await this.deps.poll(
        this.sessionId,
        this.jobs.filter(job => job.id && !job.discarded && !terminalJob(job)).slice(0, 200).map(job => job.id),
      );
      for (const update of remote) {
        const local = this.jobs.find(j => j.captureId === update.captureId);
        if (local && !local.discarded && !terminalJob(local)) Object.assign(local, update);
      }
      this.error = '';
      await this.changed();
    } catch (error) { this.error = error instanceof Error ? error.message : 'Connection interrupted'; this.deps.change(); }
    finally { this.polling = false; }
  }
  async retry(job: CapturedJob) {
    if (job.discarded || !terminalJob(job) || job.delivered) return;
    if (job.id) Object.assign(job, await this.deps.retry(job.id));
    else { job.state = 'CAPTURED'; job.error = undefined; }
    await this.changed(); void this.pump();
  }
  async flagForReview(job: CapturedJob, reason: string) {
    if (job.discarded) return;
    // Avoid re-render storms: only persist when something actually changes.
    if (job.state === 'NEEDS_REVIEW' && job.error === reason) return;
    job.state = 'NEEDS_REVIEW';
    job.error = reason;
    await this.changed();
  }
  async discard(job: CapturedJob) {
    job.discarded = true;
    job.delivered = true;
    job.stage = 'Removed from captured list';
    await this.changed();
  }
  async discardByUri(uri: string) {
    const job = this.jobs.find((item) => item.uri === uri && !item.discarded);
    if (job) await this.discard(job);
  }
  /** Drop captures that were submitted (or otherwise finished) so they are
   * not restored the next time this exam's scanner opens. */
  async forgetByUris(uris: string[]) {
    const want = new Set(uris.filter(Boolean));
    if (!want.size) return;
    const next = this.jobs.filter((job) => !want.has(job.uri));
    if (next.length === this.jobs.length) return;
    this.jobs = next;
    await this.changed();
  }
  async deliver(job: CapturedJob, commit: (result: OmrScanResult, uri: string) => void) {
    if (job.discarded || job.delivered || !job.result?.ok || !job.result.correctedImageUrl) return;
    commit(job.result, job.uri);
    job.delivered = true;
    if (job.result.manuallyVerified) { job.state = 'COMPLETED'; job.stage = 'Manually reviewed and added to batch'; }
    await this.changed();
  }
}
