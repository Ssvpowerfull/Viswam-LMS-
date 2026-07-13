import { useState } from "react";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Sparkles } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TextbookUploadForm } from "./TextbookUploadForm";
import { TextbookImportPanel } from "./TextbookImportPanel";
import { TextbookLibrary } from "./TextbookLibrary";
import { AiStudioWizard } from "./AiStudioWizard";
import type { BookKnowledgeBase } from "@/lib/ai-content-studio-api";
import { cn } from "@/lib/utils";

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 15000, retry: 1 } },
});

type StudioTab = "import" | "generate";

function AiContentStudioInner() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<StudioTab>("import");
  const [prefillBookId, setPrefillBookId] = useState("");
  const [prefillTool, setPrefillTool] = useState("");
  const [generatorKey, setGeneratorKey] = useState(0);

  const refreshBooks = () => {
    void queryClient.invalidateQueries({ queryKey: ["ai-studio-books"] });
    void queryClient.invalidateQueries({ queryKey: ["ai-studio-pdf-catalog"] });
  };

  const handleSelectBook = (book: BookKnowledgeBase) => {
    setPrefillBookId(book._id);
    setPrefillTool("");
    setGeneratorKey((k) => k + 1);
    setTab("generate");
  };

  return (
    <div className="sa-premium-scope mx-auto w-full max-w-[1100px] space-y-6 pb-12">
      <header className="rounded-[24px] border border-violet-100 bg-gradient-to-br from-white via-violet-50/30 to-sky-50/40 p-6 shadow-sm">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-violet-600">Super Admin</p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
          AI Content Studio
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-600">
          Upload & import textbooks, then generate book-grounded learning content in four steps.
        </p>
      </header>

      <Tabs value={tab} onValueChange={(v) => setTab(v as StudioTab)} className="space-y-6">
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm">
          <TabsTrigger
            value="import"
            className={cn(
              "gap-2 rounded-xl py-3 text-sm font-semibold data-[state=active]:bg-violet-600 data-[state=active]:text-white",
            )}
          >
            <BookOpen className="h-4 w-4" />
            PDF upload & import
          </TabsTrigger>
          <TabsTrigger
            value="generate"
            className={cn(
              "gap-2 rounded-xl py-3 text-sm font-semibold data-[state=active]:bg-violet-600 data-[state=active]:text-white",
            )}
          >
            <Sparkles className="h-4 w-4" />
            Content generator
          </TabsTrigger>
        </TabsList>

        <TabsContent value="import" className="mt-0 space-y-6">
          <section className="rounded-[24px] border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-5">
              <h2 className="text-lg font-bold text-slate-900">Upload new PDF</h2>
              <p className="mt-1 text-sm text-slate-500">PDF, DOCX, or TXT — indexed automatically for RAG.</p>
            </div>
            <TextbookUploadForm onUploaded={refreshBooks} />
          </section>

          <section className="rounded-[24px] border border-slate-200 bg-white p-6 shadow-sm">
            <TextbookImportPanel onImported={refreshBooks} />
          </section>

          <section className="rounded-[24px] border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-5">
              <h2 className="text-lg font-bold text-slate-900">Indexed knowledge base</h2>
              <p className="mt-1 text-sm text-slate-500">Click a ready book to open the content generator.</p>
            </div>
            <TextbookLibrary onSelectBook={handleSelectBook} />
          </section>
        </TabsContent>

        <TabsContent value="generate" className="mt-0">
          <AiStudioWizard
            key={generatorKey}
            initialTool={prefillTool}
            initialBookId={prefillBookId}
            onComplete={() => void queryClient.invalidateQueries({ queryKey: ["ai-records"] })}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

export default function AiContentStudio() {
  return (
    <QueryClientProvider client={queryClient}>
      <AiContentStudioInner />
    </QueryClientProvider>
  );
}
