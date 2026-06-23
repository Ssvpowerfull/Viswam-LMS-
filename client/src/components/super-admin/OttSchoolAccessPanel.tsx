import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { OttSchoolAccessEditor } from "@/components/super-admin/OttSchoolAccessEditor";
import { SaButton } from "@/components/desktop/superadmin/ui";
import {
  fetchOttSchools,
  fetchSchoolOttAccessVideos,
  fetchSchoolOttRestrictions,
  saveSchoolOttRestrictions,
} from "@/lib/super-admin/ott-access";
import {
  normalizeOttRestrictionsForSave,
  type OttRestrictionsPayload,
  type VideoForAccess,
} from "@/lib/ott-restrictions";

function schoolLabel(s: { schoolName?: string; name?: string; email?: string }) {
  return s.schoolName || s.name || s.email || "School";
}

/** School picker + OTT access editor (loads restrictions & licensed videos). */
export function OttSchoolAccessPanel({
  onBack,
  onOpenCatalog,
}: {
  onBack?: () => void;
  onOpenCatalog?: () => void;
}) {
  const loadGen = useRef(0);
  const [bootLoading, setBootLoading] = useState(true);
  const [schools, setSchools] = useState<Awaited<ReturnType<typeof fetchOttSchools>>>([]);
  const [schoolId, setSchoolId] = useState("");
  const [restrictions, setRestrictions] = useState<OttRestrictionsPayload | null>(null);
  const [videos, setVideos] = useState<VideoForAccess[]>([]);
  const [videosMessage, setVideosMessage] = useState("");
  const [videosLoading, setVideosLoading] = useState(false);
  const [msg, setMsg] = useState("");
  const [saving, setSaving] = useState(false);

  const loadBase = useCallback(async () => {
    setBootLoading(true);
    try {
      const sch = await fetchOttSchools();
      setSchools(sch);
      setSchoolId((prev) => prev || sch[0]?._id || "");
    } finally {
      setBootLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBase();
  }, [loadBase]);

  useEffect(() => {
    if (!schoolId) {
      setRestrictions(null);
      setVideos([]);
      setVideosMessage("");
      return;
    }
    setRestrictions(null);
    setVideos([]);
    setVideosMessage("");
    const gen = ++loadGen.current;
    void (async () => {
      setVideosLoading(true);
      try {
        const [data, access] = await Promise.all([
          fetchSchoolOttRestrictions(schoolId),
          fetchSchoolOttAccessVideos(schoolId),
        ]);
        if (gen !== loadGen.current) return;
        setRestrictions(data);
        setVideos(access.videos);
        setVideosMessage(access.message || "");
      } finally {
        if (gen === loadGen.current) setVideosLoading(false);
      }
    })();
  }, [schoolId]);

  const schoolChips = useMemo(
    () => schools.map((s) => ({ id: s._id, label: schoolLabel(s) })),
    [schools],
  );

  const selectedSchoolLabel = useMemo(
    () => schoolChips.find((s) => s.id === schoolId)?.label || "Select school",
    [schoolChips, schoolId],
  );

  const save = async () => {
    if (!schoolId || !restrictions) {
      setMsg("Select a school first");
      return;
    }
    setSaving(true);
    const res = await saveSchoolOttRestrictions(
      schoolId,
      normalizeOttRestrictionsForSave(restrictions),
    );
    setSaving(false);
    if (res.ok) {
      if (res.data) setRestrictions(res.data);
      setMsg("School access saved");
    } else {
      setMsg(res.message || "Could not save");
    }
  };

  if (bootLoading) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-sm" style={{ color: "var(--m-text-muted)" }}>
        <Loader2 className="h-5 w-5 animate-spin" />
        Loading schools…
      </div>
    );
  }

  if (!schools.length) {
    return (
      <p className="py-10 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
        No schools found. Add schools in School Management first.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {onBack || onOpenCatalog ? (
        <div className="flex flex-wrap gap-2">
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-sm font-semibold"
              style={{ borderColor: "var(--m-border)", color: "var(--m-text)" }}
            >
              ← Back
            </button>
          ) : null}
          {onOpenCatalog ? (
            <button
              type="button"
              onClick={onOpenCatalog}
              className="inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-sm font-semibold"
              style={{ borderColor: "var(--m-border)", color: "var(--m-accent)" }}
            >
              OTT catalog
            </button>
          ) : null}
        </div>
      ) : null}
      {msg ? (
        <p
          className="rounded-xl px-3 py-2 text-sm"
          style={{
            background: msg.includes("Could not") || msg.includes("Select")
              ? "rgba(192,57,43,0.1)"
              : "rgba(30,123,82,0.12)",
            color: msg.includes("Could not") || msg.includes("Select") ? "#C0392B" : "#1E7B52",
          }}
        >
          {msg}
        </p>
      ) : null}

      <div>
        <div className="mb-1 text-[11px] font-bold uppercase tracking-wide" style={{ color: "var(--m-text-muted)" }}>
          School
        </div>
        <Select value={schoolId} onValueChange={setSchoolId}>
          <SelectTrigger
            className="w-full rounded-xl border"
            style={{ background: "var(--m-surface)", borderColor: "var(--m-border)", color: "var(--m-text)" }}
          >
            <SelectValue placeholder="Select school">{selectedSchoolLabel}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {schoolChips.map((school) => (
              <SelectItem key={school.id} value={school.id}>
                {school.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {videosLoading ? (
        <div className="flex items-center gap-2 py-8 text-sm" style={{ color: "var(--m-text-muted)" }}>
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading school videos…
        </div>
      ) : restrictions ? (
        <>
          {videosMessage && !videos.length ? (
            <p className="text-xs" style={{ color: "var(--m-text-muted)" }}>
              {videosMessage}
            </p>
          ) : null}
          <OttSchoolAccessEditor
            restrictions={restrictions}
            videos={videos}
            onChange={setRestrictions}
          />
          <SaButton label={saving ? "Saving…" : "Save school access"} onClick={() => void save()} loading={saving} />
        </>
      ) : (
        <p className="py-8 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
          Could not load restrictions for this school.
        </p>
      )}
    </div>
  );
}

export default OttSchoolAccessPanel;
