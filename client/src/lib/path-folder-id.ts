/** Normalize Mongo / API folder id values for reliable folder ↔ content matching. */
export function normalizePathTopicFolderId(value: unknown): string | undefined {
  if (value == null || value === "") return undefined;
  if (typeof value === "object" && value !== null && "_id" in value) {
    const id = String((value as { _id?: unknown })._id || "").trim();
    return id || undefined;
  }
  const id = String(value).trim();
  return id || undefined;
}
