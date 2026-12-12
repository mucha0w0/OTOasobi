import { useEffect, useRef, useState } from "react"
import type { PageCommand } from "./protocol"

const omitLabels = [
  ["ocp", ".otcpjファイルの削除"],
  ["read", "$readの削除"],
  ["uspec", "UTAU 原音設定キャッシュファイル(*.uspec)の削除"],
  ["setParam", "setParamキャッシュファイル(oto.setParam-Scache)の削除"],
  ["lbp", "vLabelerキャッシュフォルダ(*.lbp.caches/)の削除"],
  ["mac", "macOSのシステムファイル(__MACOSX/や.DS_Store)の削除"],
] as const

const pitchLabels = [
  ["frq", "UTAU標準周波数表 *.frq"],
  ["pmk", "tipsエンジン周波数表 *.pmk"],
  ["frc", "model4エンジン周波数表 *.frc"],
  ["vs4u", "VS4Uエンジン周波数表 *.vs4ufrq"],
  ["w4u", "w4uエンジン周波数表 *.dio,*.stac,*.platinum"],
  ["llsm", "moresampler解析ファイル *.llsm"],
  ["mrq", "moresampler解析ファイル *.mrq"],
] as const

type OmitKey = (typeof omitLabels)[number][0]
type PitchKey = (typeof pitchLabels)[number][0]

export function PackPanel({ folder, busy, send }: { folder: string; busy: boolean; send: (command: PageCommand) => void }) {
  const name = folder.split(/[\\/]/).filter(Boolean).pop() ?? folder
  const [omit, setOmit] = useState<Record<OmitKey, boolean>>({ ocp: true, read: true, uspec: true, setParam: true, lbp: true, mac: true })
  const [pitch, setPitch] = useState<Record<PitchKey, boolean>>({ frq: false, pmk: true, frc: true, vs4u: true, w4u: true, llsm: true, mrq: true })
  const [formats, setFormats] = useState({ zip: true, uar: false })
  const [original, setOriginal] = useState(true)
  const [installOn, setInstallOn] = useState(false)
  const [installFolder, setInstallFolder] = useState(name)
  const [installDescription, setInstallDescription] = useState("")
  const folderName = useRef(name)
  useEffect(() => {
    if (folderName.current === name) return
    const previous = folderName.current
    folderName.current = name
    setInstallFolder((current) => (current === previous ? name : current))
  }, [name])
  return (
    <div className="flex h-full min-h-0 flex-col text-sm">
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-3">
        <section className="grid gap-2">
          <h2 className="section-title">音源フォルダ</h2>
          <p className="truncate" title={folder}>
            {name}
          </p>
          {busy && <p className="text-[var(--muted)]">出力しています。</p>}
        </section>
        <section className="grid gap-2">
          <h2 className="section-title">出力形式</h2>
          <label className="mt-2 flex gap-2">
            <input type="checkbox" checked={formats.zip} onChange={(event) => setFormats((current) => ({ ...current, zip: event.target.checked }))} />
            .zip
          </label>
          <label className="mt-2 flex gap-2">
            <input type="checkbox" checked={formats.uar} onChange={(event) => setFormats((current) => ({ ...current, uar: event.target.checked }))} />
            .uar
          </label>
        </section>
        <section className="grid gap-2">
          <h2 className="section-title">不要ファイルの削除</h2>
          {omitLabels.map(([key, label]) => (
            <label key={key} className="mt-2 flex gap-2">
              <input type="checkbox" checked={omit[key]} onChange={(event) => setOmit((current) => ({ ...current, [key]: event.target.checked }))} />
              {label}
            </label>
          ))}
        </section>
        <section className="grid gap-2">
          <h2 className="section-title">周波数表ファイルの削除</h2>
          {pitchLabels.map(([key, label]) => (
            <label key={key} className="mt-2 flex gap-2">
              <input type="checkbox" checked={pitch[key]} onChange={(event) => setPitch((current) => ({ ...current, [key]: event.target.checked }))} />
              {label}
            </label>
          ))}
        </section>
        <section className="grid gap-2">
          <h2 className="section-title">原音ファイルの削除</h2>
          <label className="mt-2 flex gap-2">
            <input type="checkbox" checked={original} onChange={(event) => setOriginal(event.target.checked)} />
            エフェクト適用前の原音ファイルを削除
          </label>
        </section>
        <section className="grid gap-2">
          <h2 className="section-title">install.txtの作成</h2>
          <label className="mt-2 flex gap-2">
            <input type="checkbox" checked={installOn} onChange={(event) => setInstallOn(event.target.checked)} />
            install.txtを作成する
          </label>
          <label className="mt-2 grid gap-1">
            インストール先フォルダの名前
            <input className="field" value={installFolder} disabled={!installOn} onChange={(event) => setInstallFolder(event.target.value)} />
          </label>
          <label className="mt-2 grid gap-1">
            インストール時の説明文
            <input className="field" value={installDescription} disabled={!installOn} onChange={(event) => setInstallDescription(event.target.value)} />
          </label>
        </section>
      </div>
      <div className="border-t border-[var(--line)] p-3">
        <button type="button" className="accent-button w-full" disabled={busy || folder.length === 0 || (!formats.zip && !formats.uar)} onClick={() => send({ type: "pack", op: "zip", zip: formats.zip, uar: formats.uar, ...omit, ...pitch, original, install: installOn, installFolder, installDescription })}>
          zipを出力
        </button>
      </div>
    </div>
  )
}
