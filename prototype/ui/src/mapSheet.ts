import { normalizeRect, parseGrid, type CellPos, type CellRect } from "./otoSheet"
import type { PageCommand, PrefixRow } from "./protocol"

export type MapColumn = {
  id: "note" | "prefix" | "suffix"
  header: string
  title: string
  editable: boolean
}

export const mapColumns: MapColumn[] = [
  { id: "note", header: "キー", title: "音名", editable: false },
  { id: "prefix", header: "前", title: "その音の前に付ける文字", editable: true },
  { id: "suffix", header: "後", title: "その音の後に付ける文字", editable: true },
]

export function mapCellText(row: PrefixRow, col: number): string {
  const column = mapColumns[col]
  if (!column)
    return ""
  return row[column.id]
}

export function mapCopyText(rows: PrefixRow[], rect: CellRect): string {
  const lines: string[] = []
  for (let row = rect.r0; row <= rect.r1; row++) {
    const item = rows[row]
    if (!item)
      break
    const cells: string[] = []
    for (let col = rect.c0; col <= rect.c1; col++)
      cells.push(mapCellText(item, col))
    lines.push(cells.join("\t"))
  }
  return lines.join("\n")
}

export function mapPasteCommands(rows: PrefixRow[], active: CellPos, selection: CellRect, text: string, color = ""): PageCommand[] {
  const grid = parseGrid(text)
  const one = grid.length === 1 && (grid[0]?.length ?? 0) === 1
  const wide = selection.r0 !== selection.r1 || selection.c0 !== selection.c1
  const drafts = new Map<number, { prefix: string; suffix: string }>()
  if (one && wide) {
    const value = grid[0]?.[0] ?? ""
    for (let row = selection.r0; row <= selection.r1; row++) {
      for (let col = selection.c0; col <= selection.c1; col++)
        writeCell(drafts, rows, row, col, value)
    }
  } else {
    for (let i = 0; i < grid.length; i++) {
      const line = grid[i] ?? []
      const row = active.row + i
      if (row < 0 || row >= rows.length)
        break
      for (let j = 0; j < line.length; j++)
        writeCell(drafts, rows, row, active.col + j, line[j] ?? "")
    }
  }
  const commands: PageCommand[] = []
  for (const [row, draft] of drafts) {
    const source = rows[row]
    if (!source || (draft.prefix === source.prefix && draft.suffix === source.suffix))
      continue
    commands.push({ type: "prefix", color, note: source.note, prefix: draft.prefix, suffix: draft.suffix })
  }
  return commands
}

export function mapCommitCommands(rows: PrefixRow[], pos: CellPos, text: string, color = ""): PageCommand[] {
  return mapPasteCommands(rows, pos, normalizeRect(pos, pos), text, color)
}

function writeCell(drafts: Map<number, { prefix: string; suffix: string }>, rows: PrefixRow[], row: number, col: number, text: string): void {
  const column = mapColumns[col]
  const source = rows[row]
  if (!column?.editable || !source)
    return
  const draft = drafts.get(row) ?? { prefix: source.prefix, suffix: source.suffix }
  const cleaned = text.replace(/[\t\r\n]/g, "")
  if (column.id === "prefix")
    draft.prefix = cleaned
  else
    draft.suffix = cleaned
  drafts.set(row, draft)
}
