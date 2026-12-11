export type PageWindow = { role: "main" | "sub"; id: string }

export function pageWindow(): PageWindow {
  const params = new URLSearchParams(window.location.search)
  if (params.get("role") === "sub") return { role: "sub", id: params.get("id") ?? "" }
  return { role: "main", id: "main" }
}
