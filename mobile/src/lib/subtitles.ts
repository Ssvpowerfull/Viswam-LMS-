/**
 * Sidecar subtitle support (.vtt / .srt).
 *
 * expo-video only exposes subtitle tracks that are embedded in the media
 * itself (HLS text playlists, MP4 text tracks). Our OTT videos are plain
 * uploads with an optional separate subtitle file, so the app fetches that
 * file, parses it into cues and renders the active cue as an overlay driven by
 * the player's `onTimeUpdate`. That one path works for online MP4/HLS, offline
 * files and Android TV alike.
 */

export type SubtitleCue = {
  /** Seconds. */
  start: number;
  /** Seconds. */
  end: number;
  /** Plain text, newline separated lines. Markup tags stripped. */
  text: string;
};

const TIMESTAMP_RE =
  /(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/;

/** "01:02:03.456" | "02:03,456" | "2:03.4" → seconds. Returns null when unparseable. */
export function parseSubtitleTimestamp(raw: string): number | null {
  const m = TIMESTAMP_RE.exec(String(raw || '').trim());
  if (!m) return null;
  const hours = m[1] ? Number(m[1]) : 0;
  const minutes = Number(m[2]);
  const seconds = Number(m[3]);
  const millis = Number((m[4] + '00').slice(0, 3));
  if ([hours, minutes, seconds, millis].some((n) => !Number.isFinite(n))) return null;
  return hours * 3600 + minutes * 60 + seconds + millis / 1000;
}

function stripMarkup(text: string): string {
  return text
    // WebVTT voice/class/italic tags and SRT <b>/<i>/<font>
    .replace(/<\/?[^>]+>/g, '')
    // SSA-style {\an8} positioning that some SRT exporters leave behind
    .replace(/\{\\[^}]*\}/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

/**
 * Parses WebVTT or SubRip text into sorted cues. Tolerant by design: a bad
 * block is skipped rather than failing the whole file, since a subtitle
 * problem must never break video playback.
 */
export function parseSubtitles(raw: string): SubtitleCue[] {
  const text = String(raw || '')
    .replace(/^﻿/, '')
    .replace(/\r\n?/g, '\n');
  const blocks = text.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trimEnd());
    // Drop header/comment/style blocks.
    const first = (lines[0] || '').trim();
    if (!first || first.startsWith('WEBVTT') || first.startsWith('NOTE') || first === 'STYLE' || first === 'REGION') {
      continue;
    }
    const timingIndex = lines.findIndex((l) => l.includes('-->'));
    if (timingIndex < 0) continue;
    const [startRaw, endRawWithSettings] = lines[timingIndex].split('-->');
    const endRaw = (endRawWithSettings || '').trim().split(/\s+/)[0];
    const start = parseSubtitleTimestamp(startRaw);
    const end = parseSubtitleTimestamp(endRaw);
    if (start == null || end == null || end <= start) continue;
    const body = stripMarkup(lines.slice(timingIndex + 1).join('\n'));
    if (!body) continue;
    cues.push({ start, end, text: body });
  }

  cues.sort((a, b) => a.start - b.start);
  return cues;
}

/**
 * Binary search for the cue covering `positionSeconds`. Cues are expected to
 * be sorted by start (parseSubtitles guarantees that). Overlapping cues return
 * the latest-starting one, which matches how players display stacked cues.
 */
export function findActiveCue(cues: SubtitleCue[], positionSeconds: number): SubtitleCue | null {
  if (!cues.length || !Number.isFinite(positionSeconds)) return null;
  let lo = 0;
  let hi = cues.length - 1;
  let candidate = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].start <= positionSeconds) {
      candidate = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  // Walk back a little in case an earlier, longer cue still covers this time
  // while the nearest-start cue has already ended.
  for (let i = candidate; i >= 0 && i > candidate - 4; i--) {
    const cue = cues[i];
    if (cue.start <= positionSeconds && positionSeconds < cue.end) return cue;
  }
  return null;
}

export function isSubtitleUrl(url: string | null | undefined): boolean {
  const u = String(url || '').trim().toLowerCase().split('?')[0];
  return u.endsWith('.vtt') || u.endsWith('.srt');
}

/** Fetch + parse a subtitle file (remote URL or local file:// uri). */
export async function loadSubtitleCues(uri: string): Promise<SubtitleCue[]> {
  const res = await fetch(uri);
  if (!res.ok) throw new Error(`Subtitle download failed (${res.status})`);
  const text = await res.text();
  return parseSubtitles(text);
}
