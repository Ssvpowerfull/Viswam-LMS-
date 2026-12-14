import { LoadError } from "@/components/LoadError";
import { loadErrorMessage } from "@/lib/http-error";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { BookOpen, Layers, RefreshCw, Trash2, Eye, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { aiStudioApi, type BookKnowledgeBase, type BookChunkPreview } from "@/lib/ai-content-studio-api";
import { BookPipeline } from "./BookPipeline";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";

type Props = {
  onSelectBook?: (book: BookKnowledgeBase) => void;
  className?: string;
};

function statusLabel(status: string) {
  if (status === "needs_ocr") return "Needs OCR";
  return status;
}

export function TextbookLibrary({ onSelectBook, className }: Props) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [chunksBook, setChunksBook] = useState<BookKnowledgeBase | null>(null);

  const hasProcessing = (list: BookKnowledgeBase[]) =>
    list.some((b) => b.status === "processing" || b.status === "pending");

  const { data: books = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ["ai-studio-books"],
    queryFn: () => aiStudioApi.listBooks(),
    refetchInterval: (q) => (hasProcessing(q.state.data || []) ? 3000 : false),
  });

  const {
    data: chunks = [],
    isLoading: chunksLoading,
    isError: chunksError,
    error: chunksErr,
    refetch: refetchChunks,
  } = useQuery({
    queryKey: ["ai-studio-book-chunks", chunksBook?._id],
    queryFn: () => aiStudioApi.getBookChunks(chunksBook!._id),
    enabled: Boolean(chunksBook?._id),
  });

  const reindexMut = useMutation({
    mutationFn: (id: string) => aiStudioApi.reindexBook(id),
    onSuccess: () => {
      toast({ title: "Re-index started" });
      void queryClient.invalidateQueries({ queryKey: ["ai-studio-books"] });
    },
    onError: (e: Error) => toast({ title: "Re-index failed", description: e.message, variant: "destructive" }),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => aiStudioApi.deleteBook(id),
    onSuccess: () => {
      toast({ title: "Book deleted" });
      void queryClient.invalidateQueries({ queryKey: ["ai-studio-books"] });
    },
    onError: (e: Error) => toast({ title: "Delete failed", description: e.message, variant: "destructive" }),
  });

  if (isLoading) {
    return <p className="text-sm text-slate-500">Loading textbooks…</p>;
  }

  if (isError && !books.length) {
    return <LoadError message={loadErrorMessage(error, "textbooks")} onRetry={() => void refetch()} />;
  }

  if (!books.length) {
    return (
      <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">
        No textbooks yet. Upload a PDF, DOCX, or TXT file above to build your knowledge base.
      </p>
    );
  }

  return (
    <>
      <div className={cn("grid gap-4 sm:grid-cols-2 lg:grid-cols-3", className)}>
        {books.map((book, i) => {
          const ready = book.status === "ready";
          return (
            <motion.article
              key={book._id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04 }}
              className="flex flex-col rounded-[24px] border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="flex items-start gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-100 to-violet-50 text-2xl">
                  {book.coverImageUrl ? (
                    <img src={book.coverImageUrl} alt="" className="h-full w-full rounded-2xl object-cover" />
                  ) : (
                    "📚"
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="font-bold text-slate-900 line-clamp-2">{book.title}</h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {book.board} · Class {book.classNumber} · {book.subject}
                  </p>
                  <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                    <Layers className="h-3 w-3" />
                    {book.chunkCount ?? 0} chunks
                  </p>
                </div>
              </div>

              <span
                className={cn(
                  "mt-3 inline-flex w-fit rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize",
                  ready && "bg-emerald-100 text-emerald-800",
                  book.status === "needs_ocr" && "bg-orange-100 text-orange-800",
                  book.status === "error" && "bg-red-100 text-red-800",
                  !ready && book.status !== "needs_ocr" && book.status !== "error" && "bg-amber-100 text-amber-800",
                )}
              >
                {statusLabel(book.status)}
              </span>

              {book.status === "error" && book.errorMessage && (
                <p className="mt-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                  {book.errorMessage}
                </p>
              )}

              {(book.status === "processing" || book.status === "pending") && book.pipeline?.length > 0 && (
                <div className="mt-3">
                  <BookPipeline pipeline={book.pipeline} status={book.status} />
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-2">
                {ready && onSelectBook && (
                  <Button type="button" size="sm" className="rounded-xl" onClick={() => onSelectBook(book)}>
                    <BookOpen className="mr-1 h-3.5 w-3.5" />
                    Use for generation
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="rounded-xl"
                  disabled={reindexMut.isPending}
                  onClick={() => reindexMut.mutate(book._id)}
                >
                  <RefreshCw className={cn("mr-1 h-3.5 w-3.5", reindexMut.isPending && "animate-spin")} />
                  Re-index
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="rounded-xl"
                  onClick={() => setChunksBook(book)}
                >
                  <Eye className="mr-1 h-3.5 w-3.5" />
                  Chunks
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="rounded-xl text-red-600 hover:text-red-700"
                  disabled={deleteMut.isPending}
                  onClick={() => {
                    if (window.confirm(`Delete "${book.title}" and all indexed chunks?`)) {
                      deleteMut.mutate(book._id);
                    }
                  }}
                >
                  <Trash2 className="mr-1 h-3.5 w-3.5" />
                  Delete
                </Button>
              </div>
            </motion.article>
          );
        })}
      </div>

      <Dialog open={Boolean(chunksBook)} onOpenChange={(open) => !open && setChunksBook(null)}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto rounded-[24px]">
          <DialogHeader>
            <DialogTitle>Indexed chunks — {chunksBook?.title}</DialogTitle>
          </DialogHeader>
          {chunksLoading ? (
            <p className="flex items-center gap-2 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading chunks…
            </p>
          ) : chunksError && chunks.length === 0 ? (
            <LoadError message={loadErrorMessage(chunksErr, "indexed chunks")} onRetry={() => void refetchChunks()} />
          ) : chunks.length === 0 ? (
            <p className="text-sm text-slate-500">No chunks indexed yet.</p>
          ) : (
            <div className="space-y-3">
              {chunks.map((chunk: BookChunkPreview) => (
                <div key={chunk._id} className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-600">
                    <span>#{chunk.chunkIndex}</span>
                    {chunk.chapter && <span>· {chunk.chapter}</span>}
                    {chunk.topic && <span>· {chunk.topic}</span>}
                    {chunk.wordCount != null && <span>· {chunk.wordCount} words</span>}
                  </div>
                  <p className="mt-2 line-clamp-4 text-sm text-slate-700">{chunk.text}</p>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
