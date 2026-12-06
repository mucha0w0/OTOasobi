import { useEffect, useRef, useState, type ReactNode } from "react"
import { sameName } from "./filePick"

export type VoiceTree = { name: string; files: string[] }

type Props = {
  folder: string
  voice: string
  tree: VoiceTree[]
  current: string
  onFile: (voice: string, file: string) => void
  onSelect: (voice: string) => void
}

const rowClass = "flex w-full min-w-0 items-center gap-1 truncate py-1 pr-3 text-left text-sm"
const currentClass = `${rowClass} file-current`
const idleClass = `${rowClass} text-[var(--text)] hover:bg-[color-mix(in_srgb,var(--text)_8%,transparent)]`

export function Explorer({ folder, voice, tree, current, onFile, onSelect }: Props) {
  const rootName = "root"
  const [open, setOpen] = useState<Set<string>>(() => new Set(["", voice]))
  const voiceNow = useRef(voice)
  voiceNow.current = voice
  useEffect(() => {
    setOpen(new Set(["", voiceNow.current]))
  }, [folder])
  useEffect(() => {
    setOpen((prev) => prev.has(voice) ? prev : new Set([...prev, "", voice]))
  }, [voice])
  function toggle(name: string) {
    setOpen((prev) => {
      const next = new Set(prev)
      if (next.has(name))
        next.delete(name)
      else
        next.add(name)
      return next
    })
  }
  const root = tree.find((row) => row.name === "")
  const folders = tree.filter((row) => row.name !== "")
  return (
    <ul className="m-0 h-full list-none overflow-auto py-1">
        <FolderRow
          name=""
          label={rootName}
          files={root?.files ?? []}
          depth={0}
          open={open.has("")}
          current={current}
          voice={voice}
          onToggle={toggle}
          onSelect={onSelect}
          onFile={onFile}
        >
          {folders.map((row) => (
            <FolderRow
              key={row.name}
              name={row.name}
              label={row.name}
              files={row.files}
              depth={1}
              open={open.has(row.name)}
              current={current}
              voice={voice}
              onToggle={toggle}
              onSelect={onSelect}
              onFile={onFile}
            />
          ))}
        </FolderRow>
    </ul>
  )
}

type RowProps = {
  name: string
  label: string
  files: string[]
  depth: number
  open: boolean
  current: string
  voice: string
  onToggle: (name: string) => void
  onSelect: (name: string) => void
  onFile: (voice: string, file: string) => void
  children?: ReactNode
}

function FolderRow({ name, label, files, depth, open, current, voice, onToggle, onSelect, onFile, children }: RowProps) {
  const pad = 8 + depth * 16
  const selected = voice === name
  const rowRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (selected)
      rowRef.current?.scrollIntoView({ block: "nearest" })
  }, [selected])
  return (
    <li>
      <button
        ref={rowRef}
        type="button"
        className={selected ? currentClass : idleClass}
        style={{ paddingLeft: pad }}
        aria-expanded={open}
        aria-current={selected ? "true" : undefined}
        title={label}
        onClick={(event) => {
          const mark = event.target instanceof Element && event.target.closest(".tree-mark")
          if (mark) {
            onToggle(name)
            return
          }
          if (name !== voice)
            onSelect(name)
          if (name === voice || !open)
            onToggle(name)
        }}
      >
        <span className={open ? "tree-mark open" : "tree-mark"} aria-hidden />
        <FolderIcon />
        <span className="min-w-0 truncate">{label}</span>
      </button>
      {open && (
        <ul className="m-0 list-none p-0">
          {children}
          {files.map((file) => {
            const marked = voice === name && sameName(file, current)
            return (
              <li key={file}>
                <button
                  type="button"
                  className={marked ? currentClass : idleClass}
                  style={{ paddingLeft: pad + 16 }}
                  title={file}
                  aria-current={marked ? "true" : undefined}
                  onClick={() => onFile(name, file)}
                >
                  <span className="tree-gap" aria-hidden />
                  <NoteIcon />
                  <span className="min-w-0 truncate">{file}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </li>
  )
}

function FolderIcon() {
  return (
    <svg className="shrink-0 text-[var(--muted)]" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M2.25 5.25 H6.2 L7.4 6.75 H13.75 V12.25 H2.25 Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  )
}

function NoteIcon() {
  return (
    <svg className="shrink-0 text-[var(--muted)]" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <ellipse cx="5.7" cy="11.7" rx="2" ry="1.45" transform="rotate(-28 5.7 11.7)" fill="currentColor" />
      <path d="M7.4 10.8 V3.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M7.4 3.5 C9.8 4.4 11.5 4.7 11.5 6.8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}
