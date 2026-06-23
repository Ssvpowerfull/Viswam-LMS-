import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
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
} from "lucide-react";
import { apiFetch } from "@/lib/api-config";
import { resetSchoolOttQuota } from "@/lib/super-admin/school-ott-analytics";
import { useToast } from "@/hooks/use-toast";
import { SaPageHeader, SuperAdminBackBar } from "./ui";

const AdminManagement = lazy(() => import("@/components/admin/AdminManagement"));

type SchoolRow = {
  id: string;
  schoolId?: string;
  name: string;
  username: string;
  schoolName: string;
  schoolCode: string;
  city: string;
  district: string;
  state: string;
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
    schoolName: String(a.schoolName || a.name || "School"),
    schoolCode: String(a.schoolCode || ""),
    city: String(get("city")),
    district: String(get("district")),
    state: String(get("state")),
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
  const [mode, setMode] = useState<"list" | "manage">("list");
  const [pendingEditId, setPendingEditId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<SchoolRow[]>([]);
  const [query, setQuery] = useState("");
  const [menuId, setMenuId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch("/api/super-admin/admins");
      const json = await res.json().catch(() => null);
      const list = Array.isArray(json) ? json : Array.isArray(json?.data) ? json.data : [];
      setRows(list.map(mapRow));
    } catch {
      setRows([]);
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
    return rows.filter(
      (r) =>
        r.schoolName.toLowerCase().includes(q) ||
        r.schoolCode.toLowerCase().includes(q) ||
        r.city.toLowerCase().includes(q) ||
        r.district.toLowerCase().includes(q),
    );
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

  const removeSchool = async (row: SchoolRow) => {
    if (!window.confirm(`Delete ${row.schoolName}? This cannot be undone.`)) return;
    try {
      const res = await apiFetch(`/api/super-admin/admins/${row.id}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      toast({
        title: res.ok ? "School deleted" : "Failed",
        description: json?.message || (res.ok ? "" : "Try again."),
        variant: res.ok ? "default" : "destructive",
      });
      if (res.ok) void load();
    } catch {
      toast({ title: "Failed", description: "Network error.", variant: "destructive" });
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

  if (mode === "manage") {
    return (
      <div className="vd-content px-3 pb-24 pt-3 sm:px-5">
        <button
          type="button"
          onClick={() => {
            setMode("list");
            setPendingEditId(null);
            void load();
          }}
          className="mb-3 inline-flex items-center gap-1 text-sm font-bold"
          style={{ color: "var(--m-accent)" }}
        >
          <ArrowLeft className="h-4 w-4" /> Back to schools
        </button>
        <div className="viswam-sa-light min-h-[60vh] rounded-2xl border p-2" style={{ borderColor: "var(--m-border)" }}>
        <Suspense
          fallback={
            <div className="py-16 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
              Loading editor…
            </div>
          }
        >
          <AdminManagement initialEditSchoolId={pendingEditId} editOnly={Boolean(pendingEditId)} />
        </Suspense>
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
          onClick={() => setMode("manage")}
          className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-bold text-white"
          style={{ background: "var(--m-primary)" }}
        >
          <Plus className="h-4 w-4" /> Add school
        </button>
        <button
          type="button"
          onClick={() => setMode("manage")}
          className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-bold"
          style={{ borderColor: "var(--m-border)", color: "var(--m-text)" }}
        >
          <Upload className="h-4 w-4" /> Bulk CSV upload
        </button>
      </div>

      <div className="relative mb-4">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
          style={{ color: "var(--m-text-muted)" }}
        />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name, code, or city"
          className="w-full rounded-2xl border py-3 pl-9 pr-3 text-sm outline-none"
          style={{ background: "var(--m-surface)", borderColor: "var(--m-border)", color: "var(--m-text)" }}
        />
      </div>

      {loading ? (
        <div className="py-16 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
          Loading schools…
        </div>
      ) : filtered.length === 0 ? (
        <div
          className="rounded-2xl border border-dashed py-10 text-center text-sm"
          style={{ borderColor: "var(--m-border)", color: "var(--m-text-muted)" }}
        >
          {query ? "No schools match your search." : "No schools yet. Add your first school."}
        </div>
      ) : (
        filtered.map((row) => {
          const location = [row.city, row.district, row.state].filter(Boolean).join(", ");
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
                    label="OTT analytics"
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
                    onClick={() => {
                      setMenuId(null);
                      void removeSchool(row);
                    }}
                  />
                </div>
              ) : null}
            </div>
          );
        })
      )}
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
