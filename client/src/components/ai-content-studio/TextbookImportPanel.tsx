import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileText, Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { aiStudioApi, type BookKnowledgeBase } from "@/lib/ai-content-studio-api";
import { apiFetch, API_BASE_URL } from "@/lib/api-config";
import { resolvePdfCatalogDisplay, type PdfCatalogRow } from "@/lib/ai-studio-catalog-meta";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";

type CatalogContent = PdfCatalogRow;

const PDF_TYPES = new Set(["TextBook", "Workbook", "Material"]);

function isPdfLike(row: CatalogContent) {
  if (!row.fileUrl) return false;
  if (row.type && PDF_TYPES.has(row.type)) return true;
  return /\.pdf($|\?)/i.test(row.fileUrl);
}

async function fetchPdfCatalog(): Promise<CatalogContent[]> {
  const res = await apiFetch("/api/super-admin/content?includeInactive=true");
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.message || "Failed to load curriculum content");
  const rows = (body.data || []) as CatalogContent[];
  return rows.filter(isPdfLike);
}

type Props = {
  onImported?: () => void;
  className?: string;
};

export function TextbookImportPanel({ onImported, className }: Props) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");

  const { data: catalog = [], isLoading, isError } = useQuery({
    queryKey: ["ai-studio-pdf-catalog"],
    queryFn: fetchPdfCatalog,
  });

  const { data: books = [] } = useQuery({
    queryKey: ["ai-studio-books"],
    queryFn: () => aiStudioApi.listBooks(),
  });

  const importedByContentId = useMemo(() => {
    const map = new Map<string, BookKnowledgeBase>();
    for (const book of books) {
      if (book.contentId) map.set(String(book.contentId), book);
    }
    return map;
  }, [books]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return catalog;
    return catalog.filter((row) => {
      const display = resolvePdfCatalogDisplay(row);
      return (
        display.title.toLowerCase().includes(q) ||
        display.subjectName.toLowerCase().includes(q) ||
        display.classNumber.includes(q) ||
        (row.topic || "").toLowerCase().includes(q) ||
        (row.chapter || "").toLowerCase().includes(q)
      );
    });
  }, [catalog, search]);

  const importMut = useMutation({
    mutationFn: (contentId: string) => aiStudioApi.ingestBook(contentId),
    onSuccess: () => {
      toast({ title: "Import started", description: "PDF text is being extracted and indexed." });
      void queryClient.invalidateQueries({ queryKey: ["ai-studio-books"] });
      onImported?.();
    },
    onError: (e: Error) =>
      toast({ title: "Import failed", description: e.message, variant: "destructive" }),
  });

  return (
    <div className={cn("rounded-[24px] border border-sky-200 bg-gradient-to-br from-sky-50/60 via-white to-violet-50/40 p-5 sm:p-6", className)}>
      <div className="mb-4 flex items-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-600 text-white shadow-lg shadow-sky-200">
          <Download className="h-6 w-6" />
        </div>
        <div>
          <h3 className="text-lg font-bold text-slate-900">Import PDF from curriculum</h3>
          <p className="text-sm text-slate-600">
            Pull existing textbook PDFs from Super Admin content catalog into the AI knowledge base.
          </p>
        </div>
      </div>

      <div className="relative mb-4 max-w-md">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <Input
          className="rounded-xl pl-9"
          placeholder="Search by title, subject, class…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {isLoading && (
        <p className="flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading curriculum PDFs…
        </p>
      )}

      {isError && (
        <p className="text-sm text-red-600">Could not load curriculum content. Check backend connection.</p>
      )}

      {!isLoading && !isError && filtered.length === 0 && (
        <p className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-8 text-center text-sm text-slate-500">
          No PDF textbooks found in the content catalog.
        </p>
      )}

      <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
        {filtered.map((row) => {
          const existing = importedByContentId.get(row._id);
          const busy = importMut.isPending && importMut.variables === row._id;
          const display = resolvePdfCatalogDisplay(row);

          return (
            <div
              key={row._id}
              className="flex w-full flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 sm:px-5"
            >
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <FileText className="mt-0.5 h-5 w-5 shrink-0 text-sky-600" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-slate-900 line-clamp-2">{display.title}</p>
                  <p className="text-xs text-slate-500 sm:text-sm">{display.subtitle}</p>
                  {existing && (
                    <p className="mt-1 text-xs font-medium text-emerald-700">
                      Indexed — {existing.chunkCount ?? 0} chunks · {existing.status}
                      {existing.title && existing.title !== display.title ? ` · saved as “${existing.title}”` : ""}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex shrink-0 gap-2">
                {row.fileUrl && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="rounded-xl"
                    asChild
                  >
                    <a href={row.fileUrl.startsWith("http") ? row.fileUrl : `${API_BASE_URL}${row.fileUrl}`} target="_blank" rel="noreferrer">
                      View PDF
                    </a>
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  className="rounded-xl"
                  disabled={busy || existing?.status === "processing" || existing?.status === "pending"}
                  onClick={() => importMut.mutate(row._id)}
                >
                  {busy ? (
                    <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="mr-1 h-3.5 w-3.5" />
                  )}
                  {existing ? "Re-import" : "Import"}
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
