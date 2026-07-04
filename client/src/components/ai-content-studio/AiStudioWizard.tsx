import { useState, useEffect, useCallback } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { aiStudioApi, type AiStudioTool, type BookKnowledgeBase } from "@/lib/ai-content-studio-api";
import { TextbookUploadForm } from "./TextbookUploadForm";
import { ToolIllustration } from "./illustrations";
import { GenerationPipeline } from "./GenerationPipeline";
import { BookPipeline } from "./BookPipeline";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";

const STEPS = ["Select book", "Curriculum", "Choose tool", "Options", "Generate"];

type WizardProps = {
  onComplete?: () => void;
  onCancel?: () => void;
};

export function AiStudioWizard({ onComplete, onCancel }: WizardProps) {
  const { toast } = useToast();
  const [step, setStep] = useState(0);
  const [selectedBook, setSelectedBook] = useState<BookKnowledgeBase | null>(null);
  const [classNumber, setClassNumber] = useState("");
  const [subject, setSubject] = useState("");
  const [topic, setTopic] = useState("");
  const [subtopic, setSubtopic] = useState("");
  const [tool, setTool] = useState("");
  const [variants, setVariants] = useState(1);
  const [difficulty, setDifficulty] = useState("medium");
  const [language, setLanguage] = useState("en");
  const [creativity, setCreativity] = useState(0.7);
  const [jobId, setJobId] = useState<string | null>(null);

  const hasProcessing = (list: BookKnowledgeBase[]) =>
    list.some((b) => b.status === "processing" || b.status === "pending");

  const { data: books = [], refetch: refetchBooks } = useQuery({
    queryKey: ["ai-studio-books"],
    queryFn: () => aiStudioApi.listBooks(),
    refetchInterval: (q) => (hasProcessing(q.state.data || []) ? 3000 : false),
  });

  const { data: meta } = useQuery({
    queryKey: ["ai-studio-meta"],
    queryFn: () => aiStudioApi.meta(),
  });

  const tools: AiStudioTool[] = meta?.tools || [];

  const { data: estimate } = useQuery({
    queryKey: ["ai-estimate", tool, variants],
    queryFn: () => aiStudioApi.estimate({ tool, variants, batchSize: 1 }),
    enabled: Boolean(tool) && step >= 3,
  });

  const { data: job, refetch: pollJob } = useQuery({
    queryKey: ["ai-job", jobId],
    queryFn: () => aiStudioApi.getJob(jobId!),
    enabled: Boolean(jobId),
    refetchInterval: (q) => {
      const status = q.state.data?.status;
      return status === "completed" || status === "failed" ? false : 1500;
    },
  });

  useEffect(() => {
    if (job?.status === "completed") {
      toast({ title: "Generation complete", description: "Your content has been saved." });
      onComplete?.();
    }
    if (job?.status === "failed") {
      toast({ title: "Generation failed", description: job.errorMessage, variant: "destructive" });
    }
  }, [job?.status, job?.errorMessage, onComplete, toast]);

  const generateMut = useMutation({
    mutationFn: () =>
      aiStudioApi.generate({
        bookId: selectedBook!._id,
        tool,
        classNumber,
        subject,
        topic,
        subtopic,
        variants,
        difficulty,
        language,
        creativity,
        batchSize: 1,
      }),
    onSuccess: (j) => {
      setJobId(j._id);
      setStep(4);
      pollJob();
    },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  const canNext = useCallback(() => {
    if (step === 0) return Boolean(selectedBook?.status === "ready");
    if (step === 1) return Boolean(classNumber && subject && topic);
    if (step === 2) return Boolean(tool);
    if (step === 3) return true;
    return false;
  }, [step, selectedBook, classNumber, subject, topic, tool]);

  useEffect(() => {
    if (selectedBook) {
      setClassNumber(selectedBook.classNumber || "");
      setSubject(selectedBook.subject || "");
    }
  }, [selectedBook]);

  const handleUploaded = () => {
    refetchBooks();
    toast({ title: "Textbook uploaded", description: "Indexing pipeline started." });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {STEPS.map((label, i) => (
          <div
            key={label}
            className={cn(
              "rounded-full px-3 py-1 text-xs font-semibold",
              i === step ? "bg-violet-600 text-white" : i < step ? "bg-violet-100 text-violet-800" : "bg-slate-100 text-slate-500",
            )}
          >
            {i + 1}. {label}
          </div>
        ))}
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={step}
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -20 }}
          className="min-h-[320px]"
        >
          {step === 0 && (
            <div className="space-y-6">
              <TextbookUploadForm onUploaded={handleUploaded} />

              <div>
                <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">
                  Your textbooks
                </h3>
                {books.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
                    No textbooks yet. Upload a PDF above to build your knowledge base.
                  </p>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {books.map((book) => (
                      <motion.button
                        key={book._id}
                        type="button"
                        whileHover={{ y: -4 }}
                        onClick={() => book.status === "ready" && setSelectedBook(book)}
                        disabled={book.status !== "ready"}
                        className={cn(
                          "rounded-[24px] border p-4 text-left transition shadow-sm",
                          selectedBook?._id === book._id
                            ? "border-violet-400 bg-violet-50 ring-2 ring-violet-200"
                            : "border-slate-200 bg-white hover:border-violet-200",
                          book.status !== "ready" && "opacity-90",
                        )}
                      >
                        <div className="flex h-28 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-100 to-violet-50">
                          {book.coverImageUrl ? (
                            <img src={book.coverImageUrl} alt="" className="h-full w-full rounded-2xl object-cover" />
                          ) : (
                            <span className="text-4xl">📚</span>
                          )}
                        </div>
                        <h3 className="mt-3 font-bold text-slate-900 line-clamp-2">{book.title}</h3>
                        <p className="text-xs text-slate-500">
                          Class {book.classNumber} · {book.subject}
                        </p>
                        <span
                          className={cn(
                            "mt-2 inline-block rounded-full px-2 py-0.5 text-xs font-semibold",
                            book.status === "ready"
                              ? "bg-emerald-100 text-emerald-800"
                              : book.status === "error"
                                ? "bg-red-100 text-red-800"
                                : "bg-amber-100 text-amber-800",
                          )}
                        >
                          {book.status}
                        </span>
                        {(book.status === "processing" || book.status === "pending") && book.pipeline?.length > 0 && (
                          <div className="mt-3">
                            <BookPipeline pipeline={book.pipeline} status={book.status} />
                          </div>
                        )}
                      </motion.button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="grid max-w-2xl gap-4 sm:grid-cols-2">
              <div>
                <Label>Class</Label>
                <Input className="mt-1" value={classNumber} onChange={(e) => setClassNumber(e.target.value)} placeholder="e.g. 8" />
              </div>
              <div>
                <Label>Subject</Label>
                <Input className="mt-1" value={subject} onChange={(e) => setSubject(e.target.value)} />
              </div>
              <div className="sm:col-span-2">
                <Label>Topic</Label>
                <Input className="mt-1" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="What should this content focus on?" />
              </div>
              <div className="sm:col-span-2">
                <Label>Subtopic (optional)</Label>
                <Input className="mt-1" value={subtopic} onChange={(e) => setSubtopic(e.target.value)} />
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {tools.map((t) => (
                <motion.button
                  key={t.id}
                  type="button"
                  whileHover={{ y: -6, boxShadow: "0 20px 40px rgba(99,102,241,0.15)" }}
                  onClick={() => setTool(t.id)}
                  className={cn(
                    "rounded-[24px] border p-5 text-left",
                    tool === t.id ? "border-violet-400 bg-violet-50" : "border-slate-200 bg-white",
                  )}
                >
                  <ToolIllustration name={t.illustration} className="h-16 w-16" />
                  <h3 className="mt-3 font-bold text-slate-900">{t.name}</h3>
                  <p className="mt-1 text-xs text-slate-500 line-clamp-2">{t.description}</p>
                  <p className="mt-2 text-xs font-medium text-violet-700">
                    ~{t.estimatedMinutes} min · {t.sectionsCount} sections
                  </p>
                </motion.button>
              ))}
            </div>
          )}

          {step === 3 && (
            <div className="mx-auto max-w-lg space-y-5">
              <div>
                <Label>Variants</Label>
                <Slider className="mt-2" min={1} max={3} step={1} value={[variants]} onValueChange={([v]) => setVariants(v)} />
                <p className="text-xs text-slate-500 mt-1">{variants} variant(s)</p>
              </div>
              <div>
                <Label>Difficulty</Label>
                <Select value={difficulty} onValueChange={setDifficulty}>
                  <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="easy">Easy</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="hard">Hard</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Language</Label>
                <Select value={language} onValueChange={setLanguage}>
                  <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="en">English</SelectItem>
                    <SelectItem value="hi">Hindi</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Creativity</Label>
                <Slider className="mt-2" min={0.3} max={1} step={0.1} value={[creativity]} onValueChange={([v]) => setCreativity(v)} />
              </div>
              {estimate && (
                <div className="rounded-2xl border border-violet-100 bg-violet-50/50 p-4 text-sm">
                  <p>Estimated tokens: <strong>{estimate.estimatedTokens.toLocaleString()}</strong></p>
                  <p>Estimated cost: <strong>${estimate.estimatedCostUsd}</strong></p>
                  <p>Estimated time: <strong>{Math.round(estimate.estimatedTimeMs / 60000)} min</strong></p>
                </div>
              )}
            </div>
          )}

          {step === 4 && job && (
            <div className="py-8">
              <GenerationPipeline job={job} />
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      <div className="flex items-center justify-between border-t border-slate-200 pt-4">
        <Button type="button" variant="ghost" onClick={step === 0 ? onCancel : () => setStep((s) => s - 1)}>
          <ChevronLeft className="mr-1 h-4 w-4" />
          {step === 0 ? "Cancel" : "Back"}
        </Button>
        {step < 3 && (
          <Button type="button" disabled={!canNext()} onClick={() => setStep((s) => s + 1)}>
            Next
            <ChevronRight className="ml-1 h-4 w-4" />
          </Button>
        )}
        {step === 3 && (
          <Button type="button" disabled={generateMut.isPending} onClick={() => generateMut.mutate()}>
            <Sparkles className="mr-2 h-4 w-4" />
            Generate
          </Button>
        )}
      </div>
    </div>
  );
}
