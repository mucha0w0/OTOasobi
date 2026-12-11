import { useEffect, useRef, useState, type KeyboardEvent } from "react"
import { mapCellText, mapColumns, mapCommitCommands, mapCopyText, mapPasteCommands } from "./mapSheet"
import { clampPos, edgeCell, isBlock, moveCell, normalizeRect, rectContains, tabCell, type CellPos } from "./otoSheet"
import type { PageCommand, PrefixEvent, PrefixRow } from "./protocol"

const cols = mapColumns.length

export function MapPanel({ map, send }: { map: PrefixEvent | null; send: (command: PageCommand) => void }) {
  const colors = map?.colors ?? []
  const named = colors.filter((color) => color.name !== "")
  const [byColor, setByColor] = useState(false)
  const [color, setColor] = useState("")
  const [colorName, setColorName] = useState("")
  const [removing, setRemoving] = useState(false)
  const opened = useRef(false)
  const rows = shownRows(colors, byColor ? color : "")
  const colorRef = useRef("")
  colorRef.current = byColor ? color : ""
  const [active, setActive] = useState<CellPos>({ row: 0, col: 0 })
  const [extent, setExtent] = useState<CellPos>({ row: 0, col: 0 })
  const [draft, setDraft] = useState("")
  const [editAt, setEditAt] = useState<"cell" | null>(null)
  const rowsRef = useRef(rows)
  const activeRef = useRef(active)
  const extentRef = useRef(extent)
  const draftRef = useRef(draft)
  const editRef = useRef(editAt)
  const gridRef = useRef<HTMLDivElement>(null)
  const editorRef = useRef<HTMLInputElement>(null)
  const dragRef = useRef<"cell" | "col" | null>(null)
  const scrollRef = useRef(false)
  const skipCommit = useRef(false)
  const caretRef = useRef(false)
  const originRef = useRef("")
  rowsRef.current = rows
  activeRef.current = active
  extentRef.current = extent
  draftRef.current = draft
  editRef.current = editAt

  useEffect(() => {
    setActive((pos) => clampPos(pos, rows.length, cols))
    setExtent((pos) => clampPos(pos, rows.length, cols))
  }, [rows.length])

  useEffect(() => {
    if (!scrollRef.current) return
    scrollRef.current = false
    gridRef.current?.querySelector<HTMLElement>("[data-active='true']")?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [active])

  useEffect(() => {
    if (!editRef.current) return
    const row = rowsRef.current[activeRef.current.row]
    if (!row) {
      skipCommit.current = true
      editRef.current = null
      setEditAt(null)
      return
    }
    const text = mapCellText(row, activeRef.current.col)
    if (text === originRef.current || text === draftRef.current) {
      originRef.current = text
      return
    }
    skipCommit.current = true
    editRef.current = null
    setEditAt(null)
  }, [map])

  useEffect(() => {
    const editor = editorRef.current
    if (!editor) return
    editor.focus()
    if (caretRef.current) editor.setSelectionRange(editor.value.length, editor.value.length)
    else editor.select()
  }, [editAt])

  useEffect(() => {
    const move = (event: PointerEvent) => {
      const kind = dragRef.current
      if (!kind) return
      const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-row][data-col]")
      if (!hit) return
      const row = Number(hit.dataset.row)
      const col = Number(hit.dataset.col)
      if (!Number.isInteger(row) || !Number.isInteger(col)) return
      if (kind === "col") setExtent({ row: rowsRef.current.length - 1, col })
      else setExtent({ row, col })
    }
    const up = () => {
      dragRef.current = null
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    return () => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
    }
  }, [])

  useEffect(() => {
    if (!map) {
      opened.current = false
      return
    }
    if (opened.current) return
    opened.current = true
    setByColor(map.colors.some((item) => item.name !== ""))
    setColor("")
  }, [map])

  if (map?.missing) {
    return (
      <div className="map-editor items-center justify-center gap-3">
        <p className="text-sm text-[var(--muted)]">prefix.mapが存在しません</p>
        <button type="button" className="accent-button" onClick={() => send({ type: "prefix", op: "create" })}>
          prefix.mapを生成
        </button>
      </div>
    )
  }

  if (rows.length === 0) return null

  const rect = normalizeRect(active, extent)
  const current = rows[active.row]
  const shown = current ? mapCellText(current, active.col) : ""

  function focusGrid() {
    gridRef.current?.focus({ preventScroll: true })
  }

  function sendText(text: string, origin = activeRef.current, selection = normalizeRect(activeRef.current, extentRef.current)) {
    for (const command of mapPasteCommands(rowsRef.current, origin, selection, text, colorRef.current)) send(command)
  }

  function commitEdit() {
    if (!editRef.current) return
    const pos = activeRef.current
    const text = draftRef.current
    editRef.current = null
    setEditAt(null)
    for (const command of mapCommitCommands(rowsRef.current, pos, text, colorRef.current)) send(command)
  }

  function beginEdit(initial: string, caret: boolean) {
    if (!mapColumns[activeRef.current.col]?.editable) return
    const row = rowsRef.current[activeRef.current.row]
    originRef.current = row ? mapCellText(row, activeRef.current.col) : ""
    caretRef.current = caret
    draftRef.current = initial
    setDraft(initial)
    setEditAt("cell")
  }

  function moveActive(next: CellPos, extend: boolean) {
    scrollRef.current = true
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

  function addColor() {
    const name = colorName.trim()
    if (name.length === 0) return
    send({ type: "prefixColor", op: "add", name })
    setColorName("")
    setColor(name)
    setByColor(true)
  }

  return (
    <div className="map-editor">
      <div className="map-colors">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={byColor} onChange={(event) => setByColor(event.target.checked)} />
          ボイスカラーごとに設定する
        </label>
        {byColor && (
          <>
            <select className="field" aria-label="ボイスカラー" value={named.some((item) => item.name === color) ? color : ""} onChange={(event) => setColor(event.target.value)}>
              <option value="">通常</option>
              {named.map((item) => (
                <option key={item.name} value={item.name}>
                  {item.name}
                </option>
              ))}
            </select>
            <input
              className="field w-28"
              aria-label="ボイスカラーの名前"
              value={colorName}
              spellCheck={false}
              onChange={(event) => setColorName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return
                event.preventDefault()
                addColor()
              }}
            />
            <button type="button" className="ghost-button" onClick={addColor}>
              追加
            </button>
            {color !== "" && (
              <button type="button" className="ghost-button" onClick={() => setRemoving(true)}>
                削除
              </button>
            )}
          </>
        )}
      </div>
      <div
        ref={gridRef}
        tabIndex={0}
        aria-label="mapエディター"
        className="sheet-wrap"
        onCopy={(event) => {
          if (editRef.current) return
          event.preventDefault()
          event.clipboardData.setData("text/plain", mapCopyText(rows, rect))
        }}
        onCut={(event) => {
          if (editRef.current) return
          event.preventDefault()
          event.clipboardData.setData("text/plain", mapCopyText(rows, rect))
        }}
        onPaste={(event) => {
          if (editRef.current) return
          event.preventDefault()
          sendText(event.clipboardData.getData("text/plain"))
        }}
        onKeyDown={(event) => {
          if (event.target instanceof HTMLInputElement) return
          const meta = event.ctrlKey || event.metaKey
          if (meta && event.key.toLowerCase() === "a") {
            event.preventDefault()
            setActive({ row: 0, col: 0 })
            setExtent({ row: rows.length - 1, col: cols - 1 })
            return
          }
          if (meta && (event.key.toLowerCase() === "c" || event.key.toLowerCase() === "v" || event.key.toLowerCase() === "x")) return
          if (event.key === "F2") {
            event.preventDefault()
            beginEdit(shown, false)
            return
          }
          if (event.key === "Escape") {
            setExtent(active)
            return
          }
          const arrow = event.key === "ArrowUp" ? [-1, 0] : event.key === "ArrowDown" ? [1, 0] : event.key === "ArrowLeft" ? [0, -1] : event.key === "ArrowRight" ? [0, 1] : null
          if (arrow) {
            event.preventDefault()
            const [rowDelta, colDelta] = arrow
            const from = event.shiftKey ? extent : active
            const next = meta ? edgeCell(from, rowDelta ?? 0, colDelta ?? 0, rows.length, cols) : moveCell(from, rowDelta ?? 0, colDelta ?? 0, rows.length, cols)
            moveActive(next, event.shiftKey)
            return
          }
          if (event.key === "Enter") {
            event.preventDefault()
            moveActive(moveCell(active, event.shiftKey ? -1 : 1, 0, rows.length, cols), false)
            return
          }
          if (event.key === "Tab") {
            event.preventDefault()
            moveActive(tabCell(active, event.shiftKey, rows.length, cols), false)
            return
          }
          if (event.key.length === 1 && !meta && !event.altKey) {
            event.preventDefault()
            beginEdit(event.key, true)
          }
        }}
      >
        <div className="sheet-scroll">
          <table className="sheet sheet-map">
            <colgroup>
              <col className="sheet-col-key" />
              <col />
              <col />
            </colgroup>
            <thead>
              <tr>
                {mapColumns.map((item, col) => (
                  <th
                    key={item.id}
                    data-row={0}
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
              {rows.map((item, row) => (
                <tr key={item.note}>
                  {mapColumns.map((column, col) => {
                    const here = active.row === row && active.col === col
                    const inside = rectContains(rect, row, col)
                    const edges = [inside && row === rect.r0 ? "inset 0 2px 0 var(--accent)" : "", inside && row === rect.r1 ? "inset 0 -2px 0 var(--accent)" : "", inside && col === rect.c0 ? "inset 2px 0 0 var(--accent)" : "", inside && col === rect.c1 ? "inset -2px 0 0 var(--accent)" : ""].filter(Boolean).join(", ")
                    const text = mapCellText(item, col)
                    return (
                      <td
                        key={column.id}
                        data-row={row}
                        data-col={col}
                        data-active={here ? "true" : "false"}
                        className={`${inside && !here ? "is-selected" : ""} ${here ? "is-active" : ""}`}
                        style={edges ? { boxShadow: edges } : undefined}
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
                            ref={editorRef}
                            className="sheet-editor"
                            aria-label={column.header}
                            spellCheck={false}
                            autoComplete="off"
                            value={draft}
                            onPointerDown={(event) => event.stopPropagation()}
                            onChange={(event) => {
                              draftRef.current = event.target.value
                              setDraft(event.target.value)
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
                          <span className="sheet-text">{text}</span>
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {removing && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-6">
          <div className="w-full max-w-md rounded-md border border-[var(--line)] bg-[var(--panel)] p-4">
            <h2 className="text-base font-semibold">{color} を削除しますか？</h2>
            <div className="mt-4 flex gap-2">
              <button type="button" className="ghost-button flex-1" onClick={() => setRemoving(false)}>
                いいえ
              </button>
              <button
                type="button"
                className="accent-button flex-1"
                onClick={() => {
                  setRemoving(false)
                  send({ type: "prefixColor", op: "delete", name: color })
                  setColor("")
                }}
              >
                はい
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function shownRows(colors: { name: string; rows: PrefixRow[] }[], name: string): PrefixRow[] {
  const color = colors.find((item) => item.name === name) ?? colors.find((item) => item.name === "")
  return color ? [...color.rows].reverse() : []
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
    leave(moveCell(pos, event.shiftKey ? -1 : 1, 0, rowCount, cols))
    return
  }
  if (event.key === "Tab") {
    event.preventDefault()
    leave(tabCell(pos, event.shiftKey, rowCount, cols))
    return
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "enter") {
    event.preventDefault()
    commit()
  }
}
