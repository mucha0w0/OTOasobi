export const listOverscan = 8

export function listWindow(scrollTop: number, viewHeight: number, rowHeight: number, count: number, padding = 0): { start: number; end: number } {
  if (count <= 0 || rowHeight <= 0)
    return { start: 0, end: 0 }
  const origin = Math.max(0, scrollTop - Math.max(0, padding))
  const first = Math.min(count - 1, Math.floor(origin / rowHeight))
  const visible = viewHeight > 0 ? Math.ceil(viewHeight / rowHeight) + 1 : 1
  const start = Math.max(0, first - listOverscan)
  const end = Math.min(count, first + visible + listOverscan)
  return { start, end }
}

export function listScrollTop(scrollTop: number, viewHeight: number, rowHeight: number, index: number, padding = 0): number {
  if (rowHeight <= 0 || index < 0 || viewHeight <= 0)
    return scrollTop
  const top = Math.max(0, padding) + index * rowHeight
  const bottom = top + rowHeight
  if (top < scrollTop)
    return top
  if (bottom > scrollTop + viewHeight)
    return Math.max(0, bottom - viewHeight)
  return scrollTop
}

export function selectedKeys(names: readonly string[]): Set<string> {
  const keys = new Set<string>()
  for (const name of names)
    keys.add(name.toLocaleLowerCase())
  return keys
}

export function isSelectedKey(keys: ReadonlySet<string>, name: string): boolean {
  return keys.has(name.toLocaleLowerCase())
}
