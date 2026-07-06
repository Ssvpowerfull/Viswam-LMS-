import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { ChevronDown, ChevronRight, EyeOff, Eye, Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  type OttRestrictionsPayload,
  type OttRestrictionRule,
  newRuleId,
  isVideoHidden,
  isClassHidden,
  toggleInList,
  groupVideosByClass,
  type VideoForAccess,
} from "@/lib/ott-restrictions";

type Props = {
  restrictions: OttRestrictionsPayload;
  videos: VideoForAccess[];
  onChange: (next: OttRestrictionsPayload) => void;
  variant?: "web" | "desktop";
};

export function OttSchoolAccessEditor({
  restrictions,
  videos,
  onChange,
  variant = "web",
}: Props) {
  const isDesktop = variant === "desktop";
  const ca = restrictions.contentAccess || {};
  const rules = restrictions.rules || [];

  const sections = useMemo(() => groupVideosByClass(videos), [videos]);
  const sectionKeys = useMemo(() => sections.map((s) => s.classKey).join("|"), [sections]);

  const [collapsedClasses, setCollapsedClasses] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (sections.length === 0) {
      setCollapsedClasses(new Set());
      return;
    }
    const next = new Set<string>();
    for (let i = 1; i < sections.length; i++) {
      next.add(sections[i].classKey);
    }
    setCollapsedClasses(next);
  }, [sectionKeys, sections]);

  const toggleSectionCollapsed = (classKey: string) => {
    setCollapsedClasses((prev) => {
      const next = new Set(prev);
      if (next.has(classKey)) next.delete(classKey);
      else next.add(classKey);
      return next;
    });
  };

  const expandAllSections = () => setCollapsedClasses(new Set());
  const collapseAllSections = () =>
    setCollapsedClasses(new Set(sections.map((s) => s.classKey)));

  const patchContentAccess = (patch: Partial<typeof ca>) => {
    onChange({
      ...restrictions,
      contentAccess: { ...ca, mode: ca.mode || "blocklist", ...patch },
    });
  };

  const patchRules = (nextRules: OttRestrictionRule[]) => {
    onChange({ ...restrictions, rules: nextRules });
  };

  const toggleVideo = (videoId: string, hide: boolean) => {
    patchContentAccess({
      hiddenVideos: toggleInList(ca.hiddenVideos || [], videoId, hide),
    });
  };

  const toggleClass = (classKey: string, hide: boolean) => {
    const list = toggleInList(ca.hiddenClasses || [], classKey, hide);
    const section = sections.find((s) => s.classKey === classKey);
    let hiddenVideos = [...(ca.hiddenVideos || [])];
    if (section) {
      for (const v of section.videos) {
        hiddenVideos = toggleInList(hiddenVideos, v._id, hide);
      }
    }
    if (!hide && section) {
      hiddenVideos = hiddenVideos.filter(
        (id) => !section.videos.some((v) => String(v._id) === String(id)),
      );
    }
    patchContentAccess({ hiddenClasses: list, hiddenVideos });
  };

  const addRule = () => {
    patchRules([
      ...rules,
      {
        id: newRuleId(),
        name: `Restriction ${rules.length + 1}`,
        enabled: true,
        hiddenVideoIds: [],
        hiddenClassNumbers: [],
        hiddenSubjectIds: [],
      },
    ]);
  };

  const updateRule = (id: string, patch: Partial<OttRestrictionRule>) => {
    patchRules(rules.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const removeRule = (id: string) => {
    patchRules(rules.filter((r) => r.id !== id));
  };

  const toggleRuleVideo = (ruleId: string, videoId: string, hide: boolean) => {
    const rule = rules.find((r) => r.id === ruleId);
    if (!rule) return;
    updateRule(ruleId, {
      hiddenVideoIds: toggleInList(rule.hiddenVideoIds || [], videoId, hide),
    });
  };

  const hiddenCount =
    (ca.hiddenVideos?.length || 0) +
    rules.filter((r) => r.enabled).reduce((n, r) => n + (r.hiddenVideoIds?.length || 0), 0);

  return (
    <div className="space-y-6">
      <div
        className={cn(
          "rounded-xl border px-4 py-3",
          isDesktop
            ? "border-[var(--m-border)]"
            : "border-emerald-200/60 bg-emerald-50/40",
        )}
        style={isDesktop ? { background: "var(--m-accent-muted)" } : undefined}
      >
        <p
          className="text-sm font-semibold"
          style={{ color: isDesktop ? "var(--m-text)" : undefined }}
        >
          Hide content from this school
        </p>
        <p
          className="mt-1 text-xs"
          style={{ color: isDesktop ? "var(--m-text-muted)" : undefined }}
        >
          Only videos for this school&apos;s <strong>licensed products and classes</strong> are listed.
          Tap <strong>Hide</strong> on a class or video — students at this school will not see hidden items.
        </p>
        <p className="mt-2 text-xs" style={{ color: isDesktop ? "var(--m-text-muted)" : undefined }}>
          {hiddenCount} hidden video slot(s) across global + active rules
        </p>
      </div>

      {sections.length === 0 ? (
        <p
          className="py-6 text-center text-sm"
          style={{ color: isDesktop ? "var(--m-text-muted)" : undefined }}
        >
          No OTT videos match this school&apos;s licensed products and classes. Assign products in School
          management or upload matching OTT content in the Catalog tab.
        </p>
      ) : (
        <div className="space-y-4">
          {sections.length > 1 ? (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                className={cn(
                  "rounded-full border px-3 py-1 text-[11px] font-semibold",
                  !isDesktop && "border-slate-200 text-slate-600 hover:bg-slate-50",
                )}
                style={
                  isDesktop
                    ? { borderColor: "var(--m-border)", color: "var(--m-text-secondary)" }
                    : undefined
                }
                onClick={expandAllSections}
              >
                Expand all
              </button>
              <button
                type="button"
                className={cn(
                  "rounded-full border px-3 py-1 text-[11px] font-semibold",
                  !isDesktop && "border-slate-200 text-slate-600 hover:bg-slate-50",
                )}
                style={
                  isDesktop
                    ? { borderColor: "var(--m-border)", color: "var(--m-text-secondary)" }
                    : undefined
                }
                onClick={collapseAllSections}
              >
                Collapse all
              </button>
            </div>
          ) : null}
          {sections.map((section) => {
            const classHidden = isClassHidden(section.classKey, ca, rules);
            const visibleCount = section.videos.filter(
              (v) => !isVideoHidden(v._id, ca, rules) && !classHidden,
            ).length;
            const isCollapsed = collapsedClasses.has(section.classKey);
            return (
              <div
                key={section.classKey}
                className={cn(
                  "overflow-hidden rounded-xl border shadow-sm",
                  isDesktop ? "border-[var(--m-border)]" : "border-slate-200/80 bg-white/90",
                )}
                style={isDesktop ? { background: "var(--m-surface)" } : undefined}
              >
                <div
                  className={cn(
                    "flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3",
                    isDesktop ? "border-[var(--m-border)]" : "bg-gradient-to-r from-emerald-50 to-teal-50/80 border-emerald-100",
                  )}
                  style={isDesktop ? { background: "var(--m-chip-bg)" } : undefined}
                >
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                    onClick={() => toggleSectionCollapsed(section.classKey)}
                    aria-expanded={!isCollapsed}
                  >
                    {isCollapsed ? (
                      <ChevronRight
                        className={cn("h-5 w-5 shrink-0", !isDesktop && "text-emerald-700")}
                        style={isDesktop ? { color: "var(--m-accent)" } : undefined}
                      />
                    ) : (
                      <ChevronDown
                        className={cn("h-5 w-5 shrink-0", !isDesktop && "text-emerald-700")}
                        style={isDesktop ? { color: "var(--m-accent)" } : undefined}
                      />
                    )}
                    <span
                      className="font-semibold"
                      style={{ color: isDesktop ? "var(--m-text)" : undefined }}
                    >
                      {section.label}
                    </span>
                    <Badge variant="outline" className="text-emerald-800 border-emerald-200">
                      {visibleCount}/{section.videos.length} visible
                    </Badge>
                  </button>
                  <Button
                    type="button"
                    size="sm"
                    variant={classHidden ? "default" : "outline"}
                    className={cn(
                      classHidden
                        ? "bg-rose-600 hover:bg-rose-700 text-white"
                        : "border-emerald-300 text-emerald-800 hover:bg-emerald-100",
                    )}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleClass(section.classKey, !classHidden);
                    }}
                  >
                    {classHidden ? (
                      <>
                        <Eye className="h-3.5 w-3.5 mr-1" /> Unhide class
                      </>
                    ) : (
                      <>
                        <EyeOff className="h-3.5 w-3.5 mr-1" /> Hide entire class
                      </>
                    )}
                  </Button>
                </div>
                {!isCollapsed ? (
                <ul className={cn("divide-y", isDesktop ? "divide-[var(--m-border)]" : "divide-slate-100")}>
                  {section.videos.map((v) => {
                    const hidden =
                      classHidden || isVideoHidden(v._id, ca, rules);
                    return (
                      <li
                        key={v._id}
                        className={cn(
                          "flex items-center justify-between gap-3 px-4 py-2.5",
                          hidden && (isDesktop ? "opacity-70" : "bg-rose-50/50"),
                        )}
                      >
                        <div className="min-w-0 flex-1">
                          <p
                            className={cn(
                              "truncate text-sm font-medium",
                              hidden ? "line-through" : "",
                            )}
                            style={{
                              color: hidden
                                ? "#C0392B"
                                : isDesktop
                                  ? "var(--m-text)"
                                  : undefined,
                            }}
                          >
                            {v.title}
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant={hidden ? "default" : "outline"}
                          className={cn(
                            "shrink-0 h-8",
                            hidden
                              ? "bg-rose-600 hover:bg-rose-700"
                              : "border-slate-200",
                          )}
                          onClick={() => toggleVideo(v._id, !hidden)}
                          disabled={classHidden}
                        >
                          {hidden ? "Hidden" : "Visible"}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <Label style={{ color: isDesktop ? "var(--m-text)" : undefined }}>
            Additional restriction rules
          </Label>
          <Button type="button" size="sm" variant="outline" className="border-emerald-300" onClick={addRule}>
            <Plus className="h-4 w-4 mr-1" />
            Add rule
          </Button>
        </div>
        {rules.length === 0 ? (
          <p className="text-xs" style={{ color: isDesktop ? "var(--m-text-muted)" : undefined }}>
            Optional: stack extra hide lists (e.g. exam week, pilot class).
          </p>
        ) : (
          rules.map((rule) => (
            <div
              key={rule.id}
              className={cn("space-y-3 rounded-xl border p-4", isDesktop ? "border-[var(--m-border)]" : "border-slate-200 bg-white")}
              style={isDesktop ? { background: "var(--m-surface)" } : undefined}
            >
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={rule.name}
                  onChange={(e) => updateRule(rule.id, { name: e.target.value })}
                  className="max-w-[200px] h-9"
                  placeholder="Rule name"
                />
                <div className="flex items-center gap-2">
                  <Switch
                    checked={rule.enabled}
                    onCheckedChange={(c) => updateRule(rule.id, { enabled: c })}
                  />
                  <span className="text-xs text-slate-600">{rule.enabled ? "Active" : "Off"}</span>
                </div>
                <Button
                  type="button"
                  variant="destructive"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => removeRule(rule.id)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
              <p className="text-[11px] text-slate-500">Hide specific videos under this rule only:</p>
              <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto">
                {videos.map((v) => {
                  const hid = (rule.hiddenVideoIds || []).map(String).includes(String(v._id));
                  return (
                    <button
                      key={`${rule.id}-${v._id}`}
                      type="button"
                      onClick={() => toggleRuleVideo(rule.id, v._id, !hid)}
                      className={cn(
                        "text-[11px] px-2 py-1 rounded-full border transition-colors",
                        hid
                          ? "bg-rose-100 border-rose-300 text-rose-800"
                          : "bg-slate-50 border-slate-200 text-slate-600 hover:border-emerald-300",
                      )}
                    >
                      {hid ? "✕ " : ""}
                      {v.title.slice(0, 28)}
                      {v.title.length > 28 ? "…" : ""}
                    </button>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
