import crypto from 'node:crypto'
import {
  applyConfirmedStatementYear,
  bankTransactionsToVouchers,
  extractAccountingDataFromDocument,
  rebuildVoucherLedgerEntries,
} from '@/lib/tally/accounting-extractor'
import { validateAnalyzedDocuments } from '@/lib/tally/accounting-validator'
import { classifySegmentedDocument, mapSubTypeToTemplate } from '@/lib/tally/document-classifier'
import {
  extractDocumentPagesFromBuffer,
  segmentPagesIntoDocuments,
  type ExtractedPageArtifact,
} from '@/lib/tally/document-extractor'
import type { DetectedFileType } from '@/lib/convert-to-excel'
import {
  applyLearnedMappingsToDocument,
  loadTenantTallyMemory,
} from '@/lib/tally/ledger-mapper'
import type {
  AnalyzedDocument,
  DocumentSubType,
  TallyAnalysisResponse,
  TallyTemplateFormatMode,
} from '@/lib/tally/types'

export type UploadedDocInput = {
  name: string
  size: number
  buffer: Buffer
}

export type PreExtractedDocInput = {
  name: string
  fileType: DetectedFileType
  size: number
  pages: ExtractedPageArtifact[]
}

export async function analyzePreExtractedForTally(params: {
  files: PreExtractedDocInput[]
  tenantId: string
  workspaceCompanyName?: string | null
  templateFormatMode?: TallyTemplateFormatMode
}): Promise<TallyAnalysisResponse> {
  const { mappings, categoryByLayoutSig, historicalFingerprints } = await loadTenantTallyMemory(params.tenantId)
  const rawDocs: AnalyzedDocument[] = []

  for (let fIdx = 0; fIdx < params.files.length; fIdx += 1) {
    const file = params.files[fIdx]
    try {
      const segments = segmentPagesIntoDocuments(fIdx, file.name, file.fileType, file.size, file.pages)
      for (const seg of segments) {
        const learnedCategory = categoryByLayoutSig.get(seg.layoutSignature) || null
        const classification = classifySegmentedDocument(seg, {
          workspaceCompanyName: params.workspaceCompanyName,
          learnedCategoryOverride: learnedCategory,
          templateFormatMode: params.templateFormatMode,
        })
        const analyzed = extractAccountingDataFromDocument(seg, classification, params.workspaceCompanyName)
        const withLearned = applyLearnedMappingsToDocument(analyzed, mappings)
        rawDocs.push(withLearned)
      }
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Document pages could not be analyzed.'
      rawDocs.push({
        id: `err-${fIdx}-${crypto.randomUUID().slice(0, 8)}`,
        sourceFileName: file.name,
        sourceFileType: file.fileType,
        sourceFileSizeBytes: file.size,
        pageRange: [1, Math.max(1, file.pages.length)],
        layoutSignature: 'unreadable',
        family: 'UNCLASSIFIED',
        subType: 'UNKNOWN',
        classificationConfidence: 0,
        classificationReasons: [reason],
        selectedTemplateId: 'DEFAULT_ACCOUNTING_VOUCHER_BASIC',
        selectedTemplateName: 'N/A — Unreadable Document',
        selectedSheetName: 'N/A',
        title: file.name,
        detectedCompanyName: params.workspaceCompanyName || '',
        detectedPartyName: '',
        ocrAvgConfidence: 0,
        rotationAppliedDeg: 0,
        canExportToTally: false,
        cannotExportReason: reason,
        vouchers: [],
        ledgerMasters: [],
        stockItemMasters: [],
        unitMasters: [],
        godownMasters: [],
        costCentreMasters: [],
        issues: [],
        rawPreviewLines: [],
      })
    }
  }

  const validated = validateAnalyzedDocuments(rawDocs, historicalFingerprints)
  return summarizeTallyAnalysis(validated, mappings, params.workspaceCompanyName || '', params.templateFormatMode)
}

export async function analyzeDocumentsForTally(params: {
  files: UploadedDocInput[]
  tenantId: string
  workspaceCompanyName?: string | null
  templateFormatMode?: TallyTemplateFormatMode
}): Promise<TallyAnalysisResponse> {
  const { mappings, categoryByLayoutSig, historicalFingerprints } = await loadTenantTallyMemory(params.tenantId)
  const rawDocs: AnalyzedDocument[] = []

  for (let fIdx = 0; fIdx < params.files.length; fIdx += 1) {
    const file = params.files[fIdx]
    try {
      const { fileType, pages } = await extractDocumentPagesFromBuffer(file.buffer, file.name)
      const segments = segmentPagesIntoDocuments(fIdx, file.name, fileType, file.size, pages)
      for (const seg of segments) {
        const learnedCategory = categoryByLayoutSig.get(seg.layoutSignature) || null
        const classification = classifySegmentedDocument(seg, {
          workspaceCompanyName: params.workspaceCompanyName,
          learnedCategoryOverride: learnedCategory,
          templateFormatMode: params.templateFormatMode,
        })
        const analyzed = extractAccountingDataFromDocument(seg, classification, params.workspaceCompanyName)
        const withLearned = applyLearnedMappingsToDocument(analyzed, mappings)
        rawDocs.push(withLearned)
      }
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'File could not be decoded or parsed.'
      const errDocId = `err-${fIdx}-${crypto.randomUUID().slice(0, 8)}`
      rawDocs.push({
        id: errDocId,
        sourceFileName: file.name,
        sourceFileType: 'UNKNOWN',
        sourceFileSizeBytes: file.size,
        pageRange: [1, 1],
        layoutSignature: 'unreadable',
        family: 'UNCLASSIFIED',
        subType: 'UNKNOWN',
        classificationConfidence: 0,
        classificationReasons: [reason],
        selectedTemplateId: 'DEFAULT_ACCOUNTING_VOUCHER_BASIC',
        selectedTemplateName: 'N/A — Unreadable Document',
        selectedSheetName: 'N/A',
        title: file.name,
        detectedCompanyName: params.workspaceCompanyName || '',
        detectedPartyName: '',
        ocrAvgConfidence: 0,
        rotationAppliedDeg: 0,
        canExportToTally: false,
        cannotExportReason: reason,
        vouchers: [],
        ledgerMasters: [],
        stockItemMasters: [],
        unitMasters: [],
        godownMasters: [],
        costCentreMasters: [],
        issues: [],
        rawPreviewLines: [],
      })
    }
  }

  const validated = validateAnalyzedDocuments(rawDocs, historicalFingerprints)
  return summarizeTallyAnalysis(validated, mappings, params.workspaceCompanyName || '', params.templateFormatMode)
}

