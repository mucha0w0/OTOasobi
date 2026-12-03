import { useEffect, useRef, useState, type ReactNode } from "react"
import { sameName } from "./filePick"

export type VoiceTree = { name: string; files: string[] }

type Props = {
  folder: string
  voice: string
  tree: VoiceTree[]
  current: string
  onVoice: (name: string) => void
  onFile: (voice: string, file: string) => void
  onAdd: () => void
}

const rowClass = "flex w-full min-w-0 items-center truncate py-1 pr-3 text-left text-sm"
const currentClass = `${rowClass} file-current`
const folderClass = `${rowClass} file-selected`
const idleClass = `${rowClass} text-[var(--text)] hover:bg-[color-mix(in_srgb,var(--text)_8%,transparent)]`

export function Explorer({ folder, voice, tree, current, onVoice, onFile, onAdd }: Props) {
  const rootName = folder.split(/[\\/]/).filter(Boolean).at(-1) || "直下"
  const [open, setOpen] = useState<Set<string>>(() => new Set([""]))
  const voiceNow = useRef(voice)
  voiceNow.current = voice
  useEffect(() => {
    setOpen(new Set(["", voiceNow.current]))
  }, [folder])
  function toggle(name: string) {
    setOpen((prev) => {
      const next = new Set(prev)
      if (next.has(name))
        next.delete(name)
      else
        next.add(name)
      return next
    })
    if (voice !== name)
      onVoice(name)
  }
  const root = tree.find((row) => row.name === "")
  const folders = tree.filter((row) => row.name !== "")
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 p-2">
        <button type="button" className="ghost-button" onClick={onAdd}>追加</button>
      </div>
      <ul className="m-0 min-h-0 flex-1 list-none overflow-auto p-0">
        <FolderRow
          name=""
          label={rootName}
          files={root?.files ?? []}
          depth={0}
          open={open.has("")}
          selected={voice === ""}
          current={current}
          voice={voice}
          onToggle={toggle}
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
              selected={voice === row.name}
              current={current}
              voice={voice}
              onToggle={toggle}
              onFile={onFile}
            />
          ))}
        </FolderRow>
      </ul>
    </div>
  )
}

type RowProps = {
  name: string
  label: string
  files: string[]
  depth: number
  open: boolean
  selected: boolean
  current: string
  voice: string
  onToggle: (name: string) => void
  onFile: (voice: string, file: string) => void
  children?: ReactNode
}

function FolderRow({ name, label, files, depth, open, selected, current, voice, onToggle, onFile, children }: RowProps) {
  const pad = 8 + depth * 16
  return (
    <li>
      <button
        type="button"
        className={selected ? folderClass : idleClass}
        style={{ paddingLeft: pad }}
        aria-expanded={open}
        title={label}
        onClick={() => onToggle(name)}
      >
        <span className={open ? "tree-mark open" : "tree-mark"} aria-hidden />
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
