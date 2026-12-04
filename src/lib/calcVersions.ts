/** Версии расчёта по объекту: несколько снимков, одна — согласованная. */

import type { CalcSmetaLine } from './calcTransfer'
import { applyDiscount, loadCalcTransfer, saveCalcTransfer } from './calcTransfer'

export type CalcVersionStatus = 'draft' | 'agreed'

export type CalcVersion = {
  id: string
  clientId: string
  objectId: string
  label: string
  /** После подтверждения клиентом (скидка / состав работ) */
  agreed: boolean
  discountPct: number
  baseTotal: number
  total: number
  lines: CalcSmetaLine[]
  createdAt: string
  updatedAt: string
}

const KEY = 'samostroy:calc_versions_v1'

function loadAll(): CalcVersion[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const list = JSON.parse(raw) as CalcVersion[]
      if (Array.isArray(list)) {
        let dirty = false
        const next = list.map((v) => {
          const label = normalizeCalcVersionLabel(v.label || '')
          if (label === v.label) return v
          dirty = true
          return { ...v, label }
        })
        if (dirty) saveAll(next)
        return next
      }
    }
  } catch {
    /* ignore */
  }
  return []
}

function saveAll(list: CalcVersion[]) {
  localStorage.setItem(KEY, JSON.stringify(list))
}

export function versionStatus(v: CalcVersion): CalcVersionStatus {
  return v.agreed ? 'agreed' : 'draft'
}

export function versionStatusLabel(v: CalcVersion): string {
  return v.agreed ? 'согласованный' : 'расчёт'
}

/**
 * Strip leading «версия» prefixes (any case/count). Do NOT use JS `\b` —
 * word boundaries are ASCII-only, so `/^версия\b/i` never matches Cyrillic
 * and re-prefixing produced «Версия Версия 04.12…» (cj regression).
 */
export function stripCalcVersionPrefix(label: string): string {
  return label.trim().replace(/^(версия\s*)+/i, '').trim()
}

/** Canonical storage/display title: exactly one «Версия » + rest. */
export function normalizeCalcVersionLabel(label: string): string {
  const rest = stripCalcVersionPrefix(label)
  if (!rest) return 'Версия'
  return `Версия ${rest}`
}

/** Registry / sky-chip text — same as normalize (one «Версия …»). */
export function formatCalcVersionChipLabel(label: string): string {
  const t = label.trim()
  if (!t) return ''
  return normalizeCalcVersionLabel(t)
}

export function listCalcVersions(clientId: string, objectId: string): CalcVersion[] {
  return loadAll()
    .filter((v) => v.clientId === clientId && v.objectId === objectId)
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
}

export function getAgreedCalcVersion(
  clientId: string,
  objectId: string,
): CalcVersion | undefined {
  return listCalcVersions(clientId, objectId).find((v) => v.agreed)
}

export function getCalcVersion(id: string): CalcVersion | undefined {
  return loadAll().find((v) => v.id === id)
}

/** Сохранить текущий calcTransfer как новую (или обновлённую) версию. */
export function saveCalcVersionFromTransfer(opts: {
  clientId: string
  objectId: string
  label?: string
  id?: string
}): CalcVersion {
  const t = loadCalcTransfer()
  const now = new Date().toISOString()
  const list = loadAll()
  const existingIdx = opts.id ? list.findIndex((v) => v.id === opts.id) : -1
  const { discountPct, total } = applyDiscount(t.baseTotal || t.total, t.discountPct)
  const row: CalcVersion = {
    id: opts.id ?? `cv-${Date.now()}`,
    clientId: opts.clientId,
    objectId: opts.objectId,
    label: normalizeCalcVersionLabel(
      opts.label?.trim() || `Версия ${new Date().toLocaleString('ru-RU')}`,
    ),
    agreed: existingIdx >= 0 ? list[existingIdx].agreed : false,
    discountPct,
    baseTotal: t.baseTotal || t.total,
    total,
    lines: t.lines,
    createdAt: existingIdx >= 0 ? list[existingIdx].createdAt : now,
    updatedAt: now,
  }
  if (existingIdx >= 0) list[existingIdx] = row
  else list.unshift(row)
  saveAll(list)
  return row
}

/** Пометить версию согласованной (с остальных того же объекта снять флаг). */
export function agreeCalcVersion(id: string): CalcVersion | null {
  const list = loadAll()
  const target = list.find((v) => v.id === id)
  if (!target) return null
  const now = new Date().toISOString()
  const next = list.map((v) => {
    if (v.clientId !== target.clientId || v.objectId !== target.objectId) return v
    if (v.id === id) return { ...v, agreed: true, updatedAt: now }
    return { ...v, agreed: false }
  })
  saveAll(next)
  const agreed = next.find((v) => v.id === id) ?? null
  if (agreed) applyVersionToTransfer(agreed)
  return agreed
}

