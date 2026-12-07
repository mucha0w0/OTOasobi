import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react"
import { contains, paneTitles, viewFolders, type LayoutNode } from "./layout"
import type { LayoutTemplateItem } from "./protocol"

type Props = {
  layout: LayoutNode | null
  canEdit: boolean
  canWrite: boolean
  onOpenFolder: () => void
  onLeaveFolder: () => void
  onRevealFolder: () => void
  onSaveSettings: () => void
  onLoadSettings: () => void
  onWrite: () => void
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
  onSettings: () => void
  onClose: () => void
  onToggle: (id: string) => void
  templates: LayoutTemplateItem[]
  onTemplate: (name: string) => void
  onSaveTemplate: () => void
  onCheckUpdate: () => void
  onLoadEngine: () => void
  plugins: { id: string; title: string }[]
  maximized: boolean
  onWindow: (op: "minimize" | "maximize" | "drag") => void
}

export function MenuBar({
  layout,
  canEdit,
  canWrite,
  onOpenFolder,
  onLeaveFolder,
  onRevealFolder,
  onSaveSettings,
  onLoadSettings,
  onWrite,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onSettings,
  onClose,
  onToggle,
  templates,
  onTemplate,
  onSaveTemplate,
  onCheckUpdate,
  onLoadEngine,
  plugins,
  maximized,
  onWindow,
}: Props) {
  const [open, setOpen] = useState<string | null>(null)
  const [folder, setFolder] = useState<string | null>(null)
  const barRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (!barRef.current?.contains(event.target as Node))
        setOpen(null)
    }
    window.addEventListener("pointerdown", close)
    return () => window.removeEventListener("pointerdown", close)
  }, [])

  useEffect(() => {
    if (open !== "表示")
      setFolder(null)
  }, [open])

  function beginDrag(event: ReactPointerEvent) {
    const startX = event.screenX
    const startY = event.screenY
    const move = (next: PointerEvent) => {
      if (Math.abs(next.screenX - startX) + Math.abs(next.screenY - startY) < 4)
        return
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      onWindow("drag")
    }
    const up = () => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
  }

  return (
    <nav
      ref={barRef}
      className={`menu-bar relative z-30 flex h-8 shrink-0 items-stretch border-b border-[var(--line)] bg-[var(--panel)] pl-2 text-sm select-none${open ? " menu-open" : ""}`}
      onPointerDown={(event) => {
        if (event.button !== 0 || isCaptionControl(event.target))
          return
        setOpen(null)
        beginDrag(event)
      }}
      onDoubleClick={(event) => {
        if (isCaptionControl(event.target))
          return
        onWindow("maximize")
      }}
    >
      <div className="caption-no-drag flex items-center gap-1">
      <Menu title="ファイル" open={open} setOpen={setOpen}>
        <Item onClick={onOpenFolder}>プロジェクトを開く</Item>
        {canEdit && <Item onClick={onRevealFolder}>フォルダの場所を開く</Item>}
        {canEdit && <Item onClick={onLeaveFolder}>トップ画面へ戻る</Item>}
        <Item disabled={!canEdit} onClick={onSaveSettings}>設定を保存</Item>
        <Item disabled={!canEdit} onClick={onLoadSettings}>設定を読み込む</Item>
        <Item disabled={!canWrite} onClick={onWrite}>oto.iniを生成</Item>
        <Item onClick={onCheckUpdate}>更新を確認</Item>
        <Item onClick={onLoadEngine}>エンジンを読み込む</Item>
        <Item onClick={onClose}>終了</Item>
      </Menu>
      <Menu title="編集" open={open} setOpen={setOpen}>
        {canEdit && (
          <>
            <Item disabled={!canUndo} onClick={onUndo}>元に戻す</Item>
            <Item disabled={!canRedo} onClick={onRedo}>やり直す</Item>
            <div className="my-1 border-t border-[var(--line)]" />
          </>
        )}
        <Item onClick={onSettings}>環境設定</Item>
      </Menu>
      {canEdit && <Menu title="表示" open={open} setOpen={setOpen}>
        {viewFolders.map((group) => (
          <Flyout
            key={group.title}
            title={group.title}
            open={folder === group.title}
            onOpen={() => setFolder(group.title)}
          >
            {group.ids.map((id) => (
              <Item key={id} checked={contains(layout, id)} onClick={() => onToggle(id)}>
                {paneTitles[id]}
              </Item>
            ))}
          </Flyout>
        ))}
        {plugins.length > 0 && (
          <Flyout
            title="プラグイン"
            open={folder === "プラグイン"}
            onOpen={() => setFolder("プラグイン")}
          >
            {plugins.map((item) => (
              <Item key={item.id} checked={contains(layout, `plugin.${item.id}`)} onClick={() => onToggle(`plugin.${item.id}`)}>
                {item.title}
              </Item>
            ))}
          </Flyout>
        )}
        <div onMouseEnter={() => setFolder(null)}>
          <div className="my-1 border-t border-[var(--line)]" />
          {templates.map((item) => (
            <Item key={item.name} onClick={() => onTemplate(item.name)}>{item.name}</Item>
          ))}
          <Item onClick={onSaveTemplate}>この配置をテンプレートとして保存</Item>
        </div>
      </Menu>}
      </div>
      <div className="min-w-4 flex-1" />
      <div className="caption-no-drag flex shrink-0">
        <CaptionButton label="最小化" onClick={() => { setOpen(null); onWindow("minimize") }}>
          <CaptionIcon>
            <path d="M1 7.5 H9" />
          </CaptionIcon>
        </CaptionButton>
        <CaptionButton label={maximized ? "元のサイズに戻す" : "最大化"} onClick={() => { setOpen(null); onWindow("maximize") }}>
          {maximized ? (
            <CaptionIcon>
              <path d="M3.2 1.5 H8.5 V6.8" />
              <rect x="1.5" y="3.2" width="5.3" height="5.3" />
            </CaptionIcon>
          ) : (
            <CaptionIcon>
              <rect x="1.5" y="1.5" width="7" height="7" />
            </CaptionIcon>
          )}
        </CaptionButton>
        <CaptionButton label="閉じる" close onClick={() => { setOpen(null); onClose() }}>
          <CaptionIcon>
            <path d="M2 2 L8 8 M8 2 L2 8" />
          </CaptionIcon>
        </CaptionButton>
      </div>
    </nav>
  )
}

