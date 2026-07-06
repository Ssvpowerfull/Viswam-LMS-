export type OttPublishMode = "immediate" | "once" | "weekly";

export type OttPublishSchedule = {
  mode: OttPublishMode;
  publishAt?: string | null;
  unpublishAt?: string | null;
  weekly?: {
    daysOfWeek: number[];
    startTime: string;
    endTime: string;
    effectiveFrom?: string | null;
    effectiveUntil?: string | null;
    timezone?: string;
  };
};

export type OttPublishState = {
  isVisibleNow: boolean;
  status: "live" | "scheduled" | "expired" | "hidden";
  nextVisibleAt?: string | null;
};

export type OttPublishScheduleForm = {
  mode: OttPublishMode;
  publishAt: string;
  unpublishAt: string;
  daysOfWeek: number[];
  startTime: string;
  endTime: string;
  effectiveFrom: string;
  effectiveUntil: string;
};

export const OTT_WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export const DEFAULT_OTT_PUBLISH_FORM: OttPublishScheduleForm = {
  mode: "immediate",
  publishAt: "",
  unpublishAt: "",
  daysOfWeek: [],
  startTime: "09:00",
  endTime: "10:30",
  effectiveFrom: "",
  effectiveUntil: "",
};

function toDatetimeLocalValue(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toDateInputValue(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function publishScheduleToForm(schedule?: OttPublishSchedule | null): OttPublishScheduleForm {
  if (!schedule || schedule.mode === "immediate") return { ...DEFAULT_OTT_PUBLISH_FORM };

  if (schedule.mode === "once") {
    return {
      ...DEFAULT_OTT_PUBLISH_FORM,
      mode: "once",
      publishAt: toDatetimeLocalValue(schedule.publishAt),
      unpublishAt: toDatetimeLocalValue(schedule.unpublishAt),
    };
  }

  const w = schedule.weekly;
  return {
    ...DEFAULT_OTT_PUBLISH_FORM,
    mode: "weekly",
    daysOfWeek: [...(w?.daysOfWeek || [])],
    startTime: w?.startTime || DEFAULT_OTT_PUBLISH_FORM.startTime,
    endTime: w?.endTime || DEFAULT_OTT_PUBLISH_FORM.endTime,
    effectiveFrom: toDateInputValue(w?.effectiveFrom),
    effectiveUntil: toDateInputValue(w?.effectiveUntil),
  };
}

export function buildPublishSchedulePayload(form: OttPublishScheduleForm): OttPublishSchedule {
  if (form.mode === "immediate") return { mode: "immediate" };

  if (form.mode === "once") {
    return {
      mode: "once",
      publishAt: form.publishAt ? new Date(form.publishAt).toISOString() : undefined,
      unpublishAt: form.unpublishAt ? new Date(form.unpublishAt).toISOString() : undefined,
    };
  }

  return {
    mode: "weekly",
    weekly: {
      daysOfWeek: [...form.daysOfWeek].sort((a, b) => a - b),
      startTime: form.startTime,
      endTime: form.endTime,
      effectiveFrom: form.effectiveFrom
        ? new Date(`${form.effectiveFrom}T00:00:00`).toISOString()
        : undefined,
      effectiveUntil: form.effectiveUntil
        ? new Date(`${form.effectiveUntil}T23:59:59`).toISOString()
        : undefined,
      timezone: "Asia/Kolkata",
    },
  };
}

export function validatePublishScheduleForm(form: OttPublishScheduleForm): string | null {
  if (form.mode === "once" && !form.publishAt.trim()) {
    return "Go-live date and time are required for one-time schedule";
  }
  if (form.mode === "weekly") {
    if (!form.daysOfWeek.length) return "Select at least one day for weekly schedule";
    if (!form.startTime || !form.endTime) return "Weekly start and end times are required";
    if (form.startTime === form.endTime) return "End time must differ from start time";
  }
  return null;
}

export function publishStateLabel(state?: OttPublishState | null): string {
  if (!state) return "Live";
  switch (state.status) {
    case "scheduled":
      return "Scheduled";
    case "expired":
      return "Expired";
    case "hidden":
      return "Hidden";
    default:
      return state.isVisibleNow ? "Live now" : "Hidden";
  }
}

export function publishStateBadgeClass(status?: OttPublishState["status"]): string {
  switch (status) {
    case "live":
      return "bg-emerald-100 text-emerald-800 border-emerald-200";
    case "scheduled":
      return "bg-sky-100 text-sky-800 border-sky-200";
    case "expired":
      return "bg-slate-100 text-slate-600 border-slate-200";
    default:
      return "bg-amber-100 text-amber-800 border-amber-200";
  }
}

export function formatWeeklyScheduleSummary(schedule?: OttPublishSchedule | null): string {
  if (!schedule || schedule.mode === "immediate") return "Always visible";
  if (schedule.mode === "once") {
    const start = schedule.publishAt ? new Date(schedule.publishAt).toLocaleString() : "—";
    const end = schedule.unpublishAt ? new Date(schedule.unpublishAt).toLocaleString() : "no end";
    return `Once: ${start} → ${end}`;
  }
  const w = schedule.weekly;
  if (!w) return "Weekly";
  const days = (w.daysOfWeek || [])
    .map((d) => OTT_WEEKDAY_LABELS[d] || String(d))
    .join(", ");
  return `${days || "—"} · ${w.startTime}–${w.endTime} IST`;
}
