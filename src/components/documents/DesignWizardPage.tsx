import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CONTRACTOR } from '../../lib/contractor'
import {
  DESIGN_TARIFFS,
  getDesignTariff,
  includedDesignStages,
  type DesignTariffId,
} from '../../lib/designTariffs'
import {
  allocateContractNumber,
  getIssuedDoc,
  markDocIssued,
  upsertIssuedDoc,
} from '../../lib/docRegistry'
import { docLogShape, logDocs } from '../../lib/docsIssueLog'
import { generateDesignDoc } from '../../lib/generateDocs'
import { formatMoney } from '../../lib/moneyRu'
import { loadClients, saveClients } from '../../lib/clients'
import {
  ClientObjectPicker,
  Field,
  WizardShell,
  WizardSteps,
  wizardFooterActionsCls,
  btnPrimaryCls,
  btnSoftPrimaryCls,
  btnSecondaryCls,
  btnSuccessSolidCls,
  documentsRegistryHighlightHref,
  evaluateClientObjectStepGate,
  inputControlCls,
  isWizardGateMessage,
  todayIso,
  useClientObjectPicker,
} from './docUi'
import { SoftDatePicker } from '../ui/SoftDatePicker'

function isDesignTariffId(v: string | null): v is DesignTariffId {
  return v === 'standard' || v === 'full' || v === 'max'
}

