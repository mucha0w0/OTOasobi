import type { PageCommand } from "./protocol"

export function PackPanel({ folder, busy, send }: { folder: string; busy: boolean; send: (command: PageCommand) => void }) {
  const name = folder.split(/[\\/]/).filter(Boolean).pop() ?? folder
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
      </div>
      <div className="border-t border-[var(--line)] p-3">
        <button type="button" className="accent-button w-full" disabled={busy || folder.length === 0} onClick={() => send({ type: "pack", op: "zip" })}>
          zipを出力
        </button>
      </div>
    </div>
  )
}