/** Снять согласование (все версии объекта снова «расчёт»). */
export function clearAgreedCalcVersion(clientId: string, objectId: string): void {
  const now = new Date().toISOString()
  const next = loadAll().map((v) => {
    if (v.clientId !== clientId || v.objectId !== objectId || !v.agreed) return v
    return { ...v, agreed: false, updatedAt: now }
  })
  saveAll(next)
}

export function renameCalcVersion(id: string, label: string): CalcVersion | null {
  const list = loadAll()
  const idx = list.findIndex((v) => v.id === id)
  if (idx < 0) return null
  const nextLabel = normalizeCalcVersionLabel(label)
  if (!nextLabel || nextLabel === 'Версия') return list[idx]
  list[idx] = { ...list[idx], label: nextLabel, updatedAt: new Date().toISOString() }
  saveAll(list)
  return list[idx]
}

export function deleteCalcVersion(id: string): boolean {
  const list = loadAll()
  const next = list.filter((v) => v.id !== id)
  if (next.length === list.length) return false
  saveAll(next)
  return true
}

/** Подставить версию в calcTransfer (калькулятор / договоры). */
export function applyVersionToTransfer(v: CalcVersion): void {
  const prev = loadCalcTransfer()
  saveCalcTransfer({
    ...prev,
    transferToRemont: true,
    withDetails: true,
    total: v.total,
    baseTotal: v.baseTotal,
    discountPct: v.discountPct,
    lines: v.lines,
    updatedAt: new Date().toISOString(),
  })
}

function roundMoney(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100
}

/** Стабильный отпечаток состава сметы (итог + скидка + строки). */
export function calcContentFingerprint(snap: {
  discountPct: number
  baseTotal: number
  total: number
  lines: CalcSmetaLine[]
}): string {
  const linesKey = (snap.lines || [])
    .map(
      (l) =>
        `${l.name}\t${l.unit}\t${Number(l.qty) || 0}\t${Number(l.price) || 0}\t${l.section ?? ''}`,
    )
    .join('\n')
  return [
    roundMoney(snap.discountPct),
    roundMoney(snap.baseTotal),
    roundMoney(snap.total),
    snap.lines?.length ?? 0,
    linesKey,
  ].join('|')
}

/** Буфер совпадает с версией (для выпуска / «Далее»). */
export function bufferMatchesVersion(
  buffer: {
    discountPct: number
    baseTotal: number
    total: number
    lines: CalcSmetaLine[]
  },
  version: CalcVersion,
): boolean {
  return calcContentFingerprint(buffer) === calcContentFingerprint(version)
}

export const CALC_GATE_NEED_SAVE =
  'Сначала сохраните текущую версию расчёта'
export const CALC_GATE_NEED_AGREE =
  'Необходимо выбрать одну из версий расчёта согласованной'

export type CalcEstimateStepGate =
  | { ok: true; issueVersion: CalcVersion }
  | { ok: false; reason: 'need_save' | 'need_agree'; message: string }

/**
 * Гейт шага «Смета» → «Далее»:
 * 1) нет версии / буфер грязный относительно выбранной (или последней) → сохранить;
 * 2) буфер совпадает с версией, но она не согласована → пометить согласованной;
 * 3) иначе можно идти дальше.
 */
export function evaluateCalcEstimateStepGate(opts: {
  versions: CalcVersion[]
  versionId: string
  buffer: {
    discountPct: number
    baseTotal: number
    total: number
    lines: CalcSmetaLine[]
  }
}): CalcEstimateStepGate {
  const { versions, versionId, buffer } = opts
  if (versions.length === 0) {
    return { ok: false, reason: 'need_save', message: CALC_GATE_NEED_SAVE }
  }

  const selected = versionId
    ? versions.find((v) => v.id === versionId)
    : undefined
  const agreed = versions.find((v) => v.agreed)
  const reference = selected ?? agreed ?? versions[0]

  if (!bufferMatchesVersion(buffer, reference)) {
    return { ok: false, reason: 'need_save', message: CALC_GATE_NEED_SAVE }
  }

  if (!reference.agreed) {
    return { ok: false, reason: 'need_agree', message: CALC_GATE_NEED_AGREE }
  }

  return { ok: true, issueVersion: reference }
}
