export function formatWhen(value: unknown): string {
  if (typeof value !== "string" || !value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function handle(name: string): string {
  return (
    "@" +
    String(name || "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
  );
}

export function statusOf(post: { is_open: boolean; status: string }): string {
  if (post.is_open) return "Open";
  if (post.status === "gone") return "Gone";
  return "Expired";
}

export function defaultExpires(): string {
  const date = new Date(Date.now() + 3 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
