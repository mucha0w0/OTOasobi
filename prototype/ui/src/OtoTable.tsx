import { memo, useEffect, useLayoutEffect, useRef, useState, type Dispatch, type KeyboardEvent, type MouseEvent, type SetStateAction } from "react"
import { createPortal } from "react-dom"
import { listScrollTop, listWindow } from "./listWindow"
import { cellStar, cellText, clampPos, clearCommands, commitCommands, copyText, edgeCell, freshAlias, isBlock, moveCell, normalizeRect, packSheet, pasteColumnIssue, pasteCommands, rectContains, sheetColAt, sheetColumns, sheetRowAt, sheetRowHeight, tabCell, type CellPos, type CellRect } from "./otoSheet"
import { sameName } from "./filePick"
import { MissingFile } from "./MissingFile"
import type { OtoMark, PageCommand } from "./protocol"

type SheetMenu = { x: number; y: number; row: number }

export const OtoTable = memo(
  function OtoTable({ rows, lockedFile, pulse, missing, warn, send }: { rows: OtoMark[]; lockedFile: string; pulse: number; missing: boolean; warn: (message: string) => void; send: (command: PageCommand) => void }) {
    const [active, setActive] = useState<CellPos>({ row: 0, col: 0 })
    const [extent, setExtent] = useState<CellPos>({ row: 0, col: 0 })
    const [editAt, setEditAt] = useState<"cell" | null>(null)
    const [scrollTop, setScrollTop] = useState(0)
    const [viewHeight, setViewHeight] = useState(0)
    const [headerHeight, setHeaderHeight] = useState(0)
    const [rowHeight, setRowHeight] = useState(sheetRowHeight)
    const [menu, setMenu] = useState<SheetMenu | null>(null)
    const [busy, setBusy] = useState(false)
    const rowsRef = useRef(rows)
    const activeRef = useRef(active)
    const extentRef = useRef(extent)
    const draftRef = useRef("")
    const editRef = useRef(editAt)
    const gridRef = useRef<HTMLDivElement>(null)
    const scrollEl = useRef<HTMLDivElement>(null)
    const editorRef = useRef<HTMLInputElement>(null)
    const dragRef = useRef<"cell" | "col" | null>(null)
    const revealRef = useRef(false)
    const skipCommit = useRef(false)
    const caretRef = useRef(false)
    const lockedRef = useRef(lockedFile)
    const menuRef = useRef<HTMLDivElement>(null)
    const menuOpen = useRef(menu)
    const metrics = useRef({ rowHeight, header: headerHeight, viewHeight, count: rows.length })
    rowsRef.current = rows
    const seenPulse = useRef(pulse)
    if (seenPulse.current !== pulse) {
      seenPulse.current = pulse
      if (busy) setBusy(false)
    }
    lockedRef.current = lockedFile
    activeRef.current = active
    extentRef.current = extent
    editRef.current = editAt
    menuOpen.current = menu
    metrics.current = { rowHeight, header: headerHeight, viewHeight, count: rows.length }

    const bodyHeight = Math.max(0, viewHeight - headerHeight)
    const range = listWindow(scrollTop, bodyHeight, rowHeight, rows.length)

    useEffect(() => {
      setActive((pos) => clampPos(pos, rows.length))
      setExtent((pos) => clampPos(pos, rows.length))
    }, [rows.length])

    useLayoutEffect(() => {
      const scroll = scrollEl.current
      if (!scroll) return
      const live = metrics.current
      if (revealRef.current) {
        revealRef.current = false
        const body = Math.max(0, scroll.clientHeight - live.header)
        const top = listScrollTop(scroll.scrollTop, body, live.rowHeight, active.row)
        if (top !== scroll.scrollTop) scroll.scrollTop = top
      }
      const cell = scroll.querySelector<HTMLElement>("[data-active='true']")
      if (cell) revealCellX(scroll, cell)
    }, [active, scrollTop, rows.length])

    useEffect(() => {
      if (!menu) return
      const close = (event: PointerEvent) => {
        if (menuRef.current?.contains(event.target as Node)) return
        setMenu(null)
      }
      const onKey = (event: globalThis.KeyboardEvent) => {
        if (event.key === "Escape") setMenu(null)
      }
      const scroll = scrollEl.current
      const onScroll = () => setMenu(null)
      window.addEventListener("pointerdown", close)
      window.addEventListener("keydown", onKey)
      scroll?.addEventListener("scroll", onScroll)
      return () => {
        window.removeEventListener("pointerdown", close)
        window.removeEventListener("keydown", onKey)
        scroll?.removeEventListener("scroll", onScroll)
      }
    }, [menu])

    useLayoutEffect(() => {
      const node = menuRef.current
      if (!node || !menu) return
      const box = node.getBoundingClientRect()
      const left = Math.max(4, Math.min(menu.x, window.innerWidth - box.width - 4))
      const top = Math.max(4, Math.min(menu.y, window.innerHeight - box.height - 4))
      node.style.left = `${left}px`
      node.style.top = `${top}px`
    }, [menu])

    useEffect(() => {
      const editor = editorRef.current
      if (!editor) return
      editor.focus()
      if (caretRef.current) editor.setSelectionRange(editor.value.length, editor.value.length)
      else editor.select()
    }, [editAt])

    useLayoutEffect(() => {
      measureSheet(scrollEl.current, setViewHeight, setHeaderHeight, setRowHeight)
    }, [rows.length, range.start, range.end])

    useEffect(() => {
      const scroll = scrollEl.current
      if (!scroll) return
      const measure = () => measureSheet(scroll, setViewHeight, setHeaderHeight, setRowHeight)
      const observer = new ResizeObserver(measure)
      observer.observe(scroll)
      return () => observer.disconnect()
    }, [rows.length])

    useEffect(() => {
      let frame = 0
      let pending: CellPos | null = null
      const flush = () => {
        frame = 0
        const next = pending
        pending = null
        if (!next) return
        setExtent((current) => (current.row === next.row && current.col === next.col ? current : next))
      }
      const move = (event: PointerEvent) => {
        const kind = dragRef.current
        if (!kind) return
        const hit = hitCell(scrollEl.current, event.clientX, event.clientY, metrics.current)
        if (!hit) return
        pending = kind === "col" ? { row: rowsRef.current.length - 1, col: hit.col } : hit
        if (frame === 0) frame = requestAnimationFrame(flush)
      }
      const up = () => {
        dragRef.current = null
        if (frame === 0) return
        cancelAnimationFrame(frame)
        flush()
      }
      window.addEventListener("pointermove", move)
      window.addEventListener("pointerup", up)
      return () => {
        window.removeEventListener("pointermove", move)
        window.removeEventListener("pointerup", up)
        if (frame !== 0) cancelAnimationFrame(frame)
      }
    }, [])

    if (rows.length === 0) return null

    const rect = normalizeRect(active, extent)
    const current = rows[active.row]
    const shown = current ? cellText(current, active.col) : ""
    const padAbove = range.start * rowHeight
    const padBelow = (rows.length - range.end) * rowHeight

    function focusGrid() {
      gridRef.current?.focus({ preventScroll: true })
    }

    function rowLocked(row: number) {
      const mark = rowsRef.current[row]
      return Boolean(lockedRef.current && mark && sameName(mark.file, lockedRef.current))
    }

    function selectionLocked(area: CellRect) {
      for (let row = area.r0; row <= area.r1; row++) {
        if (rowLocked(row)) return true
      }
      return false
    }

    function sendKept(commands: PageCommand[]) {
      const kept: PageCommand[] = []
      for (const command of commands) {
        if (command.type === "oto" && "file" in command && lockedRef.current && sameName(command.file, lockedRef.current)) continue
        kept.push(command)
      }
      const packed = packSheet(kept)
      for (const command of packed) {
        if (command.type === "oto" && command.op === "cells" && command.rows.length > 1) sendSheet(command)
        else send(command)
      }
    }

    function sendSheet(command: PageCommand) {
      setBusy(true)
      requestAnimationFrame(() => send(command))
    }

    function sendText(text: string, origin = activeRef.current, selection = normalizeRect(activeRef.current, extentRef.current)) {
      const issue = pasteColumnIssue(selection, text)
      if (issue) {
        warn(issue)
        return
      }
      sendKept(pasteCommands(rowsRef.current, origin, selection, text))
    }

    function selectionRect(): CellRect {
      return normalizeRect(activeRef.current, extentRef.current)
    }

    function copySelection() {
      void writeClipboard(copyText(rowsRef.current, selectionRect()))
      setMenu(null)
      focusGrid()
    }

    function cutSelection() {
      const rect = selectionRect()
      const commands = clearCommands(rowsRef.current, rect)
      void writeClipboard(copyText(rowsRef.current, rect)).then((ok) => {
        if (ok) sendKept(commands)
      })
      setMenu(null)
      focusGrid()
    }

    function pasteSelection() {
      void readClipboard().then((text) => {
        if (text != null) sendText(text)
      })
      setMenu(null)
      focusGrid()
    }

    function insertRow(after: boolean) {
      const row = menuOpen.current?.row ?? activeRef.current.row
      const mark = rowsRef.current[row]
      if (!mark || rowLocked(row)) return
      sendSheet({
        type: "oto",
        op: "insertRow",
        file: mark.file,
        index: mark.index,
        anchor: mark.autoAlias,
        after,
        alias: freshAlias(mark.file),
        offset: 0,
        overlap: 0,
        preutter: 0,
        consonant: 0,
        blank: 0,
        comment: "",
      })
      setMenu(null)
      focusGrid()
    }

    function deleteRows() {
      const rect = selectionRect()
      const picked: { file: string; index: number; alias: string }[] = []
      for (let row = rect.r0; row <= rect.r1; row++) {
        if (rowLocked(row)) return
        const mark = rowsRef.current[row]
        if (!mark) continue
        picked.push({ file: mark.file, index: mark.index, alias: mark.autoAlias })
      }
      if (picked.length === 0) return
      sendSheet({ type: "oto", op: "deleteRows", rows: picked })
      setMenu(null)
      focusGrid()
    }

    function openMenu(event: MouseEvent) {
      if (busy || event.target instanceof HTMLInputElement) return
      event.preventDefault()
      let row = activeRef.current.row
      const cell = event.target instanceof Element ? event.target.closest("td") : null
      if (cell instanceof HTMLElement) {
        const hitRow = Number(cell.dataset.row)
        const col = Number(cell.dataset.col)
        if (Number.isInteger(hitRow) && Number.isInteger(col)) {
          row = hitRow
          if (!rectContains(selectionRect(), hitRow, col)) selectCell({ row: hitRow, col }, false)
        }
      }
      setMenu({ x: event.clientX, y: event.clientY, row })
    }

    function commitEdit() {
      if (!editRef.current) return
      const pos = activeRef.current
      const text = draftRef.current
      editRef.current = null
      setEditAt(null)
      if (rowLocked(pos.row)) return
      sendKept(commitCommands(rowsRef.current, pos, text))
    }

    function beginEdit(initial: string, caret: boolean) {
      if (rowLocked(activeRef.current.row)) return
      const col = sheetColumns[activeRef.current.col]
      if (!col || col.kind === "file") return
      caretRef.current = caret
      draftRef.current = initial
      setEditAt("cell")
    }

    function moveActive(next: CellPos, extend: boolean) {
      revealRef.current = true
      if (extend) setExtent(next)
      else {
        setActive(next)
        setExtent(next)
      }
    }

    function selectCell(pos: CellPos, extend: boolean) {
      if (editRef.current) commitEdit()
      if (extend) {
        extentRef.current = pos
        setExtent(pos)
      } else {
        activeRef.current = pos
        extentRef.current = pos
        setActive(pos)
        setExtent(pos)
      }
      focusGrid()
    }

    function noteScroll() {
      const scroll = scrollEl.current
      if (!scroll) return
      const next = scroll.scrollTop
      const live = metrics.current
      setScrollTop((prev) => {
        if (prev === next) return prev
        const body = Math.max(0, live.viewHeight - live.header)
        const before = listWindow(prev, body, live.rowHeight, live.count)
        const after = listWindow(next, body, live.rowHeight, live.count)
        return before.start === after.start && before.end === after.end ? prev : next
      })
    }

    if (missing) return <MissingFile name="oto.ini" onCreate={() => send({ type: "oto", op: "create" })} />

    return (
      <div
        ref={gridRef}
        tabIndex={0}
        aria-label="oto数値表"
        className="sheet-wrap"
        onContextMenu={openMenu}
        onCopy={(event) => {
          if (editRef.current) return
          event.preventDefault()
          event.clipboardData.setData("text/plain", copyText(rows, rect))
        }}
        onCut={(event) => {
          if (editRef.current) return
          event.preventDefault()
          const commands = clearCommands(rowsRef.current, rect)
          event.clipboardData.setData("text/plain", copyText(rows, rect))
          sendKept(commands)
        }}
        onPaste={(event) => {
          if (editRef.current) return
          event.preventDefault()
          sendText(event.clipboardData.getData("text/plain"))
        }}
        onKeyDown={(event) => {
          if (busy) {
            event.preventDefault()
            return
          }
          if (event.target instanceof HTMLInputElement) return
          const meta = event.ctrlKey || event.metaKey
          if (meta && event.key.toLowerCase() === "a") {
            event.preventDefault()
            setActive({ row: 0, col: 0 })
            setExtent({ row: rows.length - 1, col: sheetColumns.length - 1 })
            return
          }
          if (meta && (event.key.toLowerCase() === "c" || event.key.toLowerCase() === "v" || event.key.toLowerCase() === "x")) return
          if (event.key === "F2") {
            event.preventDefault()
            beginEdit(shown, false)
            return
          }
          if (event.key === "Escape") {
            if (menuOpen.current) {
              setMenu(null)
              return
            }
            setExtent(active)
            return
          }
          const arrow = event.key === "ArrowUp" ? [-1, 0] : event.key === "ArrowDown" ? [1, 0] : event.key === "ArrowLeft" ? [0, -1] : event.key === "ArrowRight" ? [0, 1] : null
          if (arrow) {
            event.preventDefault()
            const [rowDelta, colDelta] = arrow
            const next = meta ? edgeCell(event.shiftKey ? extent : active, rowDelta ?? 0, colDelta ?? 0, rows.length) : moveCell(event.shiftKey ? extent : active, rowDelta ?? 0, colDelta ?? 0, rows.length)
            moveActive(next, event.shiftKey)
            return
          }
          if (event.key === "Enter") {
            event.preventDefault()
            moveActive(moveCell(active, event.shiftKey ? -1 : 1, 0, rows.length), false)
            return
          }
          if (event.key === "Tab") {
            event.preventDefault()
            moveActive(tabCell(active, event.shiftKey, rows.length), false)
            return
          }
          if (event.key.length === 1 && !meta && !event.altKey) {
            event.preventDefault()
            beginEdit(event.key, true)
          }
        }}
      >
        <div className="sheet-scroll" ref={scrollEl} onScroll={noteScroll}>
          <table className="sheet">
            <colgroup>
              <col className="sheet-col-file" />
              <col className="sheet-col-alias" />
              <col className="sheet-col-num" />
              <col className="sheet-col-num" />
              <col className="sheet-col-num" />
              <col className="sheet-col-num" />
              <col className="sheet-col-num" />
              <col />
            </colgroup>
            <thead>
              <tr>
                {sheetColumns.map((item, col) => (
                  <th
                    key={item.id}
                    data-col={col}
                    title={item.title}
                    className={rect.c0 <= col && col <= rect.c1 ? "is-hot" : ""}
                    onPointerDown={(event) => {
                      if (event.button !== 0) return
                      selectCell({ row: 0, col }, false)
                      setExtent({ row: rows.length - 1, col })
                      dragRef.current = "col"
                    }}
                  >
                    {item.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {padAbove > 0 && (
                <tr className="sheet-pad" aria-hidden="true">
                  <td colSpan={sheetColumns.length} style={{ height: padAbove }} />
                </tr>
              )}
              {rows.slice(range.start, range.end).map((mark, offset) => {
                const row = range.start + offset
                return (
                  <tr key={`${mark.file}:${mark.mode ?? ""}:${mark.index}:${mark.autoAlias}`} className={lockedFile && sameName(mark.file, lockedFile) ? "is-analyzing" : ""}>
                    {sheetColumns.map((item, col) => {
                      const here = active.row === row && active.col === col
                      const inside = rectContains(rect, row, col)
                      const edges = [inside && row === rect.r0 ? "inset 0 2px 0 var(--accent)" : "", inside && row === rect.r1 ? "inset 0 -2px 0 var(--accent)" : "", inside && col === rect.c0 ? "inset 2px 0 0 var(--accent)" : "", inside && col === rect.c1 ? "inset -2px 0 0 var(--accent)" : ""]
                        .filter(Boolean)
                        .join(", ")
                      const text = cellText(mark, col)
                      const star = cellStar(mark, col)
                      return (
                        <td
                          key={item.id}
                          data-row={row}
                          data-col={col}
                          data-active={here ? "true" : "false"}
                          className={`${item.align === "right" ? "is-num" : ""} ${star ? "is-tuned" : ""} ${inside && !here ? "is-selected" : ""} ${here ? "is-active" : ""}`}
                          style={edges ? { boxShadow: edges } : undefined}
                          title={item.kind === "file" ? mark.file : undefined}
                          onPointerDown={(event) => {
                            if (event.button !== 0) return
                            selectCell({ row, col }, event.shiftKey)
                            dragRef.current = event.shiftKey ? null : "cell"
                          }}
                          onDoubleClick={() => {
                            if (here) beginEdit(text, false)
                          }}
                        >
                          {here && editAt === "cell" ? (
                            <input
                              key={`${row}:${col}`}
                              ref={editorRef}
                              className="sheet-editor"
                              aria-label={item.header}
                              spellCheck={false}
                              autoComplete="off"
                              defaultValue={draftRef.current}
                              onPointerDown={(event) => event.stopPropagation()}
                              onChange={(event) => {
                                draftRef.current = event.target.value
                              }}
                              onBlur={() => {
                                if (skipCommit.current) {
                                  skipCommit.current = false
                                  return
                                }
                                commitEdit()
                              }}
                              onPaste={(event) => {
                                const pasted = event.clipboardData.getData("text/plain")
                                if (!isBlock(pasted)) return
                                event.preventDefault()
                                skipCommit.current = true
                                editRef.current = null
                                setEditAt(null)
                                sendText(pasted, { row, col }, normalizeRect({ row, col }, { row, col }))
                                focusGrid()
                              }}
                              onKeyDown={(event) =>
                                onEditorKey(
                                  event,
                                  commitEdit,
                                  () => {
                                    skipCommit.current = true
                                    editRef.current = null
                                    setEditAt(null)
                                    focusGrid()
                                  },
                                  (next) => {
                                    skipCommit.current = true
                                    commitEdit()
                                    moveActive(next, false)
                                    focusGrid()
                                  },
                                  { row, col },
                                  rows.length,
                                )
                              }
                            />
                          ) : (
                            <span className="sheet-text">
                              {star && item.align === "right" && <i className="sheet-star">*</i>}
                              <span>{text}</span>
                              {star && item.align === "left" && <i className="sheet-star">*</i>}
                            </span>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
              {padBelow > 0 && (
                <tr className="sheet-pad" aria-hidden="true">
                  <td colSpan={sheetColumns.length} style={{ height: padBelow }} />
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {menu &&
          !busy &&
          createPortal(
            <div ref={menuRef} role="menu" className="fixed z-50 min-w-44 rounded border border-[var(--line)] bg-[var(--panel)] py-1 text-sm shadow" style={{ left: menu.x, top: menu.y }} onPointerDown={(event) => event.stopPropagation()}>
              <SheetMenuItem onClick={copySelection}>コピー</SheetMenuItem>
              <SheetMenuItem onClick={cutSelection}>切り取り</SheetMenuItem>
              <SheetMenuItem onClick={pasteSelection}>貼り付け</SheetMenuItem>
              <div className="my-1 border-t border-[var(--line)]" />
              <SheetMenuItem disabled={rowLocked(menu.row)} onClick={() => insertRow(false)}>
                上に行を挿入
              </SheetMenuItem>
              <SheetMenuItem disabled={rowLocked(menu.row)} onClick={() => insertRow(true)}>
                下に行を挿入
              </SheetMenuItem>
              <SheetMenuItem disabled={selectionLocked(rect)} onClick={deleteRows}>
                行を削除
              </SheetMenuItem>
            </div>,
            document.body,
          )}
        {busy && <div className="sheet-veil">処理中</div>}
      </div>
    )
  },
  (prev, next) => prev.rows === next.rows && prev.lockedFile === next.lockedFile && prev.pulse === next.pulse,
)

function measureSheet(scroll: HTMLDivElement | null, setViewHeight: Dispatch<SetStateAction<number>>, setHeaderHeight: Dispatch<SetStateAction<number>>, setRowHeight: Dispatch<SetStateAction<number>>) {
  if (!scroll) return
  const view = scroll.clientHeight
  const header = Math.round(scroll.querySelector("thead")?.getBoundingClientRect().height ?? 0)
  const row = Math.round(scroll.querySelector("tbody tr:not(.sheet-pad)")?.getBoundingClientRect().height ?? 0) || sheetRowHeight
  setViewHeight((prev) => (prev === view ? prev : view))
  setHeaderHeight((prev) => (prev === header ? prev : header))
  setRowHeight((prev) => (prev === row ? prev : row))
}

function hitCell(scroll: HTMLDivElement | null, clientX: number, clientY: number, metrics: { rowHeight: number; header: number; count: number }): CellPos | null {
  if (!scroll || metrics.count <= 0) return null
  const heads = scroll.querySelectorAll("thead th")
  if (heads.length === 0) return null
  const edges: number[] = []
  heads.forEach((head) => {
    edges.push(head.getBoundingClientRect().left)
  })
  const box = scroll.getBoundingClientRect()
  const contentY = clientY - box.top + scroll.scrollTop
  return {
    row: sheetRowAt(contentY, metrics.header, metrics.rowHeight, metrics.count),
    col: sheetColAt(clientX, edges),
  }
}

function revealCellX(scroll: HTMLElement, cell: HTMLElement) {
  const view = scroll.getBoundingClientRect()
  const box = cell.getBoundingClientRect()
  if (box.left < view.left) scroll.scrollLeft -= view.left - box.left
  else if (box.right > view.right) scroll.scrollLeft += box.right - view.right
}

function onEditorKey(event: KeyboardEvent<HTMLInputElement>, commit: () => void, cancel: () => void, leave: (next: CellPos) => void, pos: CellPos, rowCount: number) {
  if (event.nativeEvent.isComposing || event.key === "Process") return
  if (event.key === "Escape") {
    event.preventDefault()
    cancel()
    return
  }
  if (event.key === "Enter") {
    event.preventDefault()
    leave(moveCell(pos, event.shiftKey ? -1 : 1, 0, rowCount))
    return
  }
  if (event.key === "Tab") {
    event.preventDefault()
    leave(tabCell(pos, event.shiftKey, rowCount))
    return
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "enter") {
    event.preventDefault()
    commit()
  }
}

function SheetMenuItem({ children, disabled, onClick }: { children: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      className="flex w-full cursor-pointer items-center px-3 py-1 text-left enabled:hover:bg-[var(--hover)] enabled:active:bg-[var(--pressed)] disabled:cursor-default disabled:text-[var(--muted)]"
      onPointerDown={(event) => {
        event.preventDefault()
        event.stopPropagation()
        if (!disabled) onClick()
      }}
    >
      {children}
    </button>
  )
}

async function writeClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const area = document.createElement("textarea")
      area.value = text
      area.setAttribute("readonly", "")
      area.style.position = "fixed"
      area.style.left = "-9999px"
      document.body.appendChild(area)
      area.select()
      const ok = document.execCommand("copy")
      area.remove()
      return ok
    } catch {
      return false
    }
  }
}

async function readClipboard(): Promise<string | null> {
  try {
    return await navigator.clipboard.readText()
  } catch {
    return null
  }
}
