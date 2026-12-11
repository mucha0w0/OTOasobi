export function MissingFile({ name, onCreate }: { name: string; onCreate: () => void }) {
  return (
    <div className="flex h-full min-h-0 flex-col items-center justify-center gap-3">
      <p className="text-sm text-[var(--muted)]">{name}が存在しません</p>
      <button type="button" className="accent-button" onClick={onCreate}>
        {name}を生成
      </button>
    </div>
  )
}
