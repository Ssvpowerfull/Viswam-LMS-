import { useRef, useState } from "react";
import { motion } from "framer-motion";
import { Upload, FileText, ImagePlus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { aiStudioApi } from "@/lib/ai-content-studio-api";
import { cn } from "@/lib/utils";

type Props = {
  onUploaded?: () => void;
  className?: string;
};

export function TextbookUploadForm({ onUploaded, className }: Props) {
  const pdfRef = useRef<HTMLInputElement>(null);
  const coverRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [classNumber, setClassNumber] = useState("");
  const [subject, setSubject] = useState("");
  const [topic, setTopic] = useState("");
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  const canSubmit = Boolean(title.trim() && classNumber.trim() && subject.trim() && pdfFile);

  const handleSubmit = async () => {
    if (!canSubmit || !pdfFile) return;
    setUploading(true);
    setError("");
    try {
      const fd = new FormData();
      const fieldName = /\.(docx|txt)$/i.test(pdfFile.name) ? "file" : "pdf";
      fd.append(fieldName, pdfFile);
      if (coverFile) fd.append("cover", coverFile);
      fd.append("title", title.trim());
      fd.append("classNumber", classNumber.trim());
      fd.append("subject", subject.trim());
      if (topic.trim()) fd.append("topic", topic.trim());

      await aiStudioApi.uploadTextbook(fd);

      setTitle("");
      setClassNumber("");
      setSubject("");
      setTopic("");
      setPdfFile(null);
      setCoverFile(null);
      if (pdfRef.current) pdfRef.current.value = "";
      if (coverRef.current) coverRef.current.value = "";
      onUploaded?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn(
        "rounded-[24px] border border-violet-200 bg-gradient-to-br from-violet-50/80 via-white to-sky-50/50 p-5 sm:p-6",
        className,
      )}
    >
      <div className="mb-4 flex items-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-600 text-white shadow-lg shadow-violet-200">
          <Upload className="h-6 w-6" />
        </div>
        <div>
          <h3 className="text-lg font-bold text-slate-900">Upload textbook</h3>
          <p className="text-sm text-slate-600">
            Add a PDF, DOCX, or TXT file with class and subject — indexing starts automatically
          </p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Label>Book title</Label>
          <Input
            className="mt-1 rounded-xl"
            placeholder="e.g. Science Textbook Class 8"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <div>
          <Label>Class</Label>
          <Input
            className="mt-1 rounded-xl"
            placeholder="e.g. 8"
            value={classNumber}
            onChange={(e) => setClassNumber(e.target.value)}
          />
        </div>
        <div>
          <Label>Subject</Label>
          <Input
            className="mt-1 rounded-xl"
            placeholder="e.g. Science, Mathematics"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          />
        </div>
        <div className="sm:col-span-2">
          <Label>Chapter / topic (optional)</Label>
          <Input
            className="mt-1 rounded-xl"
            placeholder="e.g. Light and Reflection"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
          />
        </div>
        <div>
          <Label>Textbook file (PDF, DOCX, TXT)</Label>
          <button
            type="button"
            onClick={() => pdfRef.current?.click()}
            className={cn(
              "mt-1 flex w-full items-center gap-3 rounded-xl border border-dashed px-4 py-3 text-left transition",
              pdfFile ? "border-emerald-300 bg-emerald-50" : "border-slate-300 bg-white hover:border-violet-300",
            )}
          >
            <FileText className={cn("h-5 w-5", pdfFile ? "text-emerald-600" : "text-slate-400")} />
            <span className="truncate text-sm text-slate-700">
              {pdfFile ? pdfFile.name : "Choose file"}
            </span>
          </button>
          <input
            ref={pdfRef}
            type="file"
            accept="application/pdf,.pdf,text/plain,.txt,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.docx"
            className="hidden"
            onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
          />
        </div>
        <div>
          <Label>Cover image (optional)</Label>
          <button
            type="button"
            onClick={() => coverRef.current?.click()}
            className="mt-1 flex w-full items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-white px-4 py-3 text-left hover:border-violet-300"
          >
            <ImagePlus className="h-5 w-5 text-slate-400" />
            <span className="truncate text-sm text-slate-700">
              {coverFile ? coverFile.name : "Add cover"}
            </span>
          </button>
          <input
            ref={coverRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => setCoverFile(e.target.files?.[0] || null)}
          />
        </div>
      </div>

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

      <Button
        type="button"
        className="mt-5 w-full rounded-2xl bg-violet-600 hover:bg-violet-700 sm:w-auto"
        disabled={!canSubmit || uploading}
        onClick={handleSubmit}
      >
        {uploading ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Uploading & indexing…
          </>
        ) : (
          <>
            <Upload className="mr-2 h-4 w-4" />
            Upload & start indexing
          </>
        )}
      </Button>
    </motion.div>
  );
}