function isCaptionControl(target: EventTarget | null) {
  return target instanceof Element && target.closest(".caption-no-drag") != null
}

function CaptionButton({
  label,
  onClick,
  close,
  children,
}: {
  label: string
  onClick: () => void
  close?: boolean
  children: ReactNode
}) {
  return (
    <button
      type="button"
      className={close ? "caption-button caption-close" : "caption-button"}
      aria-label={label}
      title={label}
      onClick={(event) => {
        if (event.detail > 1)
          return
        onClick()
      }}
    >
      {children}
    </button>
  )
}

function CaptionIcon({ children }: { children: ReactNode }) {
  return (
    <svg className="caption-icon" width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
      {children}
    </svg>
  )
}

function Menu({
  title,
  open,
  setOpen,
  children,
}: {
  title: string
  open: string | null
  setOpen: (title: string | null) => void
  children: ReactNode
}) {
  const shown = open === title
  return (
    <div className="relative">
      <button
        type="button"
        className={`rounded px-2 py-1 ${shown ? "bg-[var(--line)]" : ""}`}
        onClick={() => setOpen(shown ? null : title)}
      >
        {title}
      </button>
      {shown && (
        <div
          className="absolute left-0 top-full z-20 mt-1 min-w-64 rounded border border-[var(--line)] bg-[var(--panel)] py-1 shadow"
          onClick={() => setOpen(null)}
        >
          {children}
        </div>
      )}
    </div>
  )
}

function Flyout({
  title,
  open,
  onOpen,
  children,
}: {
  title: string
  open: boolean
  onOpen: () => void
  children: ReactNode
}) {
  const rowRef = useRef<HTMLDivElement>(null)
  const [side, setSide] = useState<"left" | "right">("right")

  useEffect(() => {
    if (!open || !rowRef.current)
      return
    const rect = rowRef.current.getBoundingClientRect()
    setSide(rect.right + 240 > window.innerWidth ? "left" : "right")
  }, [open])

  return (
    <div ref={rowRef} className="relative" onMouseEnter={onOpen}>
      <button
        type="button"
        className={`flex w-full items-center px-3 py-1 text-left text-sm hover:bg-[var(--line)] ${open ? "bg-[var(--line)]" : ""}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(event) => {
          event.stopPropagation()
          onOpen()
        }}
      >
        <span className="min-w-0 flex-1">{title}</span>
        <Chevron />
      </button>
      {open && (
        <div className={`absolute top-0 z-30 min-w-56 rounded border border-[var(--line)] bg-[var(--panel)] py-1 shadow ${side === "left" ? "right-full -mr-px" : "left-full -ml-px"}`}>
          {children}
        </div>
      )}
    </div>
  )
}

function Chevron() {
  return (
    <svg className="shrink-0" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M6 3.5 L10.5 8 L6 12.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function Item({
  children,
  onClick,
  disabled,
  checked,
}: {
  children: ReactNode
  onClick?: () => void
  disabled?: boolean
  checked?: boolean
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      className="flex w-full items-center px-3 py-1 text-left text-sm enabled:hover:bg-[var(--line)] disabled:text-[var(--muted)]"
      onClick={onClick}
    >
      {checked !== undefined && <span className="inline-block w-4 shrink-0">{checked ? "✓" : ""}</span>}
      {children}
    </button>
  )
}
