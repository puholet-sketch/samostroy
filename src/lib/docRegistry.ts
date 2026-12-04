/**
 * Реестр выданных документов + сквозной нумератор договоров
 * (дизайн / ремонт / мебелировка). Акты — по этапам 1…N на договор.
 * Сметы без договора — отдельный счётчик С-N.
 */

import { docLogShape, logDocs } from './docsIssueLog'

export type ContractDocKind = 'design' | 'repair' | 'furniture'
export type IssuedDocKind = ContractDocKind | 'act' | 'tz' | 'smeta'

export type DesignTariffId = 'standard' | 'full' | 'max'

/** Сентинелы для версий калькулятора у сметы без клиента/объекта. */
export const STANDALONE_SMETA_CLIENT = '__standalone_smeta__'
export const STANDALONE_SMETA_OBJECT_DRAFT = '__standalone_smeta_draft__'

export type IssuedDoc = {
  id: string
  kind: IssuedDocKind
  /** Сквозной № договора (design/repair/furniture) или № сметы С-N */
  contractNumber?: string
  /** Номер акта по этапам работ: 1…N */
  actStageNumber?: number
  clientId: string
  objectId: string
  title: string
  status: 'draft' | 'issued' | 'agreed'
  tariffId?: DesignTariffId
  ratePerM2?: number
  excludedClauses?: string[]
  calcVersionId?: string
  plannedStartDate?: string
  total?: number
  areaM2?: number
  city?: string
  objectAddress?: string
  /** Дата в документе (договор / акт / смета) — для rehydrate и PDF */
  docDate?: string
  /** Срок работ, раб. дней (ремонт / смета) */
  workDays?: number
  /** Оплачено по акту, ₽ */
  paid?: number
  /** Заголовок объекта для сметы */
  objectTitle?: string
  discountPct?: number
  baseTotal?: number
  /** Для актов / ТЗ — родительский договор ремонта */
  parentContractId?: string
  /** Снимок выбранных строк акта / сметы без договора */
  actLines?: {
    name: string
    unit: string
    qty: number
    price: number
    section?: string
  }[]
  stageName?: string
  /** ISO момента последнего выпуска/скачивания PDF */
  lastIssuedAt?: string
  /** Отпечаток полей на момент lastIssuedAt (dirty → перевыпуск) */
  issuedFingerprint?: string
  createdAt: string
  updatedAt: string
}

const DOCS_KEY = 'samostroy:issued_docs_v1'
const COUNTER_KEY = 'samostroy:contract_counter_v1'
const SMETA_COUNTER_KEY = 'samostroy:smeta_counter_v1'

function loadAll(): IssuedDoc[] {
  try {
    const raw = localStorage.getItem(DOCS_KEY)
    if (raw) {
      const list = JSON.parse(raw) as IssuedDoc[]
      if (Array.isArray(list)) return list
    }
  } catch {
    /* ignore */
  }
  return []
}

function saveAll(list: IssuedDoc[]) {
  localStorage.setItem(DOCS_KEY, JSON.stringify(list))
}

/** Unique id — Date.now alone collides when repair+tz+smeta upsert in one tick. */
let docIdSeq = 0
export function newIssuedDocId(): string {
  docIdSeq += 1
  return `doc-${Date.now()}-${docIdSeq}-${Math.random().toString(36).slice(2, 7)}`
}

/**
 * Natural key for logical document identity (PDF/DOCX re-download ≠ new row).
 *
 * | kind | key |
 * |---|---|
 * | act | parentContractId + actStageNumber |
 * | design / repair / furniture | clientId + objectId + contractNumber |
 * | tz | parentContractId (fallback: client+object+№) |
 * | smeta (package) | parentContractId |
 * | smeta (standalone) | contractNumber (С-N); else client+object+calcVersionId |
 *
 * Different calcVersionId with a new contract/smeta № → new row (badge «Версия …»).
 * Same key → upsert (update timestamps / fields).
 */
