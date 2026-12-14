import { useCallback, useEffect, useMemo, useRef, useState, Component, type ReactNode } from "react";
import { useLocation } from "wouter";
import { LoadError } from "@/components/LoadError";
import { loadErrorMessage, loadFailed } from "@/lib/http-error";
import {
  ArrowLeft,
  Building2,
  ChevronRight,
  KeyRound,
  LineChart,
  MoreVertical,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api-config";
import { resetSchoolOttQuota } from "@/lib/super-admin/school-ott-analytics";
import {
  downloadSchoolCsvTemplate,
  SCHOOL_CSV_HEADERS,
  uploadSchoolsCsv,
} from "@/lib/school-csv";
import { useToast } from "@/hooks/use-toast";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { SaButton, SaPageHeader, SaPanel, SaSectionTitle, SuperAdminBackBar } from "./ui";
import AdminManagement from "@/components/admin/AdminManagement";

class SchoolEditorErrorBoundary extends Component<
  { children: ReactNode; onReset: () => void },
  { error: Error | null }
> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <p className="text-sm font-semibold text-red-800">Could not open school editor</p>
          <p className="mt-2 text-xs text-red-700">{this.state.error.message}</p>
          <button
            type="button"
            onClick={() => {
              this.setState({ error: null });
              this.props.onReset();
            }}
            className="mt-4 rounded-full px-4 py-2 text-sm font-bold text-white"
            style={{ background: "var(--m-primary)" }}
          >
            Back to schools
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

type SchoolRow = {
  id: string;
  schoolId?: string;
  name: string;
  username: string;
  email: string;
  schoolName: string;
  schoolCode: string;
  city: string;
  district: string;
  state: string;
  zone: string;
  contactPerson: string;
  isActive: boolean;
};

function mapRow(a: Record<string, unknown>): SchoolRow {
  const details = (a.schoolDetails as Record<string, unknown>) || {};
  const get = (k: string) => (a[k] ?? details[k] ?? "") as string;
  return {
    id: String(a._id || a.id || ""),
    schoolId: a.schoolId ? String(a.schoolId) : undefined,
    name: String(a.name || ""),
    username: String(a.username || ""),
    email: String(a.email || ""),
    schoolName: String(a.schoolName || a.name || "School"),
    schoolCode: String(a.schoolCode || ""),
    city: String(get("city")),
    district: String(get("district")),
    state: String(get("state")),
    zone: String(details.area || ""),
    contactPerson: String(get("contactPerson")),
    isActive: a.isActive !== false && a.status !== "inactive",
  };
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() || "").join("") || "S";
}

