import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react"
import { aliasId } from "./aliasList"
import { sameName } from "./filePick"
import { isSelectedKey, listScrollTop, listWindow, selectedKeys } from "./listWindow"
import { aliasText } from "./otoSheet"
import type { OtoMark } from "./protocol"

type PickItem = { id: string; label: string; title?: string; selectKey: string }

export function fileListLabel(name: string, showWav: boolean): string {
  if (showWav) return name
  return name.replace(/\.wav$/i, "")
}

type PickProps = {
  count: number
  at: (index: number) => PickItem
  indexOf: (id: string) => number
  empty: string
  selected: string[]
  current: string
  onSelect: (id: string, shift: boolean, ctrl: boolean) => void
  onSelectAll: () => void
}

export type FileListHandle = {
  highlight: (id: string) => void
  release: () => void
}

const rowClass = "block w-full truncate px-3 py-1 text-left text-sm"
const currentClass = `${rowClass} file-current`
const selectedClass = `${rowClass} file-selected`
const idleClass = `${rowClass} text-[var(--text)] hover:bg-[color-mix(in_srgb,var(--text)_8%,transparent)]`
const rowFallback = 28

const PickList = forwardRef<FileListHandle, PickProps>(function PickList({ count, at, indexOf, empty, selected, current, onSelect, onSelectAll }, ref) {
  const listRef = useRef<HTMLUListElement>(null)
  const nodes = useRef(new Map<string, HTMLButtonElement>())
  const hold = useRef(false)
  const shownRef = useRef(current)
  const indexOfRef = useRef(indexOf)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewHeight, setViewHeight] = useState(0)
  const [rowHeight, setRowHeight] = useState(rowFallback)
  const [padding, setPadding] = useState(0)
  const metrics = useRef({ count, rowHeight, padding, viewHeight })
  indexOfRef.current = indexOf
  metrics.current = { count, rowHeight, padding, viewHeight }
  if (!hold.current) shownRef.current = current
  const shown = shownRef.current
  const keys = useMemo(() => selectedKeys(selected), [selected])
  const range = listWindow(scrollTop, viewHeight, rowHeight, count, padding)
  useImperativeHandle(
    ref,
    () => ({
      highlight(id: string) {
        hold.current = true
        if (shownRef.current === id) return
        const previous = nodes.current.get(shownRef.current)
        if (previous) previous.className = previous.dataset.idle ?? idleClass
        shownRef.current = id
        const next = nodes.current.get(id)
        if (next) {
          next.className = currentClass
          revealRow(next)
          return
        }
        const list = listRef.current
        const index = indexOfRef.current(id)
        if (!list || index < 0) return
        const { rowHeight: height, padding: pad } = metrics.current
        const top = listScrollTop(list.scrollTop, list.clientHeight, height, index, pad)
        if (top !== list.scrollTop) list.scrollTop = top
      },
      release() {
        hold.current = false
        shownRef.current = current
      },
    }),
    [current],
  )
  useLayoutEffect(() => {
    measureList(listRef.current, setViewHeight, setRowHeight, setPadding)
  }, [count])
  useEffect(() => {
    const list = listRef.current
    if (!list) return
    const measure = () => measureList(list, setViewHeight, setRowHeight, setPadding)
    const observer = new ResizeObserver(measure)
    observer.observe(list)
    observer.observe(document.documentElement)
    return () => observer.disconnect()
  }, [count])
  useEffect(() => {
    if (hold.current) return
    const list = listRef.current
    if (!list) return
    const index = indexOfRef.current(shown)
    if (index < 0) return
    const pad = Number.parseFloat(getComputedStyle(list).paddingTop) || 0
    const height = list.querySelector("button")?.offsetHeight || metrics.current.rowHeight
    const top = listScrollTop(list.scrollTop, list.clientHeight, height, index, pad)
    if (top !== list.scrollTop) list.scrollTop = top
    else revealCurrent(list)
  }, [shown, count])
  return (
    <ul
      ref={listRef}
      className="h-full select-none overflow-auto py-1"
      onScroll={() => {
        const list = listRef.current
        if (!list) return
        const next = list.scrollTop
        const live = metrics.current
        setScrollTop((prev) => {
          if (prev === next) return prev
          const before = listWindow(prev, live.viewHeight, live.rowHeight, live.count, live.padding)
          const after = listWindow(next, live.viewHeight, live.rowHeight, live.count, live.padding)
          return before.start === after.start && before.end === after.end ? prev : next
        })
      }}
      onKeyDown={(event) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a") {
          event.preventDefault()
          onSelectAll()
        }
      }}
    >
      {count === 0 && empty && <li className="px-3 py-2 text-sm text-[var(--muted)]">{empty}</li>}
      {range.start > 0 && <li aria-hidden="true" style={{ height: range.start * rowHeight }} />}
      {Array.from({ length: range.end - range.start }, (_, offset) => {
        const index = range.start + offset
        const item = at(index)
        const marked = sameName(item.id, shown)
        const picked = isSelectedKey(keys, item.selectKey)
        const idle = picked ? selectedClass : idleClass
        return (
          <li key={item.id}>
            <button
              ref={(node) => {
                if (node) nodes.current.set(item.id, node)
                else nodes.current.delete(item.id)
              }}
              type="button"
              data-idle={idle}
              title={item.title ?? item.label}
              aria-current={marked ? "true" : undefined}
              aria-selected={picked || marked}
              className={marked ? currentClass : idle}
              onClick={(event) => onSelect(item.id, event.shiftKey, event.ctrlKey || event.metaKey)}
            >
              {item.label}
            </button>
          </li>
        )
      })}
      {range.end < count && <li aria-hidden="true" style={{ height: (count - range.end) * rowHeight }} />}
    </ul>
  )
})

