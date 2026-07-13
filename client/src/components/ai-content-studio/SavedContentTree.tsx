import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Download, Eye, Loader2, Trash2 } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { aiStudioApi, type AiGenerationRecord } from "@/lib/ai-content-studio-api";
import { ToolPreview } from "./preview/ToolPreview";
import { GroundingBadge } from "./GroundingBadge";
import { exportRecordToPdf } from "./export-pdf";
import { cn } from "@/lib/utils";

type SavedContentTreeProps = {
  records: AiGenerationRecord[];
  highlightRecordId?: string | null;
  onDelete?: (id: string) => void;
  isDeleting?: boolean;
};

function groupBy<T>(items: T[], keyFn: (item: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const k = keyFn(item).trim() || "—";
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(item);
  }
  return map;
}

function sortKeys(keys: string[]) {
  return [...keys].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

function containsRecord(items: AiGenerationRecord[], id?: string | null) {
  if (!id) return false;
  return items.some((r) => r._id === id);
}

async function loadFullRecord(record: AiGenerationRecord): Promise<AiGenerationRecord> {
  const hasContent = record.structuredContent && Object.keys(record.structuredContent).length > 0;
  if (hasContent) return record;
  try {
    return await aiStudioApi.getRecord(record._id);
  } catch {
    return record;
  }
}

function TreeBranch({
  label,
  count,
  defaultOpen,
  children,
  depth = 0,
}: {
  label: string;
  count?: number;
  defaultOpen?: boolean;
  children: ReactNode;
  depth?: number;
}) {
  return (
    <Collapsible defaultOpen={defaultOpen} className="group">
      <CollapsibleTrigger
        className={cn(
          "flex w-full items-center gap-2 rounded-xl border border-transparent px-3 py-2.5 text-left transition hover:border-slate-200 hover:bg-slate-50",
          depth === 0 && "font-semibold text-slate-900",
          depth > 0 && "text-sm font-medium text-slate-800",
        )}
      >
        <ChevronDown className="h-4 w-4 shrink-0 text-slate-500 transition-transform duration-200 group-data-[state=open]:rotate-180" />
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {count != null && count > 0 && (
          <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{count}</span>
        )}
      </CollapsibleTrigger>
      <CollapsibleContent className="ml-3 border-l border-slate-200 pl-3 pt-1">
        <div className="space-y-1 pb-1">{children}</div>
      </CollapsibleContent>
    </Collapsible>
  );
}

function RecordLeaf({
  record,
  onView,
  onDelete,
  isDeleting,
  isViewLoading,
}: {
  record: AiGenerationRecord;
  onView: (record: AiGenerationRecord) => void;
  onDelete?: (id: string) => void;
  isDeleting?: boolean;
  isViewLoading?: boolean;
}) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-slate-900">{record.title}</p>
        {record.variant > 1 && (
          <p className="text-xs text-slate-500">Variant {record.variant}</p>
        )}
      </div>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="shrink-0 rounded-lg"
        disabled={isViewLoading}
        onClick={() => onView(record)}
      >
        {isViewLoading ? (
          <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
        ) : (
          <Eye className="mr-1.5 h-3.5 w-3.5" />
        )}
        View
      </Button>
      {onDelete && (
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="shrink-0 rounded-lg text-slate-400 hover:text-red-600"
          disabled={isDeleting}
          onClick={() => onDelete(record._id)}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      )}
    </div>
  );
}

function TopicLevel({
  topic,
  records,
  highlightRecordId,
  onView,
  onDelete,
  isDeleting,
  viewingId,
}: {
  topic: string;
  records: AiGenerationRecord[];
  highlightRecordId?: string | null;
  onView: (record: AiGenerationRecord) => void;
  onDelete?: (id: string) => void;
  isDeleting?: boolean;
  viewingId?: string | null;
}) {
  const withSub = records.filter((r) => r.subtopic?.trim());
  const withoutSub = records.filter((r) => !r.subtopic?.trim());
  const bySubtopic = groupBy(withSub, (r) => r.subtopic || "—");

  return (
    <TreeBranch
      label={topic}
      count={records.length}
      defaultOpen={containsRecord(records, highlightRecordId)}
      depth={3}
    >
      {withoutSub.map((r) => (
        <RecordLeaf
          key={r._id}
          record={r}
          onView={onView}
          onDelete={onDelete}
          isDeleting={isDeleting}
          isViewLoading={viewingId === r._id}
        />
      ))}
      {sortKeys([...bySubtopic.keys()]).map((sub) => {
        const subRecords = bySubtopic.get(sub)!;
        return (
          <TreeBranch
            key={sub}
            label={sub}
            count={subRecords.length}
            defaultOpen={containsRecord(subRecords, highlightRecordId)}
            depth={4}
          >
            {subRecords.map((r) => (
              <RecordLeaf
                key={r._id}
                record={r}
                onView={onView}
                onDelete={onDelete}
                isDeleting={isDeleting}
                isViewLoading={viewingId === r._id}
              />
            ))}
          </TreeBranch>
        );
      })}
    </TreeBranch>
  );
}