export function issuedDocNaturalKey(
  doc: Pick<
    IssuedDoc,
    | 'kind'
    | 'clientId'
    | 'objectId'
    | 'contractNumber'
    | 'actStageNumber'
    | 'parentContractId'
    | 'calcVersionId'
  >,
): string | null {
  const kind = doc.kind
  const cn = (doc.contractNumber || '').trim()
  if (kind === 'act') {
    const parent = (doc.parentContractId || '').trim()
    const stage = doc.actStageNumber
    if (!parent || stage == null || !Number.isFinite(stage)) return null
    return `act|${parent}|${stage}`
  }
  if (kind === 'design' || kind === 'repair' || kind === 'furniture') {
    if (!doc.clientId || !doc.objectId || !cn) return null
    return `${kind}|${doc.clientId}|${doc.objectId}|${cn}`
  }
  if (kind === 'tz') {
    const parent = (doc.parentContractId || '').trim()
    if (parent) return `tz|${parent}`
    if (!doc.clientId || !doc.objectId || !cn) return null
    return `tz|${doc.clientId}|${doc.objectId}|${cn}`
  }
  if (kind === 'smeta') {
    const parent = (doc.parentContractId || '').trim()
    if (parent) return `smeta|pkg|${parent}`
    if (cn) return `smeta|solo|${cn}`
    const ver = (doc.calcVersionId || '').trim()
    if (!doc.clientId || !doc.objectId || !ver) return null
    return `smeta|solo|${doc.clientId}|${doc.objectId}|${ver}`
  }
  return null
}

export function findIssuedDocByNaturalKey(
  partial: Parameters<typeof issuedDocNaturalKey>[0],
  list?: IssuedDoc[],
): IssuedDoc | undefined {
  const key = issuedDocNaturalKey(partial)
  if (!key) return undefined
  const rows = list ?? loadAll()
  return rows.find((d) => issuedDocNaturalKey(d) === key)
}

/**
 * One-shot cleanup: merge duplicate natural keys, keep newest by updatedAt.
 * Returns removed count (0 if nothing to do).
 */
export function dedupeIssuedDocsByNaturalKey(): {
  removed: number
  keptIds: string[]
  removedIds: string[]
} {
  const list = loadAll()
  const byKey = new Map<string, IssuedDoc[]>()
  const noKey: IssuedDoc[] = []
  for (const d of list) {
    const key = issuedDocNaturalKey(d)
    if (!key) {
      noKey.push(d)
      continue
    }
    const bucket = byKey.get(key) ?? []
    bucket.push(d)
    byKey.set(key, bucket)
  }
  const kept: IssuedDoc[] = [...noKey]
  const keptIds: string[] = []
  const removedIds: string[] = []
  for (const [, group] of byKey) {
    if (group.length === 1) {
      kept.push(group[0])
      continue
    }
    group.sort((a, b) => {
      const ta = Date.parse(a.updatedAt || a.createdAt) || 0
      const tb = Date.parse(b.updatedAt || b.createdAt) || 0
      return tb - ta
    })
    kept.push(group[0])
    keptIds.push(group[0].id)
    for (const dup of group.slice(1)) removedIds.push(dup.id)
  }
  if (removedIds.length === 0) {
    return { removed: 0, keptIds: [], removedIds: [] }
  }
  const keepSet = new Set(kept.map((d) => d.id))
  const next = list.filter((d) => keepSet.has(d.id))
  /** Preserve relative order of survivors from original list. */
  saveAll(next)
  logDocs('registry.dedupe', {
    wizard: 'registry',
    removed: removedIds.length,
    keptIds: keptIds.slice(0, 20),
    removedIds: removedIds.slice(0, 40),
    hint: 'Дубликаты по natural key: оставлен newest updatedAt, остальные удалены.',
  })
  return { removed: removedIds.length, keptIds, removedIds }
}