function measureList(list: HTMLUListElement | null, setViewHeight: Dispatch<SetStateAction<number>>, setRowHeight: Dispatch<SetStateAction<number>>, setPadding: Dispatch<SetStateAction<number>>) {
  if (!list) return
  const height = list.clientHeight
  const pad = Number.parseFloat(getComputedStyle(list).paddingTop) || 0
  const row = list.querySelector("button")?.offsetHeight ?? 0
  setViewHeight((prev) => (prev === height ? prev : height))
  setPadding((prev) => (prev === pad ? prev : pad))
  if (row > 0) setRowHeight((prev) => (prev === row ? prev : row))
}

function revealCurrent(list: HTMLElement) {
  const row = list.querySelector<HTMLButtonElement>(".file-current")
  if (row) revealRow(row)
}

function revealRow(row: HTMLElement) {
  const list = row.closest("ul")
  if (!list) return
  const listBox = list.getBoundingClientRect()
  const rowBox = row.getBoundingClientRect()
  if (rowBox.top < listBox.top) list.scrollTop -= listBox.top - rowBox.top
  else if (rowBox.bottom > listBox.bottom) list.scrollTop += rowBox.bottom - listBox.bottom
}

type FileProps = {
  folder: string
  names: string[]
  selected: string[]
  current: string
  onSelect: (name: string, shift: boolean, ctrl: boolean) => void
  onSelectAll: () => void
  showWav: boolean
}

export const FileList = forwardRef<FileListHandle, FileProps>(function FileList({ folder, names, selected, current, onSelect, onSelectAll, showWav }, ref) {
  return (
    <PickList
      ref={ref}
      count={names.length}
      at={(index) => {
        const name = names[index] ?? ""
        return { id: name, label: fileListLabel(name, showWav), title: name, selectKey: name }
      }}
      indexOf={(id) => names.findIndex((name) => sameName(name, id))}
      empty={folder ? "WAV はありません" : ""}
      selected={selected}
      current={current}
      onSelect={onSelect}
      onSelectAll={onSelectAll}
    />
  )
})

type AliasProps = {
  folder: string
  rows: OtoMark[]
  selected: string[]
  current: string
  onSelect: (id: string, shift: boolean, ctrl: boolean) => void
  onSelectAll: () => void
}

export const AliasList = forwardRef<FileListHandle, AliasProps>(function AliasList({ folder, rows, selected, current, onSelect, onSelectAll }, ref) {
  return (
    <PickList
      ref={ref}
      count={rows.length}
      at={(index) => {
        const row = rows[index]
        if (!row) return { id: "", label: "", selectKey: "" }
        return { id: aliasId(row), label: aliasText(row), selectKey: row.file }
      }}
      indexOf={(id) => rows.findIndex((row) => aliasId(row) === id)}
      empty={folder ? "エイリアスはありません" : ""}
      selected={selected}
      current={current}
      onSelect={onSelect}
      onSelectAll={onSelectAll}
    />
  )
})
