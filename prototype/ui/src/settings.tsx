import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react"
import { IconButton, IconDown, IconLoad, IconPen, IconSave, IconTrash, IconUp } from "./IconButton"
import { paneTitles } from "./layout"
import { explorerFileKinds, type DeviceInfo, type ExplorerFileKind, type StartupPanels, type WavConvert } from "./protocol"
import { specPaletteGradient, specPaletteLabel, specPalettes } from "./specTone"
import { chromeKeys, chromeLabels, chromeShown, themeMenuValue, type ChromeKey, type ThemeChoice, type ThemeColors } from "./theme"

export type SettingsTab = {
  id: string
  title: string
  content: ReactNode
}

type LookModel = {
  theme: ThemeChoice
  tone: "light" | "dark"
  accent: string
  accentCustom: boolean
  colors: ThemeColors
  scale: number
  lockPanels: boolean
  startupPanels: StartupPanels
  startupTemplate: string
  templates: { name: string }[]
  savedThemes: { path: string; label: string }[]
  themePick: string
  onTheme: (theme: ThemeChoice) => void
  onAccent: (hex: string) => void
  onChrome: (key: ChromeKey, hex: string) => void
  onResetChrome: (key: ChromeKey) => void
  onResetColors: () => void
  onSaveTheme: () => void
  onLoadTheme: () => void
  onApplyTheme: (path: string) => void
  onScale: (scale: number) => void
  onLockPanels: (locked: boolean) => void
  onStartup: (mode: StartupPanels, template: string) => void
  onSystemAccent: () => void
}

const startupChoices: { id: StartupPanels; label: string }[] = [
  { id: "none", label: "何も開かない" },
  { id: "restore", label: "閉じたときのパネルを復元する" },
  { id: "template", label: "配置テンプレートを開く" },
]

type IoModel = {
  inputs: DeviceInfo[]
  outputs: DeviceInfo[]
  inputId: string
  outputId: string
  wav: WavConvert
  onInput: (id: string) => void
  onOutput: (id: string) => void
  onWav: (next: WavConvert) => void
}

const wavChoices: { key: keyof WavConvert; label: string }[] = [
  { key: "mono", label: "ステレオ音源をモノラルに変換する" },
  { key: "rate", label: "サンプリング周波数を44,100にする" },
  { key: "bits", label: "bit深度を16bitにする" },
  { key: "dc", label: "DCオフセットを除去する" },
]

export type TemplateGroup = {
  id: "layout" | "oto" | "cvvc" | "effects" | "recLists" | "guides"
  title: string
  items: { name: string; builtIn?: boolean; label?: string; hint?: string }[]
  rename?: boolean
}

type TemplateModel = {
  groups: TemplateGroup[]
  onRename: (group: TemplateGroup["id"], name: string, to: string) => void
  onDelete: (group: TemplateGroup["id"], name: string) => void
  onMove: (group: TemplateGroup["id"], name: string, to: "up" | "down") => void
  onSave: (group: TemplateGroup["id"], picked?: { names: string[]; fileName: string }) => void
  onLoad: (group: TemplateGroup["id"]) => void
}

const themes = [
  { id: "light", label: "ライト" },
  { id: "dark", label: "ダーク" },
  { id: "system", label: "端末に合わせる" },
] as const

const conceptAccent = "#f42131"

type PaneModel = {
  showWav: boolean
  onShowWav: (on: boolean) => void
  explorerFiles: ExplorerFileKind[]
  onExplorerFiles: (next: ExplorerFileKind[]) => void
  specPalette: string
  onSpecPalette: (id: string) => void
}

export function settingsTabs(look: LookModel, io: IoModel, templates: TemplateModel, panes: PaneModel): SettingsTab[] {
  return [
    { id: "look", title: "見た目", content: <LookSettings {...look} /> },
    { id: "io", title: "入出力", content: <IoSettings {...io} /> },
    { id: "templates", title: "テンプレート", content: <TemplateSettings {...templates} /> },
    { id: "panes", title: "各パネルの詳細設定", content: <PaneSettings {...panes} /> },
  ]
}