export function listIssuedDocs(filter?: {
  kind?: IssuedDocKind | IssuedDocKind[]
  clientId?: string
  objectId?: string
  status?: IssuedDoc['status']
  q?: string
  /** Emit registry.filter log (UI tabs only — avoid spam from internal calls). */
  log?: boolean
}): IssuedDoc[] {
  const before = loadAll()
  let list = before
  if (filter?.kind) {
    const kinds = Array.isArray(filter.kind) ? filter.kind : [filter.kind]
    list = list.filter((d) => kinds.includes(d.kind))
  }
  if (filter?.clientId) list = list.filter((d) => d.clientId === filter.clientId)
  if (filter?.objectId) list = list.filter((d) => d.objectId === filter.objectId)
  if (filter?.status) list = list.filter((d) => d.status === filter.status)
  if (filter?.q?.trim()) {
    const s = filter.q.trim().toLowerCase()
    list = list.filter((d) =>
      [d.title, d.contractNumber, d.objectAddress, d.stageName, d.id]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(s),
    )
  }
  /** Newest first by issue/doc date (fallback: created → updated). */
  const ts = (d: IssuedDoc) => {
    const raw = d.docDate || d.createdAt || d.updatedAt
    const n = Date.parse(raw)
    return Number.isFinite(n) ? n : 0
  }
  /** Same date/№: contracts before smeta/tz so package issue ≠ «только Смета». */
  const kindRank = (k: IssuedDocKind) => {
    if (k === 'design' || k === 'repair' || k === 'furniture') return 0
    if (k === 'act') return 1
    if (k === 'smeta') return 2
    return 3
  }
  const sorted = list.sort((a, b) => {
    const d = ts(b) - ts(a)
    if (d !== 0) return d
    return kindRank(a.kind) - kindRank(b.kind)
  })
  if (filter?.log) {
    const byKind: Record<string, number> = {}
    for (const d of before) byKind[d.kind] = (byKind[d.kind] || 0) + 1
    /** Pre-bz ids were `doc-${Date.now()}` only — collision survivors often look like this. */
    const legacyIdRe = /^doc-\d+$/
    const legacyIds = before.filter((d) => legacyIdRe.test(d.id))
    /**
     * Package child smeta (or collision leftover) without a living repair sibling:
     * UI type column shows «Смета» because kind===smeta — not a title mislabel.
     */
    const orphanPackageSmeta = before.filter((d) => {
      if (d.kind !== 'smeta') return false
      const looksPackage =
        Boolean(d.parentContractId) ||
        /смет[аы]\s+к\s+дог/i.test(d.title || '') ||
        Boolean(d.contractNumber && !/^С-/i.test(d.contractNumber))
      if (!looksPackage) return false
      const parentRepair = d.parentContractId
        ? before.some((x) => x.id === d.parentContractId && x.kind === 'repair')
        : false
      const siblingRepair = Boolean(
        d.contractNumber &&
          before.some(
            (x) => x.kind === 'repair' && x.contractNumber === d.contractNumber,
          ),
      )
      return !parentRepair && !siblingRepair
    })
    logDocs('registry.filter', {
      wizard: 'registry',
      filter: {
        kind: filter.kind ?? null,
        clientId: filter.clientId ?? null,
        objectId: filter.objectId ?? null,
        status: filter.status ?? null,
        q: filter.q ?? null,
      },
      totalInStorage: before.length,
      matched: sorted.length,
      byKind,
      legacyIdCount: legacyIds.length,
      orphanPackageSmetaCount: orphanPackageSmeta.length,
      orphanPackageSmeta: orphanPackageSmeta.slice(0, 12).map(docLogShape),
      typeColumnHint:
        'Колонка «Тип» = kindLabel(kind). «Смета» ⇒ kind=smeta (не title). Пакет ремонта после bz: 3 строки (repair+tz+smeta). orphanPackageSmeta — старая коллизия id без Договор ремонта.',
      sample: sorted.slice(0, 8).map(docLogShape),
    })
  }
  return sorted
}

export function getIssuedDoc(id: string): IssuedDoc | undefined {
  return loadAll().find((d) => d.id === id)
}

/** Текущее значение счётчика (последний выданный №). */
export function peekContractCounter(): number {
  try {
    const n = Number(localStorage.getItem(COUNTER_KEY) || '0')
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0
  } catch {
    return 0
  }
}

/**
 * Выделить следующий сквозной номер договора (дизайн / ремонт / мебель).
 * Возвращает строку «N» (N+1 от счётчика).
 */
export function allocateContractNumber(): string {
  const next = peekContractCounter() + 1
  localStorage.setItem(COUNTER_KEY, String(next))
  return String(next)
}

/** Текущее значение счётчика смет без договора. */
export function peekSmetaCounter(): number {
  try {
    const n = Number(localStorage.getItem(SMETA_COUNTER_KEY) || '0')
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0
  } catch {
    return 0
  }
}

/** Следующий № сметы без договора: «С-1», «С-2», … (отдельный счётчик). */
export function allocateSmetaNumber(): string {
  const next = peekSmetaCounter() + 1
  localStorage.setItem(SMETA_COUNTER_KEY, String(next))
  return `С-${next}`
}