export default function DesignWizardPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const docIdParam = searchParams.get('docId') || ''
  const hydratedRef = useRef('')
  const picker = useClientObjectPicker(
    searchParams.get('clientId') || '',
    searchParams.get('objectId') || '',
  )
  const stepFromUrl = Number(searchParams.get('step') || '1')
  const [step, setStep] = useState(
    stepFromUrl >= 1 && stepFromUrl <= 4 ? stepFromUrl : 1,
  )
  const tariffFromUrl = searchParams.get('tariff')
  const [tariffId, setTariffId] = useState<DesignTariffId>(
    isDesignTariffId(tariffFromUrl) ? tariffFromUrl : 'full',
  )
  const [date, setDate] = useState(searchParams.get('date') || todayIso())
  const [city, setCity] = useState(searchParams.get('city') || 'Москва')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [issuedNumber, setIssuedNumber] = useState('')
  const [editDocId, setEditDocId] = useState(docIdParam)
  const [lockedNumber, setLockedNumber] = useState('')

  useEffect(() => {
    document.title = 'Договор дизайна — СамоСтрой'
    logDocs('wizard.start', {
      wizard: 'design',
      docIdParam: docIdParam || null,
      clientId: searchParams.get('clientId'),
      objectId: searchParams.get('objectId'),
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount once
  }, [])

  useEffect(() => {
    logDocs('wizard.step', {
      wizard: 'design',
      step,
      clientId: picker.clientId || null,
      objectId: picker.objectId || null,
      tariffId,
      editDocId: editDocId || null,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- step transitions
  }, [step])

  // Rehydrate from registry when ?docId=
  useEffect(() => {
    if (!docIdParam || hydratedRef.current === docIdParam) return
    const doc = getIssuedDoc(docIdParam)
    if (!doc || doc.kind !== 'design') return
    hydratedRef.current = docIdParam
    setEditDocId(doc.id)
    setLockedNumber(doc.contractNumber || '')
    picker.hydrate(doc.clientId, doc.objectId)
    if (doc.tariffId && isDesignTariffId(doc.tariffId)) setTariffId(doc.tariffId)
    if (doc.docDate) setDate(doc.docDate)
    if (doc.city) setCity(doc.city)
    setStep(1)
    setIssuedNumber('')
    setMsg(`Редактирование договора № ${doc.contractNumber || '—'}`)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hydrate once per docId
  }, [docIdParam])

  // После правки площади в КК — подтянуть свежие данные
  useEffect(() => {
    picker.reloadClients()
    const onVis = () => {
      if (document.visibilityState === 'visible') picker.reloadClients()
    }
    window.addEventListener('focus', picker.reloadClients)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.removeEventListener('focus', picker.reloadClients)
      document.removeEventListener('visibilitychange', onVis)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload on mount / focus only
  }, [])

  useEffect(() => {
    if (picker.client?.city && !searchParams.get('city') && !editDocId) {
      setCity(picker.client.city)
    }
  }, [picker.client?.id])

  // Сохраняем выбор в URL (для returnTo с карточки объекта)
  useEffect(() => {
    if (step >= 4) return
    const next = new URLSearchParams()
    if (editDocId) next.set('docId', editDocId)
    if (picker.clientId) next.set('clientId', picker.clientId)
    if (picker.objectId) next.set('objectId', picker.objectId)
    next.set('tariff', tariffId)
    next.set('step', String(step))
    if (date) next.set('date', date)
    if (city) next.set('city', city)
    const cur = searchParams.toString()
    const want = next.toString()
    if (cur !== want) setSearchParams(next, { replace: true })
  }, [picker.clientId, picker.objectId, tariffId, step, date, city, editDocId])

  const area = picker.selectedObject?.areaM2 || 0
  const tariff = getDesignTariff(tariffId)
  const stages = useMemo(() => includedDesignStages(tariffId), [tariffId])
  const total = area * tariff.ratePerM2
  const editing = Boolean(editDocId && lockedNumber)

  function wizardReturnPath(resumeStep: number) {
    const p = new URLSearchParams()
    if (editDocId) p.set('docId', editDocId)
    if (picker.clientId) p.set('clientId', picker.clientId)
    if (picker.objectId) p.set('objectId', picker.objectId)
    p.set('tariff', tariffId)
    p.set('step', String(resumeStep))
    if (date) p.set('date', date)
    if (city) p.set('city', city)
    return `/documents/design?${p.toString()}`
  }

  function addObjectReturnPath() {
    const p = new URLSearchParams()
    if (editDocId) p.set('docId', editDocId)
    if (picker.clientId) p.set('clientId', picker.clientId)
    p.set('tariff', tariffId)
    p.set('step', '1')
    if (date) p.set('date', date)
    if (city) p.set('city', city)
    return `/documents/design?${p.toString()}`
  }

  const editObjectHref =
    picker.client && picker.objectId
      ? `/clients/${picker.client.id}/objects?objectId=${encodeURIComponent(picker.objectId)}&returnTo=${encodeURIComponent(wizardReturnPath(3))}`
      : picker.client
        ? `/clients/${picker.client.id}/objects?returnTo=${encodeURIComponent(wizardReturnPath(3))}`
        : ''

  function goClientNext() {
    const gate = evaluateClientObjectStepGate({
      client: picker.client,
      objectId: picker.objectId,
    })
    if (!gate.ok) {
      setMsg(gate.message)
      return
    }
    setMsg('')
    setStep(2)
  }

  async function issue() {
    setMsg('')
    if (!picker.client || !picker.selectedObject) {
      setMsg('Выберите клиента и объект')
      return
    }
    if (!area) {
      setMsg('Укажите площадь объекта в карточке клиента')
      return
    }
    setBusy(true)
    try {
      const number = lockedNumber || allocateContractNumber()
      const addr = picker.selectedObject.address || picker.selectedObject.title
      logDocs('wizard.issue.start', {
        wizard: 'design',
        clientId: picker.client.id,
        objectId: picker.selectedObject.id,
        contractNumber: number,
        kind: 'design',
        status: 'issued',
        amounts: { total, areaM2: area },
        tariffId,
      })
      await generateDesignDoc(picker.client, {
        number,
        date,
        city,
        objectAddress: addr,
        areaM2: area,
        executorName: CONTRACTOR.name,
        tariffId,
      })
      const saved = upsertIssuedDoc({
        id: editDocId || undefined,
        kind: 'design',
        contractNumber: number,
        clientId: picker.client.id,
        objectId: picker.selectedObject.id,
        title: `Дизайн · ${tariff.label}`,
        status: 'issued',
        tariffId,
        ratePerM2: tariff.ratePerM2,
        excludedClauses: tariff.excludeClauses,
        total,
        areaM2: area,
        city,
        objectAddress: addr,
        docDate: date,
      })
      markDocIssued(saved.id)
      logDocs('wizard.issue.persisted', {
        wizard: 'design',
        record: docLogShape(saved),
      })
      const all = loadClients()
      const next = all.map((c) => {
        if (c.id !== picker.client!.id) return c
        return {
          ...c,
          dogovor_design: number,
          objects: c.objects.map((o) =>
            o.id === picker.selectedObject!.id
              ? { ...o, contractNumber: o.contractNumber || number }
              : o,
          ),
          updatedAt: new Date().toISOString(),
        }
      })
      saveClients(next)
      picker.reloadClients()
      setIssuedNumber(number)
      setLockedNumber(number)
      setEditDocId(saved.id)
      setStep(4)
      setMsg(
        editing
          ? `Договор № ${number} обновлён (PDF скачан, тот же номер)`
          : `Договор № ${number} скачан (PDF) и записан в реестр`,
      )
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Ошибка')
    } finally {
      setBusy(false)
    }
  }

  const areaHint =
    !area && picker.client && picker.objectId ? (
      <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-amber-800">
        <span>Укажите площадь объекта в карточке клиента</span>
        <Link
          to={editObjectHref}
          className="rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-950 hover:bg-amber-100"
        >
          Открыть карточку объекта →
        </Link>
      </span>
    ) : msg ? (
      <span className="text-xs text-gray-600">{msg}</span>
    ) : null

  return (
    <WizardShell
      steps={
        <WizardSteps
          labels={['Клиент и объект', 'Тариф', 'Выпуск', 'Готово']}
          active={step}
        />
      }
      footer={
        <div className={wizardFooterActionsCls}>
          {step === 1 ? (
            <Link
              to="/documents"
              className={btnSecondaryCls}
            >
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
              onClick={goClientNext}
            >
              Далее: тариф
            </button>
          )}
          {step === 2 && (
            <button
              type="button"
              className={btnPrimaryCls}
              onClick={() => setStep(3)}
            >
              Далее: выпуск
            </button>
          )}
          {step === 3 && (
            <button
              type="button"
              disabled={busy}
              className={btnSuccessSolidCls}
              onClick={() => void issue()}
            >
              {busy
                ? 'Формируем…'
                : editing
                  ? 'Сохранить и скачать PDF'
                  : 'Выпустить и скачать PDF'}
            </button>
          )}
          {step === 4 && editDocId && (
            <Link
              to={documentsRegistryHighlightHref(editDocId, { kind: 'design' })}
              className={btnSoftPrimaryCls}
            >
              Вернуться в реестр документов
            </Link>
          )}
          {step === 3 && !area
            ? areaHint
            : msg && (
                <span
                  className={`text-xs ${
                    isWizardGateMessage(msg)
                      ? 'font-medium text-amber-800'
                      : 'text-gray-600'
                  }`}
                >
                  {msg}
                </span>
              )}
        </div>
      }
    >
      {editing && step < 4 && (
        <p className="rounded-md border border-blue-100 bg-blue-50 px-3 py-2 text-xs text-blue-900">
          Редактирование записи реестра. При сохранении останется №{' '}
          <strong>{lockedNumber}</strong> (новый номер не выделяется).
        </p>
      )}

      {step === 1 && (
        <ClientObjectPicker picker={picker} returnTo={addObjectReturnPath()} />
      )}

      {step === 2 && (
        <div className="space-y-3 rounded-lg border border-gray-200 bg-white p-3 shadow-sm">
          <p className="text-xs text-gray-600">
            Площадь объекта: <strong>{area || '—'} м²</strong>
            {!area && editObjectHref && (
              <span className="text-amber-700">
                {' '}
                —{' '}
                <Link to={editObjectHref} className="font-medium underline">
                  задайте в карточке объекта
                </Link>
                , иначе сумма будет 0
              </span>
            )}
          </p>
          <div className="grid gap-2 sm:grid-cols-3">
            {DESIGN_TARIFFS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTariffId(t.id)}
                className={`rounded-lg border p-3 text-left ${
                  tariffId === t.id
                    ? 'border-blue-500 bg-blue-50 ring-1 ring-blue-400'
                    : 'border-gray-200 hover:border-gray-300'
                }`}
              >
                <div className="font-semibold text-gray-900">{t.label}</div>
                <div className="text-xs text-gray-700">
                  {t.ratePerM2.toLocaleString('ru-RU')} ₽/м²
                </div>
                <div className="mt-1 text-[11px] text-gray-500">
                  {t.excludeClauses.length
                    ? `Исключены: ${t.excludeClauses.join(', ')}`
                    : 'Все пункты 4.1.x / 4.4.x'}
                </div>
              </button>
            ))}
          </div>
          <div className="rounded-md bg-gray-50 p-2 text-xs text-gray-600">
            В договоре останутся этапы:{' '}
            {stages.map((s) => s.short).join('; ') || '—'}. Сумма ≈{' '}
            <strong>{formatMoney(total)} ₽</strong>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="grid gap-3 rounded-lg border border-gray-200 bg-white p-3 shadow-sm sm:grid-cols-2">
          <Field label="Дата договора">
            <SoftDatePicker
              className={inputControlCls}
              value={date}
              aria-label="Дата договора"
              onChange={setDate}
            />
          </Field>
          <Field label="Город">
            <input
              className={inputControlCls}
              value={city}
              onChange={(e) => setCity(e.target.value)}
            />
          </Field>
          <div className="sm:col-span-2 rounded-md border border-emerald-100 bg-emerald-50/60 p-3 text-xs text-gray-800">
            <p>
              Клиент: <strong>{picker.client?.name}</strong>
            </p>
            <p>
              Объект: <strong>{picker.selectedObject?.address || '—'}</strong> · {area} м²
              {!area && editObjectHref && (
                <>
                  {' '}
                  <Link
                    to={editObjectHref}
                    className="text-xs font-semibold text-blue-700 hover:underline"
                  >
                    Указать площадь →
                  </Link>
                </>
              )}
            </p>
            <p>
              Тариф: <strong>{tariff.label}</strong> · {tariff.ratePerM2} ₽/м² ·{' '}
              {formatMoney(total)} ₽
            </p>
            <p className="mt-1 text-xs text-gray-500">
              {editing
                ? `Номер договора № ${lockedNumber} сохранится.`
                : 'Номер договора будет выделен из сквозного счётчика при выпуске.'}
            </p>
          </div>
        </div>
      )}

      {step === 4 && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-950">
          <p className="font-semibold">
            Договор дизайна № {issuedNumber} {editing ? 'обновлён' : 'выпущен'}
          </p>
          <p className="mt-1">PDF скачан. Запись в реестре и на карточке клиента.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            {editDocId && (
              <Link
                to={documentsRegistryHighlightHref(editDocId, { kind: 'design' })}
                className="font-medium text-blue-700 hover:underline"
              >
                Вернуться в реестр документов →
              </Link>
            )}
            <button
              type="button"
              className="font-medium text-blue-700 hover:underline"
              onClick={() => {
                setStep(1)
                setIssuedNumber('')
                setEditDocId('')
                setLockedNumber('')
                hydratedRef.current = ''
                setMsg('')
                setSearchParams({}, { replace: true })
              }}
            >
              Ещё один договор
            </button>
          </div>
        </div>
      )}
    </WizardShell>
  )
}