export function SettingsDialog({ tabs, onClose }: { tabs: SettingsTab[]; onClose: () => void }) {
  const [picked, setPicked] = useState(tabs[0]?.id ?? "")
  const current = tabs.find((tab) => tab.id === picked) ?? tabs[0]
  const panelId = current ? `settings-${current.id}` : "settings-empty"

  function move(event: KeyboardEvent<HTMLDivElement>) {
    const index = tabs.findIndex((tab) => tab.id === current?.id)
    if (index < 0) return
    const step = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : event.key === "ArrowUp" || event.key === "ArrowLeft" ? -1 : 0
    if (step === 0) return
    event.preventDefault()
    const next = tabs[(index + step + tabs.length) % tabs.length]
    setPicked(next.id)
    document.getElementById(`settings-tab-${next.id}`)?.focus()
  }

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/40 p-6">
      <div role="dialog" aria-modal="true" aria-label="環境設定" className="flex h-[min(32rem,100%)] w-full max-w-3xl flex-col rounded-md border border-[var(--line)] bg-[var(--panel)] text-[var(--text)]">
        <div className="flex min-h-0 flex-1">
          <div role="tablist" aria-orientation="vertical" className="flex w-48 shrink-0 flex-col gap-1 border-r border-[var(--line)] p-3" onKeyDown={move}>
            {tabs.map((tab) => {
              const selected = tab.id === current?.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  id={`settings-tab-${tab.id}`}
                  aria-selected={selected}
                  aria-controls={selected ? panelId : undefined}
                  tabIndex={selected ? 0 : -1}
                  className={`min-h-7 rounded px-3 py-1 text-left text-sm ${selected ? "is-picked" : "text-[var(--text)] hover:bg-[var(--hover)] active:bg-[var(--pressed)]"}`}
                  onClick={() => setPicked(tab.id)}
                >
                  {tab.title}
                </button>
              )
            })}
          </div>
          <div role="tabpanel" id={panelId} aria-labelledby={current ? `settings-tab-${current.id}` : undefined} className="min-h-0 flex-1 overflow-auto p-5">
            {current?.content}
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t border-[var(--line)] px-3 pt-2.5 pb-3">
          <button type="button" className="ghost-button" onClick={onClose}>
            キャンセル
          </button>
          <button type="button" className="accent-button" onClick={onClose}>
            適用して閉じる
          </button>
        </div>
      </div>
    </div>
  )
}

export function Setting({ label, children, actions }: { label: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="grid gap-2">
      <div className="section-title flex items-center gap-2">
        <h3 className="min-w-0 flex-1">{label}</h3>
        {actions}
      </div>
      {children}
    </section>
  )
}

