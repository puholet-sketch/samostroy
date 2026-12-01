import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { logDocs } from '../../lib/docsIssueLog'
import DocRegistryPanel from './DocRegistryPanel'
import { btnSoftPrimaryCls } from './docUi'

const TILES: {
  to: string
  title: string
  desc: string
}[] = [
  {
    to: '/documents/design',
    title: 'Договор дизайна',
    desc: 'Клиент → объект → тариф → выпуск и скачивание',
  },
  {
    to: '/documents/repair',
    title: 'Договор ремонта',
    desc: 'Калькулятор сметы в мастере → согласование → договор + ТЗ',
  },
  {
    to: '/documents/acts',
    title: 'Акты',
    desc: 'Смета в мастере · строки из согласованного договора',
  },
  {
    to: '/documents/smeta',
    title: 'Выпустить смету (без договора)',
    desc: 'Без ФИО · адрес вручную · свой № С-N · перенос в договор ремонта',
  },
]

/** AppShell header h-14 + main py-4 top/bottom — same as ClientsListPage. */
const VIEWPORT_FILL =
  'flex h-[calc(100dvh-3.5rem-2rem)] max-h-[calc(100dvh-3.5rem-2rem)] flex-col overflow-hidden'

export default function DocumentsHub() {
  useEffect(() => {
    document.title = 'Договоры — СамоСтрой'
    logDocs('hub.start', {
      wizard: 'hub',
      tiles: TILES.map((t) => t.to),
    })
  }, [])

  return (
    <div className={`${VIEWPORT_FILL} gap-4`}>
      <div className="grid shrink-0 grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {TILES.map((t) => (
          <Link
            key={t.to}
            to={t.to}
            className="rounded-lg border border-gray-200 bg-white p-3 shadow-sm transition hover:border-blue-300 hover:shadow"
          >
            <h2 className="text-sm font-semibold leading-snug text-gray-900">{t.title}</h2>
            <p className="mt-1 text-xs leading-snug text-gray-500">{t.desc}</p>
            <span className={`${btnSoftPrimaryCls} mt-2`}>
              Начать →
            </span>
          </Link>
        ))}
      </div>

      <DocRegistryPanel />
    </div>
  )
}
