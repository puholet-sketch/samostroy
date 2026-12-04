import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  agreeCalcVersion,
  applyVersionToTransfer,
  bufferMatchesVersion,
  CALC_GATE_NEED_AGREE,
  CALC_GATE_NEED_SAVE,
  deleteCalcVersion,
  evaluateCalcEstimateStepGate,
  getCalcVersion,
  listCalcVersions,
  saveCalcVersionFromTransfer,
  versionStatusLabel,
  type CalcVersion,
} from '../../lib/calcVersions'
import { loadCalcTransfer, saveCalcTransfer } from '../../lib/calcTransfer'
import { loadClients, saveClients } from '../../lib/clients'
import { CONTRACTOR } from '../../lib/contractor'
import {
  allocateContractNumber,
  getIssuedDoc,
  listIssuedDocs,
  markDocIssued,
  upsertIssuedDoc,
} from '../../lib/docRegistry'
import { docLogShape, logDocs } from '../../lib/docsIssueLog'
import {
  generateRemontDoc,
  generateSmetaDoc,
  generateTzStubDoc,
} from '../../lib/generateDocs'
import { formatMoney } from '../../lib/moneyRu'
import CalculatorPanel, {
  hydrateCalculatorFromLines,
} from '../calculator/CalculatorPanel'
import {
  ClientObjectPicker,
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
  evaluateClientObjectStepGate,
  inputControlCls,
  isWizardGateMessage,
  todayIso,
  useClientObjectPicker,
  wizardFooterActionsCls,
  wizardFooterBarCls,
  wizardFooterTotalCls,
} from './docUi'
import { SoftDatePicker } from '../ui/SoftDatePicker'

