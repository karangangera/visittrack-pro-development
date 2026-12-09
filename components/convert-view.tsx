'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import {
  extractFilesInBrowserHybrid,
  isHybridBrowserExtractable,
  terminateBrowserOcrWorker,
  type BrowserPreExtractedFile,
  type ExtractionProgressEvent,
} from '@/lib/client/browser-extractor'
import { applyConfirmedStatementYear } from '@/lib/tally/accounting-extractor'
import type {
  AnalyzedDocument,
  DocumentSubType,
  ExtractedVoucherDraft,
  LearnedMappingSuggestion,
  TallyAnalysisResponse,
  TallyTemplateFormatMode,
  TallyVoucherType,
} from '@/lib/tally/types'

type PreviewSheet = {
  name: string
  headers: string[]
  rows: string[][]
}

type ExportSummary = {
  sheetNames: string[]
  templatesUsed: Array<{
    templateId: string
    sheetName: string
    officialName: string
    rowCount: number
    importMenuPath: string
  }>
  voucherCount: number
  ledgerMasterCount: number
  stockItemMasterCount: number
}

const icon = (name: string) => (
  <span aria-hidden="true" className="material-symbols-outlined">
    {name}
  </span>
)

const SUBTYPE_OPTIONS: Array<{ value: DocumentSubType; label: string }> = [
  { value: 'GST_SALES_INVOICE', label: 'Sales Invoice (GST / Tax)' },
  { value: 'SALES_INVOICE', label: 'Sales Invoice (Standard)' },
  { value: 'SERVICE_INVOICE', label: 'Service Invoice' },
  { value: 'RETAIL_POS_INVOICE', label: 'Retail / POS Invoice' },
  { value: 'EXPORT_INVOICE', label: 'Export Invoice' },
  { value: 'CREDIT_NOTE', label: 'Credit Note / Sales Return' },
  { value: 'SALES_ORDER', label: 'Sales Order' },
  { value: 'GST_PURCHASE_INVOICE', label: 'Purchase Invoice (GST)' },
  { value: 'PURCHASE_INVOICE', label: 'Purchase Bill / Invoice' },
  { value: 'EXPENSE_PURCHASE_BILL', label: 'Expense / Service Purchase Bill' },
  { value: 'LABOUR_BILL', label: 'Labour Bill / Job Work Bill' },
  { value: 'DEBIT_NOTE', label: 'Debit Note / Purchase Return' },
  { value: 'PURCHASE_ORDER', label: 'Purchase Order' },
  { value: 'BANK_STATEMENT', label: 'Bank Statement' },
  { value: 'PAYMENT_VOUCHER', label: 'Payment Voucher' },
  { value: 'RECEIPT_VOUCHER', label: 'Receipt Voucher' },
  { value: 'CONTRA_VOUCHER', label: 'Contra Voucher' },
  { value: 'JOURNAL_VOUCHER', label: 'Journal Voucher' },
  { value: 'EXPENSE_STATEMENT', label: 'Expense Statement' },
  { value: 'LEDGER_MASTER', label: 'Ledger Master' },
  { value: 'CUSTOMER_MASTER', label: 'Customer Master' },
  { value: 'SUPPLIER_MASTER', label: 'Supplier Master' },
  { value: 'BANK_LEDGER_MASTER', label: 'Bank Ledger Master' },
  { value: 'OUTSTANDING_STATEMENT', label: 'Outstanding / Bill-wise Opening' },
  { value: 'STOCK_ITEM_MASTER', label: 'Stock Item Master' },
  { value: 'UNIT_MASTER', label: 'Units Master' },
  { value: 'GODOWN_MASTER', label: 'Godown / Location Master' },
  { value: 'COST_CENTRE_MASTER', label: 'Cost Centre Master' },
  { value: 'DELIVERY_CHALLAN', label: 'Delivery Challan (Movement Only)' },
  { value: 'JOB_WORK_CHALLAN', label: 'Job Work Challan (Movement Only)' },
  { value: 'STOCK_JOURNAL', label: 'Stock Journal' },
  { value: 'UNKNOWN', label: 'Exclude / Cannot Map' },
]

const VOUCHER_TYPES: TallyVoucherType[] = [
  'Sales',
  'Purchase',
  'Receipt',
  'Payment',
  'Contra',
  'Journal',
  'Credit Note',
  'Debit Note',
  'Sales Order',
  'Purchase Order',
  'Stock Journal',
  'POS',
]

function classifyConversionError(err: unknown, httpStatus?: number): string {
  if (err instanceof DOMException && err.name === 'AbortError') {
    return 'CANCELLED'
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'No internet connection detected. Check your network and click Retry (no quota was consumed).'
  }
  if (httpStatus === 401) {
    return 'Your session has expired. Sign in again and click Retry.'
  }
  if (httpStatus === 413) {
    return 'File payload exceeds the server upload limit. Split very large spreadsheets/PDFs into smaller batches and retry.'
  }
  if (httpStatus && httpStatus >= 502) {
    return `Server processing timed out or was interrupted (HTTP ${httpStatus}). Click Retry or analyze fewer pages per batch.`
  }
  const msg = err instanceof Error ? err.message : ''
  if (/failed to fetch|load failed|networkerror|network request failed/i.test(msg)) {
    return 'Network connection to the conversion server failed (no quota consumed). Check connectivity and try again.'
  }
  return msg || 'Document analysis failed.'
}

function confidenceClass(c: number): string {
  if (c >= 80) return 'tally-badge tally-badge-ok'
  if (c >= 50) return 'tally-badge tally-badge-warn'
  return 'tally-badge tally-badge-err'
}

