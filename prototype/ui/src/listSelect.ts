export const listPanes = ["file", "aliasList", "recList"] as const

export type ListPane = (typeof listPanes)[number]

export function isListPane(id: string): id is ListPane {
  return (listPanes as readonly string[]).includes(id)
}

export function activeListPane(ids: readonly string[], last: string | null): ListPane | null {
  const visible = ids.filter(isListPane)
  if (last && isListPane(last) && visible.includes(last))
    return last
  return visible[0] ?? null
}

export type RecHit = { index: number | null; wav: string }

export function firstRecRow(
  lines: { recorded: boolean; error: string | null; wav: string }[],
  outside: string[],
  filter: "all" | "todo" | "done" | "extra",
): RecHit | null {
  if (filter === "extra") {
    const wav = outside[0]
    return wav ? { index: null, wav } : null
  }
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]
    if (!line?.wav)
      continue
    if (filter === "todo" && (line.recorded || line.error))
      continue
    if (filter === "done" && !line.recorded)
      continue
    return { index, wav: line.wav }
  }
  return null
}
