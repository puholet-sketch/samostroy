import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  agreeCalcVersion,
  applyVersionToTransfer,
  CALC_GATE_NEED_AGREE,
  CALC_GATE_NEED_SAVE,
  deleteCalcVersion,
  evaluateCalcEstimateStepGate,
  listCalcVersions,
  saveCalcVersionFromTransfer,
  versionStatusLabel,
  type CalcVersion,
} from '../../lib/calcVersions'
import { loadCalcTransfer } from '../../lib/calcTransfer'
import { emptyClient } from '../../lib/clients'
import { CONTRACTOR } from '../../lib/contractor'
import {
  allocateSmetaNumber,
  getIssuedDoc,
  markDocIssued,
  STANDALONE_SMETA_CLIENT,
  upsertIssuedDoc,
} from '../../lib/docRegistry'
import { docLogShape, logDocs } from '../../lib/docsIssueLog'
import { generateSmetaDoc } from '../../lib/generateDocs'
import { formatMoney } from '../../lib/moneyRu'
import CalculatorPanel, {
  hydrateCalculatorFromLines,
} from '../calculator/CalculatorPanel'
import {
  Field,
  WizardShell,
  WizardSteps,
  btnDangerCls,
  btnPrimaryCls,
  btnSecondaryCls,
  btnSoftPrimaryCls,
  btnSuccessCls,
  btnSuccessSolidCls,
  calcVersionRowCls,
  documentsRegistryHighlightHref,
  inputControlCls,
  isWizardGateMessage,
  todayIso,
  WIZARD_GATE_NEED_ADDRESS,
  wizardFooterActionsCls,
  wizardFooterBarCls,
  wizardFooterTotalCls,
} from './docUi'
import { SoftDatePicker } from '../ui/SoftDatePicker'

