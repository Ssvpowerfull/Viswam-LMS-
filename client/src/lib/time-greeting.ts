export type TimeOfDayGreeting =
  | "Good morning"
  | "Good afternoon"
  | "Good evening"
  | "Good night";

/** Local-time greeting for dashboard home headers. */
export function getTimeOfDayGreeting(date = new Date()): TimeOfDayGreeting {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  if (hour >= 17 && hour < 21) return "Good evening";
  return "Good night";
}

export function formatWelcomeGreeting(name: string, date = new Date()): string {
  const trimmed = String(name || "").trim() || "there";
  return `${getTimeOfDayGreeting(date)}, ${trimmed}`;
}
