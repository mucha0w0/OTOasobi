import { useState } from "react"
import type { PageCommand } from "./protocol"

const omitLabels = [
  ["ocp", ".ocpファイルの削除"],
  ["read", "$readの削除"],
  ["uspec", "UTAU 原音設定キャッシュファイル(*.uspec)の削除"],
  ["setParam", "setParamキャッシュファイル(oto.setParam-Scache)の削除"],
  ["lbp", "vLabelerキャッシュフォルダ(*.lbp.caches/)の削除"],
  ["mac", "macOSのシステムファイル(__MACOSX/や.DS_Store)の削除"],
] as const

type OmitKey = (typeof omitLabels)[number][0]

export function PackPanel({ folder, busy, send }: { folder: string; busy: boolean; send: (command: PageCommand) => void }) {
  const name = folder.split(/[\\/]/).filter(Boolean).pop() ?? folder
  const [omit, setOmit] = useState<Record<OmitKey, boolean>>({ ocp: true, read: true, uspec: true, setParam: true, lbp: true, mac: true })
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
          <h2 className="section-title">不要ファイルの削除</h2>
          {omitLabels.map(([key, label]) => (
            <label key={key} className="mt-2 flex gap-2">
              <input type="checkbox" checked={omit[key]} onChange={(event) => setOmit((current) => ({ ...current, [key]: event.target.checked }))} />
              {label}
            </label>
          ))}
        </section>
      </div>
      <div className="border-t border-[var(--line)] p-3">
        <button type="button" className="accent-button w-full" disabled={busy || folder.length === 0} onClick={() => send({ type: "pack", op: "zip", ocp: omit.ocp, read: omit.read, uspec: omit.uspec, setParam: omit.setParam, lbp: omit.lbp, mac: omit.mac })}>
          zipを出力
        </button>
      </div>
    </div>
  )
}
