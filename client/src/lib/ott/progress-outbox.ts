export type QueuedWatch = {
  owner: string;
  audience: string;
  payload: {
    contentId: string;
    positionSeconds: number;
    durationSeconds: number;
    watchTimeDelta?: number;
    playbackMode?: 'stream' | 'download';
    title?: string;
    subjectId?: string;
    watchSessionId: string;
    sessionWatchSeconds: number;
    watchedAt: string;
  };
};

export function createWatchSession() {
  const watchSessionId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
  const days = new Map<string, number>();
  return (delta: number, date = new Date()) => {
    const watchedAt = date.toISOString();
    const day = watchedAt.slice(0, 10);
    const sessionWatchSeconds = (days.get(day) || 0) + Math.max(0, delta);
    days.set(day, sessionWatchSeconds);
    return { watchSessionId, sessionWatchSeconds, watchedAt };
  };
}

const key = (entry: QueuedWatch) => `${entry.owner}:${entry.audience}:${entry.payload.contentId}:${entry.payload.watchSessionId}:${entry.payload.watchedAt.slice(0, 10)}`;

/** One saved snapshot per session/day while offline. Network requests do not
 * block newer snapshots from being saved. Only the matching login can sync. */
export class WatchProgressOutbox {
  private mutation: Promise<unknown> = Promise.resolve();
  private flushing: Promise<void> | null = null;
  constructor(private readonly io: {
    read: () => Promise<QueuedWatch[]>;
    write: (entries: QueuedWatch[]) => Promise<void>;
    owner: () => Promise<string | null>;
    send: (entry: QueuedWatch) => Promise<boolean>;
  }) {}

  private change<T>(fn: (entries: QueuedWatch[]) => Promise<T>): Promise<T> {
    const operation = this.mutation.then(async () => fn(await this.io.read()));
    this.mutation = operation.catch(() => {});
    return operation;
  }

  async enqueue(entry: QueuedWatch) {
    await this.change(async (entries) => {
      const previous = entries.find((value) => key(value) === key(entry));
      if (previous && previous.payload.sessionWatchSeconds > entry.payload.sessionWatchSeconds) return;
      await this.io.write([...entries.filter((value) => key(value) !== key(entry)), entry]);
    });
    void this.flush().catch(() => {});
  }

  flush(): Promise<void> {
    if (this.flushing) return this.flushing;
    this.flushing = this.drain().finally(() => { this.flushing = null; });
    return this.flushing;
  }

  private async drain() {
    while (true) {
      const owner = await this.io.owner();
      if (!owner) return;
      const entry = await this.change(async (entries) => entries.find((value) => value.owner === owner));
      if (!entry || !(await this.io.send(entry))) return;
      await this.change(async (entries) => {
        await this.io.write(entries.filter((value) => key(value) !== key(entry) ||
          value.payload.sessionWatchSeconds !== entry.payload.sessionWatchSeconds ||
          value.payload.watchedAt !== entry.payload.watchedAt));
      });
    }
  }
}