function SubjectLevel({
  subject,
  records,
  highlightRecordId,
  onView,
  onDelete,
  isDeleting,
  viewingId,
}: {
  subject: string;
  records: AiGenerationRecord[];
  highlightRecordId?: string | null;
  onView: (record: AiGenerationRecord) => void;
  onDelete?: (id: string) => void;
  isDeleting?: boolean;
  viewingId?: string | null;
}) {
  const byTopic = groupBy(records, (r) => r.topic || "—");

  return (
    <TreeBranch
      label={subject}
      count={records.length}
      defaultOpen={containsRecord(records, highlightRecordId)}
      depth={2}
    >
      {sortKeys([...byTopic.keys()]).map((topic) => (
        <TopicLevel
          key={topic}
          topic={topic}
          records={byTopic.get(topic)!}
          highlightRecordId={highlightRecordId}
          onView={onView}
          onDelete={onDelete}
          isDeleting={isDeleting}
          viewingId={viewingId}
        />
      ))}
    </TreeBranch>
  );
}

function ClassLevel({
  className,
  records,
  highlightRecordId,
  onView,
  onDelete,
  isDeleting,
  viewingId,
}: {
  className: string;
  records: AiGenerationRecord[];
  highlightRecordId?: string | null;
  onView: (record: AiGenerationRecord) => void;
  onDelete?: (id: string) => void;
  isDeleting?: boolean;
  viewingId?: string | null;
}) {
  const bySubject = groupBy(records, (r) => r.subject || "—");
  const label = className === "—" ? "Class —" : `Class ${className}`;

  return (
    <TreeBranch
      label={label}
      count={records.length}
      defaultOpen={containsRecord(records, highlightRecordId)}
      depth={1}
    >
      {sortKeys([...bySubject.keys()]).map((subject) => (
        <SubjectLevel
          key={subject}
          subject={subject}
          records={bySubject.get(subject)!}
          highlightRecordId={highlightRecordId}
          onView={onView}
          onDelete={onDelete}
          isDeleting={isDeleting}
          viewingId={viewingId}
        />
      ))}
    </TreeBranch>
  );
}

export function SavedContentTree({
  records,
  highlightRecordId,
  onDelete,
  isDeleting,
}: SavedContentTreeProps) {
  const [preview, setPreview] = useState<AiGenerationRecord | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const openedHighlightRef = useRef<string | null>(null);

  const openPreview = useCallback(async (record: AiGenerationRecord) => {
    setViewingId(record._id);
    try {
      const full = await loadFullRecord(record);
      setPreview(full);
    } finally {
      setViewingId(null);
    }
  }, []);

  useEffect(() => {
    if (!highlightRecordId || openedHighlightRef.current === highlightRecordId) return;
    const record = records.find((r) => r._id === highlightRecordId);
    if (!record) return;
    openedHighlightRef.current = highlightRecordId;
    void openPreview(record);
  }, [highlightRecordId, records, openPreview]);

  const handlePdf = (record: AiGenerationRecord) => {
    setTimeout(async () => {
      const el = document.getElementById(`ai-preview-${record._id}`);
      if (el) await exportRecordToPdf(el, record._id, record.title);
    }, 400);
  };

  const byTool = groupBy(records, (r) => r.toolName || r.tool || "—");

  if (records.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">
        No saved content yet. Generate content above — it will appear here grouped by tool, class, subject, and topic.
      </p>
    );
  }

  return (
    <>
      <div className="space-y-2">
        {sortKeys([...byTool.keys()]).map((toolName) => {
          const toolRecords = byTool.get(toolName)!;
          const byClass = groupBy(toolRecords, (r) => r.classNumber || "—");

          return (
            <TreeBranch
              key={toolName}
              label={toolName}
              count={toolRecords.length}
              defaultOpen={containsRecord(toolRecords, highlightRecordId)}
              depth={0}
            >
              {sortKeys([...byClass.keys()]).map((cls) => (
                <ClassLevel
                  key={cls}
                  className={cls}
                  records={byClass.get(cls)!}
                  highlightRecordId={highlightRecordId}
                  onView={openPreview}
                  onDelete={onDelete}
                  isDeleting={isDeleting}
                  viewingId={viewingId}
                />
              ))}
            </TreeBranch>
          );
        })}
      </div>

      <Dialog open={Boolean(preview)} onOpenChange={(open) => !open && setPreview(null)}>
        <DialogContent className="max-h-[92vh] max-w-4xl gap-0 overflow-hidden rounded-[24px] p-0">
          <DialogHeader className="border-b border-slate-100 px-6 py-4">
            <div className="flex flex-wrap items-start justify-between gap-3 pr-8">
              <div className="min-w-0">
                <DialogTitle className="text-left text-lg font-bold text-slate-900">
                  {preview?.title}
                </DialogTitle>
                {preview && (
                  <p className="mt-1 text-sm text-slate-500">
                    {preview.toolName}
                    {preview.classNumber ? ` · Class ${preview.classNumber}` : ""}
                    {preview.subject ? ` · ${preview.subject}` : ""}
                    {preview.topic ? ` · ${preview.topic}` : ""}
                    {preview.subtopic ? ` · ${preview.subtopic}` : ""}
                  </p>
                )}
              </div>
              {preview && (
                <div className="flex flex-wrap items-center gap-2">
                  <GroundingBadge bookTextUsed={preview.bookTextUsed} ragChunkCount={preview.ragChunkCount} />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="rounded-xl"
                    onClick={() => handlePdf(preview)}
                  >
                    <Download className="mr-1.5 h-3.5 w-3.5" />
                    Export PDF
                  </Button>
                </div>
              )}
            </div>
          </DialogHeader>
          <div className="overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
            {preview && (
              <div className="rounded-[20px] border border-slate-200 bg-slate-50/50 p-4 sm:p-6">
                <ToolPreview record={preview} />
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