export default function SuperAdminSchoolsMobile({
  onBack,
  onOpenAnalytics,
}: {
  onBack?: () => void;
  onOpenAnalytics?: () => void;
}) {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [mode, setMode] = useState<"list" | "manage" | "bulk">("list");
  const [manageIntent, setManageIntent] = useState<"add" | "edit" | null>(null);
  const [pendingEditId, setPendingEditId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<SchoolRow[]>([]);
  const [query, setQuery] = useState("");
  const [menuId, setMenuId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<SchoolRow | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [bulkUploading, setBulkUploading] = useState(false);
  const [bulkMsg, setBulkMsg] = useState("");
  const menuRef = useRef<HTMLDivElement | null>(null);
  const bulkFileRef = useRef<HTMLInputElement | null>(null);

  const [loadError, setLoadError] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const res = await apiFetch("/api/super-admin/admins");
      if (!res.ok) throw loadFailed(res, "schools");
      const json = await res.json();
      const list = Array.isArray(json) ? json : Array.isArray(json?.data) ? json.data : [];
      setRows(list.map(mapRow));
    } catch (err) {
      setLoadError(loadErrorMessage(err, "schools"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuId(null);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => {
      const haystack = [
        r.schoolName,
        r.name,
        r.schoolCode,
        r.username,
        r.email,
        r.city,
        r.district,
        r.state,
        r.contactPerson,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [rows, query]);

  const resetPassword = async (row: SchoolRow) => {
    const password = window.prompt(`New password for ${row.schoolName}:`);
    if (!password) return;
    try {
      const res = await apiFetch(`/api/super-admin/admins/${row.id}/reset-password`, {
        method: "POST",
        body: JSON.stringify({ password }),
      });
      const json = await res.json().catch(() => ({}));
      toast({
        title: res.ok ? "Password reset" : "Failed",
        description: json?.message || (res.ok ? "Password updated." : "Try again."),
        variant: res.ok ? "default" : "destructive",
      });
    } catch {
      toast({ title: "Failed", description: "Network error.", variant: "destructive" });
    }
  };

  const resetQuota = async (row: SchoolRow) => {
    if (!window.confirm(`Reset OTT download quota for ${row.schoolName}?`)) return;
    const res = await resetSchoolOttQuota(row.id);
    toast({
      title: res.ok ? "Quota reset" : "Failed",
      description: res.message || (res.ok ? "Counted downloads cleared." : "Try again."),
      variant: res.ok ? "default" : "destructive",
    });
  };

  const requestDelete = (row: SchoolRow) => {
    setMenuId(null);
    setConfirmDelete(row);
  };

  const removeSchool = async () => {
    if (!confirmDelete) return;
    const row = confirmDelete;
    const label = row.schoolName;
    setConfirmDelete(null);
    setDeletingId(row.id);
    try {
      const res = await apiFetch(`/api/super-admin/admins/${row.id}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        setRows((prev) => prev.filter((r) => r.id !== row.id));
        toast({
          title: "School deleted",
          description: `${label} removed.`,
        });
      } else {
        toast({
          title: "Failed",
          description: json?.message || "Try again.",
          variant: "destructive",
        });
      }
    } catch {
      toast({ title: "Failed", description: "Network error.", variant: "destructive" });
    } finally {
      setDeletingId(null);
    }
  };

  const handleBulkUpload = async (file: File) => {
    setBulkUploading(true);
    setBulkMsg("");
    try {
      const res = await uploadSchoolsCsv(file);
      if (res.ok && res.data) {
        const { created, totalRows, errors } = res.data;
        setBulkMsg(
          errors?.length
            ? `Created ${created} of ${totalRows}. ${errors.length} row(s) had issues.`
            : `Created ${created} school${created === 1 ? "" : "s"} from ${totalRows} row(s).`,
        );
        await load();
      } else {
        setBulkMsg(res.message || "Upload failed.");
      }
    } catch {
      setBulkMsg("Upload failed. Check your connection.");
    } finally {
      setBulkUploading(false);
    }
  };

  const openAnalyticsFor = (row: SchoolRow) => {
    try {
      sessionStorage.setItem(
        "saAnalyticsSchool",
        JSON.stringify({ id: row.id, name: row.schoolName }),
      );
    } catch {
      /* ignore */
    }
    onOpenAnalytics?.();
  };

  if (mode === "bulk") {
    return (
      <div className="vd-content px-4 pb-24 pt-3 sm:px-6">
        <button
          type="button"
          onClick={() => {
            setMode("list");
            setBulkMsg("");
          }}
          className="mb-3 inline-flex items-center gap-1 text-sm font-bold"
          style={{ color: "var(--m-accent)" }}
        >
          <ArrowLeft className="h-4 w-4" /> Back to schools
        </button>
        <SaPanel title="Bulk CSV upload" subtitle="Download the template, fill one row per school, then upload">
          <p className="mb-3 text-sm" style={{ color: "var(--m-text-muted)" }}>
            Required columns:
          </p>
          <p
            className="mb-4 rounded-xl p-3 text-xs leading-relaxed"
            style={{ background: "var(--m-bg)", color: "var(--m-text-muted)" }}
          >
            {SCHOOL_CSV_HEADERS}
          </p>
          {bulkMsg ? (
            <p
              className="mb-3 rounded-xl px-3 py-2 text-sm"
              style={{
                background: bulkMsg.includes("fail") ? "rgba(192,57,43,0.1)" : "rgba(30,123,82,0.12)",
                color: bulkMsg.includes("fail") ? "#C0392B" : "#1E7B52",
              }}
            >
              {bulkMsg}
            </p>
          ) : null}
          <SaButton label="Download template" onClick={() => downloadSchoolCsvTemplate()} variant="outline" />
          <input
            ref={bulkFileRef}
            type="file"
            accept=".csv,.xlsx,.xls,text/csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void handleBulkUpload(file);
            }}
          />
          <SaButton
            label="Choose CSV / Excel file"
            onClick={() => bulkFileRef.current?.click()}
            loading={bulkUploading}
          />
          <SaButton label="Cancel" onClick={() => setMode("list")} variant="outline" />
        </SaPanel>
      </div>
    );
  }

  if (mode === "manage") {
    return (
      <div className="vd-content px-3 pb-24 pt-3 sm:px-5">
        <button
          type="button"
          onClick={() => {
            setMode("list");
            setPendingEditId(null);
            setManageIntent(null);
            void load();
          }}
          className="mb-3 inline-flex items-center gap-1 text-sm font-bold"
          style={{ color: "var(--m-accent)" }}
        >
          <ArrowLeft className="h-4 w-4" /> Back to schools
        </button>
        <div className="viswam-sa-light min-h-[60vh] rounded-2xl border p-2" style={{ borderColor: "var(--m-border)" }}>
          <SchoolEditorErrorBoundary
            onReset={() => {
              setMode("list");
              setPendingEditId(null);
              setManageIntent(null);
            }}
          >
            <AdminManagement
              key={`${manageIntent}-${pendingEditId ?? "new"}`}
              initialEditSchoolId={pendingEditId}
              initialAddOpen={manageIntent === "add"}
              editOnly
              onEmbedComplete={() => {
                setMode("list");
                setPendingEditId(null);
                setManageIntent(null);
                void load();
              }}
            />
          </SchoolEditorErrorBoundary>
        </div>
      </div>
    );
  }

  return (
    <div className="vd-content px-4 pb-24 pt-3 sm:px-6">
      {onBack ? <SuperAdminBackBar onBack={onBack} /> : null}
      <SaPageHeader
        title="School Management"
        subtitle={`${rows.length} school${rows.length === 1 ? "" : "s"} · onboard, edit & manage access`}
      />

      <div className="mb-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            setPendingEditId(null);
            setManageIntent("add");
            setMode("manage");
          }}
          className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-bold text-white"
          style={{ background: "var(--m-primary)" }}
        >
          <Plus className="h-4 w-4" /> Add school
        </button>
        <button
          type="button"
          onClick={() => setMode("bulk")}
          className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-bold"
          style={{ borderColor: "var(--m-border)", color: "var(--m-text)" }}
        >
          <Upload className="h-4 w-4" /> Bulk CSV upload
        </button>
      </div>

      <div className="relative mb-2">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
          style={{ color: "var(--m-text-muted)" }}
        />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name, code, city, or login"
          className="w-full rounded-2xl border py-3 pl-9 pr-10 text-sm outline-none"
          style={{ background: "var(--m-surface)", borderColor: "var(--m-border)", color: "var(--m-text)" }}
        />
        {query ? (
          <button
            type="button"
            onClick={() => setQuery("")}
            className="absolute right-3 top-1/2 -translate-y-1/2"
            aria-label="Clear search"
          >
            <X className="h-4 w-4" style={{ color: "var(--m-text-muted)" }} />
          </button>
        ) : null}
      </div>

      <SaSectionTitle>
        Schools ({query.trim() ? `${filtered.length} of ${rows.length}` : rows.length})
      </SaSectionTitle>

      {!loading && loadError ? <LoadError className="mb-4" message={loadError} onRetry={() => void load()} /> : null}
      {loading ? (
        <div className="py-16 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
          Loading schools…
        </div>
      ) : loadError && !rows.length ? null : filtered.length === 0 ? (
        <div
          className="rounded-2xl border border-dashed py-10 text-center text-sm"
          style={{ borderColor: "var(--m-border)", color: "var(--m-text-muted)" }}
        >
          {query ? "No schools match your search." : "No schools yet. Add your first school."}
        </div>
      ) : (
        filtered.map((row) => {
          const location = [row.city, row.zone, row.district, row.state].filter(Boolean).join(", ");
          return (
            <div
              key={row.id}
              className="relative mb-3 flex items-center gap-3 rounded-2xl border p-3.5"
              style={{ background: "var(--m-surface)", borderColor: "var(--m-border)" }}
            >
              <button
                type="button"
                onClick={() => setLocation(`/super-admin/schools/${row.id}`)}
                className="flex min-w-0 flex-1 items-center gap-3 text-left"
              >
                <div
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-base font-extrabold"
                  style={{ background: "rgba(26,53,87,0.1)", color: "#1A3557" }}
                >
                  {initials(row.schoolName)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-extrabold" style={{ color: "var(--m-text)" }}>
                      {row.schoolName}
                    </span>
                    <span
                      className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold"
                      style={{
                        background: row.isActive ? "rgba(30,123,82,0.12)" : "rgba(192,57,43,0.12)",
                        color: row.isActive ? "#1E7B52" : "#C0392B",
                      }}
                    >
                      {row.isActive ? "Active" : "Inactive"}
                    </span>
                  </div>
                  <div className="truncate text-xs" style={{ color: "var(--m-text-muted)" }}>
                    {row.schoolCode ? `${row.schoolCode}` : "No code"}
                    {location ? ` · ${location}` : ""}
                    {row.username ? ` · @${row.username}` : ""}
                  </div>
                </div>
                <ChevronRight className="h-5 w-5 shrink-0" style={{ color: "var(--m-text-muted)" }} />
              </button>

              <button
                type="button"
                onClick={() => requestDelete(row)}
                disabled={deletingId === row.id}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg disabled:opacity-50"
                style={{ background: "rgba(192,57,43,0.1)" }}
                aria-label={`Delete ${row.schoolName}`}
              >
                <Trash2 className="h-4 w-4" style={{ color: "#C0392B" }} />
              </button>

              <button
                type="button"
                onClick={() => setMenuId(menuId === row.id ? null : row.id)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                style={{ background: "var(--m-accent-muted)" }}
                aria-label="School actions"
              >
                <MoreVertical className="h-5 w-5" style={{ color: "var(--m-accent)" }} />
              </button>

              {menuId === row.id ? (
                <div
                  ref={menuRef}
                  className="absolute right-3 top-14 z-20 w-52 overflow-hidden rounded-xl border shadow-lg"
                  style={{ background: "var(--m-surface)", borderColor: "var(--m-border)" }}
                >
                  <MenuItem
                    icon={Building2}
                    label="Edit school details"
                    onClick={() => {
                      setMenuId(null);
                      setPendingEditId(row.id);
                      setManageIntent("edit");
                      setMode("manage");
                    }}
                  />
                  <MenuItem
                    icon={Building2}
                    label="Open workspace"
                    onClick={() => {
                      setMenuId(null);
                      setLocation(`/super-admin/schools/${row.id}`);
                    }}
                  />
                  <MenuItem
                    icon={LineChart}
                    label="Usage report"
                    onClick={() => {
                      setMenuId(null);
                      openAnalyticsFor(row);
                    }}
                  />
                  <MenuItem
                    icon={KeyRound}
                    label="Reset password"
                    onClick={() => {
                      setMenuId(null);
                      void resetPassword(row);
                    }}
                  />
                  <MenuItem
                    icon={RotateCcw}
                    label="Reset OTT quota"
                    onClick={() => {
                      setMenuId(null);
                      void resetQuota(row);
                    }}
                  />
                  <MenuItem
                    icon={Trash2}
                    label="Delete school"
                    danger
                    onClick={() => requestDelete(row)}
                  />
                </div>
              ) : null}
            </div>
          );
        })
      )}

      <Dialog open={Boolean(confirmDelete)} onOpenChange={(open) => !open && setConfirmDelete(null)}>
        <DialogContent className="sm:max-w-md viswam-sa-light">
          <DialogHeader>
            <DialogTitle>Delete school?</DialogTitle>
          </DialogHeader>
          <p className="text-sm" style={{ color: "var(--m-text-muted)" }}>
            Remove {confirmDelete?.schoolName || "this school"} and all associated data? This cannot be undone.
          </p>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setConfirmDelete(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void removeSchool()}
              disabled={Boolean(deletingId)}
            >
              {deletingId ? "Deleting…" : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function MenuItem({
  icon: Icon,
  label,
  onClick,
  danger,
}: {
  icon: typeof Building2;
  label: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm font-semibold hover:bg-black/5"
      style={{ color: danger ? "#C0392B" : "var(--m-text)" }}
    >
      <Icon className="h-4 w-4" />
      {label}
    </button>
  );
}