function LookSettings({ theme, tone, accent, accentCustom, colors, scale, lockPanels, startupPanels, startupTemplate, templates, savedThemes, themePick, onTheme, onAccent, onChrome, onResetChrome, onResetColors, onSaveTheme, onLoadTheme, onApplyTheme, onScale, onLockPanels, onStartup, onSystemAccent }: LookModel) {
  const [detail, setDetail] = useState(false)
  const custom = chromeKeys.some((key) => colors[tone][key] != null)
  return (
    <div className="flex flex-col gap-4 text-sm">
      <Setting
        label="テーマ"
        actions={
          custom ? (
            <button type="button" className="ghost-button" onClick={onResetColors}>
              規定に戻す
            </button>
          ) : undefined
        }
      >
        <div className="grid gap-2">
          <fieldset className={`grid gap-2 ${detail ? "opacity-[0.45]" : ""}`} disabled={detail}>
            <fieldset className="flex flex-wrap gap-3" aria-label="明暗">
              {themes.map((choice) => (
                <label key={choice.id} className="flex items-center gap-1">
                  <input type="radio" name="theme" checked={theme === choice.id} onChange={() => onTheme(choice.id)} />
                  {choice.label}
                </label>
              ))}
            </fieldset>
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-20 shrink-0">アクセント</span>
              <input type="color" value={accent} aria-label="アクセント" onChange={(event) => onAccent(event.target.value)} />
              <button type="button" className="ghost-button" onClick={onSystemAccent}>
                端末に合わせる
              </button>
              <button type="button" className="ghost-button" onClick={() => onAccent(conceptAccent)}>
                コンセプトカラーにする
              </button>
            </div>
          </fieldset>
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={detail} onChange={(event) => setDetail(event.target.checked)} />
            詳細設定
          </label>
          {detail && (
            <div className="grid gap-2">
              <div className="flex gap-1">
                <IconButton label="テーマを保存" onClick={onSaveTheme}>
                  <IconSave />
                </IconButton>
                <IconButton label="テーマを読み込む" onClick={onLoadTheme}>
                  <IconLoad />
                </IconButton>
              </div>
              <select
                className="field w-full"
                aria-label="保存したテーマ"
                value={themeMenuValue(
                  theme,
                  tone,
                  themePick,
                  savedThemes.map((item) => item.path),
                )}
                onChange={(event) => {
                  const path = event.target.value
                  if (path) onApplyTheme(path)
                }}
              >
                {savedThemes.map((item) => (
                  <option key={item.path} value={item.path} title={item.path === "light" || item.path === "dark" ? undefined : item.path}>
                    {item.label}
                  </option>
                ))}
              </select>
              <div className="flex flex-wrap items-center gap-2">
                <span className="w-20 shrink-0">アクセント</span>
                <input type="color" aria-label="アクセント" value={accent} onChange={(event) => onAccent(event.target.value)} />
                {accentCustom && (
                  <button type="button" className="ghost-button" onClick={onSystemAccent}>
                    戻す
                  </button>
                )}
              </div>
            </div>
          )}
          {detail &&
            chromeKeys.map((key) => (
              <div key={key} className="flex flex-wrap items-center gap-2">
                <span className="w-20 shrink-0">{chromeLabels[key]}</span>
                <input type="color" aria-label={chromeLabels[key]} value={chromeShown(tone, colors, key)} onChange={(event) => onChrome(key, event.target.value)} />
                {colors[tone][key] != null && (
                  <button type="button" className="ghost-button" onClick={() => onResetChrome(key)}>
                    戻す
                  </button>
                )}
              </div>
            ))}
        </div>
      </Setting>
      <Setting label="倍率">
        <label className="grid gap-1">
          <span className="num text-right text-[var(--muted)]">{Math.round(scale * 100)}%</span>
          <input type="range" min={50} max={200} step={10} aria-label="倍率" value={Math.round(scale * 100)} onChange={(event) => onScale(Number(event.target.value) / 100)} />
        </label>
      </Setting>
      <section className="grid gap-2">
        <label className="section-title flex items-center gap-2">
          <input type="checkbox" checked={lockPanels} onChange={(event) => onLockPanels(event.target.checked)} />
          パネルを固定
        </label>
      </section>
      <Setting label="起動時の表示パネル">
        <fieldset className="grid gap-2">
          {startupChoices.map((choice) => (
            <div key={choice.id} className="grid gap-2">
              <label className="flex items-center gap-1">
                <input type="radio" name="startupPanels" checked={startupPanels === choice.id} onChange={() => onStartup(choice.id, startupTemplate)} />
                {choice.label}
              </label>
              {choice.id === "template" && startupPanels === "template" && (
                <select className="field ml-5" aria-label="配置テンプレート" value={startupTemplate} onChange={(event) => onStartup("template", event.target.value)}>
                  {startupTemplate.length > 0 && !templates.some((item) => item.name === startupTemplate) && <option value={startupTemplate}>{startupTemplate}</option>}
                  {templates.map((item) => (
                    <option key={item.name} value={item.name}>
                      {item.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          ))}
        </fieldset>
      </Setting>
    </div>
  )
}

function IoSettings({ inputs, outputs, inputId, outputId, wav, onInput, onOutput, onWav }: IoModel) {
  return (
    <div className="flex flex-col gap-4 text-sm">
      <Setting label="入力">
        <DeviceSelect label="入力" devices={inputs} value={inputId} onChange={onInput} />
      </Setting>
      <Setting label="出力">
        <DeviceSelect label="出力" devices={outputs} value={outputId} onChange={onOutput} />
      </Setting>
      <Setting label="音声ファイルの変換">
        <fieldset className="grid gap-2">
          {wavChoices.map((choice) => (
            <label key={choice.key} className="flex items-center gap-1">
              <input type="checkbox" checked={wav[choice.key]} onChange={(event) => onWav({ ...wav, [choice.key]: event.target.checked })} />
              {choice.label}
            </label>
          ))}
        </fieldset>
      </Setting>
    </div>
  )
}

function TemplateSettings({ groups, onRename, onDelete, onMove, onSave, onLoad }: TemplateModel) {
  const [editing, setEditing] = useState<{ group: TemplateGroup["id"]; name: string } | null>(null)
  const [draft, setDraft] = useState("")
  const [pendingDelete, setPendingDelete] = useState<{ group: TemplateGroup["id"]; title: string; name: string; label: string } | null>(null)
  const [saving, setSaving] = useState<{ group: TemplateGroup["id"]; names: string[]; fileName: string } | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const closed = useRef(false)

  useEffect(() => {
    if (!editing) return
    const group = groups.find((item) => item.id === editing.group)
    const editable = group?.items.some((item) => item.name === editing.name)
    if (!editable) setEditing(null)
  }, [groups, editing])

  useEffect(() => {
    closed.current = false
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [editing])

  function finish(group: TemplateGroup["id"], name: string, value: string, cancel: boolean) {
    if (closed.current) return
    closed.current = true
    setEditing(null)
    const next = value.trim()
    if (!cancel && next.length > 0 && next !== name) onRename(group, name, next)
  }

  return (
    <div className="flex flex-col gap-4 text-sm">
      {groups.map((group) => (
        <Setting
          key={group.id}
          label={group.title}
          actions={
            <div className="flex shrink-0 gap-1">
              {templateFileGroup(group.id) && (
                <IconButton label={`${group.title}を保存`} onClick={() => setSaving({ group: group.id, names: group.items.map((item) => item.name), fileName: templateFileName(group.id) })}>
                  <IconSave />
                </IconButton>
              )}
              <IconButton label={`${group.title}を読み込む`} onClick={() => onLoad(group.id)}>
                <IconLoad />
              </IconButton>
            </div>
          }
        >
          <ul className="grid gap-1">
            {group.items.map((item, index) =>
              editing?.group === group.id && editing.name === item.name ? (
                <li key={item.name}>
                  <input
                    ref={inputRef}
                    className="field w-full"
                    aria-label={`${group.title}の名前`}
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    onBlur={() => finish(group.id, item.name, draft, false)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault()
                        finish(group.id, item.name, draft, false)
                      } else if (event.key === "Escape") {
                        event.preventDefault()
                        finish(group.id, item.name, draft, true)
                      }
                    }}
                  />
                </li>
              ) : (
                <li key={item.name} className={`grid items-center gap-1 ${group.rename === false ? "grid-cols-[minmax(0,1fr)_auto_auto_auto]" : "grid-cols-[minmax(0,1fr)_auto_auto_auto_auto]"}`}>
                  <span className="min-w-0 truncate" title={item.hint ?? item.label ?? item.name}>
                    {item.label ?? item.name}
                  </span>
                  <IconButton label="上へ" disabled={index === 0} onClick={() => onMove(group.id, item.name, "up")}>
                    <IconUp />
                  </IconButton>
                  <IconButton label="下へ" disabled={index === group.items.length - 1} onClick={() => onMove(group.id, item.name, "down")}>
                    <IconDown />
                  </IconButton>
                  {group.rename !== false && (
                    <IconButton
                      label="名前を変える"
                      onClick={() => {
                        setDraft(item.name)
                        setEditing({ group: group.id, name: item.name })
                      }}
                    >
                      <IconPen />
                    </IconButton>
                  )}
                  <IconButton label="削除" onClick={() => setPendingDelete({ group: group.id, title: group.title, name: item.name, label: item.label ?? item.name })}>
                    <IconTrash />
                  </IconButton>
                </li>
              ),
            )}
          </ul>
        </Setting>
      ))}
      {saving && <TemplateSaveDialog groups={groups} saving={saving} setSaving={setSaving} onSave={onSave} />}
      {pendingDelete && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-6">
          <div role="dialog" aria-modal="true" aria-label={deleteHeading(pendingDelete)} className="w-full max-w-md rounded-md border border-[var(--line)] bg-[var(--panel)] p-4">
            <h2 className="text-base font-semibold">{deleteHeading(pendingDelete)}</h2>
            <p className="mt-2 text-sm">
              {pendingDelete.label}を{pendingDelete.group === "recLists" || pendingDelete.group === "guides" ? "一覧から" : ""}削除しますか？
            </p>
            <div className="mt-4 flex gap-2">
              <button type="button" className="ghost-button flex-1" onClick={() => setPendingDelete(null)}>
                キャンセル
              </button>
              <button
                type="button"
                className="accent-button flex-1"
                onClick={() => {
                  onDelete(pendingDelete.group, pendingDelete.name)
                  setPendingDelete(null)
                }}
              >
                削除する
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function templateFileGroup(group: TemplateGroup["id"]) {
  return group === "layout" || group === "oto" || group === "cvvc" || group === "effects"
}

function templateFileName(group: TemplateGroup["id"]) {
  if (group === "layout") return "配置"
  if (group === "oto") return "単独音"
  if (group === "cvvc") return "CVVC"
  if (group === "effects") return "エフェクター"
  return ""
}

function TemplateSaveDialog({ groups, saving, setSaving, onSave }: { groups: TemplateGroup[]; saving: { group: TemplateGroup["id"]; names: string[]; fileName: string }; setSaving: (next: { group: TemplateGroup["id"]; names: string[]; fileName: string } | null) => void; onSave: TemplateModel["onSave"] }) {
  const group = groups.find((item) => item.id === saving.group)
  if (!group) return null
  const names = group.items.filter((item) => saving.names.includes(item.name)).map((item) => item.name)
  const fileName = saving.fileName.trim()

  function close() {
    setSaving(null)
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-6">
      <form
        role="dialog"
        aria-modal="true"
        aria-label={`${group.title}を保存`}
        className="w-full max-w-md rounded-md border border-[var(--line)] bg-[var(--panel)] p-4"
        onSubmit={(event) => {
          event.preventDefault()
          if (names.length === 0 || fileName.length === 0) return
          onSave(group.id, { names, fileName })
          close()
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault()
            close()
          }
        }}
      >
        <h2 className="text-base font-semibold">{group.title}を保存</h2>
        <label className="mt-3 block text-sm" htmlFor="template-file-name">
          ファイル名
        </label>
        <input id="template-file-name" className="field mt-1 w-full" value={saving.fileName} autoFocus onChange={(event) => setSaving({ ...saving, fileName: event.target.value })} />
        <ul className="mt-3 grid max-h-64 gap-1 overflow-auto">
          {group.items.map((item) => (
            <li key={item.name}>
              <label className="flex items-center gap-1" title={item.hint ?? item.label ?? item.name}>
                <input
                  type="checkbox"
                  checked={saving.names.includes(item.name)}
                  onChange={() => {
                    const next = saving.names.includes(item.name) ? saving.names.filter((name) => name !== item.name) : [...saving.names, item.name]
                    setSaving({ ...saving, names: next })
                  }}
                />
                <span className="min-w-0 truncate">{item.label ?? item.name}</span>
              </label>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex gap-2">
          <button type="button" className="ghost-button flex-1" onClick={close}>
            キャンセル
          </button>
          <button type="submit" className="accent-button flex-1" disabled={names.length === 0 || fileName.length === 0}>
            保存
          </button>
        </div>
      </form>
    </div>
  )
}

function deleteHeading(pending: { group: TemplateGroup["id"]; title: string }) {
  if (pending.group === "layout") return "配置テンプレートを削除"
  if (pending.group === "recLists" || pending.group === "guides") return `${pending.title}を削除`
  return `${pending.title}のプリセットを削除`
}

function PaneSettings({ showWav, onShowWav, explorerFiles, onExplorerFiles, specPalette, onSpecPalette }: PaneModel) {
  return (
    <div className="flex flex-col gap-4 text-sm">
      {Object.entries(paneTitles).map(([id, title]) => (
        <Setting key={id} label={title}>
          {id === "explorer" ? (
            <>
              <h4 className="section-title">表示するファイル</h4>
              <fieldset className="grid gap-2">
                {explorerFileKinds.map((kind) => (
                  <label key={kind} className="flex items-center gap-1">
                    <input
                      type="checkbox"
                      checked={explorerFiles.includes(kind)}
                      onChange={(event) => {
                        const on = event.target.checked
                        onExplorerFiles(explorerFileKinds.filter((item) => (item === kind ? on : explorerFiles.includes(item))))
                      }}
                    />
                    .{kind}
                  </label>
                ))}
              </fieldset>
            </>
          ) : id === "spec" ? (
            <div className="grid gap-2">
              <label className="grid gap-1">
                <span>色</span>
                <select className="field w-full" aria-label="色" value={specPalette} onChange={(event) => onSpecPalette(event.target.value)}>
                  {specPalettes.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="h-6 rounded border border-[var(--line)]" style={{ background: specPaletteGradient(specPalette) }} role="img" aria-label={specPaletteLabel(specPalette)} />
            </div>
          ) : id === "file" ? (
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={showWav} onChange={(event) => onShowWav(event.target.checked)} />
              .wavを表示
            </label>
          ) : null}
        </Setting>
      ))}
    </div>
  )
}

function DeviceSelect({ label, devices, value, onChange }: { label: string; devices: DeviceInfo[]; value: string; onChange: (id: string) => void }) {
  return (
    <select className="field w-full" aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">既定</option>
      {devices.map((device) => (
        <option key={device.id} value={device.id}>
          {device.label}
        </option>
      ))}
    </select>
  )
}