export default function SmetaWizardPage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const docIdParam = searchParams.get('docId') || ''
  const hydratedRef = useRef('')
  /** Стабильный id сметы с первого шага — версии калькулятора привязаны к нему. */
  const sessionIdRef = useRef(
    docIdParam ||
      `doc-smeta-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  )
  const [step, setStep] = useState(1)
  const [date, setDate] = useState(todayIso)
  const [city, setCity] = useState('Москва')
  const [address, setAddress] = useState('')
  const [objectTitle, setObjectTitle] = useState('')
  const [areaM2, setAreaM2] = useState(0)
  const [workDays, setWorkDays] = useState(80)
  const [versions, setVersions] = useState<CalcVersion[]>([])
  const [versionId, setVersionId] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [editDocId, setEditDocId] = useState(docIdParam || sessionIdRef.current)
  const [lockedNumber, setLockedNumber] = useState('')
  const [issuedNumber, setIssuedNumber] = useState('')
  const [calcSnap, setCalcSnap] = useState(() => {
    const t = loadCalcTransfer()
    return {
      total: t.total,
      baseTotal: t.baseTotal,
      discountPct: t.discountPct,
      lines: t.lines,
    }
  })
  const [calcEpoch, setCalcEpoch] = useState(0)

  const calcObjectId = editDocId

  useEffect(() => {
    document.title = 'Смета без договора — СамоСтрой'
    logDocs('wizard.start', {
      wizard: 'smeta',
      docIdParam: docIdParam || null,
      sessionId: sessionIdRef.current,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount once
  }, [])

  useEffect(() => {
    logDocs('wizard.step', {
      wizard: 'smeta',
      step,
      editDocId: editDocId || null,
      versionId: versionId || null,
      address: address || null,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- step transitions
  }, [step])

  useEffect(() => {
    if (!docIdParam || hydratedRef.current === docIdParam) return
    const doc = getIssuedDoc(docIdParam)
    if (!doc || doc.kind !== 'smeta' || doc.parentContractId) return
    hydratedRef.current = docIdParam
    sessionIdRef.current = doc.id
    setEditDocId(doc.id)
    setLockedNumber(doc.contractNumber || '')
    setIssuedNumber(doc.contractNumber || '')
    if (doc.docDate) setDate(doc.docDate)
    if (doc.city) setCity(doc.city)
    if (doc.objectAddress) setAddress(doc.objectAddress)
    if (doc.objectTitle) setObjectTitle(doc.objectTitle)
    if (doc.areaM2) setAreaM2(doc.areaM2)
    if (doc.workDays) setWorkDays(doc.workDays)
    if (doc.calcVersionId) setVersionId(doc.calcVersionId)
    setStep(1)
    setMsg(`Редактирование сметы № ${doc.contractNumber || '—'}`)
  }, [docIdParam])

  useEffect(() => {
    setVersions(listCalcVersions(STANDALONE_SMETA_CLIENT, calcObjectId))
  }, [calcObjectId, msg])

  useEffect(() => {
    if (step >= 4) return
    const next = new URLSearchParams()
    if (editDocId) next.set('docId', editDocId)
    const cur = searchParams.toString()
    const want = next.toString()
    if (cur !== want) setSearchParams(next, { replace: true })
  }, [editDocId, step, searchParams, setSearchParams])

  const transfer = useMemo(() => loadCalcTransfer(), [step, msg, calcSnap])
  const activeVersion = versions.find((v) => v.id === versionId)
  const agreed = versions.find((v) => v.agreed)
  const estimateGate = evaluateCalcEstimateStepGate({
    versions,
    versionId,
    buffer: calcSnap,
  })
  const editing = Boolean(editDocId && lockedNumber)

  function goAddressNext() {
    if (!address.trim()) {
      setMsg(WIZARD_GATE_NEED_ADDRESS)
      return
    }
    setMsg('')
    setStep(2)
  }

  function goEstimateNext() {
    const gate = evaluateCalcEstimateStepGate({
      versions,
      versionId,
      buffer: calcSnap,
    })
    if (!gate.ok) {
      setMsg(gate.message)
      return
    }
    setMsg('')
    setStep(3)
  }

  function refreshVersions() {
    setVersions(listCalcVersions(STANDALONE_SMETA_CLIENT, calcObjectId))
  }

  function saveCurrentAsVersion() {
    const t = loadCalcTransfer()
    if (!t.lines.length) {
      setMsg('В калькуляторе нет строк — заполните смету')
      return
    }
    const v = saveCalcVersionFromTransfer({
      clientId: STANDALONE_SMETA_CLIENT,
      objectId: calcObjectId,
    })
    setVersionId(v.id)
    refreshVersions()
    setMsg(`Сохранена версия сметы «${v.label}»`)
  }

  function markAgreed() {
    const id = versionId || agreed?.id
    if (!id) {
      setMsg('Сохраните или выберите версию сметы')
      return
    }
    const v = agreeCalcVersion(id)
    if (!v) {
      setMsg('Не удалось согласовать')
      return
    }
    refreshVersions()
    setVersionId(v.id)
    setMsg('Смета согласована')
  }


  function editVersion(v: CalcVersion) {
    applyVersionToTransfer(v)
    hydrateCalculatorFromLines(v.lines, v.discountPct)
    setVersionId(v.id)
    setCalcSnap({
      total: v.total,
      baseTotal: v.baseTotal,
      discountPct: v.discountPct,
      lines: v.lines,
    })
    setCalcEpoch((n) => n + 1)
    setMsg(`В буфер загружена «${v.label}» — правьте объёмы выше`)
  }

  function removeVersion(v: CalcVersion) {
    const wasAgreed = v.agreed
    if (
      !window.confirm(
        wasAgreed
          ? `Удалить согласованную версию «${v.label}»? «Далее» станет недоступна, пока не согласуете другую.`
          : `Удалить версию «${v.label}»?`,
      )
    ) {
      return
    }
    if (!deleteCalcVersion(v.id)) {
      setMsg('Не удалось удалить версию')
      return
    }
    if (versionId === v.id) setVersionId('')
    refreshVersions()
    setMsg(
      wasAgreed
        ? `Удалена согласованная «${v.label}» — согласуйте другую версию`
        : `Удалена «${v.label}»`,
    )
  }

  async function issueSmeta() {
    setMsg('')
    if (!address.trim()) {
      setMsg('Укажите адрес объекта')
      return
    }
    const ver = versions.find((v) => v.id === versionId) || agreed
    if (!ver || !ver.agreed) {
      setMsg('Нужна согласованная версия сметы')
      return
    }
    setBusy(true)
    try {
      const number = lockedNumber || allocateSmetaNumber()
      const stub = emptyClient({
        id: 'anon',
        name: 'Заказчик не указан',
        city,
        address: address.trim(),
      })
      const lines = ver.lines.map((l) => ({
        name: l.name,
        unit: l.unit,
        qty: l.qty,
        price: l.price,
        section: l.section || 'Прочее',
      }))

      logDocs('wizard.issue.start', {
        wizard: 'smeta',
        contractNumber: number,
        kind: 'smeta',
        status: 'issued',
        standalone: true,
        amounts: { total: ver.total, baseTotal: ver.baseTotal, discountPct: ver.discountPct },
        calcVersion: {
          id: ver.id,
          label: ver.label,
          status: ver.agreed ? 'agreed' : 'draft',
        },
      })

      await generateSmetaDoc(stub, {
        number,
        date,
        city,
        objectAddress: address.trim(),
        objectTitle: objectTitle.trim(),
        areaM2,
        workDays,
        discountPct: ver.discountPct,
        rolledUp: false,
        lines,
        executorName: CONTRACTOR.name,
      })

      const doc = upsertIssuedDoc({
        id: sessionIdRef.current,
        kind: 'smeta',
        contractNumber: number,
        clientId: STANDALONE_SMETA_CLIENT,
        objectId: sessionIdRef.current,
        title: `Смета без договора · ${address.trim()}`,
        status: 'issued',
        calcVersionId: ver.id,
        total: ver.total,
        areaM2,
        city,
        objectAddress: address.trim(),
        objectTitle: objectTitle.trim(),
        docDate: date,
        workDays,
        discountPct: ver.discountPct,
        baseTotal: ver.baseTotal,
        actLines: lines,
      })

      markDocIssued(doc.id)
      logDocs('wizard.issue.persisted', {
        wizard: 'smeta',
        record: docLogShape(doc),
      })
      setEditDocId(doc.id)
      setLockedNumber(number)
      setIssuedNumber(number)
      setStep(4)
      setMsg(
        editing
          ? `Смета № ${number}: обновлена (тот же номер), PDF скачан`
          : `Смета № ${number}: выпущена и скачана`,
      )
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Ошибка')
    } finally {
      setBusy(false)
    }
  }

  function transferToRepair() {
    const id = editDocId
    if (!id) {
      setMsg('Сначала выпустите смету')
      return
    }
    navigate(`/documents/repair?fromSmetaId=${encodeURIComponent(id)}`)
  }

  return (
    <WizardShell
      steps={
        <WizardSteps
          labels={['Адрес', 'Смета', 'Выпуск', 'Готово']}
          active={step}
        />
      }
      footer={
        <div className={wizardFooterBarCls}>
          <div className={wizardFooterActionsCls}>
            {step === 1 ? (
              <Link to="/documents" className={btnSecondaryCls}>
                Назад
              </Link>
            ) : (
              <button
                type="button"
                className={btnSecondaryCls}
                onClick={() => setStep((s) => s - 1)}
              >
                Назад
              </button>
            )}
            {step === 1 && (
              <button
                type="button"
                className={btnPrimaryCls}
                onClick={goAddressNext}
              >
                Далее: смета
              </button>
            )}
            {step === 2 && (
              <button
                type="button"
                title={!estimateGate.ok ? estimateGate.message : undefined}
                className={btnPrimaryCls}
                onClick={goEstimateNext}
              >
                Далее: выпуск
              </button>
            )}
            {step === 3 && (
              <button
                type="button"
                disabled={busy}
                className={btnSuccessSolidCls}
                onClick={() => void issueSmeta()}
              >
                {busy
                  ? 'Формируем…'
                  : editing
                    ? 'Сохранить и скачать PDF'
                    : 'Выпустить смету + скачать PDF'}
              </button>
            )}
            {step === 4 && (
              <>
                {editDocId && (
                  <Link
                    to={documentsRegistryHighlightHref(editDocId, { kind: 'smeta' })}
                    className={btnSoftPrimaryCls}
                  >
                    Вернуться в реестр документов
                  </Link>
                )}
                <button
                  type="button"
                  className={btnPrimaryCls}
                  onClick={transferToRepair}
                >
                  Перенести в договор
                </button>
              </>
            )}
            {msg && (
              <span
                className={`text-xs ${
                  msg === CALC_GATE_NEED_SAVE ||
                  msg === CALC_GATE_NEED_AGREE ||
                  isWizardGateMessage(msg)
                    ? 'font-medium text-amber-800'
                    : 'text-gray-600'
                }`}
              >
                {msg}
              </span>
            )}
          </div>
          {step === 2 && (
            <div className={wizardFooterTotalCls}>
              {calcSnap.discountPct > 0
                ? `Итого (−${calcSnap.discountPct}%) `
                : 'Итого по смете '}
              <span className="font-semibold">{formatMoney(calcSnap.total)} ₽</span>
            </div>
          )}
        </div>
      }
    >
      {editing && step < 4 && (
        <p className="rounded-md border border-blue-100 bg-blue-50 px-3 py-2 text-xs text-blue-900">
          Редактирование сметы без договора. При сохранении останется №{' '}
          <strong>{lockedNumber}</strong> (свой счётчик, не договорный).
        </p>
      )}


      {step === 1 && (
        <div className="grid gap-3 rounded-lg border border-gray-200 bg-white p-3 shadow-sm sm:grid-cols-2">
          <p className="sm:col-span-2 text-xs text-gray-600">
            ФИО клиента не требуется — только адрес и параметры объекта для предварительного
            расчёта.
          </p>
          <Field label="Адрес объекта" className="sm:col-span-2">
            <input
              className={inputControlCls}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="ул. …, д. …"
            />
          </Field>
          <Field label="Название объекта (необяз.)">
            <input
              className={inputControlCls}
              value={objectTitle}
              onChange={(e) => setObjectTitle(e.target.value)}
              placeholder="Квартира / дом"
            />
          </Field>
          <Field label="Город">
            <input className={inputControlCls} value={city} onChange={(e) => setCity(e.target.value)} />
          </Field>
          <Field label="Площадь, м²">
            <input
              type="number"
              className={inputControlCls}
              value={areaM2 || ''}
              onChange={(e) => setAreaM2(Number(e.target.value) || 0)}
            />
          </Field>
          <Field label="Срок работ, раб. дней">
            <input
              type="number"
              className={inputControlCls}
              value={workDays}
              onChange={(e) => setWorkDays(Number(e.target.value) || 0)}
            />
          </Field>
          <Field label="Дата сметы">
            <SoftDatePicker
              className={inputControlCls}
              value={date}
              aria-label="Дата сметы"
              onChange={setDate}
            />
          </Field>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-3">
          <CalculatorPanel
            key={calcEpoch}
            embedded
            compact
            onChange={(snap) => {
              setCalcSnap({
                total: snap.total,
                baseTotal: snap.baseTotal,
                discountPct: snap.discountPct,
                lines: snap.lines,
              })
            }}
          />
          <div className="space-y-3 rounded-lg border border-gray-200 bg-white p-3 shadow-sm">
            <p className="text-xs text-gray-600">
              Текущий расчёт в буфере:{' '}
              <strong>{transfer.lines.length}</strong> строк ·{' '}
              <strong>{formatMoney(transfer.total)} ₽</strong>. Сохраните версию и
              согласуйте её перед выпуском.
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                className={`${btnSecondaryCls} w-full`}
                onClick={saveCurrentAsVersion}
              >
                Сохранить текущий расчёт как версию
              </button>
              <button
                type="button"
                className={`${btnSuccessCls} w-full`}
                onClick={markAgreed}
              >
                Пометить выбранную согласованной
              </button>
            </div>
            {versions.length === 0 ? (
              <p className="text-xs text-amber-700">
                Версий ещё нет — заполните объёмы выше и сохраните версию.
              </p>
            ) : (
              <ul className="divide-y divide-gray-100 rounded-md border border-gray-200">
                {versions.map((v) => (
                  <li key={v.id} className={calcVersionRowCls}>
                    <input
                      type="radio"
                      name="smeta-ver"
                      className="shrink-0"
                      checked={versionId === v.id || (!versionId && v.agreed)}
                      onChange={() => setVersionId(v.id)}
                      aria-label={v.label}
                    />
                    <button
                      type="button"
                      className="min-w-0 truncate text-left font-medium text-gray-900"
                      onClick={() => setVersionId(v.id)}
                    >
                      {v.label}
                    </button>
                    <button
                      type="button"
                      className={btnSecondaryCls}
                      onClick={() => editVersion(v)}
                    >
                      Изменить
                    </button>
                    <button
                      type="button"
                      className={btnDangerCls}
                      onClick={() => removeVersion(v)}
                    >
                      Удалить
                    </button>
                    <span aria-hidden className="min-w-0" />
                    <span className="shrink-0 tabular-nums text-gray-600">
                      {formatMoney(v.total)} ₽
                    </span>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] ${
                        v.agreed
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-gray-100 text-gray-600'
                      }`}
                    >
                      {versionStatusLabel(v)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="rounded-lg border border-gray-200 bg-white p-3 text-xs shadow-sm">
          <p>
            Адрес: <strong>{address || '—'}</strong>
          </p>
          <p className="mt-1">
            Смета:{' '}
            <strong>
              {(activeVersion || agreed)?.label || '—'} ·{' '}
              {formatMoney((activeVersion || agreed)?.total || 0)} ₽
            </strong>
          </p>
          <p className="mt-2 text-xs text-gray-500">
            {editing
              ? `Будет обновлён PDF. Номер № ${lockedNumber} сохранится (счётчик смет).`
              : 'Будет скачан PDF. Номер — из отдельного счётчика смет (С-N), не из договоров.'}
          </p>
        </div>
      )}

      {step === 4 && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-950">
          <p className="font-semibold">
            Смета № {issuedNumber} {editing ? 'обновлена' : 'выпущена'}
          </p>
          <p className="mt-1">
            PDF скачан. Можно перенести расчёт в мастер договора ремонта — шаг со сметой
            уже будет заполнен.
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            {editDocId && (
              <Link
                to={documentsRegistryHighlightHref(editDocId, { kind: 'smeta' })}
                className="font-medium text-blue-700 hover:underline"
              >
                Вернуться в реестр документов →
              </Link>
            )}
            <button
              type="button"
              className="font-medium text-blue-700 underline"
              onClick={transferToRepair}
            >
              Перенести в договор →
            </button>
          </div>
        </div>
      )}
    </WizardShell>
  )
}
