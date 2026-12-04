import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { BUILD_STAMP } from '../../lib/buildStamp'
import { RELEASES } from '../../lib/changelog'
import { getReleaseNarrative } from '../../lib/releaseNarratives'
import { uiBodyCls, uiCardTitleCls, uiMutedCls, uiPanelCls } from '../documents/docUi'

function formatAt(iso: string) {
  try {
    const d = new Date(iso)
    return d.toLocaleString('ru-RU', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return iso
  }
}

export default function UpdatesPage() {
  useEffect(() => {
    document.title = 'Обновления — СамоСтрой'
  }, [])

  return (
    <div className="mx-auto max-w-3xl space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <p className={uiMutedCls}>
          История релизов: кратко в списке, подробно — на странице релиза (возможности + ссылки на
          системную документацию).
        </p>
        <p className="text-[11px] tabular-nums text-gray-400">{BUILD_STAMP}</p>
      </div>

      {RELEASES.length === 0 ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-4 text-center text-xs text-amber-800">
          Список обновлений не загрузился. Обновите страницу (Ctrl+F5) или сообщите в поддержку.
        </p>
      ) : (
        <ol className="space-y-3">
          {RELEASES.map((r) => {
            const hasNarrative = Boolean(getReleaseNarrative(r.id))
            return (
              <li key={r.id} className={uiPanelCls}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className={uiCardTitleCls}>
                    <Link
                      to={`/updates/${r.id}`}
                      className="hover:text-blue-800 hover:underline"
                    >
                      {r.title}
                    </Link>
                  </h2>
                  <time className="text-[11px] tabular-nums text-gray-400" dateTime={r.at}>
                    {formatAt(r.at)}
                  </time>
                </div>
                <ul className="mt-2 space-y-1">
                  {r.items.map((it, i) => (
                    <li key={i} className={uiBodyCls}>
                      <span className="font-medium text-blue-700">{it.section}</span>
                      <span className="text-gray-400"> — </span>
                      {it.text}
                    </li>
                  ))}
                </ul>
                <p className="mt-2">
                  <Link
                    to={`/updates/${r.id}`}
                    className="text-xs font-medium text-blue-700 hover:underline"
                  >
                    Подробнее{hasNarrative ? '' : ' и документация'} →
                  </Link>
                </p>
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}
