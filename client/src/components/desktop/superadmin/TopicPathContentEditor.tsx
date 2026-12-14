import { LoadError } from "@/components/LoadError";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Loader2,
  PlusCircle,
  Search,
  Trash2,
  PlayCircle,
} from "lucide-react";
import { sortByCatalogOrder } from "@/lib/catalog-order";
import type { LearningPathContentRow } from "@/lib/learning-path-groups";
import { SaButton, SaPanel } from "./ui";

type Props = {
  topicSubtitle: string;
  items: LearningPathContentRow[];
  ottImportCandidates: LearningPathContentRow[];
  contentStudioImportCandidates: LearningPathContentRow[];
  onReorder: (orderedIds: string[]) => Promise<boolean>;
  onImport: (contentId: string) => Promise<void>;
  onRemove: (contentId: string) => void;
  onPreview: (item: LearningPathContentRow) => void;
  importing?: boolean;
  savingOrder?: boolean;
  /** Catalog failed to load: show it instead of "No content" / "nothing to import" (HUI-072). */
  loadError?: string;
  onRetry?: () => void;
};

function channelLabel(row: LearningPathContentRow): string {
  const ch = String(row.contentChannel || "").toLowerCase();
  if (ch === "ott") return "Viswam OTT";
  if (ch === "curriculum") return "Content Studio · PDF";
  if (ch === "learning_path") return "Content Studio · Video";
  return "Content Studio";
}

function ImportCatalogPanel({
  title,
  subtitle,
  emptyMessage,
  candidates,
  importing,
  onImport,
}: {
  title: string;
  subtitle: string;
  emptyMessage: string;
  candidates: LearningPathContentRow[];
  importing: boolean;
  onImport: (contentId: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return candidates;
    return candidates.filter((row) => {
      const titleText = String(row.title || "").toLowerCase();
      const classNum = String(row.classNumber || "").toLowerCase();
      return titleText.includes(q) || classNum.includes(q);
    });
  }, [candidates, query]);

  return (
    <SaPanel title={title} subtitle={subtitle}>
      <SaButton
        label={open ? "Hide list" : `Import (${candidates.length} available)`}
        variant="outline"
        onClick={() => setOpen((v) => !v)}
        disabled={!candidates.length && !open}
      />
      {open ? (
        <>
          <div className="relative mb-3 mt-2">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
              style={{ color: "var(--m-text-muted)" }}
            />
            <input
              className="w-full rounded-xl border py-2.5 pl-9 pr-3 text-sm outline-none"
              style={{
                background: "var(--m-bg)",
                borderColor: "var(--m-border)",
                color: "var(--m-text)",
              }}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by title…"
            />
          </div>
          {!filtered.length ? (
            <p className="text-sm" style={{ color: "var(--m-text-muted)" }}>
              {candidates.length ? "No matches — try another search." : emptyMessage}
            </p>
          ) : (
            <div className="max-h-56 space-y-0 overflow-y-auto">
              {filtered.slice(0, 40).map((row) => (
                <button
                  key={row._id}
                  type="button"
                  disabled={importing}
                  onClick={() => void onImport(row._id)}
                  className="flex w-full items-center gap-3 border-b py-3 text-left disabled:opacity-50"
                  style={{ borderColor: "var(--m-border)" }}
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-bold" style={{ color: "var(--m-text)" }}>
                      {row.title || "Untitled"}
                    </div>
                    <div className="text-xs" style={{ color: "var(--m-text-muted)" }}>
                      {row.classNumber ? `Class ${row.classNumber} · ` : ""}
                      Tap to add to this folder
                    </div>
                  </div>
                  <PlusCircle className="h-5 w-5 shrink-0" style={{ color: "var(--m-accent)" }} />
                </button>
              ))}
            </div>
          )}
          {filtered.length > 40 ? (
            <p className="mt-2 text-xs" style={{ color: "var(--m-text-muted)" }}>
              Showing first 40 — refine search to find more.
            </p>
          ) : null}
        </>
      ) : null}
    </SaPanel>
  );
}