/**
 * Re-computes voucher ledger legs, bank voucher conversions, template assignment,
 * and accounting validations after human review edits before Excel export.
 */
export async function revalidateEditedDocuments(params: {
  documents: AnalyzedDocument[]
  tenantId: string
  templateFormatMode?: TallyTemplateFormatMode
}): Promise<AnalyzedDocument[]> {
  const { historicalFingerprints } = await loadTenantTallyMemory(params.tenantId)

  const refreshed = params.documents.map((doc) => {
    const classInfo = mapSubTypeToTemplate(
      doc.subType as DocumentSubType,
      doc.classificationConfidence,
      doc.classificationReasons,
      params.templateFormatMode,
    )

    let vouchers = doc.vouchers
    let nextBankStatement = doc.bankStatement
    if (doc.bankStatement) {
      const confirmedYr = doc.bankStatement.confirmedStatementYear
      if (confirmedYr && confirmedYr >= 1990 && confirmedYr <= 2100) {
        nextBankStatement = applyConfirmedStatementYear(doc.bankStatement, confirmedYr)
      }
      const txs = nextBankStatement?.transactions || doc.bankStatement.transactions

      vouchers = bankTransactionsToVouchers(
        doc.id,
        nextBankStatement?.bankLedgerName || doc.bankStatement.bankName,
        doc.bankStatement.accountNumber,
        doc.bankStatement.ifscCode,
        doc.bankStatement.bankName,
        txs,
      )
    } else {
      vouchers = doc.vouchers.map((v) => ({
        ...v,
        ledgerEntries: rebuildVoucherLedgerEntries(v),
      }))
    }

    return {
      ...doc,
      bankStatement: nextBankStatement,
      family: classInfo.family,
      selectedTemplateId: classInfo.selectedTemplateId,
      selectedTemplateName: classInfo.selectedTemplateName,
      selectedSheetName: classInfo.selectedSheetName,
      canExportToTally: doc.subType !== 'UNKNOWN' && classInfo.canExportToTally,
      vouchers,
    }
  })

  return validateAnalyzedDocuments(refreshed, historicalFingerprints)
}

export function summarizeTallyAnalysis(
  documents: AnalyzedDocument[],
  learnedMappings: TallyAnalysisResponse['learnedMappings'],
  workspaceCompanyName: string,
  templateFormatMode?: TallyTemplateFormatMode,
): TallyAnalysisResponse {
  const distinctFiles = new Set(documents.map((d) => d.sourceFileName))
  let totalVouchers = 0
  let totalBankTransactions = 0
  let totalMasters = 0
  let errorCount = 0
  let warningCount = 0
  let duplicateCount = 0
  let exportableDocuments = 0

  for (const d of documents) {
    if (d.canExportToTally) exportableDocuments += 1
    totalVouchers += d.vouchers.length
    if (d.bankStatement) totalBankTransactions += d.bankStatement.transactions.length
    totalMasters +=
      d.ledgerMasters.length +
      d.stockItemMasters.length +
      d.unitMasters.length +
      d.godownMasters.length +
      d.costCentreMasters.length

    for (const iss of d.issues) {
      if (iss.severity === 'error') errorCount += 1
      else if (iss.severity === 'warning') warningCount += 1
      if (iss.code === 'DUPLICATE_INVOICE_IN_BATCH' || iss.code === 'DUPLICATE_INVOICE_IN_HISTORY') {
        duplicateCount += 1
      }
    }
  }

  return {
    ok: true,
    analysisId: crypto.randomUUID(),
    workspaceCompanyName,
    tallyVersionCompatibility:
      templateFormatMode === 'MULTI_COLUMN_SALES'
        ? 'TallyPrime Multi-Column Sales Mapping'
        : 'TallyPrime 4.x / 5.x / 6.x Default Template',
    summary: {
      totalFiles: distinctFiles.size,
      totalDocuments: documents.length,
      totalVouchers,
      totalBankTransactions,
      totalMasters,
      errorCount,
      warningCount,
      duplicateCount,
      exportableDocuments,
    },
    documents,
    learnedMappings,
  }
}