export default function RepairWizardPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const docIdParam = searchParams.get('docId') || ''
  const fromSmetaId = searchParams.get('fromSmetaId') || ''
  const hydratedRef = useRef('')
  const fromSmetaHydratedRef = useRef('')
  const picker = useClientObjectPicker(
    searchParams.get('clientId') || '',
    searchParams.get('objectId') || '',
  )
  const stepFromUrl = Number(searchParams.get('step') || '1')
  const [step, setStep] = useState(
    stepFromUrl >= 1 && stepFromUrl <= 4 ? stepFromUrl : 1,
  )
  const [date, setDate] = useState(todayIso)
  const [city, setCity] = useState('Москва')
  const [workDays, setWorkDays] = useState(80)
  const [plannedStart, setPlannedStart] = useState('')
  const [versions, setVersions] = useState<CalcVersion[]>([])
  const [versionId, setVersionId] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [contractNumber, setContractNumber] = useState('')
  const [editDocId, setEditDocId] = useState(docIdParam)
  const [lockedNumber, setLockedNumber] = useState('')
  const [tzDocId, setTzDocId] = useState('')
  const [smetaDocId, setSmetaDocId] = useState('')
  const [importedSmetaHint, setImportedSmetaHint] = useState('')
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

  useEffect(() => {
    document.title = 'Договор ремонта — СамоСтрой'
    logDocs('wizard.start', {
      wizard: 'repair',
      docIdParam: docIdParam || null,
      fromSmetaId: fromSmetaId || null,
      clientId: searchParams.get('clientId'),
      objectId: searchParams.get('objectId'),
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount once
  }, [])

  useEffect(() => {
    if (!docIdParam || hydratedRef.current === docIdParam) return
    let doc = getIssuedDoc(docIdParam)
    if (!doc) return
    // smeta/tz → open parent repair
    if ((doc.kind === 'smeta' || doc.kind === 'tz') && doc.parentContractId) {
      const parent = getIssuedDoc(doc.parentContractId)
      if (parent) doc = parent
    }
    if (doc.kind !== 'repair') return
    hydratedRef.current = docIdParam
    setEditDocId(doc.id)
    setLockedNumber(doc.contractNumber || '')
    setContractNumber(doc.contractNumber || '')
    picker.hydrate(doc.clientId, doc.objectId)
    if (doc.docDate) setDate(doc.docDate)
    if (doc.city) setCity(doc.city)
    if (doc.workDays) setWorkDays(doc.workDays)
    if (doc.plannedStartDate) setPlannedStart(doc.plannedStartDate)
    if (doc.calcVersionId) setVersionId(doc.calcVersionId)
    const children = listIssuedDocs().filter((d) => d.parentContractId === doc!.id)
    setTzDocId(children.find((d) => d.kind === 'tz')?.id || '')
    setSmetaDocId(children.find((d) => d.kind === 'smeta')?.id || '')
    setStep(1)
    setMsg(`Редактирование договора № ${doc.contractNumber || '—'}`)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docIdParam])

  /** Перенос сметы без договора → мастер ремонта (смета уже в буфере). */
  useEffect(() => {
    if (!fromSmetaId || fromSmetaHydratedRef.current === fromSmetaId) return
    const smeta = getIssuedDoc(fromSmetaId)
    if (!smeta || smeta.kind !== 'smeta') return
    fromSmetaHydratedRef.current = fromSmetaId
    if (smeta.city) setCity(smeta.city)
    if (smeta.workDays) setWorkDays(smeta.workDays)
    if (smeta.docDate) setDate(smeta.docDate)
    const ver = smeta.calcVersionId ? getCalcVersion(smeta.calcVersionId) : undefined
    if (ver) {
      applyVersionToTransfer(ver)
      setVersionId(ver.id)
    } else if (smeta.actLines?.length) {
      const base =
        smeta.baseTotal ??
        smeta.actLines.reduce((s, l) => s + l.qty * l.price, 0)
      const discountPct = smeta.discountPct ?? 0
      const total =
        smeta.total ??
        Math.round(base * (1 - discountPct / 100) * 100) / 100
      saveCalcTransfer({
        transferToRemont: true,
        withDetails: true,
        total,
        baseTotal: base,
        discountPct,
        lines: smeta.actLines.map((l) => ({
          name: l.name,
          unit: l.unit,
          qty: l.qty,
          price: l.price,
          section: l.section,
        })),
        updatedAt: new Date().toISOString(),
      })
    }
    setImportedSmetaHint(
      [
        smeta.contractNumber ? `смета № ${smeta.contractNumber}` : 'смета без договора',
        smeta.objectAddress,
        smeta.total != null ? `${smeta.total.toLocaleString('ru-RU')} ₽` : '',
      ]
        .filter(Boolean)
        .join(' · '),
    )
    // Не подставляем id standalone-сметы: при выпуске создастся новая смета к договору.
    setStep(1)
    setMsg(
      'Смета перенесена в буфер. Выберите клиента и объект — на шаге «Смета» расчёт уже заполнен.',
    )
  }, [fromSmetaId])

  useEffect(() => {
    if (picker.client?.city && !editDocId) setCity(picker.client.city)
    if (picker.selectedObject?.startDate && !plannedStart) {
      setPlannedStart(picker.selectedObject.startDate)
    }
  }, [picker.client?.id, picker.selectedObject?.id])

  useEffect(() => {
    if (!picker.clientId || !picker.objectId) {
      setVersions([])
      return
    }
    setVersions(listCalcVersions(picker.clientId, picker.objectId))
  }, [picker.clientId, picker.objectId, msg])

  useEffect(() => {
    if (step >= 4) return
    const next = new URLSearchParams()
    if (editDocId) next.set('docId', editDocId)
    if (fromSmetaId) next.set('fromSmetaId', fromSmetaId)
    if (picker.clientId) next.set('clientId', picker.clientId)
    if (picker.objectId) next.set('objectId', picker.objectId)
    next.set('step', String(step))
    const cur = searchParams.toString()
    const want = next.toString()
    if (cur !== want) setSearchParams(next, { replace: true })
  }, [picker.clientId, picker.objectId, editDocId, fromSmetaId, step])

  // После добавления объекта в КК — подтянуть свежий список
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

  function addObjectReturnPath() {
    const p = new URLSearchParams()
    if (editDocId) p.set('docId', editDocId)
    if (fromSmetaId) p.set('fromSmetaId', fromSmetaId)
    if (picker.clientId) p.set('clientId', picker.clientId)
    p.set('step', '1')
    return `/documents/repair?${p.toString()}`
  }

  const activeVersion = versions.find((v) => v.id === versionId)
  const agreed = versions.find((v) => v.agreed)
  const estimateGate = evaluateCalcEstimateStepGate({
    versions,
    versionId,
    buffer: calcSnap,
  })
  const issueVersion = estimateGate.ok
    ? estimateGate.issueVersion
    : (activeVersion?.agreed ? activeVersion : undefined) ?? agreed ?? null
  const bufferDiverges = Boolean(
    issueVersion && !bufferMatchesVersion(calcSnap, issueVersion),
  )
  const editing = Boolean(editDocId && lockedNumber)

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

  useEffect(() => {
    logDocs('wizard.step', {
      wizard: 'repair',
      step,
      clientId: picker.clientId || null,
      objectId: picker.objectId || null,
      editDocId: editDocId || null,
      lockedNumber: lockedNumber || null,
      versionId: versionId || null,
      issueVersionAgreed: Boolean(issueVersion?.agreed),
      calcVersionStatus: issueVersion
        ? issueVersion.agreed
          ? 'agreed'
          : 'draft'
        : null,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- step transitions
  }, [step])

  function refreshVersions() {
    if (!picker.clientId || !picker.objectId) return
    setVersions(listCalcVersions(picker.clientId, picker.objectId))
  }

  function saveCurrentAsVersion() {
    if (!picker.clientId || !picker.objectId) {
      setMsg('Сначала клиент и объект')
      return
    }
    const t = loadCalcTransfer()
    if (!t.lines.length) {
      setMsg('В калькуляторе нет строк — заполните смету в калькуляторе')
      return
    }
    const v = saveCalcVersionFromTransfer({
      clientId: picker.clientId,
      objectId: picker.objectId,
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
    setMsg(`В буфер загружена «${v.label}» — правьте объёмы ниже`)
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

  async function issueContract() {
    setMsg('')
    if (!picker.client || !picker.selectedObject) {
      setMsg('Выберите клиента и объект')
      return
    }
    const ver = issueVersion
    if (!ver || !ver.agreed) {
      setMsg('Нужна согласованная версия сметы')
      return
    }
    if (!bufferMatchesVersion(calcSnap, ver)) {
      setMsg(
        'Буфер отличается от согласованной версии — вернитесь к смете, сохраните и снова пометьте согласованной',
      )
      return
    }
    if (!plannedStart) {
      setMsg('Укажите плановую дату начала работ')
      return
    }
    setBusy(true)
    try {
      const number = lockedNumber || allocateContractNumber()
      const addr = picker.selectedObject.address || picker.selectedObject.title
      const area = picker.selectedObject.areaM2 || 0
      const objectTitle = picker.selectedObject.title || ''

      logDocs('wizard.issue.start', {
        wizard: 'repair',
        clientId: picker.client.id,
        objectId: picker.selectedObject.id,
        contractNumber: number,
        kind: 'repair',
        status: 'agreed',
        amounts: { total: ver.total, baseTotal: ver.baseTotal, discountPct: ver.discountPct },
        calcVersion: {
          id: ver.id,
          label: ver.label,
          status: ver.agreed ? 'agreed' : 'draft',
        },
        editDocId: editDocId || null,
        tzDocId: tzDocId || null,
        smetaDocId: smetaDocId || null,
        note: 'Пишем 3 записи с уникальными id (repair + tz + smeta); Acts смотрят только kind=repair+agreed',
      })

      // Реестр сначала: Acts видят kind=repair даже при сбое PDF.
      const doc = upsertIssuedDoc({
        id: editDocId || undefined,
        kind: 'repair',
        contractNumber: number,
        clientId: picker.client.id,
        objectId: picker.selectedObject.id,
        title: `Договор ремонта · «${ver.label}»`,
        status: 'agreed',
        calcVersionId: ver.id,
        plannedStartDate: plannedStart,
        total: ver.total,
        areaM2: area,
        city,
        objectAddress: addr,
        docDate: date,
        workDays,
        discountPct: ver.discountPct,
        baseTotal: ver.baseTotal,
        objectTitle,
      })

      const tz = upsertIssuedDoc({
        id: tzDocId || undefined,
        kind: 'tz',
        clientId: picker.client.id,
        objectId: picker.selectedObject.id,
        title: `ТЗ (заглушка) к дог. ${number}`,
        status: 'issued',
        parentContractId: doc.id,
        contractNumber: number,
        objectAddress: addr,
        city,
        docDate: date,
      })
      const smeta = upsertIssuedDoc({
        id: smetaDocId || undefined,
        kind: 'smeta',
        clientId: picker.client.id,
        objectId: picker.selectedObject.id,
        title: `Смета к дог. ${number}`,
        status: 'agreed',
        parentContractId: doc.id,
        contractNumber: number,
        calcVersionId: ver.id,
        total: ver.total,
        objectAddress: addr,
        city,
        docDate: date,
        workDays,
        areaM2: area,
        objectTitle,
        discountPct: ver.discountPct,
        baseTotal: ver.baseTotal,
      })
      setTzDocId(tz.id)
      setSmetaDocId(smeta.id)

      logDocs('wizard.issue.persisted', {
        wizard: 'repair',
        packageIds: { repair: doc.id, tz: tz.id, smeta: smeta.id },
        distinctIds: new Set([doc.id, tz.id, smeta.id]).size === 3,
        records: [doc, tz, smeta].map(docLogShape),
        rootCauseFix:
          'newIssuedDocId() — без этого Date.now() коллизия превращала пакет в одну запись kind=smeta',
      })

      const all = loadClients()
      saveClients(
        all.map((c) => {
          if (c.id !== picker.client!.id) return c
          return {
            ...c,
            dogovor_otdelka: number,
            smeta: ver.label,
            objects: c.objects.map((o) =>
              o.id === picker.selectedObject!.id
                ? {
                    ...o,
                    contractNumber: number,
                    startDate: plannedStart,
                    inWork: true,
                  }
                : o,
            ),
            updatedAt: new Date().toISOString(),
          }
        }),
      )

      setEditDocId(doc.id)
      setContractNumber(number)
      setLockedNumber(number)

      let pdfOk = true
      try {
        await generateRemontDoc(picker.client, {
          number,
          date,
          city,
          objectAddress: addr,
          areaM2: area,
          totalSum: ver.total,
          workDays,
          executorName: CONTRACTOR.name,
          discountPct: ver.discountPct,
          baseTotal: ver.baseTotal,
          smetaLines: ver.lines.map((l) => ({
            name: l.name,
            unit: l.unit,
            qty: l.qty,
            price: l.price,
            section: l.section,
          })),
        })
        await generateSmetaDoc(picker.client, {
          number,
          date,
          city,
          objectAddress: addr,
          objectTitle,
          areaM2: area,
          workDays,
          discountPct: ver.discountPct,
          rolledUp: false,
          lines: ver.lines.map((l) => ({
            name: l.name,
            unit: l.unit,
            qty: l.qty,
            price: l.price,
            section: l.section || 'Прочее',
          })),
          executorName: CONTRACTOR.name,
        })
        await generateTzStubDoc(picker.client, {
          number,
          date,
          city,
          objectAddress: addr,
          contractNumber: number,
          executorName: CONTRACTOR.name,
        })
        markDocIssued(doc.id)
        markDocIssued(tz.id)
        markDocIssued(smeta.id)
      } catch (pdfErr) {
        pdfOk = false
        setMsg(
          `В реестре № ${number}: Договор ремонта + Смета + ТЗ. PDF не скачались: ${
            pdfErr instanceof Error ? pdfErr.message : 'ошибка'
          }`,
        )
      }

      setStep(4)
      if (pdfOk) {
        setMsg(
          editing
            ? `№ ${number}: в реестре обновлены Договор ремонта, Смета и ТЗ; PDF скачаны`
            : `№ ${number}: в реестре 3 строки — Договор ремонта, Смета, ТЗ; PDF скачаны`,
        )
      }
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Ошибка')
    } finally {
      setBusy(false)
    }
  }

  return (
    <WizardShell
      steps={
        <WizardSteps
          labels={['Клиент и объект', 'Смета', 'Выпуск', 'Готово']}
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
                onClick={goClientNext}
              >
                Далее: смета
              </button>
            )}
            {step === 2 && (
              <button
                type="button"
                title={
                  !estimateGate.ok
                    ? estimateGate.message
                    : undefined
                }
                className={btnPrimaryCls}
                onClick={goEstimateNext}
              >
                Далее: согласование и выпуск
              </button>
            )}
            {step === 3 && (
              <button
                type="button"
                disabled={busy}
                className={btnSuccessSolidCls}
                onClick={() => void issueContract()}
              >
                {busy
                  ? 'Формируем…'
                  : editing
                    ? 'Сохранить и скачать PDF'
                    : 'Выпустить договор + скачать PDF'}
              </button>
            )}
            {step === 4 && editDocId && (
              <Link
                to={documentsRegistryHighlightHref(editDocId, { kind: 'repair' })}
                className={btnSoftPrimaryCls}
              >
                Вернуться в реестр документов
              </Link>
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
          Редактирование записи реестра. При сохранении останется №{' '}
          <strong>{lockedNumber}</strong>; связанные смета и ТЗ обновятся без новых номеров.
        </p>
      )}

      {importedSmetaHint && step < 4 && (
        <p className="rounded-md border border-emerald-100 bg-emerald-50 px-3 py-2 text-xs text-emerald-950">
          Импорт: <strong>{importedSmetaHint}</strong>. На шаге 2 сохраните/согласуйте версию
          для выбранного объекта (расчёт уже в буфере калькулятора).
        </p>
      )}

      {step === 1 && (
        <ClientObjectPicker picker={picker} returnTo={addObjectReturnPath()} />
      )}

      {step === 2 && (
        <div className="space-y-3">
          <div className="space-y-3 rounded-lg border border-gray-200 bg-white p-3 shadow-sm">
            <p className="text-xs text-gray-600">
              Текущий расчёт в буфере:{' '}
              <strong>{calcSnap.lines.length}</strong> строк ·{' '}
              <strong>{formatMoney(calcSnap.total)} ₽</strong>. Сохраните версию и
              согласуйте её перед выпуском.
            </p>
            {bufferDiverges && issueVersion && (
              <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                Буфер ({formatMoney(calcSnap.total)}) ≠ согласованная версия (
                {formatMoney(issueVersion.total)}) — сохраните и снова пометьте
                согласованной. Либо «Изменить» у согласованной версии, чтобы загрузить её в
                буфер.
              </p>
            )}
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
                Версий ещё нет — заполните объёмы ниже и сохраните версию.
              </p>
            ) : (
              <ul className="divide-y divide-gray-100 rounded-md border border-gray-200">
                {versions.map((v) => (
                  <li key={v.id} className={calcVersionRowCls}>
                    <input
                      type="radio"
                      name="ver"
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
            <input className={inputControlCls} value={city} onChange={(e) => setCity(e.target.value)} />
          </Field>
          <Field label="Срок работ, раб. дней">
            <input
              type="number"
              className={inputControlCls}
              value={workDays}
              onChange={(e) => setWorkDays(Number(e.target.value) || 0)}
            />
          </Field>
          <Field label="Плановая дата начала" hint="Статус договора → согласованный">
            <SoftDatePicker
              className={inputControlCls}
              value={plannedStart}
              aria-label="Плановая дата начала"
              onChange={setPlannedStart}
            />
          </Field>
          <div className="sm:col-span-2 rounded-md bg-gray-50 p-3 text-xs">
            <p>
              Смета:{' '}
              <strong>
                {issueVersion?.label || '—'} · {formatMoney(issueVersion?.total || 0)} ₽
              </strong>
            </p>
            <p className="mt-1 text-xs text-gray-600">
              Из согласованной версии, не из буфера калькулятора
              {bufferDiverges
                ? ` · буфер сейчас ${formatMoney(calcSnap.total)} ₽ — вернитесь на шаг «Смета» и согласуйте заново`
                : ''}
              .
            </p>
            <p className="mt-1 text-xs text-gray-500">
              {editing
                ? `Обновятся 3 строки реестра (Договор ремонта, Смета, ТЗ) и PDF. № ${lockedNumber} сохранится.`
                : 'В реестр попадут 3 строки с одним №: Договор ремонта (для актов), Смета и ТЗ; затем скачаются PDF.'}
            </p>
          </div>
        </div>
      )}

      {step === 4 && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-950">
          <p className="font-semibold">
            Договор ремонта № {contractNumber} {editing ? 'обновлён' : 'в реестре (согласованный)'}
          </p>
          <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs">
            <li>
              <strong>Договор ремонта</strong> — его берут акты
            </li>
            <li>
              <strong>Смета</strong> и <strong>ТЗ</strong> — те же № {contractNumber} (не путать с
              фильтром «Сметы»)
            </li>
          </ul>
          <p className="mt-2 text-xs text-emerald-900/80">
            {msg || 'Пакет обработан.'} Можно выписывать акты.
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            {editDocId && (
              <Link
                to={documentsRegistryHighlightHref(editDocId, { kind: 'repair' })}
                className="font-medium text-blue-700 hover:underline"
              >
                Вернуться в реестр документов →
              </Link>
            )}
            <Link to="/documents/acts" className="font-medium text-blue-700 hover:underline">
              Перейти к актам →
            </Link>
          </div>
        </div>
      )}
    </WizardShell>
  )
}