export function TopicPathContentEditor({
  topicSubtitle,
  items,
  ottImportCandidates,
  contentStudioImportCandidates,
  onReorder,
  onImport,
  onRemove,
  onPreview,
  importing = false,
  savingOrder = false,
  loadError = "",
  onRetry,
}: Props) {
  const [ordered, setOrdered] = useState<LearningPathContentRow[]>([]);

  useEffect(() => {
    setOrdered(sortByCatalogOrder(items));
  }, [items]);

  const moveItem = useCallback(
    async (index: number, direction: -1 | 1) => {
      const nextIndex = index + direction;
      if (nextIndex < 0 || nextIndex >= ordered.length) return;
      const next = [...ordered];
      const tmp = next[index];
      next[index] = next[nextIndex];
      next[nextIndex] = tmp;
      setOrdered(next);
      const ok = await onReorder(next.map((r) => r._id));
      if (!ok) {
        setOrdered(sortByCatalogOrder(items));
      }
    },
    [items, onReorder, ordered],
  );

  return (
    <div className="space-y-4">
      <ImportCatalogPanel
        title="Import from Viswam OTT"
        subtitle="Uploaded MP4 / streaming videos from OTT Studio"
        emptyMessage={loadError || "No OTT videos to import — upload in the OTT tab first, or all are already in this folder."}
        candidates={ottImportCandidates}
        importing={importing}
        onImport={onImport}
      />

      <ImportCatalogPanel
        title="Import from Content Studio"
        subtitle="YouTube videos and uploaded PDFs from Content Studio"
        emptyMessage={loadError || "No Content Studio items to import — add YouTube links or PDFs in Content Studio first, or all are already in this folder. PDF import requires the latest backend (use npm run start:local)."}
        candidates={contentStudioImportCandidates}
        importing={importing}
        onImport={onImport}
      />

      <SaPanel
        title={`Topic order (${ordered.length})`}
        subtitle={`${topicSubtitle} · use ↑ ↓ to set which video plays 1st, 2nd…`}
      >
        {savingOrder ? (
          <p className="mb-2 flex items-center gap-2 text-sm" style={{ color: "var(--m-text-muted)" }}>
            <Loader2 className="h-4 w-4 animate-spin" />
            Saving order…
          </p>
        ) : null}
        {!ordered.length && loadError ? (
          <LoadError message={loadError} onRetry={onRetry} />
        ) : !ordered.length ? (
          <p className="py-6 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
            No content in this topic yet. Import from Viswam OTT or Content Studio above.
          </p>
        ) : (
          <div className="space-y-3">
            {ordered.map((item, index) => (
              <div
                key={item._id}
                className="flex flex-wrap items-start gap-3 rounded-xl border p-3"
                style={{ borderColor: "var(--m-border)", background: "var(--m-bg)" }}
              >
                <div className="flex flex-col items-center gap-0.5">
                  <span className="text-xs font-extrabold" style={{ color: "var(--m-primary)" }}>
                    #{index + 1}
                  </span>
                  <button
                    type="button"
                    disabled={index === 0 || savingOrder}
                    onClick={() => void moveItem(index, -1)}
                    className="flex h-7 w-8 items-center justify-center rounded-md disabled:opacity-30"
                    style={{ background: "var(--m-chip-bg)" }}
                    aria-label="Move up"
                  >
                    <ChevronUp className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={index === ordered.length - 1 || savingOrder}
                    onClick={() => void moveItem(index, 1)}
                    className="flex h-7 w-8 items-center justify-center rounded-md disabled:opacity-30"
                    style={{ background: "var(--m-chip-bg)" }}
                    aria-label="Move down"
                  >
                    <ChevronDown className="h-4 w-4" />
                  </button>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold" style={{ color: "var(--m-text)" }}>
                    {item.title || "Untitled"}
                  </div>
                  <div className="text-xs" style={{ color: "var(--m-text-muted)" }}>
                    {channelLabel(item)}
                    {item.classNumber ? ` · Class ${item.classNumber}` : ""}
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onPreview(item)}
                    className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-bold"
                    style={{ borderColor: "var(--m-border)", color: "var(--m-text)" }}
                  >
                    <PlayCircle className="h-3.5 w-3.5" />
                    Preview
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemove(item._id)}
                    className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold text-white"
                    style={{ background: "#C0392B" }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </SaPanel>
    </div>
  );
}