/** Смета без договора: kind=smeta и нет parentContractId. */
export function isStandaloneSmeta(doc: IssuedDoc): boolean {
  return doc.kind === 'smeta' && !doc.parentContractId
}

/** Отпечаток полей, влияющих на PDF (для dirty / перевыпуск). */
export function docIssueFingerprint(doc: IssuedDoc): string {
  const payload = {
    kind: doc.kind,
    contractNumber: doc.contractNumber ?? '',
    actStageNumber: doc.actStageNumber ?? null,
    clientId: doc.clientId,
    objectId: doc.objectId,
    tariffId: doc.tariffId ?? '',
    ratePerM2: doc.ratePerM2 ?? null,
    calcVersionId: doc.calcVersionId ?? '',
    total: doc.total ?? null,
    areaM2: doc.areaM2 ?? null,
    city: doc.city ?? '',
    objectAddress: doc.objectAddress ?? '',
    objectTitle: doc.objectTitle ?? '',
    docDate: doc.docDate ?? '',
    workDays: doc.workDays ?? null,
    paid: doc.paid ?? null,
    discountPct: doc.discountPct ?? null,
    baseTotal: doc.baseTotal ?? null,
    stageName: doc.stageName ?? '',
    plannedStartDate: doc.plannedStartDate ?? '',
    actLines: doc.actLines ?? null,
    excludedClauses: doc.excludedClauses ?? null,
  }
  return JSON.stringify(payload)
}

/**
 * Были ли изменения после последнего выпуска PDF.
 * Без lastIssuedAt/fingerprint — не считаем dirty (первое «Скачать» без «перевыпуск»).
 */
export function isDocDirtyVsIssued(doc: IssuedDoc): boolean {
  if (!doc.lastIssuedAt || !doc.issuedFingerprint) return false
  return doc.issuedFingerprint !== docIssueFingerprint(doc)
}

/** Пометить запись как только что выпущенную/скачанную (снять dirty). */
export function markDocIssued(id: string): IssuedDoc | null {
  const list = loadAll()
  const idx = list.findIndex((d) => d.id === id)
  if (idx < 0) return null
  const now = new Date().toISOString()
  const next = { ...list[idx], updatedAt: now }
  next.lastIssuedAt = now
  next.issuedFingerprint = docIssueFingerprint(next)
  list[idx] = next
  saveAll(list)
  return next
}

export function upsertIssuedDoc(
  partial: Omit<IssuedDoc, 'id' | 'createdAt' | 'updatedAt'> & {
    id?: string
    createdAt?: string
  },
): IssuedDoc {
  const now = new Date().toISOString()
  const list = loadAll()
  /** Prefer explicit id; else reuse row with the same natural key (no duplicate acts). */
  const byKey = partial.id ? undefined : findIssuedDocByNaturalKey(partial, list)
  const id = partial.id ?? byKey?.id ?? newIssuedDocId()
  const idx = list.findIndex((d) => d.id === id)
  const prev = idx >= 0 ? list[idx] : undefined
  const matchedByKey = Boolean(!partial.id && byKey)
  const row: IssuedDoc = {
    ...partial,
    id,
    createdAt: idx >= 0 ? list[idx].createdAt : partial.createdAt ?? now,
    updatedAt: now,
  }
  if (idx >= 0) list[idx] = { ...list[idx], ...row, createdAt: list[idx].createdAt, updatedAt: now }
  else list.unshift(row)
  saveAll(list)
  const saved = list.find((d) => d.id === id)!
  const kindChanged = Boolean(prev && prev.kind !== saved.kind)
  logDocs(kindChanged ? 'registry.upsert.kind_change' : 'registry.upsert', {
    wizard: 'registry',
    action: idx >= 0 ? 'update' : 'insert',
    matchedByNaturalKey: matchedByKey,
    naturalKey: issuedDocNaturalKey(saved),
    /** kind_change after same-ms id collision used to turn repair → smeta */
    kindChanged,
    previousKind: prev?.kind ?? null,
    record: docLogShape(saved),
  })
  if (kindChanged) {
    logDocs('registry.upsert.WARN_kind_overwrite', {
      wizard: 'registry',
      id,
      from: prev!.kind,
      to: saved.kind,
      hint:
        'Запись сменила kind — раньше так ломался пакет ремонта (один Date.now id на repair+tz+smeta). Проверьте newIssuedDocId.',
    })
  }
  return saved
}

