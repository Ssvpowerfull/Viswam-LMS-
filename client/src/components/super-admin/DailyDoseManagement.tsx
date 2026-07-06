import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Plus, Trash2, Upload, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import {
  deleteDailyDoseEntry,
  downloadDailyDoseCsvTemplate,
  listDailyDoseEntries,
  saveDailyDoseEntry,
  todayDateKey,
  uploadDailyDoseCsv,
  type DailyDoseDetailField,
  type DailyDoseEntry,
} from "@/lib/daily-dose-api";

function emptyWordForm(date: string) {
  return {
    publishDate: date,
    heading: "",
    word: "",
    detailFields: [{ label: "", details: "" }] as DailyDoseDetailField[],
    isActive: true,
  };
}

function emptyQuestionForm(date: string) {
  return {
    publishDate: date,
    question: "",
    answer: "",
    thinkSeconds: 30,
    isActive: true,
  };
}

export default function DailyDoseManagement() {
  const { toast } = useToast();
  const [tab, setTab] = useState<"word" | "question">("word");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [entries, setEntries] = useState<DailyDoseEntry[]>([]);
  const [wordForm, setWordForm] = useState(() => emptyWordForm(todayDateKey()));
  const [questionForm, setQuestionForm] = useState(() => emptyQuestionForm(todayDateKey()));

  const load = useCallback(async () => {
    setLoading(true);
    const rows = await listDailyDoseEntries(tab);
    setEntries(rows);
    const today = rows.find((r) => r.publishDate === (tab === "word" ? wordForm.publishDate : questionForm.publishDate));
    if (tab === "word" && today) {
      setWordForm({
        publishDate: today.publishDate,
        heading: today.heading || "",
        word: today.word || "",
        detailFields: today.detailFields?.length
          ? today.detailFields
          : [{ label: "", details: "" }],
        isActive: today.isActive,
      });
    }
    if (tab === "question" && today) {
      setQuestionForm({
        publishDate: today.publishDate,
        question: today.question || "",
        answer: today.answer || "",
        thinkSeconds: today.thinkSeconds ?? 30,
        isActive: today.isActive,
      });
    }
    setLoading(false);
  }, [tab, wordForm.publishDate, questionForm.publishDate]);

  useEffect(() => {
    void load();
  }, [load]);

  const recent = useMemo(() => entries.slice(0, 12), [entries]);

  const saveWord = async () => {
    if (!wordForm.word.trim()) {
      toast({ title: "Word is required", variant: "destructive" });
      return;
    }
    setSaving(true);
    const data = await saveDailyDoseEntry({
      type: "word",
      publishDate: wordForm.publishDate,
      heading: wordForm.heading,
      word: wordForm.word,
      detailFields: wordForm.detailFields.filter((f) => f.label.trim()),
      isActive: wordForm.isActive,
    });
    setSaving(false);
    if (!data) {
      toast({ title: "Could not save Word a Day", variant: "destructive" });
      return;
    }
    toast({ title: "Word a Day saved" });
    void load();
  };

  const saveQuestion = async () => {
    if (!questionForm.question.trim() || !questionForm.answer.trim()) {
      toast({ title: "Question and answer are required", variant: "destructive" });
      return;
    }
    setSaving(true);
    const data = await saveDailyDoseEntry({
      type: "question",
      publishDate: questionForm.publishDate,
      question: questionForm.question,
      answer: questionForm.answer,
      thinkSeconds: questionForm.thinkSeconds,
      isActive: questionForm.isActive,
    });
    setSaving(false);
    if (!data) {
      toast({ title: "Could not save Question of the Day", variant: "destructive" });
      return;
    }
    toast({ title: "Question of the Day saved" });
    void load();
  };

  const handleCsvUpload = async (file: File) => {
    setUploading(true);
    const result = await uploadDailyDoseCsv(tab, file);
    setUploading(false);
    if (!result.ok) {
      toast({ title: result.message || "CSV upload failed", variant: "destructive" });
      return;
    }
    toast({ title: result.message || `Imported ${result.count} rows` });
    void load();
  };

  const removeEntry = async (id: string) => {
    const ok = await deleteDailyDoseEntry(id);
    if (!ok) {
      toast({ title: "Delete failed", variant: "destructive" });
      return;
    }
    toast({ title: "Entry deleted" });
    void load();
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Daily Dose</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Each entry runs for 24 hours, then the next queued item appears for all schools.
        </p>
      </div>

      <div className="rounded-2xl border bg-white p-4 flex flex-wrap gap-3 items-center">
        <Button type="button" variant="outline" size="sm" onClick={() => void downloadDailyDoseCsvTemplate(tab)}>
          <Download className="h-4 w-4 mr-2" />
          Download CSV template
        </Button>
        <label className="inline-flex cursor-pointer">
          <input
            type="file"
            accept=".csv,.xlsx,.xls"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleCsvUpload(file);
              e.target.value = "";
            }}
          />
          <span className="inline-flex h-9 items-center justify-center rounded-md bg-secondary px-3 text-sm font-medium">
            {uploading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Upload className="h-4 w-4 mr-2" />}
            Upload CSV queue
          </span>
        </label>
        <p className="text-xs text-muted-foreground w-full sm:w-auto">
          Rows are scheduled back-to-back in 24-hour slots.
        </p>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as "word" | "question")}>
        <TabsList>
          <TabsTrigger value="word">Word a Day</TabsTrigger>
          <TabsTrigger value="question">Question of the Day</TabsTrigger>
        </TabsList>

        <TabsContent value="word" className="space-y-4 mt-4">
          <div className="rounded-2xl border bg-white p-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Publish date</Label>
                <Input
                  type="date"
                  value={wordForm.publishDate}
                  onChange={(e) => setWordForm((f) => ({ ...f, publishDate: e.target.value }))}
                />
              </div>
              <div className="flex items-end justify-between gap-3">
                <div className="space-y-2 flex-1">
                  <Label>Active</Label>
                  <div className="flex items-center gap-2 h-10">
                    <Switch
                      checked={wordForm.isActive}
                      onCheckedChange={(c) => setWordForm((f) => ({ ...f, isActive: c }))}
                    />
                    <span className="text-sm text-muted-foreground">Visible to users</span>
                  </div>
                </div>
              </div>
            </div>
            <div className="space-y-2">
              <Label>Heading</Label>
              <Input
                value={wordForm.heading}
                onChange={(e) => setWordForm((f) => ({ ...f, heading: e.target.value }))}
                placeholder="e.g. Daily vocabulary"
              />
            </div>
            <div className="space-y-2">
              <Label>Word</Label>
              <Input
                value={wordForm.word}
                onChange={(e) => setWordForm((f) => ({ ...f, word: e.target.value }))}
                placeholder="Today's word"
                className="text-lg font-semibold"
              />
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label>Detail fields</Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setWordForm((f) => ({
                      ...f,
                      detailFields: [...f.detailFields, { label: "", details: "" }],
                    }))
                  }
                >
                  <Plus className="h-4 w-4 mr-1" /> Add field
                </Button>
              </div>
              {wordForm.detailFields.map((field, index) => (
                <div key={index} className="grid gap-2 rounded-xl border p-3 sm:grid-cols-[1fr_1fr_auto]">
                  <Input
                    value={field.label}
                    onChange={(e) =>
                      setWordForm((f) => {
                        const next = [...f.detailFields];
                        next[index] = { ...next[index], label: e.target.value };
                        return { ...f, detailFields: next };
                      })
                    }
                    placeholder="Subheading (e.g. Meaning)"
                  />
                  <Textarea
                    value={field.details}
                    onChange={(e) =>
                      setWordForm((f) => {
                        const next = [...f.detailFields];
                        next[index] = { ...next[index], details: e.target.value };
                        return { ...f, detailFields: next };
                      })
                    }
                    placeholder="Details"
                    rows={2}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="self-start"
                    disabled={wordForm.detailFields.length <= 1}
                    onClick={() =>
                      setWordForm((f) => ({
                        ...f,
                        detailFields: f.detailFields.filter((_, i) => i !== index),
                      }))
                    }
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>

            <Button onClick={() => void saveWord()} disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Save Word a Day
            </Button>
          </div>
        </TabsContent>

        <TabsContent value="question" className="space-y-4 mt-4">
          <div className="rounded-2xl border bg-white p-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Publish date</Label>
                <Input
                  type="date"
                  value={questionForm.publishDate}
                  onChange={(e) => setQuestionForm((f) => ({ ...f, publishDate: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label>Think time (seconds)</Label>
                <Input
                  type="number"
                  min={5}
                  max={300}
                  value={questionForm.thinkSeconds}
                  onChange={(e) =>
                    setQuestionForm((f) => ({
                      ...f,
                      thinkSeconds: Number(e.target.value) || 30,
                    }))
                  }
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Switch
                checked={questionForm.isActive}
                onCheckedChange={(c) => setQuestionForm((f) => ({ ...f, isActive: c }))}
              />
              <span className="text-sm text-muted-foreground">Visible to users</span>
            </div>
            <div className="space-y-2">
              <Label>Question</Label>
              <Textarea
                value={questionForm.question}
                onChange={(e) => setQuestionForm((f) => ({ ...f, question: e.target.value }))}
                rows={3}
                placeholder="Today's question for students and teachers"
              />
            </div>
            <div className="space-y-2">
              <Label>Answer (revealed after timer)</Label>
              <Textarea
                value={questionForm.answer}
                onChange={(e) => setQuestionForm((f) => ({ ...f, answer: e.target.value }))}
                rows={3}
                placeholder="Answer shown when the think timer ends"
              />
            </div>
            <Button onClick={() => void saveQuestion()} disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Save Question of the Day
            </Button>
          </div>
        </TabsContent>
      </Tabs>

      <div className="rounded-2xl border bg-slate-50 p-4">
        <h3 className="text-sm font-bold text-slate-800 mb-3">Recent entries</h3>
        {loading ? (
          <div className="flex justify-center py-6">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
          </div>
        ) : recent.length === 0 ? (
          <p className="text-sm text-muted-foreground">No entries yet.</p>
        ) : (
          <ul className="space-y-2">
            {recent.map((row) => (
              <li
                key={row.id}
                className="flex items-center justify-between gap-3 rounded-lg border bg-white px-3 py-2 text-sm"
              >
                <div className="min-w-0">
                  <span className="font-semibold capitalize">{row.type}</span>
                  <span className="text-muted-foreground"> · {row.publishDate}</span>
                  <p className="truncate text-slate-700">
                    {row.type === "word" ? row.word : row.question}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => void removeEntry(row.id)}
                >
                  Delete
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
