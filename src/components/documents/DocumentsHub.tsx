import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import DocRegistryPanel from './DocRegistryPanel'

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

export default function DocumentsHub() {
  useEffect(() => {
    document.title = 'Договоры — СамоСтрой'
  }, [])

  return (
    <div className="space-y-4">
      <DocRegistryPanel title="Реестр договоров" />

      <div className="grid gap-3 sm:grid-cols-2">
        {TILES.map((t) => (
          <Link
            key={t.to}
            to={t.to}
            className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm transition hover:border-blue-300 hover:shadow"
          >
            <h2 className="text-base font-semibold text-gray-900">{t.title}</h2>
            <p className="mt-1 text-sm text-gray-500">{t.desc}</p>
            <span className="mt-3 inline-block text-sm font-medium text-blue-700">
              Начать →
            </span>
          </Link>
        ))}
      </div>
    </div>
  )
}