export function updateIssuedDoc(
  id: string,
  patch: Partial<IssuedDoc>,
): IssuedDoc | null {
  const list = loadAll()
  const idx = list.findIndex((d) => d.id === id)
  if (idx < 0) return null
  list[idx] = {
    ...list[idx],
    ...patch,
    id,
    createdAt: list[idx].createdAt,
    updatedAt: new Date().toISOString(),
  }
  saveAll(list)
  return list[idx]
}

export function deleteIssuedDoc(id: string): boolean {
  const list = loadAll()
  const next = list.filter((d) => d.id !== id)
  if (next.length === list.length) return false
  saveAll(next)
  return true
}

/** Согласованные договоры ремонта (для актов). */
export function listAgreedRepairContracts(clientId?: string, objectId?: string): IssuedDoc[] {
  const all = loadAll()
  const matched = listIssuedDocs({
    kind: 'repair',
    status: 'agreed',
    clientId,
    objectId,
  })

  const excluded: {
    id: string
    reason: string
    kind: string
    status: string
    contractNumber?: string
    title?: string
    parentContractId?: string
  }[] = []

  for (const d of all) {
    if (clientId && d.clientId !== clientId) continue
    if (objectId && d.objectId !== objectId) continue
    if (d.kind === 'repair' && d.status === 'agreed') continue

    if (d.kind === 'repair' && d.status !== 'agreed') {
      excluded.push({
        id: d.id,
        reason: `status≠agreed (сейчас «${d.status}»)`,
        kind: d.kind,
        status: d.status,
        contractNumber: d.contractNumber,
        title: d.title,
      })
      continue
    }
    /** Package child smeta often survived alone after id collision — looks like «договор» but kind=smeta. */
    if (
      d.kind === 'smeta' &&
      (d.parentContractId ||
        /смет[аы]\s+к\s+дог/i.test(d.title || '') ||
        Boolean(d.contractNumber && !/^С-/i.test(d.contractNumber)))
    ) {
      const parentOk = d.parentContractId
        ? Boolean(all.find((x) => x.id === d.parentContractId && x.kind === 'repair'))
        : false
      excluded.push({
        id: d.id,
        reason: parentOk
          ? 'kind=smeta (дочерняя смета к ремонту — в акты не попадает, нужен kind=repair)'
          : 'kind=smeta без живого parent repair (похоже на коллизию id пакета: осталась только смета)',
        kind: d.kind,
        status: d.status,
        contractNumber: d.contractNumber,
        title: d.title,
        parentContractId: d.parentContractId,
      })
    }
  }

  logDocs('acts.eligibility', {
    wizard: 'acts',
    clientId: clientId ?? null,
    objectId: objectId ?? null,
    eligibleCount: matched.length,
    eligible: matched.map(docLogShape),
    excludedCount: excluded.length,
    excluded: excluded.slice(0, 20),
    hint:
      matched.length === 0
        ? 'Акты требуют kind=repair + status=agreed. Если «договоры» есть только как Смета — перевыпустите ремонт после фикса id.'
        : undefined,
  })

  return matched
}

/** Следующий номер акта по этапам для договора: 1…N */
export function nextActStageNumber(parentContractId: string): number {
  const acts = listIssuedDocs({ kind: 'act' }).filter(
    (d) => d.parentContractId === parentContractId,
  )
  /** Unique stages only — duplicate rows (pre-dedupe) must not inflate N. */
  const used = [
    ...new Set(
      acts
        .map((a) => a.actStageNumber)
        .filter((n): n is number => n != null && Number.isFinite(n)),
    ),
  ]
  const max = used.length ? Math.max(...used) : 0
  return max + 1
}

export function kindLabel(kind: IssuedDocKind): string {
  switch (kind) {
    case 'design':
      return 'Договор дизайна'
    case 'repair':
      return 'Договор ремонта'
    case 'furniture':
      return 'Договор мебелировки'
    case 'act':
      return 'Акт'
    case 'tz':
      return 'ТЗ'
    case 'smeta':
      return 'Смета'
    default:
      return kind
  }
}

export function statusLabel(status: IssuedDoc['status']): string {
  switch (status) {
    case 'draft':
      return 'черновик'
    case 'issued':
      return 'выдан'
    case 'agreed':
      return 'согласованный'
    default:
      return status
  }
}
