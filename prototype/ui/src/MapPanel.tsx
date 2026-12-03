import { useEffect, useState } from "react"
import type { PageCommand, PrefixEvent } from "./protocol"

type Props = {
  map: PrefixEvent | null
  send: (command: PageCommand) => void
}

export function MapPanel({ map, send }: Props) {
  if (!map)
    return null
  const rows = [...map.rows].reverse()
  return (
    <div className="flex h-full min-h-0 flex-col text-sm">
      <div className="grid shrink-0 grid-cols-[4.5rem_1fr_1fr] gap-2 px-3 py-2 text-xs text-[var(--muted)]">
        <span>キー</span>
        <span>前</span>
        <span>後</span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-3 pb-3">
        {rows.map((row) => (
          <div key={row.note} className="grid grid-cols-[4.5rem_1fr_1fr] items-center gap-2 py-1">
            <span>{row.note}</span>
            <MapCell label={`${row.note} 前`} value={row.prefix} onCommit={(prefix) => send({ type: "prefix", note: row.note, prefix, suffix: row.suffix })} />
            <MapCell label={`${row.note} 後`} value={row.suffix} onCommit={(suffix) => send({ type: "prefix", note: row.note, prefix: row.prefix, suffix })} />
          </div>
        ))}
      </div>
    </div>
  )
}

function MapCell({ label, value, onCommit }: { label: string; value: string; onCommit: (value: string) => void }) {
  const [text, setText] = useState(value)
  const [focused, setFocused] = useState(false)
  useEffect(() => {
    if (!focused)
      setText(value)
  }, [focused, value])
  return (
    <input
      className="field min-w-0"
      aria-label={label}
      value={text}
      onFocus={() => setFocused(true)}
      onChange={(event) => setText(event.target.value)}
      onBlur={() => {
        setFocused(false)
        if (text !== value)
          onCommit(text)
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter")
          event.currentTarget.blur()
      }}
    />
  )
}