export default function ConvertView({
  hasAccess,
  isExpired,
  initialUsed,
  limit,
  maxUploadMb,
  companyName = '',
  canUse = true,
  canDownload = true,
}: {
  hasAccess: boolean
  isExpired: boolean
  initialUsed: number
  limit: number | null
  maxUploadMb: number
  companyName?: string
  canUse?: boolean
  canDownload?: boolean
}) {
  const [engineMode, setEngineMode] = useState<'TALLY' | 'RAW'>('TALLY')
  const [used, setUsed] = useState(initialUsed)

  // --- Shared Feedback & Live Progress ---
  const [busy, setBusy] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [error, setError] = useState('')
  const [statusMsg, setStatusMsg] = useState('')
  const [progress, setProgress] = useState<ExtractionProgressEvent | null>(null)
  const [elapsedSec, setElapsedSec] = useState(0)
  const abortCtrlRef = useRef<AbortController | null>(null)
  const lastRawFileRef = useRef<File | null>(null)

  // --- TallyPrime AI 5-Step State ---
  const [tallyStep, setTallyStep] = useState<1 | 2 | 3 | 4 | 5>(1)
  const [queuedFiles, setQueuedFiles] = useState<File[]>([])
  const [workspaceCompany, setWorkspaceCompany] = useState(companyName)
  const [templateFormatMode, setTemplateFormatMode] = useState<TallyTemplateFormatMode>('DEFAULT_TEMPLATE')
  const [includeCompanionMasters, setIncludeCompanionMasters] = useState(false)
  const [saveLearnedMappings, setSaveLearnedMappings] = useState(true)
  const [analysis, setAnalysis] = useState<TallyAnalysisResponse | null>(null)
  const [selectedDocId, setSelectedDocId] = useState<string>('')
  const [exportSummary, setExportSummary] = useState<ExportSummary | null>(null)
  const [savedMappings, setSavedMappings] = useState<LearnedMappingSuggestion[]>([])
  const [showSavedMappings, setShowSavedMappings] = useState(false)
  const [previewUrls, setPreviewUrls] = useState<Record<string, { url: string; type: string }>>({})
  const [showOriginalPreview, setShowOriginalPreview] = useState(true)
  const [zoomOriginalPreview, setZoomOriginalPreview] = useState(false)
  const [statementYearDraft, setStatementYearDraft] = useState<string>(String(new Date().getFullYear()))
  const tallyInputRef = useRef<HTMLInputElement>(null)

  // --- Classic Raw Table Mode State ---
  const [previewMode, setPreviewMode] = useState(false)
  const [previewData, setPreviewData] = useState<{ fileType: string; fileSizeBytes: number; sheets: PreviewSheet[] } | null>(null)
  const [activeSheetIdx, setActiveSheetIdx] = useState(0)
  const rawInputRef = useRef<HTMLInputElement>(null)

  const quotaReached = limit !== null && used >= limit
  const quotaPct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0

  useEffect(() => {
    if (!hasAccess || isExpired) return
    fetch('/api/convert/tally/mappings')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.mappings) setSavedMappings(d.mappings)
      })
      .catch(() => {})
  }, [hasAccess, isExpired])

  useEffect(() => {
    return () => {
      Object.values(previewUrls).forEach((entry) => URL.revokeObjectURL(entry.url))
    }
  }, [previewUrls])

  if (!hasAccess || isExpired) {
    return (
      <section className="locked-feature-card">
        <span className="locked-icon">{icon('lock')}</span>
        <h2>Convert to Excel &amp; TallyPrime is a Plus &amp; Pro Feature</h2>
        <p>
          {isExpired
            ? 'Your subscription or trial has expired. Upgrade or renew your plan to unlock document understanding and official TallyPrime Excel exports.'
            : 'Intelligently classify GST invoices, purchase bills, bank statements, vouchers, and masters into official TallyPrime import templates.'}
        </p>
        <Link href="/upgrade" className="primary-button">
          {icon('workspace_premium')} Upgrade Plan
        </Link>
      </section>
    )
  }

  // ==================== TALLY ENGINE HANDLERS ====================

  function addFilesToBatch(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return
    setError('')
    const next = [...queuedFiles]
    for (const f of Array.from(fileList)) {
      if (!next.some((existing) => existing.name === f.name && existing.size === f.size)) {
        next.push(f)
      }
    }
    setQueuedFiles(next.slice(0, 60))
  }

  function cancelActiveConversion() {
    abortCtrlRef.current?.abort()
    void terminateBrowserOcrWorker()
  }

  async function postAnalyzeRequest(
    url: string,
    init: RequestInit,
  ): Promise<TallyAnalysisResponse> {
    let res: Response
    try {
      res = await fetch(url, init)
    } catch (err) {
      throw new Error(classifyConversionError(err))
    }
    const data = await res.json().catch(() => null)
    if (!res.ok || !data?.ok) {
      const msg = classifyConversionError(new Error(data?.error || 'Failed to analyze uploaded documents.'), res.status)
      throw new Error(msg)
    }
    return data as TallyAnalysisResponse
  }

  async function runTallyAnalysis() {
    if (!canUse) {
      setError('Permission denied: your team role does not allow conversions.')
      return
    }
    if (quotaReached) {
      setError(`You have used all ${limit} conversions for this month. Upgrade for higher limits.`)
      return
    }
    if (queuedFiles.length === 0) {
      setError('Select at least one document (PDF, image, DOCX, XLSX, CSV, or TXT) to analyze.')
      return
    }

    const ctrl = new AbortController()
    abortCtrlRef.current = ctrl
    const startedMs = Date.now()
    setElapsedSec(0)
    const elapsedTimer = setInterval(() => {
      setElapsedSec(Math.max(1, Math.round((Date.now() - startedMs) / 1000)))
    }, 500)

    setBusy(true)
    setError('')
    setStatusMsg('')
    setExportSummary(null)
    setProgress({
      stage: 'preparing',
      fileIndex: 0,
      totalFiles: queuedFiles.length,
      fileName: queuedFiles[0]?.name || '',
      pageNumber: 0,
      totalPages: 1,
      percent: 4,
      message: `Preparing ${queuedFiles.length} file(s)...`,
    })

    try {
      let preExtractedFiles: BrowserPreExtractedFile[] = []
      let serverUploadFiles: File[] = []

      const hybridEligible = queuedFiles.filter((f) => isHybridBrowserExtractable(f))
      const directOnly = queuedFiles.filter((f) => !isHybridBrowserExtractable(f))

      if (hybridEligible.length > 0) {
        try {
          const extracted = await extractFilesInBrowserHybrid(hybridEligible, {
            signal: ctrl.signal,
            onProgress: (ev) => setProgress(ev),
          })
          preExtractedFiles = extracted.preExtractedFiles
          serverUploadFiles = [...directOnly, ...extracted.unhandledFiles]
        } catch (err) {
          if (ctrl.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
            throw new DOMException('Cancelled', 'AbortError')
          }
          const msg = err instanceof Error ? err.message : ''
          if (/password-protected/i.test(msg)) throw err
          // Fallback to server extraction ONLY for small files (<= 4 MB)
          const oversized = hybridEligible.some((f) => f.size > 4 * 1024 * 1024)
          if (oversized) throw err
          serverUploadFiles = [...queuedFiles]
          preExtractedFiles = []
        }
      } else {
        serverUploadFiles = [...queuedFiles]
      }

      if (ctrl.signal.aborted) {
        throw new DOMException('Cancelled', 'AbortError')
      }

      setProgress({
        stage: 'analyzing',
        fileIndex: queuedFiles.length - 1,
        totalFiles: queuedFiles.length,
        fileName: queuedFiles[queuedFiles.length - 1]?.name || '',
        pageNumber: 1,
        totalPages: 1,
        percent: 88,
        message: 'Running accounting classification, GST reconciliation & Tally mapping...',
      })

      let mergedData: TallyAnalysisResponse | null = null

      if (preExtractedFiles.length > 0) {
        const jsonData = await postAnalyzeRequest('/api/convert/tally/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: ctrl.signal,
          body: JSON.stringify({
            preExtractedFiles,
            companyName: workspaceCompany,
            templateFormatMode,
          }),
        })
        mergedData = jsonData
      }

      if (serverUploadFiles.length > 0) {
        const fd = new FormData()
        serverUploadFiles.forEach((f) => fd.append('files', f))
        fd.append('companyName', workspaceCompany)
        fd.append('templateFormatMode', templateFormatMode)
        const formRes = await postAnalyzeRequest('/api/convert/tally/analyze', {
          method: 'POST',
          body: fd,
          signal: ctrl.signal,
        })
        if (!mergedData) {
          mergedData = formRes
        } else {
          const allDocs = [...mergedData.documents, ...formRes.documents]
          mergedData = {
            ...formRes,
            documents: allDocs,
            summary: {
              totalFiles: new Set(allDocs.map((d) => d.sourceFileName)).size,
              totalDocuments: allDocs.length,
              totalVouchers: mergedData.summary.totalVouchers + formRes.summary.totalVouchers,
              totalBankTransactions: mergedData.summary.totalBankTransactions + formRes.summary.totalBankTransactions,
              totalMasters: mergedData.summary.totalMasters + formRes.summary.totalMasters,
              errorCount: mergedData.summary.errorCount + formRes.summary.errorCount,
              warningCount: mergedData.summary.warningCount + formRes.summary.warningCount,
              duplicateCount: mergedData.summary.duplicateCount + formRes.summary.duplicateCount,
              exportableDocuments: mergedData.summary.exportableDocuments + formRes.summary.exportableDocuments,
            },
          }
        }
      }

      if (!mergedData) {
        throw new Error('No analysis results returned from the server.')
      }

      setProgress({
        stage: 'analyzing',
        fileIndex: queuedFiles.length - 1,
        totalFiles: queuedFiles.length,
        fileName: '',
        pageNumber: 1,
        totalPages: 1,
        percent: 100,
        message: 'Analysis complete.',
      })

      const nextPreviews: Record<string, { url: string; type: string }> = {}
      queuedFiles.forEach((f) => {
        nextPreviews[f.name] = { url: URL.createObjectURL(f), type: f.type || '' }
      })
      setPreviewUrls(nextPreviews)
      setAnalysis(mergedData)
      setSavedMappings(mergedData.learnedMappings || [])
      setSelectedDocId(mergedData.documents?.[0]?.id || '')
      setTallyStep(2)
      const totalSecs = ((Date.now() - startedMs) / 1000).toFixed(1)
      setStatusMsg(
        `Analyzed ${mergedData.summary.totalFiles} file(s) in ${totalSecs}s -> detected ${mergedData.summary.totalDocuments} accounting document(s), ${mergedData.summary.totalVouchers} voucher(s), ${mergedData.summary.totalMasters} master record(s).`,
      )
    } catch (err) {
      const msg = ctrl.signal.aborted ? 'CANCELLED' : classifyConversionError(err)
      if (msg === 'CANCELLED') {
        setStatusMsg('Analysis cancelled cleanly. Your files remain ready in Step 1.')
      } else {
        setError(msg)
      }
    } finally {
      clearInterval(elapsedTimer)
      abortCtrlRef.current = null
      setBusy(false)
      setProgress(null)
      if (tallyInputRef.current) tallyInputRef.current.value = ''
    }
  }

  function mutateDocument(docId: string, updater: (doc: AnalyzedDocument) => AnalyzedDocument) {
    setAnalysis((prev) => {
      if (!prev) return prev
      const nextDocs = prev.documents.map((d) => (d.id === docId ? updater(d) : d))
      return { ...prev, documents: nextDocs }
    })
  }

  function updateVoucherField(
    docId: string,
    vIdx: number,
    updater: (v: ExtractedVoucherDraft) => ExtractedVoucherDraft,
  ) {
    mutateDocument(docId, (doc) => {
      const vouchers = doc.vouchers.map((v, idx) => (idx === vIdx ? updater(v) : v))
      return { ...doc, vouchers }
    })
  }

  async function changeDocumentSubType(docId: string, nextSubType: DocumentSubType) {
    const templateMap: Partial<Record<DocumentSubType, { id: AnalyzedDocument['selectedTemplateId']; name: string; sheet: string }>> = {
      BANK_STATEMENT: {
        id: 'DEFAULT_ACCOUNTING_VOUCHER_BANK',
        name: 'Default Template — Accounting Voucher with Bank Allocations',
        sheet: 'Accounting Voucher',
      },
      SALES_ORDER: {
        id: 'DEFAULT_ORDER_VOUCHER',
        name: 'Default Template — Order Voucher (Sales Order / Purchase Order)',
        sheet: 'Order Voucher',
      },
      PURCHASE_ORDER: {
        id: 'DEFAULT_ORDER_VOUCHER',
        name: 'Default Template — Order Voucher (Sales Order / Purchase Order)',
        sheet: 'Order Voucher',
      },
      LEDGER_MASTER: {
        id: 'DEFAULT_LEDGER_MASTER',
        name: 'Default Template — Ledger Master',
        sheet: 'Ledger',
      },
      CUSTOMER_MASTER: {
        id: 'DEFAULT_LEDGER_MASTER',
        name: 'Default Template — Ledger Master',
        sheet: 'Ledger',
      },
      SUPPLIER_MASTER: {
        id: 'DEFAULT_LEDGER_MASTER',
        name: 'Default Template — Ledger Master',
        sheet: 'Ledger',
      },
      BANK_LEDGER_MASTER: {
        id: 'DEFAULT_LEDGER_BANK_MASTER',
        name: 'Default Template — Bank Ledger Master with Bank Details',
        sheet: 'Ledger',
      },
      STOCK_ITEM_MASTER: {
        id: 'DEFAULT_STOCK_ITEM_MASTER',
        name: 'Default Template — Stock Item Master',
        sheet: 'Stock Item',
      },
      UNIT_MASTER: {
        id: 'DEFAULT_UNIT_MASTER',
        name: 'Default Template — Unit Master',
        sheet: 'Unit',
      },
      COST_CENTRE_MASTER: {
        id: 'DEFAULT_COST_CENTRE_MASTER',
        name: 'Default Template — Cost Centre Master',
        sheet: 'Cost Centre',
      },
      GODOWN_MASTER: {
        id: 'DEFAULT_GODOWN_MASTER',
        name: 'Default Template — Godown or Location Master',
        sheet: 'Godown or Location',
      },
      DELIVERY_CHALLAN: {
        id: 'DEFAULT_INVENTORY_VOUCHER',
        name: 'Default Template — Inventory Voucher (Stock Journal)',
        sheet: 'Inventory Voucher',
      },
      JOB_WORK_CHALLAN: {
        id: 'DEFAULT_INVENTORY_VOUCHER',
        name: 'Default Template — Inventory Voucher (Stock Journal)',
        sheet: 'Inventory Voucher',
      },
      STOCK_JOURNAL: {
        id: 'DEFAULT_INVENTORY_VOUCHER',
        name: 'Default Template — Inventory Voucher (Stock Journal)',
        sheet: 'Inventory Voucher',
      },
    }

    const vTypeBySub: Partial<Record<DocumentSubType, TallyVoucherType>> = {
      GST_SALES_INVOICE: 'Sales',
      SALES_INVOICE: 'Sales',
      SERVICE_INVOICE: 'Sales',
      EXPORT_INVOICE: 'Sales',
      RETAIL_POS_INVOICE: 'POS',
      CREDIT_NOTE: 'Credit Note',
      SALES_ORDER: 'Sales Order',
      GST_PURCHASE_INVOICE: 'Purchase',
      PURCHASE_INVOICE: 'Purchase',
      EXPENSE_PURCHASE_BILL: 'Purchase',
      DEBIT_NOTE: 'Debit Note',
      PURCHASE_ORDER: 'Purchase Order',
      PAYMENT_VOUCHER: 'Payment',
      RECEIPT_VOUCHER: 'Receipt',
      CONTRA_VOUCHER: 'Contra',
      JOURNAL_VOUCHER: 'Journal',
      DELIVERY_CHALLAN: 'Stock Journal',
      JOB_WORK_CHALLAN: 'Stock Journal',
      STOCK_JOURNAL: 'Stock Journal',
    }

    mutateDocument(docId, (doc) => {
      const tpl = templateMap[nextSubType] || {
        id: 'DEFAULT_ACCOUNTING_VOUCHER_ITEM' as const,
        name: 'Default Template — Accounting Voucher (Item / Tax Invoice & GST)',
        sheet: 'Accounting Voucher',
      }
      const nextVType = vTypeBySub[nextSubType]
      const updatedVouchers = nextVType
        ? doc.vouchers.map((v) => ({
            ...v,
            voucherType: nextVType,
            salesOrPurchaseLedger:
              nextVType === 'Purchase' ? 'Purchase' : nextVType === 'Sales' ? 'Sales' : v.salesOrPurchaseLedger,
            cgstLedger: nextVType === 'Purchase' ? 'Input CGST' : nextVType === 'Sales' ? 'Output CGST' : v.cgstLedger,
            sgstLedger: nextVType === 'Purchase' ? 'Input SGST' : nextVType === 'Sales' ? 'Output SGST' : v.sgstLedger,
            igstLedger: nextVType === 'Purchase' ? 'Input IGST' : nextVType === 'Sales' ? 'Output IGST' : v.igstLedger,
          }))
        : doc.vouchers

      return {
        ...doc,
        subType: nextSubType,
        canExportToTally: nextSubType !== 'UNKNOWN',
        cannotExportReason: nextSubType === 'UNKNOWN' ? 'Excluded by user.' : undefined,
        selectedTemplateId: tpl.id,
        selectedTemplateName: tpl.name,
        selectedSheetName: tpl.sheet,
        vouchers: updatedVouchers,
      }
    })
  }

  function confirmCompanyRole(docId: string, vIdx: number, role: 'Purchase' | 'Sales') {
    mutateDocument(docId, (doc) => {
      const nextSubType: DocumentSubType = role === 'Purchase' ? 'GST_PURCHASE_INVOICE' : 'GST_SALES_INVOICE'
      const nextVouchers = doc.vouchers.map((v, idx) => {
        if (idx !== vIdx) return v
        const targetParty = role === 'Purchase' ? v.supplierName || v.partyName.value : v.buyerName || v.partyName.value
        const targetGstin = role === 'Purchase' ? v.supplierGstin || v.partyGstin.value : v.buyerGstin || v.partyGstin.value
        return {
          ...v,
          voucherType: role,
          needsCompanyConfirmation: false,
          salesOrPurchaseLedger: role,
          cgstLedger: role === 'Purchase' ? 'Input CGST' : 'Output CGST',
          sgstLedger: role === 'Purchase' ? 'Input SGST' : 'Output SGST',
          igstLedger: role === 'Purchase' ? 'Input IGST' : 'Output IGST',
          partyName: { ...v.partyName, value: targetParty, confidence: 95, status: 'verified' as const },
          partyLedgerName: { ...v.partyLedgerName, value: targetParty, confidence: 95, status: 'verified' as const },
          partyGstin: { ...v.partyGstin, value: targetGstin },
        }
      })
      return {
        ...doc,
        subType: nextSubType,
        family: role === 'Purchase' ? 'PURCHASE_DOCUMENT' : 'SALES_DOCUMENT',
        vouchers: nextVouchers,
        issues: doc.issues.filter((iss) => iss.code !== 'AMBIGUOUS_CLASSIFICATION'),
      }
    })
    setStatusMsg(`Confirmed invoice as ${role} Voucher for your accounting company.`)
  }

  function confirmChallanTreatment(docId: string, mode: 'STOCK_JOURNAL' | 'SALES_ORDER' | 'PURCHASE_ORDER' | 'EXCLUDE') {
    if (mode === 'EXCLUDE') {
      void changeDocumentSubType(docId, 'UNKNOWN')
      setStatusMsg('Excluded Delivery Challan from TallyPrime export.')
      return
    }
    mutateDocument(docId, (doc) => {
      const isOrder = mode === 'SALES_ORDER' || mode === 'PURCHASE_ORDER'
      const vType: TallyVoucherType = mode === 'STOCK_JOURNAL' ? 'Stock Journal' : mode === 'SALES_ORDER' ? 'Sales Order' : 'Purchase Order'
      return {
        ...doc,
        subType: isOrder ? mode : 'STOCK_JOURNAL',
        family: isOrder ? (mode === 'SALES_ORDER' ? 'SALES_DOCUMENT' : 'PURCHASE_DOCUMENT') : 'OTHER_ACCOUNTING',
        selectedTemplateId: isOrder ? 'DEFAULT_ORDER_VOUCHER' : 'DEFAULT_INVENTORY_VOUCHER',
        selectedTemplateName: isOrder
          ? 'Default Template — Order Voucher (Sales Order / Purchase Order)'
          : 'Default Template — Inventory Voucher (Stock Journal)',
        selectedSheetName: isOrder ? 'Order Voucher' : 'Inventory Voucher',
        vouchers: doc.vouchers.map((v) => ({
          ...v,
          voucherType: vType,
          challanConfirmed: true,
        })),
        issues: doc.issues.filter((iss) => iss.code !== 'NON_LIABILITY_CHALLAN'),
      }
    })
    setStatusMsg(`Confirmed Delivery Challan mapping (${mode === 'STOCK_JOURNAL' ? 'Stock Journal Movement' : mode}).`)
  }

  function applyStatementYear(docId: string, yearStr: string) {
    const yr = Number(yearStr.trim())
    if (!Number.isInteger(yr) || yr < 1990 || yr > 2100) {
      setError('Enter a valid 4-digit statement year between 1990 and 2100.')
      return
    }
    setError('')
    mutateDocument(docId, (doc) => {
      if (!doc.bankStatement) return doc
      return {
        ...doc,
        bankStatement: applyConfirmedStatementYear(doc.bankStatement, yr),
        issues: doc.issues.filter((iss) => iss.code !== 'MISSING_STATEMENT_YEAR'),
      }
    })
    setStatusMsg(`Applied statement year ${yr} to all bank transaction dates.`)
  }

  async function generateAndDownloadTallyExcel() {
    if (!analysis || !canDownload) return
    setBusy(true)
    setError('')
    setStatusMsg('')

    try {
      const res = await fetch('/api/convert/tally/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documents: analysis.documents,
          templateFormatMode,
          includeCompanionMasters,
          saveLearnedMappings,
        }),
      })

      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(classifyConversionError(new Error(body.error || 'Could not generate TallyPrime Excel workbook.'), res.status))
      }

      const summaryHdr = res.headers.get('X-Tally-Summary')
      if (summaryHdr) {
        try {
          setExportSummary(JSON.parse(decodeURIComponent(summaryHdr)))
        } catch {
          // ignore
        }
      }

      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      const base = queuedFiles.length === 1 ? queuedFiles[0].name.replace(/\.[^.]+$/, '') : 'tallyprime-batch'
      a.download = `${base}-tallyprime.xlsx`
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)

      setUsed((u) => u + 1)
      setTallyStep(5)
      setStatusMsg(`Generated official TallyPrime workbook "${base}-tallyprime.xlsx". Uploaded files were cleared from memory.`)
    } catch (err) {
      setError(classifyConversionError(err))
    } finally {
      setBusy(false)
    }
  }

  async function removeLearnedMapping(id: string) {
    const res = await fetch(`/api/convert/tally/mappings?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
    if (res.ok) {
      setSavedMappings((prev) => prev.filter((m) => m.id !== id))
    }
  }

  // ==================== CLASSIC RAW MODE HANDLERS ====================

  async function processRawFile(file: File) {
    if (!canUse || quotaReached) {
      setError(quotaReached ? `Monthly quota (${limit}) reached.` : 'Permission denied.')
      return
    }
    lastRawFileRef.current = file
    const ctrl = new AbortController()
    abortCtrlRef.current = ctrl
    const startedMs = Date.now()
    setElapsedSec(0)
    const elapsedTimer = setInterval(() => {
      setElapsedSec(Math.max(1, Math.round((Date.now() - startedMs) / 1000)))
    }, 500)

    setError('')
    setStatusMsg('')
    setBusy(true)
    setPreviewData(null)
    setProgress({
      stage: 'preparing',
      fileIndex: 0,
      totalFiles: 1,
      fileName: file.name,
      pageNumber: 0,
      totalPages: 1,
      percent: 6,
      message: `Preparing ${file.name}...`,
    })

    try {
      let res: Response
      if (isHybridBrowserExtractable(file)) {
        const extracted = await extractFilesInBrowserHybrid([file], {
          signal: ctrl.signal,
          onProgress: (ev) => setProgress(ev),
        })
        const extFile = extracted.preExtractedFiles[0]
        if (!extFile || extFile.pages.length === 0) {
          throw new Error('No readable content or tables found in the uploaded file.')
        }
        const extractedTables = extFile.pages.flatMap((p) => p.tables)
        const sheetsToBuild =
          extractedTables.length > 0
            ? extractedTables
            : extFile.pages
                .map((p) => ({
                  name: `Page ${p.pageNumber}`,
                  headers: p.textLines[0]?.cells.length > 1 ? p.textLines[0].cells.map((c) => c.text) : ['Extracted Content'],
                  rows: (p.textLines[0]?.cells.length > 1 ? p.textLines.slice(1) : p.textLines).map((l) =>
                    l.cells.length > 1 ? l.cells.map((c) => c.text) : [l.fullText],
                  ),
                }))
                .filter((s) => s.rows.length > 0)

        if (sheetsToBuild.length === 0) {
          throw new Error('Could not detect any structured rows or readable lines in this document.')
        }

        setProgress({
          stage: 'analyzing',
          fileIndex: 0,
          totalFiles: 1,
          fileName: file.name,
          pageNumber: extFile.pages.length,
          totalPages: extFile.pages.length,
          percent: 90,
          message: 'Generating Excel workbook on server...',
        })

        res = await fetch('/api/convert', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: ctrl.signal,
          body: JSON.stringify({
            preExtractedSheets: sheetsToBuild,
            fileType: extFile.fileType,
            fileSizeBytes: file.size,
            mode: previewMode ? 'preview' : 'download',
          }),
        })
      } else {
        const fd = new FormData()
        fd.append('file', file)
        fd.append('mode', previewMode ? 'preview' : 'download')
        res = await fetch('/api/convert', { method: 'POST', body: fd, signal: ctrl.signal })
      }

      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(classifyConversionError(new Error(body.error || 'Conversion failed.'), res.status))
      }
      if (previewMode) {
        const data = await res.json()
        setPreviewData({ fileType: data.fileType, fileSizeBytes: file.size, sheets: data.sheets })
        setActiveSheetIdx(0)
        setStatusMsg(`Extracted ${data.sheets.length} sheet(s) from ${data.fileType}. Review or edit cells below, then download.`)
      } else {
        const blob = await res.blob()
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        const baseName = file.name.replace(/\.[^.]+$/, '') || 'converted-data'
        a.download = `${baseName}.xlsx`
        document.body.appendChild(a)
        a.click()
        a.remove()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
        setUsed((u) => u + 1)
        setStatusMsg(`Converted and downloaded "${baseName}.xlsx" in ${((Date.now() - startedMs) / 1000).toFixed(1)}s.`)
      }
    } catch (e) {
      const msg = classifyConversionError(e)
      if (msg === 'CANCELLED') {
        setStatusMsg('Conversion cancelled.')
      } else {
        setError(msg)
      }
    } finally {
      clearInterval(elapsedTimer)
      abortCtrlRef.current = null
      setBusy(false)
      setProgress(null)
      if (rawInputRef.current) rawInputRef.current.value = ''
    }
  }

  async function downloadEditedRawPreview() {
    if (!previewData) return
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/convert/build', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(previewData),
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.error || 'Could not generate Excel file.')
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'converted-data.xlsx'
      a.click()
      URL.revokeObjectURL(url)
      setUsed((u) => u + 1)
      setStatusMsg('Downloaded edited Excel workbook (.xlsx).')
      setPreviewData(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Download failed.')
    } finally {
      setBusy(false)
    }
  }

  const activeDoc = analysis?.documents.find((d) => d.id === selectedDocId) || analysis?.documents[0] || null
  const activeSheet = previewData?.sheets[activeSheetIdx]

  return (
    <div className="convert-stack">
      {/* Quota & Engine Switcher Banner */}
      <section className="section-card quota-banner">
        <div>
          <h2>Monthly Conversion Quota</h2>
          <p data-testid="convert-quota-text">
            {limit !== null ? `${used} of ${limit} used this month` : `${used} used this month (Unlimited)`}
          </p>
          {limit !== null && (
            <div className="quota-track">
              <span style={{ width: `${quotaPct}%`, background: quotaReached ? '#DC2626' : '#0B4F4A' }} />
            </div>
          )}
        </div>
        <div className="quota-controls">
          <div className="tally-mode-tabs">
            <button
              type="button"
              className={`tally-mode-btn ${engineMode === 'TALLY' ? 'active' : ''}`}
              onClick={() => setEngineMode('TALLY')}
            >
              {icon('account_balance')} TallyPrime AI Accounting
            </button>
            <button
              type="button"
              className={`tally-mode-btn ${engineMode === 'RAW' ? 'active' : ''}`}
              onClick={() => setEngineMode('RAW')}
            >
              {icon('table_rows')} Raw Table Extractor
            </button>
          </div>
          {quotaReached && (
            <Link href="/upgrade" className="primary-button">
              {icon('workspace_premium')} Upgrade limit
            </Link>
          )}
        </div>
      </section>

      {error && (
        <div className="action-error" role="alert" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            {icon('error')} <span>{error}</span>
          </span>
          {!busy && ((engineMode === 'TALLY' && queuedFiles.length > 0) || (engineMode === 'RAW' && lastRawFileRef.current)) && (
            <button
              type="button"
              className="map-button"
              onClick={() => {
                if (engineMode === 'TALLY') void runTallyAnalysis()
                else if (lastRawFileRef.current) void processRawFile(lastRawFileRef.current)
              }}
            >
              {icon('refresh')} Retry
            </button>
          )}
        </div>
      )}
      {statusMsg && (
        <div className="auth-success" role="status">
          {icon('check_circle')} <span>{statusMsg}</span>
        </div>
      )}

      {/* ==================== ENGINE MODE 1: TALLYPRIME INTELLIGENT ENGINE ==================== */}
      {engineMode === 'TALLY' && (
        <>
          <div className="tally-stepper">
            {[
              { step: 1 as const, label: 'Upload Documents' },
              { step: 2 as const, label: 'AI Analysis' },
              { step: 3 as const, label: 'Review & Correct' },
              { step: 4 as const, label: 'Generate Excel' },
              { step: 5 as const, label: 'Download & Import' },
            ].map((s) => {
              const unlocked = s.step === 1 || (s.step <= 4 && Boolean(analysis)) || (s.step === 5 && Boolean(exportSummary))
              return (
                <button
                  key={s.step}
                  type="button"
                  disabled={!unlocked}
                  className={`tally-step-pill ${tallyStep === s.step ? 'current' : tallyStep > s.step && unlocked ? 'done' : ''}`}
                  onClick={() => unlocked && setTallyStep(s.step)}
                >
                  <span className="tally-step-num">{s.step}</span>
                  <span>{s.label}</span>
                </button>
              )
            })}
          </div>

          {/* STEP 1: UPLOAD DOCUMENTS */}
          {tallyStep === 1 && (
            <section className="section-card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="section-card-head">
                <div>
                  <h2>Step 1 — Upload Business &amp; Accounting Documents</h2>
                  <p>
                    Upload single or batch files (up to 60 files: GST invoices, purchase bills, multi-page PDFs, bank statements, vouchers,
                    ledger/stock lists, scanned photos, DOCX, XLSX, CSV).
                  </p>
                </div>
                <button
                  type="button"
                  className="map-button"
                  onClick={() => setShowSavedMappings((v) => !v)}
                >
                  {icon('hub')} Saved Ledgers ({savedMappings.length})
                </button>
              </div>

              {showSavedMappings && (
                <div className="tally-voucher-box">
                  <strong>Workspace-Confirmed Ledger Mappings (Isolated to your workspace)</strong>
                  {savedMappings.length === 0 ? (
                    <p style={{ margin: 0, fontSize: '12px', color: '#5F6F6B' }}>
                      No confirmed mappings saved yet. Mappings confirmed during Step 3 review are remembered automatically for future uploads.
                    </p>
                  ) : (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Kind</th>
                            <th>Extracted Name / Pattern</th>
                            <th>Confirmed Tally Ledger</th>
                            <th>GSTIN</th>
                            <th>Used</th>
                            <th>Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {savedMappings.slice(0, 20).map((m) => (
                            <tr key={m.id}>
                              <td>{m.mappingKind}</td>
                              <td>{m.sourceDisplay}</td>
                              <td><strong>{m.targetLedgerName}</strong></td>
                              <td>{m.gstin || '—'}</td>
                              <td>{m.confirmCount}x</td>
                              <td>
                                <button type="button" className="map-button" onClick={() => removeLearnedMapping(m.id)}>
                                  Remove
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              <div className="tally-options-grid">
                <label>
                  <span>Your Company Name (Sales vs Purchase Detection)</span>
                  <input
                    type="text"
                    value={workspaceCompany}
                    placeholder="e.g. Trackzy Traders Pvt Ltd"
                    onChange={(e) => setWorkspaceCompany(e.target.value)}
                  />
                </label>
                <label>
                  <span>TallyPrime Target Format</span>
                  <select
                    value={templateFormatMode}
                    onChange={(e) => setTemplateFormatMode(e.target.value as TallyTemplateFormatMode)}
                  >
                    <option value="DEFAULT_TEMPLATE">TallyPrime 4.x / 5.x / 6.x Default Template (Recommended)</option>
                    <option value="MULTI_COLUMN_SALES">Sales Multi-Column Mapping Template</option>
                  </select>
                </label>
                <label>
                  <span>Companion Master Sheets</span>
                  <select
                    value={includeCompanionMasters ? 'YES' : 'NO'}
                    onChange={(e) => setIncludeCompanionMasters(e.target.value === 'YES')}
                  >
                    <option value="NO">Vouchers / Detected Sheet Only</option>
                    <option value="YES">Also include Party Ledger &amp; Stock Item Master tabs</option>
                  </select>
                </label>
              </div>

              <div
                className={`dropzone-card ${dragOver ? 'dropzone-active' : ''} ${quotaReached ? 'dropzone-disabled' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault()
                  if (!quotaReached && !busy) setDragOver(true)
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragOver(false)
                  if (!quotaReached && !busy) addFilesToBatch(e.dataTransfer.files)
                }}
              >
                <span className="dropzone-icon">{icon(busy ? 'hourglass_top' : 'document_scanner')}</span>
                <h2>{busy ? 'Running AI Document Understanding…' : 'Drop 1 or multiple invoices, statements, or masters'}</h2>
                <p>
                  Supports <strong>PDF</strong> (single/multi-page/multi-invoice/scanned), <strong>JPG, PNG, WEBP, BMP, TIFF, AVIF</strong>{' '}
                  (auto-rotation + OCR), <strong>DOCX, DOC, XLSX, XLS, CSV, TXT</strong> · Max {maxUploadMb} MB per file
                </p>
                <p className="privacy-note">
                  {icon('verified_user')} Zero-retention processing: files are parsed in RAM and discarded immediately after analysis.
                </p>
                <input
                  ref={tallyInputRef}
                  type="file"
                  multiple
                  aria-label="Upload accounting documents for TallyPrime conversion"
                  accept=".jpg,.jpeg,.png,.webp,.bmp,.tif,.tiff,.avif,.pdf,.csv,.tsv,.doc,.docx,.xls,.xlsx,.txt"
                  disabled={busy || quotaReached || !canUse}
                  onChange={(e) => addFilesToBatch(e.target.files)}
                />

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', justifyContent: 'center' }}>
                  <button
                    type="button"
                    className="map-button"
                    disabled={busy || quotaReached || !canUse}
                    onClick={() => tallyInputRef.current?.click()}
                  >
                    {icon('add_circle')} Add Files ({queuedFiles.length})
                  </button>
                  <button
                    type="button"
                    className="primary-button"
                    disabled={busy || quotaReached || !canUse || queuedFiles.length === 0}
                    onClick={runTallyAnalysis}
                  >
                    {icon('psychology')} {busy ? 'Analyzing Accounting Data…' : `Analyze ${queuedFiles.length || ''} File(s)`}
                  </button>
                  {busy && (
                    <button
                      type="button"
                      className="map-button"
                      onClick={cancelActiveConversion}
                    >
                      {icon('cancel')} Cancel
                    </button>
                  )}
                </div>

                {busy && progress && (
                  <div className="convert-progress-card" role="status" aria-live="polite">
                    <div className="convert-progress-top">
                      <strong>{progress.message}</strong>
                      <span>{progress.percent}%</span>
                    </div>
                    <div className="convert-progress-bar">
                      <div className="convert-progress-fill" style={{ width: `${Math.max(4, Math.min(100, progress.percent))}%` }} />
                    </div>
                    <div className="convert-progress-meta">
                      <span>
                        File {progress.fileIndex + 1}/{progress.totalFiles}
                        {progress.totalPages > 1 ? ` · Page ${progress.pageNumber}/${progress.totalPages}` : ''}
                      </span>
                      <span>
                        Elapsed {elapsedSec}s
                        {progress.percent >= 15 && progress.percent < 95 && elapsedSec >= 2
                          ? ` · Est. ~${Math.max(1, Math.round(((100 - progress.percent) / progress.percent) * elapsedSec))}s left`
                          : ''}
                      </span>
                    </div>
                  </div>
                )}

                {queuedFiles.length > 0 && (
                  <div className="tally-file-chips">
                    {queuedFiles.map((f, idx) => (
                      <span key={`${f.name}-${idx}`} className="tally-file-chip">
                        {f.name} ({Math.max(1, Math.round(f.size / 1024))} KB)
                        <button
                          type="button"
                          aria-label={`Remove ${f.name}`}
                          onClick={() => setQueuedFiles((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* STEP 2: AI DOCUMENT ANALYSIS */}
          {tallyStep === 2 && analysis && (
            <section className="section-card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="section-card-head">
                <div>
                  <h2>Step 2 — AI Document Understanding &amp; Template Selection</h2>
                  <p>
                    Detected {analysis.summary.totalDocuments} logical document(s) across {analysis.summary.totalFiles} file(s) ·{' '}
                    {analysis.summary.totalVouchers} voucher(s) · {analysis.summary.totalBankTransactions} bank txns ·{' '}
                    {analysis.summary.totalMasters} master rows
                  </p>
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button type="button" className="map-button" onClick={() => setTallyStep(1)}>
                    {icon('arrow_back')} Back to Upload
                  </button>
                  <button type="button" className="primary-button" onClick={() => setTallyStep(3)}>
                    Review &amp; Edit Data {icon('arrow_forward')}
                  </button>
                </div>
              </div>

              <div className="tally-doc-grid">
                {analysis.documents.map((doc) => {
                  const errCnt = doc.issues.filter((i) => i.severity === 'error').length
                  const warnCnt = doc.issues.filter((i) => i.severity === 'warning').length
                  return (
                    <div
                      key={doc.id}
                      className={`tally-doc-card ${activeDoc?.id === doc.id ? 'selected' : ''}`}
                      onClick={() => setSelectedDocId(doc.id)}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                        <strong style={{ fontSize: '13px', color: '#10302C', wordBreak: 'break-word' }}>{doc.title}</strong>
                        <span className={confidenceClass(doc.classificationConfidence)}>{doc.classificationConfidence}% AI Conf</span>
                      </div>
                      <div style={{ fontSize: '11px', color: '#5F6F6B' }}>
                        Source: <strong>{doc.sourceFileName}</strong> ({doc.sourceFileType}, p.{doc.pageRange[0]}
                        {doc.pageRange[1] > doc.pageRange[0] ? `–${doc.pageRange[1]}` : ''})
                        {doc.rotationAppliedDeg ? ` · Auto-rotated ${doc.rotationAppliedDeg}°` : ''}
                        {doc.ocrAvgConfidence !== null ? ` · OCR ${doc.ocrAvgConfidence}%` : ''}
                      </div>
                      <div>
                        <label style={{ fontSize: '10.5px', fontWeight: 700, color: '#314944', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                          Detected Classification (click to override):
                          <select
                            value={doc.subType}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => void changeDocumentSubType(doc.id, e.target.value as DocumentSubType)}
                            style={{ padding: '5px 7px', borderRadius: '6px', border: '1px solid #DED8CC', fontSize: '11.5px' }}
                          >
                            {SUBTYPE_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                      <div style={{ fontSize: '11px', color: '#0B4F4A', background: '#F4FAF8', padding: '7px 9px', borderRadius: '7px' }}>
                        Template: <strong>{doc.selectedSheetName}</strong> ({doc.selectedTemplateName})
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                        {doc.bankStatement ? (
                          <>
                            <span className="tally-badge tally-badge-info">
                              {doc.bankStatement.bankName || 'Bank Account'}
                              {doc.bankStatement.accountNumber ? ` ****${doc.bankStatement.accountNumber.slice(-4)}` : ''}
                            </span>
                            <span className="tally-badge tally-badge-ok">
                              {doc.bankStatement.transactions.length} Statement Txn(s)
                            </span>
                            {doc.bankStatement.openingBalance !== null && doc.bankStatement.closingBalance !== null && (
                              <span className="tally-badge tally-badge-info">
                                Bal: {doc.bankStatement.openingBalance.toFixed(2)} → {doc.bankStatement.closingBalance.toFixed(2)}
                              </span>
                            )}
                          </>
                        ) : (
                          <>
                            {doc.detectedPartyName && <span className="tally-badge tally-badge-info">Party: {doc.detectedPartyName}</span>}
                            {doc.vouchers.length > 0 && <span className="tally-badge tally-badge-ok">{doc.vouchers.length} Voucher(s)</span>}
                          </>
                        )}
                        {errCnt > 0 && <span className="tally-badge tally-badge-err">{errCnt} Error(s)</span>}
                        {warnCnt > 0 && <span className="tally-badge tally-badge-warn">{warnCnt} Warning(s)</span>}
                      </div>
                      {!doc.canExportToTally && doc.cannotExportReason && (
                        <div className="tally-issue-row error" style={{ marginTop: '4px' }}>
                          <span>{doc.cannotExportReason}</span>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </section>
          )}

          {/* STEP 3: REVIEW & EDIT EXTRACTED DATA */}
          {tallyStep === 3 && analysis && (
            <section className="section-card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="section-card-head">
                <div>
                  <h2>Step 3 — Accounting Verification &amp; Human Review</h2>
                  <p>
                    Inspect confidence scores, resolve flagged discrepancies or missing fields, and confirm Tally ledgers before export.
                  </p>
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {activeDoc && previewUrls[activeDoc.sourceFileName] && (
                    <button
                      type="button"
                      className="map-button"
                      onClick={() => setShowOriginalPreview((s) => !s)}
                    >
                      {icon(showOriginalPreview ? 'visibility_off' : 'visibility')} {showOriginalPreview ? 'Hide Original' : 'Show Original'}
                    </button>
                  )}
                  <button type="button" className="map-button" onClick={() => setTallyStep(2)}>
                    {icon('arrow_back')} Back to Analysis
                  </button>
                  <button type="button" className="primary-button" onClick={() => setTallyStep(4)}>
                    Continue to Generate {icon('arrow_forward')}
                  </button>
                </div>
              </div>

              {analysis.documents.length > 1 && (
                <div className="report-range">
                  {analysis.documents.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      className={activeDoc?.id === d.id ? 'range-active' : ''}
                      onClick={() => setSelectedDocId(d.id)}
                    >
                      {d.title.slice(0, 28)} ({d.issues.length})
                    </button>
                  ))}
                </div>
              )}

              {activeDoc && (
                <div className={showOriginalPreview && previewUrls[activeDoc.sourceFileName] ? 'tally-review-split' : undefined}>
                  {showOriginalPreview && previewUrls[activeDoc.sourceFileName] && (
                    <aside className="tally-preview-pane" data-testid="original-document-preview">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                        <strong style={{ fontSize: '12px', color: '#0B4F4A' }}>
                          Original: {activeDoc.sourceFileName}
                        </strong>
                        {activeDoc.sourceFileType === 'IMAGE' && (
                          <button
                            type="button"
                            className="map-button"
                            style={{ padding: '4px 8px', fontSize: '11px' }}
                            onClick={() => setZoomOriginalPreview((z) => !z)}
                          >
                            {zoomOriginalPreview ? 'Fit Width' : 'Zoom 1.5x'}
                          </button>
                        )}
                      </div>
                      <div className="tally-preview-frame">
                        {activeDoc.sourceFileType === 'PDF' ? (
                          <iframe
                            src={previewUrls[activeDoc.sourceFileName].url}
                            title={`Original document ${activeDoc.sourceFileName}`}
                          />
                        ) : (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={previewUrls[activeDoc.sourceFileName].url}
                            alt={`Original ${activeDoc.sourceFileName}`}
                            style={zoomOriginalPreview ? { width: '150%', maxWidth: 'none' } : undefined}
                          />
                        )}
                      </div>
                    </aside>
                  )}

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', minWidth: 0 }}>
                  {/* Validation Issues Panel */}
                  {activeDoc.issues.length > 0 ? (
                    <div className="tally-issue-list">
                      {activeDoc.issues.map((iss) => (
                        <div key={iss.id} className={`tally-issue-row ${iss.severity}`}>
                          {icon(iss.severity === 'error' ? 'gpp_bad' : 'warning')}
                          <div>
                            <strong>{iss.title}:</strong> {iss.message}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="tally-issue-row info">
                      {icon('verified')}
                      <div>All arithmetic checks, GST consistency, and double-entry Dr/Cr balances passed cleanly.</div>
                    </div>
                  )}

                  {/* Delivery Challan / Movement Confirmation Banner */}
                  {(activeDoc.subType === 'DELIVERY_CHALLAN' || activeDoc.subType === 'JOB_WORK_CHALLAN') && (
                    <div className="tally-action-banner warn" data-testid="challan-confirmation-banner">
                      <strong>Delivery Challan Movement Gate ({activeDoc.vouchers[0]?.challanDirection || 'UNKNOWN'} Goods Movement):</strong>
                      <span>
                        Delivery Challans move stock without GST liability. Verify handwritten details against the original photo, then confirm how to export:
                      </span>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        <button type="button" className="primary-button" onClick={() => confirmChallanTreatment(activeDoc.id, 'STOCK_JOURNAL')}>
                          Confirm Stock Journal (Movement Only)
                        </button>
                        <button type="button" className="map-button" onClick={() => confirmChallanTreatment(activeDoc.id, 'SALES_ORDER')}>
                          Convert to Sales Order
                        </button>
                        <button type="button" className="map-button" onClick={() => confirmChallanTreatment(activeDoc.id, 'PURCHASE_ORDER')}>
                          Convert to Purchase Order
                        </button>
                        <button type="button" className="map-button" onClick={() => confirmChallanTreatment(activeDoc.id, 'EXCLUDE')}>
                          Hold / Exclude
                        </button>
                      </div>
                    </div>
                  )}

                  {/* VOUCHER EDITOR */}
                  {!activeDoc.bankStatement && activeDoc.vouchers.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                      {activeDoc.vouchers.map((v, vIdx) => (
                        <div key={v.id} className="tally-voucher-box">
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                            <strong style={{ fontSize: '13.5px', color: '#0B4F4A' }}>
                              Voucher #{vIdx + 1}: {v.voucherType} — {v.voucherNumber.value || '(No Number)'}
                            </strong>
                            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                              <span className={confidenceClass(v.voucherNumber.confidence)}>No: {v.voucherNumber.confidence}%</span>
                              <span className={confidenceClass(v.voucherDate.confidence)}>Date: {v.voucherDate.confidence}%</span>
                              <span className={confidenceClass(v.partyName.confidence)}>Party: {v.partyName.confidence}%</span>
                              <span className={confidenceClass(v.grandTotal.confidence)}>Total: {v.grandTotal.confidence}%</span>
                              {v.isDuplicateInBatch && <span className="tally-badge tally-badge-err">Batch Duplicate</span>}
                              {v.isDuplicateInHistory && <span className="tally-badge tally-badge-warn">In History</span>}
                            </div>
                          </div>

                          {v.needsCompanyConfirmation && (
                            <div className="tally-action-banner warn" data-testid="company-role-banner">
                              <strong>Confirm Your Accounting Company Role (Purchase vs Sales):</strong>
                              <span>
                                Supplier: <strong>{v.supplierName || 'Unknown'}</strong> vs Buyer: <strong>{v.buyerName || 'Unknown'}</strong>
                              </span>
                              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                <button type="button" className="primary-button" onClick={() => confirmCompanyRole(activeDoc.id, vIdx, 'Purchase')}>
                                  Confirm Purchase Invoice (My Co = {v.buyerName || 'Buyer'})
                                </button>
                                <button type="button" className="map-button" onClick={() => confirmCompanyRole(activeDoc.id, vIdx, 'Sales')}>
                                  Confirm Sales Invoice (My Co = {v.supplierName || 'Seller'})
                                </button>
                              </div>
                            </div>
                          )}

                          {(v.supplierName || v.buyerName || v.consigneeName || v.transportMode || (v.handwrittenNotes && v.handwrittenNotes.length > 0)) && (
                            <div className="tally-action-banner" style={{ fontSize: '11.5px', gap: '4px' }}>
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
                                {v.supplierName && <span><strong>Supplier:</strong> {v.supplierName}{v.supplierGstin ? ` (${v.supplierGstin})` : ''}</span>}
                                {v.buyerName && <span><strong>Billed To:</strong> {v.buyerName}{v.buyerGstin ? ` (${v.buyerGstin})` : ''}</span>}
                                {v.consigneeName && <span><strong>Shipped To:</strong> {v.consigneeName}{v.consigneeGstin ? ` [${v.consigneeGstin}]` : ''}</span>}
                                {v.transportMode && <span><strong>Transport:</strong> {v.transportMode}{v.agentName ? ` · Agent: ${v.agentName}` : ''}</span>}
                                {v.discountAmount > 0 && <span><strong>Discount:</strong> {v.discountPct ? `${v.discountPct}% · ` : ''}{v.discountAmount.toFixed(2)}</span>}
                              </div>
                              {v.handwrittenNotes && v.handwrittenNotes.length > 0 && (
                                <div style={{ color: '#92400E', fontWeight: 600 }}>
                                  Handwritten Notes (printed amounts preserved): {v.handwrittenNotes.join(' | ')}
                                </div>
                              )}
                            </div>
                          )}

                          <div className="tally-form-grid">
                            <label>
                              <span>Voucher Type *</span>
                              <select
                                value={v.voucherType}
                                onChange={(e) =>
                                  updateVoucherField(activeDoc.id, vIdx, (prev) => ({
                                    ...prev,
                                    voucherType: e.target.value as TallyVoucherType,
                                  }))
                                }
                              >
                                {VOUCHER_TYPES.map((vt) => (
                                  <option key={vt} value={vt}>
                                    {vt}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label>
                              <span>Voucher Date (YYYY-MM-DD) *</span>
                              <input
                                type="date"
                                value={v.voucherDate.value || ''}
                                onChange={(e) =>
                                  updateVoucherField(activeDoc.id, vIdx, (prev) => ({
                                    ...prev,
                                    voucherDate: { ...prev.voucherDate, value: e.target.value || null, confidence: 100, status: e.target.value ? 'verified' : 'missing' },
                                  }))
                                }
                              />
                            </label>
                            <label>
                              <span>Invoice / Voucher No *</span>
                              <input
                                value={v.voucherNumber.value}
                                onChange={(e) =>
                                  updateVoucherField(activeDoc.id, vIdx, (prev) => ({
                                    ...prev,
                                    voucherNumber: { ...prev.voucherNumber, value: e.target.value, confidence: 100, status: e.target.value ? 'verified' : 'missing' },
                                  }))
                                }
                              />
                            </label>
                            <label>
                              <span>Party Tally Ledger *</span>
                              <input
                                value={v.partyLedgerName.value}
                                onChange={(e) =>
                                  updateVoucherField(activeDoc.id, vIdx, (prev) => ({
                                    ...prev,
                                    partyLedgerName: { ...prev.partyLedgerName, value: e.target.value, confidence: 100, status: e.target.value ? 'verified' : 'missing' },
                                  }))
                                }
                              />
                            </label>
                            <label>
                              <span>Party GSTIN / UIN</span>
                              <input
                                value={v.partyGstin.value}
                                onChange={(e) =>
                                  updateVoucherField(activeDoc.id, vIdx, (prev) => ({
                                    ...prev,
                                    partyGstin: { ...prev.partyGstin, value: e.target.value.toUpperCase(), confidence: 100 },
                                  }))
                                }
                              />
                            </label>
                            <label>
                              <span>Place of Supply / State</span>
                              <input
                                value={v.placeOfSupply}
                                onChange={(e) =>
                                  updateVoucherField(activeDoc.id, vIdx, (prev) => ({ ...prev, placeOfSupply: e.target.value, partyState: e.target.value }))
                                }
                              />
                            </label>
                            <label>
                              <span>Sales / Purchase / Bank Ledger</span>
                              <input
                                value={v.salesOrPurchaseLedger}
                                onChange={(e) =>
                                  updateVoucherField(activeDoc.id, vIdx, (prev) => ({ ...prev, salesOrPurchaseLedger: e.target.value }))
                                }
                              />
                            </label>
                            <label>
                              <span>Grand Total ({v.currency}) *</span>
                              <input
                                type="number"
                                step="0.01"
                                value={v.grandTotal.value ?? ''}
                                onChange={(e) => {
                                  const num = e.target.value === '' ? null : Number(e.target.value)
                                  updateVoucherField(activeDoc.id, vIdx, (prev) => ({
                                    ...prev,
                                    grandTotal: { ...prev.grandTotal, value: num, confidence: 100, status: num ? 'verified' : 'missing' },
                                  }))
                                }}
                              />
                            </label>
                            <label>
                              <span>Taxable Subtotal</span>
                              <input
                                type="number"
                                step="0.01"
                                value={v.subtotalTaxable.value ?? ''}
                                onChange={(e) => {
                                  const num = e.target.value === '' ? null : Number(e.target.value)
                                  updateVoucherField(activeDoc.id, vIdx, (prev) => ({
                                    ...prev,
                                    subtotalTaxable: { ...prev.subtotalTaxable, value: num, confidence: 100 },
                                  }))
                                }}
                              />
                            </label>
                            <label>
                              <span>CGST ({v.cgstLedger})</span>
                              <input
                                type="number"
                                step="0.01"
                                value={v.cgstAmount.value ?? ''}
                                onChange={(e) => {
                                  const num = e.target.value === '' ? null : Number(e.target.value)
                                  updateVoucherField(activeDoc.id, vIdx, (prev) => ({
                                    ...prev,
                                    cgstAmount: { ...prev.cgstAmount, value: num, confidence: 100 },
                                  }))
                                }}
                              />
                            </label>
                            <label>
                              <span>SGST ({v.sgstLedger})</span>
                              <input
                                type="number"
                                step="0.01"
                                value={v.sgstAmount.value ?? ''}
                                onChange={(e) => {
                                  const num = e.target.value === '' ? null : Number(e.target.value)
                                  updateVoucherField(activeDoc.id, vIdx, (prev) => ({
                                    ...prev,
                                    sgstAmount: { ...prev.sgstAmount, value: num, confidence: 100 },
                                  }))
                                }}
                              />
                            </label>
                            <label>
                              <span>IGST ({v.igstLedger})</span>
                              <input
                                type="number"
                                step="0.01"
                                value={v.igstAmount.value ?? ''}
                                onChange={(e) => {
                                  const num = e.target.value === '' ? null : Number(e.target.value)
                                  updateVoucherField(activeDoc.id, vIdx, (prev) => ({
                                    ...prev,
                                    igstAmount: { ...prev.igstAmount, value: num, confidence: 100 },
                                  }))
                                }}
                              />
                            </label>
                            <label>
                              <span>Round Off</span>
                              <input
                                type="number"
                                step="0.01"
                                value={v.roundOffAmount}
                                onChange={(e) =>
                                  updateVoucherField(activeDoc.id, vIdx, (prev) => ({ ...prev, roundOffAmount: Number(e.target.value) || 0 }))
                                }
                              />
                            </label>
                            <label style={{ gridColumn: 'span 3' }}>
                              <span>Narration</span>
                              <input
                                value={v.narration}
                                onChange={(e) =>
                                  updateVoucherField(activeDoc.id, vIdx, (prev) => ({ ...prev, narration: e.target.value }))
                                }
                              />
                            </label>
                          </div>

                          {v.lineItems.length > 0 && (
                            <div className="table-wrap">
                              <table className="editable-preview-table">
                                <thead>
                                  <tr>
                                    <th>Stock Item / Particulars</th>
                                    <th>HSN/SAC</th>
                                    <th>Qty</th>
                                    <th>UOM</th>
                                    <th>Rate</th>
                                    <th>Taxable Amount</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {v.lineItems.map((li, lIdx) => (
                                    <tr key={li.id}>
                                      <td>
                                        <input
                                          value={li.itemName.value}
                                          onChange={(e) =>
                                            updateVoucherField(activeDoc.id, vIdx, (prev) => ({
                                              ...prev,
                                              lineItems: prev.lineItems.map((row, r) =>
                                                r === lIdx ? { ...row, itemName: { ...row.itemName, value: e.target.value } } : row,
                                              ),
                                            }))
                                          }
                                        />
                                      </td>
                                      <td>
                                        <input
                                          value={li.hsnSac.value}
                                          onChange={(e) =>
                                            updateVoucherField(activeDoc.id, vIdx, (prev) => ({
                                              ...prev,
                                              lineItems: prev.lineItems.map((row, r) =>
                                                r === lIdx ? { ...row, hsnSac: { ...row.hsnSac, value: e.target.value } } : row,
                                              ),
                                            }))
                                          }
                                        />
                                      </td>
                                      <td>
                                        <input
                                          type="number"
                                          step="any"
                                          value={li.billedQty.value ?? ''}
                                          onChange={(e) =>
                                            updateVoucherField(activeDoc.id, vIdx, (prev) => ({
                                              ...prev,
                                              lineItems: prev.lineItems.map((row, r) =>
                                                r === lIdx
                                                  ? { ...row, billedQty: { ...row.billedQty, value: e.target.value === '' ? null : Number(e.target.value) } }
                                                  : row,
                                              ),
                                            }))
                                          }
                                        />
                                      </td>
                                      <td>
                                        <input
                                          value={li.uom.value}
                                          onChange={(e) =>
                                            updateVoucherField(activeDoc.id, vIdx, (prev) => ({
                                              ...prev,
                                              lineItems: prev.lineItems.map((row, r) =>
                                                r === lIdx ? { ...row, uom: { ...row.uom, value: e.target.value } } : row,
                                              ),
                                            }))
                                          }
                                        />
                                      </td>
                                      <td>
                                        <input
                                          type="number"
                                          step="0.01"
                                          value={li.rate.value ?? ''}
                                          onChange={(e) =>
                                            updateVoucherField(activeDoc.id, vIdx, (prev) => ({
                                              ...prev,
                                              lineItems: prev.lineItems.map((row, r) =>
                                                r === lIdx
                                                  ? { ...row, rate: { ...row.rate, value: e.target.value === '' ? null : Number(e.target.value) } }
                                                  : row,
                                              ),
                                            }))
                                          }
                                        />
                                      </td>
                                      <td>
                                        <input
                                          type="number"
                                          step="0.01"
                                          value={li.taxableAmount.value ?? ''}
                                          onChange={(e) =>
                                            updateVoucherField(activeDoc.id, vIdx, (prev) => ({
                                              ...prev,
                                              lineItems: prev.lineItems.map((row, r) =>
                                                r === lIdx
                                                  ? {
                                                      ...row,
                                                      taxableAmount: { ...row.taxableAmount, value: e.target.value === '' ? null : Number(e.target.value) },
                                                    }
                                                  : row,
                                              ),
                                            }))
                                          }
                                        />
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* BANK STATEMENT EDITOR */}
                  {activeDoc.bankStatement && (
                    <div className="tally-voucher-box">
                      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                          <span className="tally-badge tally-badge-info" data-testid="bank-currency-badge">
                            Currency: {activeDoc.bankStatement.currency || 'INR'}
                          </span>
                          {activeDoc.bankStatement.missingStatementYear && (
                            <span className="tally-badge tally-badge-err">Statement Year Missing</span>
                          )}
                        </div>
                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11.5px', fontWeight: 700, color: '#314944' }}>
                            Statement Year:
                            <input
                              type="number"
                              min={1990}
                              max={2100}
                              data-testid="statement-year-input"
                              value={activeDoc.bankStatement.confirmedStatementYear ?? statementYearDraft}
                              onChange={(e) => setStatementYearDraft(e.target.value)}
                              style={{ width: '84px', minHeight: '30px', padding: '4px 7px', borderRadius: '7px', border: '1px solid #DED8CC' }}
                            />
                          </label>
                          <button
                            type="button"
                            className="primary-button"
                            style={{ padding: '6px 12px', fontSize: '11.5px' }}
                            data-testid="apply-statement-year-btn"
                            onClick={() =>
                              applyStatementYear(
                                activeDoc.id,
                                String(activeDoc.bankStatement?.confirmedStatementYear ?? statementYearDraft),
                              )
                            }
                          >
                            Apply Year to Dates
                          </button>
                        </div>
                      </div>

                      <div className="tally-form-grid">
                        <label>
                          <span>Bank Ledger Name (in Tally)</span>
                          <input
                            value={activeDoc.bankStatement.bankLedgerName}
                            onChange={(e) =>
                              mutateDocument(activeDoc.id, (doc) =>
                                doc.bankStatement
                                  ? { ...doc, bankStatement: { ...doc.bankStatement, bankLedgerName: e.target.value } }
                                  : doc,
                              )
                            }
                          />
                        </label>
                        <label>
                          <span>Account No</span>
                          <input value={activeDoc.bankStatement.accountNumber} readOnly />
                        </label>
                        <label>
                          <span>Opening Balance</span>
                          <input value={activeDoc.bankStatement.openingBalance ?? '—'} readOnly />
                        </label>
                        <label>
                          <span>Closing Balance</span>
                          <input value={activeDoc.bankStatement.closingBalance ?? '—'} readOnly />
                        </label>
                      </div>

                      <div className="table-wrap">
                        <table className="editable-preview-table">
                          <thead>
                            <tr>
                              <th>Date</th>
                              <th>Description</th>
                              <th>Ref / Chq</th>
                              <th>Debit</th>
                              <th>Credit</th>
                              <th>Balance</th>
                              <th>Voucher Type</th>
                              <th>Counterparty / Expense Ledger</th>
                              <th>Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {activeDoc.bankStatement.transactions.map((tx, txIdx) => (
                              <tr key={tx.id}>
                                <td>
                                  <input
                                    type="date"
                                    value={tx.date.value || ''}
                                    onChange={(e) =>
                                      mutateDocument(activeDoc.id, (doc) =>
                                        doc.bankStatement
                                          ? {
                                              ...doc,
                                              bankStatement: {
                                                ...doc.bankStatement,
                                                transactions: doc.bankStatement.transactions.map((row, idx) =>
                                                  idx === txIdx ? { ...row, date: { ...row.date, value: e.target.value || null } } : row,
                                                ),
                                              },
                                            }
                                          : doc,
                                      )
                                    }
                                  />
                                </td>
                                <td style={{ minWidth: '180px' }}>{tx.description.value}</td>
                                <td>{tx.chequeNo || tx.refNo || '—'}</td>
                                <td>{tx.debit !== null ? tx.debit.toFixed(2) : ''}</td>
                                <td>{tx.credit !== null ? tx.credit.toFixed(2) : ''}</td>
                                <td>{tx.balance !== null ? tx.balance.toFixed(2) : ''}</td>
                                <td>
                                  <select
                                    value={tx.suggestedVoucherType}
                                    onChange={(e) =>
                                      mutateDocument(activeDoc.id, (doc) =>
                                        doc.bankStatement
                                          ? {
                                              ...doc,
                                              bankStatement: {
                                                ...doc.bankStatement,
                                                transactions: doc.bankStatement.transactions.map((row, idx) =>
                                                  idx === txIdx
                                                    ? {
                                                        ...row,
                                                        suggestedVoucherType: e.target.value as typeof row.suggestedVoucherType,
                                                        needsConfirmation: false,
                                                      }
                                                    : row,
                                                ),
                                              },
                                            }
                                          : doc,
                                      )
                                    }
                                    style={{ minWidth: '120px', padding: '4px 6px', fontSize: '11px', borderRadius: '6px', border: '1px solid #DED8CC' }}
                                  >
                                    <option value="Payment">Payment</option>
                                    <option value="Receipt">Receipt</option>
                                    <option value="Contra">Contra</option>
                                    <option value="Journal">Journal</option>
                                    <option value="NEEDS_CONFIRMATION">Confirm Type</option>
                                  </select>
                                </td>
                                <td>
                                  <input
                                    value={tx.counterLedger}
                                    onChange={(e) =>
                                      mutateDocument(activeDoc.id, (doc) =>
                                        doc.bankStatement
                                          ? {
                                              ...doc,
                                              bankStatement: {
                                                ...doc.bankStatement,
                                                transactions: doc.bankStatement.transactions.map((row, idx) =>
                                                  idx === txIdx
                                                    ? { ...row, counterLedger: e.target.value, needsConfirmation: false }
                                                    : row,
                                                ),
                                              },
                                            }
                                          : doc,
                                      )
                                    }
                                  />
                                </td>
                                <td>
                                  <span className={tx.needsConfirmation ? 'tally-badge tally-badge-warn' : 'tally-badge tally-badge-ok'}>
                                    {tx.needsConfirmation ? 'Review' : 'Confirmed'}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* LEDGER MASTERS EDITOR */}
                  {activeDoc.ledgerMasters.length > 0 && (
                    <div className="table-wrap">
                      <table className="editable-preview-table">
                        <thead>
                          <tr>
                            <th>Ledger Name</th>
                            <th>Group Name</th>
                            <th>Opening Bal</th>
                            <th>Dr/Cr</th>
                            <th>GSTIN</th>
                            <th>State</th>
                            <th>Bank A/c No</th>
                            <th>IFSC</th>
                          </tr>
                        </thead>
                        <tbody>
                          {activeDoc.ledgerMasters.map((m, idx) => (
                            <tr key={m.id}>
                              <td>
                                <input
                                  value={m.name.value}
                                  onChange={(e) =>
                                    mutateDocument(activeDoc.id, (doc) => ({
                                      ...doc,
                                      ledgerMasters: doc.ledgerMasters.map((row, r) =>
                                        r === idx ? { ...row, name: { ...row.name, value: e.target.value } } : row,
                                      ),
                                    }))
                                  }
                                />
                              </td>
                              <td>
                                <input
                                  value={m.groupName.value}
                                  onChange={(e) =>
                                    mutateDocument(activeDoc.id, (doc) => ({
                                      ...doc,
                                      ledgerMasters: doc.ledgerMasters.map((row, r) =>
                                        r === idx ? { ...row, groupName: { ...row.groupName, value: e.target.value } } : row,
                                      ),
                                    }))
                                  }
                                />
                              </td>
                              <td>{m.openingBalance ?? ''}</td>
                              <td>{m.openingDrCr}</td>
                              <td>{m.gstin}</td>
                              <td>{m.state}</td>
                              <td>{m.bankAcNo}</td>
                              <td>{m.bankIfsc}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* STOCK ITEM MASTERS EDITOR */}
                  {activeDoc.stockItemMasters.length > 0 && (
                    <div className="table-wrap">
                      <table className="editable-preview-table">
                        <thead>
                          <tr>
                            <th>Stock Item Name</th>
                            <th>Group</th>
                            <th>Units</th>
                            <th>HSN/SAC</th>
                            <th>IGST %</th>
                            <th>Std Cost</th>
                            <th>Selling Price</th>
                            <th>MRP</th>
                          </tr>
                        </thead>
                        <tbody>
                          {activeDoc.stockItemMasters.map((s, idx) => (
                            <tr key={s.id}>
                              <td>
                                <input
                                  value={s.name.value}
                                  onChange={(e) =>
                                    mutateDocument(activeDoc.id, (doc) => ({
                                      ...doc,
                                      stockItemMasters: doc.stockItemMasters.map((row, r) =>
                                        r === idx ? { ...row, name: { ...row.name, value: e.target.value } } : row,
                                      ),
                                    }))
                                  }
                                />
                              </td>
                              <td>{s.groupName}</td>
                              <td>{s.units.value}</td>
                              <td>{s.hsnSac}</td>
                              <td>{s.igstRate ?? ''}</td>
                              <td>{s.stdCostRate ?? ''}</td>
                              <td>{s.stdSellingRate ?? ''}</td>
                              <td>{s.mrpRate ?? ''}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* STEP 4: GENERATE TALLY EXCEL */}
          {tallyStep === 4 && analysis && (
            <section className="section-card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="section-card-head">
                <div>
                  <h2>Step 4 — Generate Official TallyPrime Import Workbook</h2>
                  <p>Export strictly follows TallyPrime Row-1 official headers, worksheet names, and double-entry Dr/Cr rules.</p>
                </div>
                <button type="button" className="map-button" onClick={() => setTallyStep(3)}>
                  {icon('arrow_back')} Back to Review
                </button>
              </div>

              <div className="tally-voucher-box">
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 700, color: '#10302C' }}>Ready to Build:</div>
                    <p style={{ margin: '4px 0 0', fontSize: '12px', color: '#4A625C' }}>
                      {analysis.summary.exportableDocuments} exportable document(s) · {analysis.summary.totalVouchers} voucher(s) ·{' '}
                      {analysis.summary.totalMasters} master record(s)
                    </p>
                  </div>
                  <label className="preview-toggle">
                    <input
                      type="checkbox"
                      checked={saveLearnedMappings}
                      onChange={(e) => setSaveLearnedMappings(e.target.checked)}
                    />
                    <span>Save confirmed Party, Tax &amp; Bank ledger mappings to my workspace</span>
                  </label>
                </div>

                {canDownload ? (
                  <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="primary-button"
                      disabled={busy || quotaReached}
                      onClick={generateAndDownloadTallyExcel}
                    >
                      {icon('download')} {busy ? 'Generating Tally .xlsx…' : 'Generate & Download Official TallyPrime .xlsx'}
                    </button>
                  </div>
                ) : (
                  <p className="action-error">Your team role has preview-only access and cannot download Excel files.</p>
                )}
              </div>
            </section>
          )}

          {/* STEP 5: DOWNLOAD & TALLY IMPORT SUMMARY */}
          {tallyStep === 5 && (
            <section className="section-card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="section-card-head">
                <div>
                  <h2>Step 5 — TallyPrime Workbook Generated &amp; Import Guide</h2>
                  <p>Import the downloaded `.xlsx` file directly into TallyPrime without changing headers or sheet names.</p>
                </div>
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => {
                    setQueuedFiles([])
                    setPreviewUrls({})
                    setAnalysis(null)
                    setExportSummary(null)
                    setTallyStep(1)
                  }}
                >
                  {icon('upload_file')} Convert Another Batch
                </button>
              </div>

              {exportSummary && (
                <div className="tally-voucher-box">
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                    <span className="tally-badge tally-badge-ok">{exportSummary.voucherCount} Voucher(s) Exported</span>
                    <span className="tally-badge tally-badge-info">{exportSummary.ledgerMasterCount} Ledger Master(s)</span>
                    <span className="tally-badge tally-badge-info">{exportSummary.stockItemMasterCount} Stock Item Master(s)</span>
                    <span className="tally-badge tally-badge-ok">Worksheets: {exportSummary.sheetNames.join(', ')}</span>
                  </div>

                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Worksheet</th>
                          <th>Official Template</th>
                          <th>Rows</th>
                          <th>How to Import in TallyPrime</th>
                        </tr>
                      </thead>
                      <tbody>
                        {exportSummary.templatesUsed.map((t, idx) => (
                          <tr key={`${t.templateId}-${idx}`}>
                            <td><strong>{t.sheetName}</strong></td>
                            <td>{t.officialName}</td>
                            <td>{t.rowCount}</td>
                            <td><code>{t.importMenuPath}</code></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </section>
          )}
        </>
      )}

      {/* ==================== ENGINE MODE 2: CLASSIC RAW TABLE EXTRACTOR ==================== */}
      {engineMode === 'RAW' && (
        <>
          <section className="section-card" style={{ padding: '12px 16px' }}>
            <label className="preview-toggle">
              <input
                type="checkbox"
                checked={previewMode}
                onChange={(e) => setPreviewMode(e.target.checked)}
                disabled={busy}
              />
              <span>Preview &amp; edit extracted cells before download</span>
            </label>
          </section>

          <section
            className={`dropzone-card ${dragOver ? 'dropzone-active' : ''} ${quotaReached ? 'dropzone-disabled' : ''}`}
            onDragOver={(e) => {
              e.preventDefault()
              if (!quotaReached && !busy) setDragOver(true)
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragOver(false)
              if (quotaReached || busy) return
              const f = e.dataTransfer.files?.[0]
              if (f) void processRawFile(f)
            }}
          >
            <span className="dropzone-icon">{icon(busy ? 'hourglass_top' : 'upload_file')}</span>
            <h2>{busy ? 'Extracting tables & building Excel…' : 'Drop your file here, or click to select'}</h2>
            <p>
              Supported: <strong>JPG, PNG, WEBP, BMP, TIFF, AVIF</strong> (OCR), <strong>PDF</strong>,{' '}
              <strong>CSV, DOC/DOCX, XLSX/XLS, TXT</strong> · Max {maxUploadMb} MB
            </p>
            <input
              ref={rawInputRef}
              type="file"
              aria-label="Select file to convert to Excel"
              accept=".jpg,.jpeg,.png,.webp,.bmp,.tif,.tiff,.avif,.pdf,.csv,.tsv,.doc,.docx,.xls,.xlsx,.txt"
              disabled={busy || quotaReached || !canUse}
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void processRawFile(f)
              }}
            />
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', justifyContent: 'center' }}>
              <button
                type="button"
                className="primary-button"
                disabled={busy || quotaReached || !canUse}
                onClick={() => rawInputRef.current?.click()}
              >
                {icon('table_view')} {busy ? 'Converting…' : previewMode ? 'Select & Preview' : 'Select & Download .xlsx'}
              </button>
              {busy && (
                <button
                  type="button"
                  className="map-button"
                  onClick={cancelActiveConversion}
                >
                  {icon('cancel')} Cancel
                </button>
              )}
            </div>

            {busy && progress && (
              <div className="convert-progress-card" role="status" aria-live="polite">
                <div className="convert-progress-top">
                  <strong>{progress.message}</strong>
                  <span>{progress.percent}%</span>
                </div>
                <div className="convert-progress-bar">
                  <div className="convert-progress-fill" style={{ width: `${Math.max(4, Math.min(100, progress.percent))}%` }} />
                </div>
                <div className="convert-progress-meta">
                  <span>{progress.totalPages > 1 ? `Page ${progress.pageNumber}/${progress.totalPages}` : progress.fileName}</span>
                  <span>Elapsed {elapsedSec}s</span>
                </div>
              </div>
            )}
          </section>

          {previewData && activeSheet && (
            <section className="section-card">
              <div className="section-card-head">
                <div>
                  <h2>Preview &amp; Edit Before Download</h2>
                  <p>Click any cell to fix values before exporting your .xlsx workbook.</p>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button type="button" className="map-button" onClick={() => setPreviewData(null)}>
                    Discard
                  </button>
                  {canDownload && (
                    <button type="button" className="primary-button" disabled={busy} onClick={downloadEditedRawPreview}>
                      {icon('download')} {busy ? 'Building…' : 'Download .xlsx'}
                    </button>
                  )}
                </div>
              </div>
              {previewData.sheets.length > 1 && (
                <div className="report-range" style={{ marginBottom: '12px' }}>
                  {previewData.sheets.map((s, idx) => (
                    <button
                      type="button"
                      key={`${s.name}-${idx}`}
                      className={idx === activeSheetIdx ? 'range-active' : ''}
                      onClick={() => setActiveSheetIdx(idx)}
                    >
                      {s.name}
                    </button>
                  ))}
                </div>
              )}
              <div className="table-wrap">
                <table className="editable-preview-table">
                  <thead>
                    <tr>
                      {activeSheet.headers.map((h, colIdx) => (
                        <th key={colIdx}>
                          <input
                            value={h}
                            onChange={(e) => {
                              const val = e.target.value
                              setPreviewData((prev) => {
                                if (!prev) return prev
                                const nextSheets = [...prev.sheets]
                                const nextHeaders = [...nextSheets[activeSheetIdx].headers]
                                nextHeaders[colIdx] = val
                                nextSheets[activeSheetIdx] = { ...nextSheets[activeSheetIdx], headers: nextHeaders }
                                return { ...prev, sheets: nextSheets }
                              })
                            }}
                          />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {activeSheet.rows.map((row, rowIdx) => (
                      <tr key={rowIdx}>
                        {activeSheet.headers.map((_, colIdx) => (
                          <td key={colIdx}>
                            <input
                              value={row[colIdx] ?? ''}
                              onChange={(e) => {
                                const val = e.target.value
                                setPreviewData((prev) => {
                                  if (!prev) return prev
                                  const nextSheets = [...prev.sheets]
                                  const nextRows = nextSheets[activeSheetIdx].rows.map((r) => [...r])
                                  nextRows[rowIdx][colIdx] = val
                                  nextSheets[activeSheetIdx] = { ...nextSheets[activeSheetIdx], rows: nextRows }
                                  return { ...prev, sheets: nextSheets }
                                })
                              }}
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}
