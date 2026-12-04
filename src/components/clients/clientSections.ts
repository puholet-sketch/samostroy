export type ClientSection = 'main' | 'passport' | 'legal' | 'objects' | 'team' | 'docs'

export const CLIENT_SECTIONS: { id: ClientSection; label: string }[] = [
  { id: 'main', label: 'Контакты' },
  { id: 'passport', label: 'Паспорт' },
  { id: 'legal', label: 'Юрлицо' },
  { id: 'objects', label: 'Объекты' },
  { id: 'team', label: 'Команда' },
  { id: 'docs', label: 'Документы' },
]
