import { cn } from "@/lib/utils";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import {
  DEFAULT_OTT_PUBLISH_FORM,
  OTT_WEEKDAY_LABELS,
  type OttPublishScheduleForm,
} from "@/lib/ott-publish-schedule";

type Props = {
  value: OttPublishScheduleForm;
  onChange: (next: OttPublishScheduleForm) => void;
  disabled?: boolean;
  compact?: boolean;
};

export function OttPublishScheduleFields({ value, onChange, disabled, compact }: Props) {
  const set = (patch: Partial<OttPublishScheduleForm>) => onChange({ ...value, ...patch });

  const toggleDay = (day: number) => {
    const has = value.daysOfWeek.includes(day);
    set({
      daysOfWeek: has
        ? value.daysOfWeek.filter((d) => d !== day)
        : [...value.daysOfWeek, day].sort((a, b) => a - b),
    });
  };

  return (
    <div className={cn("space-y-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3", compact && "p-2")}>
      <div className="space-y-1">
        <Label>Publish schedule</Label>
        <p className="text-[11px] text-slate-500">
          Students see this video only inside the scheduled window. Super Admin can always preview.
        </p>
        <Select
          value={value.mode}
          onValueChange={(mode) => {
            const nextMode = mode as OttPublishScheduleForm["mode"];
            onChange({ ...DEFAULT_OTT_PUBLISH_FORM, mode: nextMode });
          }}
          disabled={disabled}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="immediate">Immediate — visible as soon as uploaded</SelectItem>
            <SelectItem value="once">One-time — specific date & time window</SelectItem>
            <SelectItem value="weekly">Weekly — repeat on selected days</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {value.mode === "once" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label>Go live at</Label>
            <Input
              type="datetime-local"
              value={value.publishAt}
              onChange={(e) => set({ publishAt: e.target.value })}
              disabled={disabled}
            />
          </div>
          <div className="space-y-1">
            <Label>Hide after (optional)</Label>
            <Input
              type="datetime-local"
              value={value.unpublishAt}
              onChange={(e) => set({ unpublishAt: e.target.value })}
              disabled={disabled}
            />
          </div>
        </div>
      ) : null}

      {value.mode === "weekly" ? (
        <div className="space-y-3">
          <div className="space-y-1">
            <Label>Days</Label>
            <div className="flex flex-wrap gap-1.5">
              {OTT_WEEKDAY_LABELS.map((label, day) => (
                <Button
                  key={label}
                  type="button"
                  size="sm"
                  variant={value.daysOfWeek.includes(day) ? "default" : "outline"}
                  className={cn(
                    "h-8 px-2.5 text-xs",
                    value.daysOfWeek.includes(day) &&
                      "bg-[var(--brand-navy)] hover:bg-[var(--brand-navy-hover)]",
                  )}
                  onClick={() => toggleDay(day)}
                  disabled={disabled}
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>Start time (IST)</Label>
              <Input
                type="time"
                value={value.startTime}
                onChange={(e) => set({ startTime: e.target.value })}
                disabled={disabled}
              />
            </div>
            <div className="space-y-1">
              <Label>End time (IST)</Label>
              <Input
                type="time"
                value={value.endTime}
                onChange={(e) => set({ endTime: e.target.value })}
                disabled={disabled}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>Active from (optional)</Label>
              <Input
                type="date"
                value={value.effectiveFrom}
                onChange={(e) => set({ effectiveFrom: e.target.value })}
                disabled={disabled}
              />
            </div>
            <div className="space-y-1">
              <Label>Active until (optional)</Label>
              <Input
                type="date"
                value={value.effectiveUntil}
                onChange={(e) => set({ effectiveUntil: e.target.value })}
                disabled={disabled}
              />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
