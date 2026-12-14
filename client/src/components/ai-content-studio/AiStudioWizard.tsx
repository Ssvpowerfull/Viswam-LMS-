import { LoadError } from "@/components/LoadError";
import { loadErrorMessage } from "@/lib/http-error";
import { useState, useEffect, useRef, type ReactNode } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  Sparkles,
  Lightbulb,
  ClipboardCheck,
  FileText,
  Star,
  Loader2,
  FileText as PdfIcon,
  CheckCircle2,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import {
  aiStudioApi,
  type BookKnowledgeBase,
} from "@/lib/ai-content-studio-api";
import { ToolIllustration } from "./illustrations";
import { SavedContentTree } from "./SavedContentTree";
import { ACTIVE_TOOL_IDS, TOOL_OUTPUT_LINES, filterActiveTools, toolSelectTheme } from "./activeTools";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";

export { ACTIVE_TOOL_IDS };

const TOOL_ICONS: Record<string, LucideIcon> = {
  lightbulb: Lightbulb,
  "clipboard-check": ClipboardCheck,
  "file-text": FileText,
  star: Star,
};

type WizardProps = {
  onComplete?: () => void;
  initialTool?: string;
  initialBookId?: string;
};

function SectionShell({
  step,
  title,
  subtitle,
  children,
  disabled,
}: {
  step: number;
  title: string;
  subtitle?: string;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <section
      className={cn(
        "rounded-[24px] border bg-white p-5 shadow-sm sm:p-6",
        disabled ? "border-slate-100 opacity-60" : "border-slate-200",
      )}
    >
      <div className="mb-5 flex items-start gap-3">
        <span
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-bold",
            disabled ? "bg-slate-100 text-slate-400" : "bg-violet-600 text-white",
          )}
        >
          {step}
        </span>
        <div>
          <h3 className="text-base font-bold text-slate-900">{title}</h3>
          {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

export function AiStudioWizard({ onComplete, initialTool = "", initialBookId = "" }: WizardProps) {
  const { toast } = useToast();
  const [selectedBook, setSelectedBook] = useState<BookKnowledgeBase | null>(null);
  const [classNumber, setClassNumber] = useState("");
  const [subject, setSubject] = useState("");
  const [topic, setTopic] = useState("");
  const [subtopic, setSubtopic] = useState("");
  const [tool, setTool] = useState(initialTool);
  const [variants, setVariants] = useState(1);
  const [batchJobId, setBatchJobId] = useState<string | null>(null);
  const [highlightRecordId, setHighlightRecordId] = useState<string | null>(null);
  const batchToastShownRef = useRef<string | null>(null);

  const hasProcessing = (list: BookKnowledgeBase[]) =>
    list.some((b) => b.status === "processing" || b.status === "pending");

  const { data: books = [], isError: booksError, error: booksErr, refetch: refetchBooks } = useQuery({
    queryKey: ["ai-studio-books"],
    queryFn: () => aiStudioApi.listBooks(),
    refetchInterval: (q) => (hasProcessing(q.state.data || []) ? 3000 : false),
  });

  const { data: meta } = useQuery({
    queryKey: ["ai-studio-meta"],
    queryFn: () => aiStudioApi.meta(),
  });

  const activeTools = filterActiveTools(meta?.tools || []);

  const { data: savedFromDb, refetch: refetchSaved, isLoading: savedLoading, isError: savedError, error: savedErr } = useQuery({
    queryKey: ["ai-saved-records"],
    queryFn: () =>
      aiStudioApi.listRecords({
        status: "ready",
        limit: "500",
        page: "1",
      }),
  });

  const savedItems = savedFromDb?.items || [];

  const { data: batchJob, refetch: pollBatchJob } = useQuery({
    queryKey: ["ai-batch-job", batchJobId],
    queryFn: () => aiStudioApi.getBatchJob(batchJobId!),
    enabled: Boolean(batchJobId),
    refetchInterval: (q) => (q.state.data?.done ? false : 3000),
  });

  useEffect(() => {
    if (!batchJobId || !batchJob?.done) return;
    if (batchToastShownRef.current === batchJobId) return;

    const loadResults = async () => {
      if (batchJob.status === "completed") {
        batchToastShownRef.current = batchJobId;
        const saved = (batchJob.result as { savedCount?: number })?.savedCount ?? 0;

        if (saved > 0) {
          await refetchSaved();
          const ids = (batchJob.result as { recordIds?: string[] })?.recordIds || [];
          if (ids[0]) setHighlightRecordId(ids[0]);
          toast({
            title: "Saved to database",
            description: `${saved} record(s) stored. Expand the tree below to view.`,
          });
          onComplete?.();
        } else {
          toast({
            title: "No content saved",
            description: "Check your Gemini API key and model settings.",
            variant: "destructive",
          });
        }
        return;
      }

      if (batchJob.status === "failed") {
        batchToastShownRef.current = batchJobId;
        const msg =
          batchJob.error ||
          (batchJob.result as { lastError?: string })?.lastError ||
          "Generation failed";
        const short = /quota/i.test(msg)
          ? "Gemini API quota exceeded. Update GEMINI_API_KEY or enable billing."
          : msg;
        toast({ title: "Generation failed", description: short, variant: "destructive" });
      }
    };

    void loadResults();
  }, [batchJobId, batchJob?.done, batchJob?.status, batchJob?.result, batchJob?.error, onComplete, toast, refetchSaved]);

  const deleteMut = useMutation({
    mutationFn: (id: string) => aiStudioApi.deleteRecord(id),
    onSuccess: (_, id) => {
      void refetchSaved();
      if (highlightRecordId === id) setHighlightRecordId(null);
      toast({ title: "Deleted from database" });
    },
    onError: (e: Error) => toast({ title: "Delete failed", description: e.message, variant: "destructive" }),
  });

  const releaseLockMut = useMutation({
    mutationFn: () =>
      aiStudioApi.releaseLock({
        toolSlug: tool,
        bookId: selectedBook!._id,
        board: selectedBook!.board || undefined,
        className: classNumber,
        subjectName: subject,
        topicName: topic,
        subtopicName: subtopic,
      }),
    onSuccess: () => toast({ title: "Lock released" }),
    onError: (e: Error) => toast({ title: "Release failed", description: e.message, variant: "destructive" }),
  });

  const generateMut = useMutation({
    mutationFn: () =>
      aiStudioApi.generateBatch({
        toolSlug: tool,
        bookId: selectedBook!._id,
        board: selectedBook!.board || undefined,
        className: classNumber,
        classNumber,
        subjectName: subject,
        subject,
        topicName: topic,
        topic,
        subtopicName: subtopic,
        subtopic,
        batchSize: variants,
        qualityTier: "premium",
        useBookKnowledge: true,
        async: true,
      }),
    onSuccess: (j) => {
      batchToastShownRef.current = null;
      setBatchJobId(j.jobId);
      setHighlightRecordId(null);
      pollBatchJob();
    },
    onError: (e: Error) => {
      const locked = /locked|already running|409/i.test(e.message);
      toast({
        title: locked ? "Generation locked" : "Error",
        description: locked ? "Wait or click Release lock." : e.message,
        variant: "destructive",
      });
    },
  });

  const bookReady = selectedBook?.status === "ready";
  const canPickTool = bookReady;
  const canFillInputs = bookReady && Boolean(tool);
  const canGenerate = canFillInputs && Boolean(classNumber && subject && topic);
  const generating = generateMut.isPending || Boolean(batchJobId && batchJob && !batchJob.done);

  useEffect(() => {
    if (selectedBook) {
      setClassNumber(selectedBook.classNumber || "");
      setSubject(selectedBook.subject || "");
    }
  }, [selectedBook]);

  useEffect(() => {
    if (initialTool && ACTIVE_TOOL_IDS.includes(initialTool as (typeof ACTIVE_TOOL_IDS)[number])) {
      setTool(initialTool);
    }
  }, [initialTool]);

  useEffect(() => {
    if (!initialBookId || !books.length) return;
    const book = books.find((b) => b._id === initialBookId);
    if (book?.status === "ready") setSelectedBook(book);
  }, [initialBookId, books]);

  const selectBook = (book: BookKnowledgeBase) => {
    if (book.status !== "ready") return;
    setSelectedBook(book);
    setHighlightRecordId(null);
    setBatchJobId(null);
  };

  const readyBooks = books.filter((b) => b.status === "ready");
  const otherBooks = books.filter((b) => b.status !== "ready");

  return (
    <div className="space-y-5">
      {/* 1 — PDF selection */}
      <SectionShell
        step={1}
        title="Select textbook (PDF)"
        subtitle="Choose an indexed book from your knowledge base"
      >
        {booksError && books.length === 0 ? (
          <LoadError message={loadErrorMessage(booksErr, "textbooks")} onRetry={() => void refetchBooks()} />
        ) : books.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
            No textbooks yet. Upload or import a PDF in the first tab, then return here.
          </p>
        ) : (
          <div className="space-y-3">
            <div className="space-y-2">
              {readyBooks.map((book) => {
                const selected = selectedBook?._id === book._id;
                return (
                  <motion.button
                    key={book._id}
                    type="button"
                    whileHover={{ scale: 1.005 }}
                    onClick={() => selectBook(book)}
                    className={cn(
                      "flex w-full items-center gap-4 rounded-2xl border px-4 py-3.5 text-left transition sm:px-5 sm:py-4",
                      selected
                        ? "border-violet-500 bg-violet-50 ring-2 ring-violet-200"
                        : "border-slate-200 bg-white hover:border-violet-200 hover:bg-slate-50/80",
                    )}
                  >
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-100">
                      <PdfIcon className="h-5 w-5 text-violet-600" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-bold text-slate-900 sm:text-base">{book.title}</p>
                        <Badge variant="success" className="text-[10px]">Ready</Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
                        Class {book.classNumber} · {book.subject} · {book.chunkCount ?? 0} chunks
                      </p>
                    </div>
                    {selected && (
                      <span className="shrink-0 rounded-full bg-violet-600 px-3 py-1 text-xs font-semibold text-white">
                        Selected
                      </span>
                    )}
                  </motion.button>
                );
              })}
            </div>
            {otherBooks.length > 0 && (
              <p className="text-xs text-slate-400">
                {otherBooks.length} book(s) still indexing — only ready books can be used.
              </p>
            )}
          </div>
        )}
      </SectionShell>

      {/* 2 — Tool selection */}
      <SectionShell
        step={2}
        title="Select generation tool"
        subtitle="Pick what type of content to create from the textbook"
        disabled={!canPickTool}
      >
        {!canPickTool ? (
          <p className="text-sm text-slate-500">Select a ready textbook above first.</p>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              {activeTools.map((t) => {
                const selected = tool === t.id;
                const Icon = TOOL_ICONS[t.icon] || Lightbulb;
                const theme = toolSelectTheme(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    disabled={!canPickTool}
                    onClick={() => setTool(t.id)}
                    className={cn(
                      "relative rounded-2xl border p-4 text-left transition",
                      selected ? theme.selectedCard : theme.idleCard,
                    )}
                  >
                    {selected ? (
                      <span className={cn("absolute right-3 top-3 flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-white", theme.badge)}>
                        <CheckCircle2 className="h-3 w-3" />
                        Selected
                      </span>
                    ) : null}
                    <div className="flex items-start gap-3 pr-16">
                      <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", theme.iconWrap)}>
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="font-bold text-slate-900">{t.name}</p>
                          {selected ? (
                            <span className={cn("h-2 w-2 shrink-0 rounded-full", theme.dot)} aria-hidden />
                          ) : null}
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500 line-clamp-2">
                          {TOOL_OUTPUT_LINES[t.id as keyof typeof TOOL_OUTPUT_LINES] || t.description}
                        </p>
                      </div>
                      <ToolIllustration name={t.illustration} className="ml-auto h-8 w-8 opacity-30" />
                    </div>
                  </button>
                );
              })}
            </div>
            {tool ? (
              <div className={cn("mt-4 flex items-center gap-2 rounded-xl border px-4 py-3 text-sm", toolSelectTheme(tool).banner)}>
                <CheckCircle2 className="h-4 w-4 shrink-0 opacity-80" />
                <span>
                  Active tool: <strong>{activeTools.find((t) => t.id === tool)?.name || tool}</strong>
                </span>
              </div>
            ) : null}
          </>
        )}
      </SectionShell>

      {/* 3 — Inputs + Generate */}
      <SectionShell
        step={3}
        title="Curriculum inputs"
        subtitle="Set class, subject, and topic — then generate"
        disabled={!canFillInputs}
      >
        {!canFillInputs ? (
          <p className="text-sm text-slate-500">Select a textbook and tool above first.</p>
        ) : (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label className="text-xs text-slate-500">Class *</Label>
                <Input className="mt-1 rounded-xl" value={classNumber} onChange={(e) => setClassNumber(e.target.value)} placeholder="e.g. 6" />
              </div>
              <div>
                <Label className="text-xs text-slate-500">Subject *</Label>
                <Input className="mt-1 rounded-xl" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. Maths" />
              </div>
              <div>
                <Label className="text-xs text-slate-500">Topic *</Label>
                <Input className="mt-1 rounded-xl" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. Large Numbers" />
              </div>
              <div>
                <Label className="text-xs text-slate-500">Subtopic (optional)</Label>
                <Input className="mt-1 rounded-xl" value={subtopic} onChange={(e) => setSubtopic(e.target.value)} placeholder="e.g. Ascending order" />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-violet-100 bg-violet-50/50 px-4 py-4">
              <Label className="shrink-0 text-sm font-semibold">Batch size</Label>
              <Slider className="max-w-[180px] flex-1" min={1} max={5} step={1} value={[variants]} onValueChange={([v]) => setVariants(v)} />
              <span className="text-sm text-slate-600">{variants} record{variants === 1 ? "" : "s"}</span>
              <div className="ml-auto flex flex-wrap gap-2">
                <Button type="button" className="rounded-xl" disabled={!canGenerate || generating} onClick={() => generateMut.mutate()}>
                  {generating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
                  {generating ? "Generating…" : "Generate"}
                </Button>
                <Button type="button" variant="outline" className="rounded-xl" disabled={!canGenerate} onClick={() => releaseLockMut.mutate()}>
                  Release lock
                </Button>
              </div>
            </div>

            {generating && batchJob && (
              <p className="text-sm text-violet-700">{batchJob.progress || "Generating book-grounded content…"}</p>
            )}

            {batchJobId && batchJob?.done && batchJob.result != null && !(batchJob.result as { savedCount?: number }).savedCount && (
              <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                {(batchJob.error || (batchJob.result as { lastError?: string }).lastError || "Generation failed").slice(0, 300)}
              </p>
            )}
          </div>
        )}
      </SectionShell>

      {/* 4 — Generated content */}
      <SectionShell
        step={4}
        title="Generated content"
        subtitle="All saved content — expand by tool, class, subject, topic, and subtopic"
      >
        {savedLoading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-violet-600" />
          </div>
        ) : savedError && !savedFromDb ? (
          <LoadError message={loadErrorMessage(savedErr, "saved content")} onRetry={() => void refetchSaved()} />
        ) : (
          <SavedContentTree
            records={savedItems}
            highlightRecordId={highlightRecordId}
            onDelete={(id) => deleteMut.mutate(id)}
            isDeleting={deleteMut.isPending}
          />
        )}
      </SectionShell>
    </div>
  );
}
