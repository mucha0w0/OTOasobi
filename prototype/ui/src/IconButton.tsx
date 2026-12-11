import type { ReactNode } from "react"

export function IconButton({ label, accent, disabled, onClick, children }: { label: string; accent?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={`icon-button ${accent ? "accent-button" : "ghost-button"}`} aria-label={label} title={label} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  )
}

function Glyph({ children }: { children: ReactNode }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      {children}
    </svg>
  )
}

const stroke = {
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
}

export function IconPrev() {
  return (
    <Glyph>
      <path d="M10.5 3.5 L5.5 8 L10.5 12.5" {...stroke} />
    </Glyph>
  )
}

export function IconNext() {
  return (
    <Glyph>
      <path d="M5.5 3.5 L10.5 8 L5.5 12.5" {...stroke} />
    </Glyph>
  )
}

export function IconSkip() {
  return (
    <Glyph>
      <path d="M3 4 L8.5 8 L3 12" {...stroke} />
      <path d="M11.5 4 V12" {...stroke} />
    </Glyph>
  )
}

export function IconUp() {
  return (
    <Glyph>
      <path d="M3.5 10 L8 5 L12.5 10" {...stroke} />
    </Glyph>
  )
}

export function IconDown() {
  return (
    <Glyph>
      <path d="M3.5 6 L8 11 L12.5 6" {...stroke} />
    </Glyph>
  )
}

export function IconRecord() {
  return (
    <Glyph>
      <circle cx="8" cy="8" r="4" fill="currentColor" />
    </Glyph>
  )
}

export function IconStop() {
  return (
    <Glyph>
      <rect x="4" y="4" width="8" height="8" rx="1" fill="currentColor" />
    </Glyph>
  )
}

export function IconPlay() {
  return (
    <Glyph>
      <path d="M5 3.5 L12.5 8 L5 12.5 Z" fill="currentColor" />
    </Glyph>
  )
}

export function IconCursor() {
  return (
    <Glyph>
      <path d="M3.2 1.8 V12 L5.9 9.4 L8.1 13.5 L9.8 12.6 L7.6 8.5 L11.4 8.2 Z" fill="currentColor" />
    </Glyph>
  )
}

export function IconSave() {
  return (
    <Glyph>
      <path d="M3 2.5 H10.2 L13.5 5.8 V13.5 H3 Z" {...stroke} />
      <path d="M5.5 2.5 V6 H10 V2.5" {...stroke} />
      <path d="M5.5 13.5 V9.5 H10.5 V13.5" {...stroke} />
    </Glyph>
  )
}

export function IconLoad() {
  return (
    <Glyph>
      <path d="M2.5 6.2 L4.6 4 H7.4 L8.6 5.2 H13.5 V13 H2.5 Z" {...stroke} />
    </Glyph>
  )
}

export function IconPen() {
  return (
    <Glyph>
      <path d="M11.2 2.2 L13.8 4.8 L6.2 12.4 L3.2 13.2 L4 10.2 Z" {...stroke} />
    </Glyph>
  )
}

export function IconGraph() {
  return (
    <Glyph>
      <path d="M2.5 13.5 H13.5" {...stroke} />
      <path d="M4.5 13.5 V9.5" {...stroke} />
      <path d="M8 13.5 V4" {...stroke} />
      <path d="M11.5 13.5 V7" {...stroke} />
    </Glyph>
  )
}

export function IconTrash() {
  return (
    <Glyph>
      <path d="M3.5 4.5 H12.5" {...stroke} />
      <path d="M6.5 4.5 V3.2 H9.5 V4.5" {...stroke} />
      <path d="M4.8 4.5 L5.4 13 H10.6 L11.2 4.5" {...stroke} />
      <path d="M7 7 V10.5" {...stroke} />
      <path d="M9 7 V10.5" {...stroke} />
    </Glyph>
  )
}
