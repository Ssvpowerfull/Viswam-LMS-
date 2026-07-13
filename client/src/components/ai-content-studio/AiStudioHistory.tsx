import { useState, useRef, useCallback } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  Eye,
  Copy,
  RefreshCw,
  Download,
  Trash2,
  Search,
  Filter,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { aiStudioApi, type AiGenerationRecord } from "@/lib/ai-content-studio-api";
import { ToolPreview } from "./preview/ToolPreview";
import { exportRecordToPdf } from "./export-pdf";
import { GroundingBadge } from "./GroundingBadge";
import { filterActiveTools } from "./activeTools";
import { useToast } from "@/hooks/use-toast";

export function AiStudioHistory({ onPreview }: { onPreview?: (r: AiGenerationRecord) => void }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [tool, setTool] = useState("");
  const [status, setStatus] = useState("");
  const [showAllTools, setShowAllTools] = useState(false);
  const [preview, setPreview] = useState<AiGenerationRecord | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);

  const { data: meta } = useQuery({
    queryKey: ["ai-studio-meta"],
    queryFn: () => aiStudioApi.meta(),
  });
  const allToolOptions = meta?.tools || [];
  const toolOptions = showAllTools ? allToolOptions : filterActiveTools(allToolOptions);

  const filters = {
    ...(search && { search }),
    ...(tool && { tool }),
    ...(status && { status }),
  };

  const { data, fetchNextPage, hasNextPage, isFetchingNextPage, isLoading } = useInfiniteQuery({
    queryKey: ["ai-records", filters],
    queryFn: ({ pageParam = 1 }) =>
      aiStudioApi.listRecords({ ...filters, page: String(pageParam), limit: "12" }),
    getNextPageParam: (last, pages) => (last.hasMore ? pages.length + 1 : undefined),
    initialPageParam: 1,
  });

  const records = data?.pages.flatMap((p) => p.items) || [];

  const deleteMut = useMutation({
    mutationFn: (id: string) => aiStudioApi.deleteRecord(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ai-records"] });
      toast({ title: "Deleted" });
    },
  });

  const dupMut = useMutation({
    mutationFn: (id: string) => aiStudioApi.duplicateRecord(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ai-records"] });
      toast({ title: "Duplicated" });
    },
  });

  const regenMut = useMutation({
    mutationFn: (id: string) => aiStudioApi.regenerateRecord(id),
    onSuccess: () => toast({ title: "Regeneration started" }),
  });

  const openPreview = useCallback(
    async (id: string) => {
      const full = await aiStudioApi.getRecord(id);
      setPreview(full);
      onPreview?.(full);
    },
    [onPreview],
  );

  const handlePdf = async (record: AiGenerationRecord) => {
    if (!preview || preview._id !== record._id) {
      const full = await aiStudioApi.getRecord(record._id);
      setPreview(full);
      setTimeout(async () => {
        const el = document.getElementById(`ai-preview-${full._id}`);
        if (el) await exportRecordToPdf(el, full._id, full.title);
      }, 400);
      return;
    }
    const el = previewRef.current?.querySelector(`#ai-preview-${record._id}`) as HTMLElement;
    if (el) await exportRecordToPdf(el, record._id, record.title);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            className="pl-9 rounded-2xl"
            placeholder="Search title or topic…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select value={tool || "all"} onValueChange={(v) => setTool(v === "all" ? "" : v)}>
          <SelectTrigger className="w-[180px] rounded-2xl">
            <Filter className="mr-2 h-4 w-4" />
            <SelectValue placeholder="Tool" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All tools</SelectItem>
            {toolOptions.map((t) => (
              <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          type="button"
          variant={showAllTools ? "secondary" : "outline"}
          size="sm"
          className="rounded-2xl"
          onClick={() => setShowAllTools((v) => !v)}
        >
          {showAllTools ? "Active tools only" : "Show all tools"}
        </Button>
        <Select value={status || "all"} onValueChange={(v) => setStatus(v === "all" ? "" : v)}>
          <SelectTrigger className="w-[140px] rounded-2xl">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All</SelectItem>
            <SelectItem value="ready">Ready</SelectItem>
            <SelectItem value="error">Error</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {isLoading && <p className="text-sm text-slate-500">Loading records…</p>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {records.map((r, i) => (
          <motion.article
            key={r._id}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: (i % 12) * 0.03 }}
            whileHover={{ y: -4 }}
            className="overflow-hidden rounded-[24px] border border-slate-200 bg-white shadow-sm"
          >
            <div className="h-32 bg-gradient-to-br from-violet-100 via-sky-50 to-teal-50 p-4">
              <span className="rounded-full bg-white/80 px-2 py-0.5 text-xs font-semibold text-violet-800">
                {r.toolName || r.tool}
              </span>
              <h3 className="mt-2 line-clamp-2 text-lg font-bold text-slate-900">{r.title}</h3>
            </div>
            <div className="space-y-2 p-4 text-xs text-slate-500">
              <p>Class {r.classNumber} · {r.subject}</p>
              <p>{r.topic} · Variant {r.variant}</p>
              <p>{new Date(r.createdAt).toLocaleString()}</p>
              <GroundingBadge bookTextUsed={r.bookTextUsed} ragChunkCount={r.ragChunkCount} />
            </div>
            <div className="flex flex-wrap gap-1 border-t border-slate-100 p-3">
              <Button size="sm" variant="ghost" onClick={() => openPreview(r._id)}>
                <Eye className="h-4 w-4" />
              </Button>
              <Button size="sm" variant="ghost" onClick={() => dupMut.mutate(r._id)}>
                <Copy className="h-4 w-4" />
              </Button>
              <Button size="sm" variant="ghost" onClick={() => regenMut.mutate(r._id)}>
                <RefreshCw className="h-4 w-4" />
              </Button>
              <Button size="sm" variant="ghost" onClick={() => handlePdf(r)}>
                <Download className="h-4 w-4" />
              </Button>
              <Button size="sm" variant="ghost" onClick={() => deleteMut.mutate(r._id)}>
                <Trash2 className="h-4 w-4 text-red-500" />
              </Button>
            </div>
          </motion.article>
        ))}
      </div>

      {hasNextPage && (
        <div className="text-center">
          <Button variant="outline" className="rounded-2xl" disabled={isFetchingNextPage} onClick={() => fetchNextPage()}>
            {isFetchingNextPage ? "Loading…" : "Load more"}
          </Button>
        </div>
      )}

      <Dialog open={Boolean(preview)} onOpenChange={(o) => !o && setPreview(null)}>
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto rounded-[24px]">
          <DialogHeader>
            <DialogTitle>Preview</DialogTitle>
          </DialogHeader>
          <div ref={previewRef}>{preview && <ToolPreview record={preview} />}</div>
          {preview && (
            <Button className="rounded-2xl" onClick={() => handlePdf(preview)}>
              <Download className="mr-2 h-4 w-4" />
              Download PDF
            </Button>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
