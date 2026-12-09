import { ExtractedSheet } from '@/lib/tally/table-reconstructor'
import { ClassificationResult } from '@/lib/tally/document-classifier'
import type { SegmentedDocument } from '@/lib/tally/document-extractor'
import type {
  AnalyzedDocument,
  BankTransactionRow,
  ExtractedLedgerLine,
  ExtractedLedgerMasterRow,
  ExtractedLineItem,
  ExtractedSimpleMasterRow,
  ExtractedStockItemMasterRow,
  ExtractedUnitMasterRow,
  ExtractedVoucherDraft,
  TallyVoucherType,
  TrackedField,
} from '@/lib/tally/types'

export const INDIAN_STATE_CODES: Record<string, string> = {
  '01': 'Jammu & Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '26': 'Dadra & Nagar Haveli and Daman & Diu',
  '27': 'Maharashtra',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman & Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
  '97': 'Other Territory',
}

export const GSTIN_GLOBAL_RE = /\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/gi
export const PAN_GLOBAL_RE = /\b[A-Z]{5}\d{4}[A-Z]\b/gi

const MONTHS: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

function tracked<T>(
  value: T,
  confidence: number,
  sourcePage?: number,
  sourceLocation?: string,
  sourceSnippet?: string,
  reason?: string,
): TrackedField<T> {
  const isEmpty = value === null || value === undefined || (typeof value === 'string' && value.trim() === '')
  return {
    value,
    confidence: isEmpty ? 0 : Math.max(0, Math.min(100, Math.round(confidence))),
    sourcePage,
    sourceLocation,
    sourceSnippet,
    status: isEmpty ? 'missing' : confidence >= 80 ? 'verified' : 'review',
    reason,
  }
}

export function parseAccountingDateToIso(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10)
  }
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 25_000 && raw < 75_000) {
    // Excel 1900 epoch serial date
    const utcMs = Date.UTC(1899, 11, 30) + Math.round(raw) * 86_400_000
    return new Date(utcMs).toISOString().slice(0, 10)
  }
  const s = String(raw).trim()
  if (!s) return null

  const iso = s.match(/(?<!\d)(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})(?!\d)/)
  if (iso) {
    const y = Number(iso[1])
    const m = Number(iso[2])
    const d = Number(iso[3])
    if (y >= 1990 && y <= 2099 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    }
  }

  const dMonY = s.match(/(?<!\d)(\d{1,2})[\s\-\/]([A-Za-z]{3,9})[\s\-\/,]*(\d{4}|\d{2})(?!\d)/)
  if (dMonY) {
    const day = Number(dMonY[1])
    const mon = MONTHS[dMonY[2].toLowerCase()]
    const yearRaw = Number(dMonY[3])
    const year = yearRaw < 100 ? 2000 + yearRaw : yearRaw
    if (mon && year >= 1990 && year <= 2099 && day >= 1 && day <= 31) {
      return `${year}-${String(mon).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    }
  }

  const dmy = s.match(/(?<!\d)(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4}|\d{2})(?!\d)/)
  if (dmy) {
    let a = Number(dmy[1])
    let b = Number(dmy[2])
    const yearRaw = Number(dmy[3])
    const year = yearRaw < 100 ? 2000 + yearRaw : yearRaw
    // Default India/Tally convention DD/MM/YYYY unless second slot > 12 (MM/DD/YYYY)
    let day = a
    let month = b
    if (month > 12 && day <= 12) {
      day = b
      month = a
    }
    if (year >= 1990 && year <= 2099 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    }
  }

  return null
}

export function parseAmount(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null
  if (typeof raw === 'number') return Number.isFinite(raw) ? round2(raw) : null
  const s = String(raw).trim()
  if (!s) return null
  // Ignore date-like or GSTIN-like strings (preserve Indian "69/-" or "2,760/-" currency notation)
  if (/^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}$/.test(s)) return null
  const isParenNeg = /^\(.*\)$/.test(s)
  let cleaned = s
    .replace(/\/-\s*$/, '')
    .replace(/^(Rs\.?|INR|USD|\$|₹)\s*/i, '')
    .replace(/\s*(Dr|Cr)\.?$/i, '')
    .replace(/[(),₹$\s]/g, '')
    .replace(/,/g, '')
  // Fix common OCR "$" -> "S" prefix only on clean monetary tokens like "S45" or "S500.00"
  if (/^S\d+(?:\.\d{1,2})?$/.test(cleaned)) {
    cleaned = cleaned.slice(1)
  }
  if (!/^[-+]?(?:\d+)?(?:\.\d+)?$/.test(cleaned) || cleaned === '' || cleaned === '-' || cleaned === '.') {
    return null
  }
  const n = Number(cleaned)
  if (!Number.isFinite(n)) return null
  return round2(isParenNeg && n > 0 ? -n : n)
}

function lastAmountOnLine(lineText: string): number | null {
  const matches = lineText.match(/[-+]?(?:Rs\.?|INR|₹|\$)?\s*(?:\d{1,3}(?:,\d{2,3})+|\d+)(?:\.\d{1,2})?(?:\s*(?:Dr|Cr))?/gi)
  if (!matches || matches.length === 0) return null
  for (let i = matches.length - 1; i >= 0; i -= 1) {
    const val = parseAmount(matches[i])
    if (val !== null) return val
  }
  return null
}

function stateFromGstin(gstin: string | null | undefined): string {
  if (!gstin || gstin.length < 2) return ''
  return INDIAN_STATE_CODES[gstin.slice(0, 2)] || ''
}

/**
 * Parses explicit yearless statement dates like "10/02" or "11/09" without inventing a year.
 */
export function parseYearlessDateLabel(raw: unknown): string | null {
  const s = String(raw ?? '').trim()
  if (!s) return null
  const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})$/)
  if (!m) return null
  const a = Number(m[1])
  const b = Number(m[2])
  if (a >= 1 && a <= 31 && b >= 1 && b <= 31 && (a <= 12 || b <= 12)) {
    return `${String(a).padStart(2, '0')}/${String(b).padStart(2, '0')}`
  }
  return null
}

/**
 * Deterministic position-aware GSTIN OCR slot repair:
 * Positions: [0..1] StateDigits, [2..6] PAN Letters, [7..10] PAN Digits, [11] PAN Letter,
 * [12] EntityChar [1-9A-Z], [13] 'Z', [14] CheckChar [0-9A-Z]
 */
function normalizeCandidateGstin(raw: string): string {
  const s = raw.replace(/[^A-Z0-9]/gi, '').toUpperCase()
  if (s.length !== 15) return s
  const toDigit = (c: string) => ({ O: '0', Q: '0', D: '0', I: '1', L: '1', Z: '2', S: '5', B: '8', G: '6', T: '7' }[c] || c)
  const toAlpha = (c: string) => ({ '0': 'O', '1': 'I', '2': 'Z', '5': 'S', '8': 'B', '6': 'G', '4': 'A' }[c] || c)
  const chars = s.split('')
  ;[0, 1, 7, 8, 9, 10].forEach((idx) => {
    chars[idx] = toDigit(chars[idx])
  })
  ;[2, 3, 4, 5, 6, 11].forEach((idx) => {
    chars[idx] = toAlpha(chars[idx])
  })
  chars[13] = 'Z'
  return chars.join('')
}

function extractGstinCandidates(text: string): string[] {
  const collapsed = text.replace(/\b([0-9ODIZSB]{2}[A-Z0-9]{10,12})\s+([0-9A-Z]{1,3})\b/gi, '$1$2')
  const rawMatches = collapsed.match(/\b[0-9ODIZSB]{2}[A-Z0-9]{10}[0-9A-Z][Z2][0-9A-Z]\b/gi) || []
  const repaired = rawMatches
    .map((m) => normalizeCandidateGstin(m))
    .filter((g) => /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g) && Boolean(INDIAN_STATE_CODES[g.slice(0, 2)]))
  return Array.from(new Set(repaired))
}

function cleanPartyName(raw: string): string {
  const cleaned = raw
    .replace(/\b(?:date|invoice\s*(?:no|number|date|#)|inv\s*(?:no|#)|bill\s*(?:no|date|#)|challan\s*(?:no|#)|order\s*(?:no|#)|due\s*date|gstin(?:\s*no)?|gst\s*(?:no|in)|pan|state|address|mobile|phone|email|pin\s*code|at[\-\s]*post|trans\.?\s*name|l\.?r\.?\s*no|original|duplicate|subject\s+to|e\.?\s*&\s*o\.?\s*e)\b[\s\S]*$/i, '')
    .replace(/^[^A-Za-z0-9]+|[\s:,\-|_.]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120)
  if (
    /^[a-z]{1,2}\.{2,}$/i.test(cleaned) ||
    cleaned.replace(/[^A-Za-z0-9]/g, '').length < 3 ||
    /\bbill(?:ed)?\s*to\b.*\bship(?:ping)?\s*to\b/i.test(cleaned) ||
    /^(?:from|to|name|price\/?|item\s*name|quantity|unit|discount|amount|shipping\s*to|ship\s*to|bill\s*to|billed\s*to|buyer|seller|customer|supplier|company|company\/seller\s*name|contact\s*no|phone\s*no|email\s*id|logo|tax\s*invoice|labour\s*bill|invoice|your\s*logo|detail(?:s)?\s*of\s*(?:receiver|consignee|buyer)|none|n\/a|local)$/i.test(
      cleaned,
    )
  ) {
    return ''
  }
  return cleaned
}

function diceSimilarity(a: string, b: string): number {
  if (!a || !b) return 0
  if (a === b) return 1
  if (a.length < 2 || b.length < 2) return 0
  const bigrams = new Map<string, number>()
  for (let i = 0; i < a.length - 1; i += 1) {
    const bg = a.slice(i, i + 2)
    bigrams.set(bg, (bigrams.get(bg) || 0) + 1)
  }
  let hits = 0
  for (let i = 0; i < b.length - 1; i += 1) {
    const bg = b.slice(i, i + 2)
    const count = bigrams.get(bg) || 0
    if (count > 0) {
      hits += 1
      bigrams.set(bg, count - 1)
    }
  }
  return (2 * hits) / (a.length - 1 + (b.length - 1))
}

function isSameCompany(a: string, b: string | null | undefined): boolean {
  if (!a || !b) return false
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/\b(pvt|private|ltd|limited|llp|inc|co|company|traders|enterprises|industries|original|duplicate|vce|neg)\b/g, ' ')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
  const na = norm(a)
  const nb = norm(b)
  if (na.length < 3 || nb.length < 3) return false
  if (na.includes(nb) || nb.includes(na)) return true
  if (na.length >= 8 && nb.length >= 8 && diceSimilarity(na, nb) >= 0.7) return true
  const ta = na.split(/\s+/).filter((w) => w.length >= 3)
  const tb = nb.split(/\s+/).filter((w) => w.length >= 3)
  if (ta.length >= 1 && tb.length >= 1) {
    let matches = 0
    let longMatches = 0
    for (const wa of ta) {
      if (tb.some((wb) => wb === wa || (wa.length >= 5 && wb.length >= 5 && diceSimilarity(wa, wb) >= 0.62))) {
        matches += 1
        if (wa.length >= 6) longMatches += 1
      }
    }
    if ((matches >= Math.min(ta.length, tb.length) && matches >= 2) || (Math.min(ta.length, tb.length) === 1 && longMatches >= 1)) {
      return true
    }
  }
  return false
}

/**
 * Rebuilds double-entry Ledger Entries so Dr and Cr legs ALWAYS reflect the voucher fields consistently.
 */
export function rebuildVoucherLedgerEntries(v: ExtractedVoucherDraft): ExtractedLedgerLine[] {
  const party = v.partyLedgerName.value || v.partyName.value || 'Cash'
  const grandTotal = v.grandTotal.value ?? 0
  const entries: ExtractedLedgerLine[] = []

  const isSalesSide = v.voucherType === 'Sales' || v.voucherType === 'Credit Note' || v.voucherType === 'POS' || v.voucherType === 'Sales Order'
  const isPurchaseSide = v.voucherType === 'Purchase' || v.voucherType === 'Debit Note' || v.voucherType === 'Purchase Order'

  if (v.voucherType === 'Payment') {
    const payAmt = round2(Math.abs(grandTotal))
    entries.push({
      id: `${v.id}-party`,
      ledgerName: party,
      amount: payAmt,
      drCr: 'Dr',
      role: 'PARTY',
      billRefType: v.voucherNumber.value ? 'Agst Ref' : 'On Account',
      billName: v.voucherNumber.value || '',
    })
    entries.push({
      id: `${v.id}-bank`,
      ledgerName: v.bankAllocation?.bankLedger || v.salesOrPurchaseLedger || 'Cash',
      amount: payAmt,
      drCr: 'Cr',
      role: v.bankAllocation ? 'BANK' : 'CASH',
    })
    return entries
  }

  if (v.voucherType === 'Receipt') {
    const recAmt = round2(Math.abs(grandTotal))
    entries.push({
      id: `${v.id}-party`,
      ledgerName: party,
      amount: recAmt,
      drCr: 'Cr',
      role: 'PARTY',
      billRefType: v.voucherNumber.value ? 'Agst Ref' : 'On Account',
      billName: v.voucherNumber.value || '',
    })
    entries.push({
      id: `${v.id}-bank`,
      ledgerName: v.bankAllocation?.bankLedger || v.salesOrPurchaseLedger || 'Cash',
      amount: recAmt,
      drCr: 'Dr',
      role: v.bankAllocation ? 'BANK' : 'CASH',
    })
    return entries
  }

  if (v.voucherType === 'Contra') {
    const amt = round2(Math.abs(grandTotal))
    entries.push({
      id: `${v.id}-dest`,
      ledgerName: party,
      amount: amt,
      drCr: 'Dr',
      role: 'BANK',
    })
    entries.push({
      id: `${v.id}-src`,
      ledgerName: v.bankAllocation?.bankLedger || v.salesOrPurchaseLedger || 'Cash',
      amount: amt,
      drCr: 'Cr',
      role: 'CASH',
    })
    return entries
  }

  if (v.voucherType === 'Journal') {
    const amt = round2(Math.abs(grandTotal))
    entries.push({
      id: `${v.id}-dr`,
      ledgerName: v.salesOrPurchaseLedger || 'Indirect Expenses',
      amount: amt,
      drCr: 'Dr',
      role: 'EXPENSE',
    })
    entries.push({
      id: `${v.id}-cr`,
      ledgerName: party,
      amount: amt,
      drCr: 'Cr',
      role: 'PARTY',
    })
    return entries
  }

  // Sales / Purchase / Credit Note / Debit Note
  const isNormalSales = v.voucherType === 'Sales' || v.voucherType === 'POS' || v.voucherType === 'Sales Order'
  const isCreditNote = v.voucherType === 'Credit Note'
  const isDebitNote = v.voucherType === 'Debit Note'

  // In TallyPrime:
  // Sales: Party = Dr, Sales & Taxes = Cr
  // Purchase: Party = Cr, Purchase & Taxes = Dr
  // Credit Note: Party = Cr, Sales Return/Sales & Taxes = Dr
  // Debit Note: Party = Dr, Purchase Return/Purchase & Taxes = Cr
  const partyDrCr: 'Dr' | 'Cr' = isNormalSales || isDebitNote ? 'Dr' : 'Cr'
  const mainDrCr: 'Dr' | 'Cr' = partyDrCr === 'Dr' ? 'Cr' : 'Dr'

  const baseLedger =
    v.salesOrPurchaseLedger ||
    (isSalesSide
      ? isCreditNote
        ? 'Sales Return'
        : 'Sales'
      : isPurchaseSide
        ? isDebitNote
          ? 'Purchase Return'
          : 'Purchase'
        : 'Sales')

  const subtotal = v.subtotalTaxable.value ?? round2(Math.max(0, grandTotal - (v.cgstAmount.value || 0) - (v.sgstAmount.value || 0) - (v.igstAmount.value || 0) - v.cessAmount - v.otherChargesAmount - v.roundOffAmount + v.discountAmount))
  const subtotalIncludesDiscount = Boolean(
    v.grossAmount && v.discountAmount > 0 && Math.abs(v.grossAmount - v.discountAmount - subtotal) <= 1.5,
  )
  const mainBaseAmount = subtotalIncludesDiscount ? round2(v.grossAmount!) : round2(Math.abs(subtotal))

  entries.push({
    id: `${v.id}-party`,
    ledgerName: party,
    amount: round2(Math.abs(grandTotal)),
    drCr: partyDrCr,
    role: 'PARTY',
    billRefType: v.voucherNumber.value ? 'New Ref' : 'On Account',
    billName: v.voucherNumber.value || '',
  })

  if (mainBaseAmount > 0 || entries.length === 1) {
    entries.push({
      id: `${v.id}-main`,
      ledgerName: baseLedger,
      amount: mainBaseAmount,
      drCr: mainDrCr,
      role: isSalesSide ? 'SALES' : 'PURCHASE',
    })
  }

  if (v.otherChargesAmount > 0) {
    entries.push({
      id: `${v.id}-charges`,
      ledgerName: v.otherChargesLedger || 'Freight & Forwarding',
      amount: round2(v.otherChargesAmount),
      drCr: mainDrCr,
      role: 'EXPENSE',
    })
  }

  if (v.discountAmount > 0) {
    entries.push({
      id: `${v.id}-disc`,
      ledgerName: isSalesSide ? 'Discount Allowed' : 'Discount Received',
      amount: round2(v.discountAmount),
      drCr: partyDrCr,
      role: 'DISCOUNT',
    })
  }

  if ((v.cgstAmount.value || 0) > 0) {
    entries.push({
      id: `${v.id}-cgst`,
      ledgerName: v.cgstLedger || (isSalesSide ? 'Output CGST' : 'Input CGST'),
      amount: round2(v.cgstAmount.value || 0),
      drCr: mainDrCr,
      role: 'TAX',
      gstComponent: 'CGST',
    })
  }

  if ((v.sgstAmount.value || 0) > 0) {
    entries.push({
      id: `${v.id}-sgst`,
      ledgerName: v.sgstLedger || (isSalesSide ? 'Output SGST' : 'Input SGST'),
      amount: round2(v.sgstAmount.value || 0),
      drCr: mainDrCr,
      role: 'TAX',
      gstComponent: 'SGST',
    })
  }

  if ((v.igstAmount.value || 0) > 0) {
    entries.push({
      id: `${v.id}-igst`,
      ledgerName: v.igstLedger || (isSalesSide ? 'Output IGST' : 'Input IGST'),
      amount: round2(v.igstAmount.value || 0),
      drCr: mainDrCr,
      role: 'TAX',
      gstComponent: 'IGST',
    })
  }

  if (v.cessAmount > 0) {
    entries.push({
      id: `${v.id}-cess`,
      ledgerName: isSalesSide ? 'Output Cess' : 'Input Cess',
      amount: round2(v.cessAmount),
      drCr: mainDrCr,
      role: 'TAX',
      gstComponent: 'CESS',
    })
  }

  if (Math.abs(v.roundOffAmount) >= 0.01) {
    entries.push({
      id: `${v.id}-roundoff`,
      ledgerName: v.roundOffLedger || 'Round Off',
      amount: round2(Math.abs(v.roundOffAmount)),
      drCr: v.roundOffAmount >= 0 ? mainDrCr : partyDrCr,
      role: 'ROUND_OFF',
    })
  }

  return entries
}

function defaultVoucherTypeForSubType(subType: ClassificationResult['subType']): TallyVoucherType {
  switch (subType) {
    case 'PURCHASE_INVOICE':
    case 'GST_PURCHASE_INVOICE':
    case 'EXPENSE_PURCHASE_BILL':
    case 'LABOUR_BILL':
      return 'Purchase'
    case 'CREDIT_NOTE':
      return 'Credit Note'
    case 'DEBIT_NOTE':
      return 'Debit Note'
    case 'SALES_ORDER':
      return 'Sales Order'
    case 'PURCHASE_ORDER':
      return 'Purchase Order'
    case 'RETAIL_POS_INVOICE':
      return 'POS'
    case 'PAYMENT_VOUCHER':
    case 'EXPENSE_STATEMENT':
      return 'Payment'
    case 'RECEIPT_VOUCHER':
      return 'Receipt'
    case 'CONTRA_VOUCHER':
      return 'Contra'
    case 'JOURNAL_VOUCHER':
      return 'Journal'
    case 'STOCK_JOURNAL':
    case 'DELIVERY_CHALLAN':
    case 'JOB_WORK_CHALLAN':
      return 'Stock Journal'
    default:
      return 'Sales'
  }
}

function tryExtractMultiVoucherSpreadsheet(
  doc: SegmentedDocument,
  classification: ClassificationResult,
): ExtractedVoucherDraft[] {
  if (!['XLSX', 'XLS', 'CSV'].includes(doc.sourceFileType)) return []
  const sheet = doc.tables.find((t) => t.rows.length > 0)
  if (!sheet) return []

  const hLow = sheet.headers.map((h) => h.toLowerCase().trim())
  const colIdx = (patterns: RegExp[]) => hLow.findIndex((h) => patterns.some((re) => re.test(h)))

  const dateCol = colIdx([/^(voucher\s*)?date$/i, /bill\s*date/i, /inv.*date/i])
  const typeCol = colIdx([/voucher\s*type/i, /^type$/i])
  const numCol = colIdx([/(invoice|voucher|bill|ref|receipt|order)\s*(no|number|#)/i, /^num$/i])
  const partyCol = colIdx([/(party|customer|supplier|vendor|ledger)\s*name/i, /^party$/i, /^payee$/i, /^ledger$/i])
  const gstinCol = colIdx([/gstin/i, /gst\s*no/i])
  const itemCol = colIdx([/(item|product|description|particulars)/i])
  const hsnCol = colIdx([/hsn|sac/i])
  const qtyCol = colIdx([/^(billed\s*)?(qty|quantity)$/i])
  const uomCol = colIdx([/uom|unit|rate\s*per/i])
  const rateCol = colIdx([/^(item\s*)?rate$/i, /unit\s*price/i])
  const amountCol = colIdx([/(item|taxable|sales|purchase|ledger)\s*(amount|amt|value)/i, /^amount$/i])
  const cgstCol = colIdx([/\bcgst\b/i])
  const sgstCol = colIdx([/\bsgst\b/i])
  const igstCol = colIdx([/\bigst\b/i])
  const totalCol = colIdx([/(invoice\s*value|invoice\s*amt|grand\s*total|total|net\s*amount)/i])
  const narrCol = colIdx([/narration|remarks|note/i])

  // Require at least 2 rows sharing distinct dates/numbers or tabular voucher structure
  if (partyCol === -1 && itemCol === -1 && amountCol === -1 && totalCol === -1) return []
  const distinctNumbers = new Set(
    sheet.rows.map((r) => (numCol >= 0 ? String(r[numCol] ?? '').trim() : '')).filter(Boolean),
  )
  // If spreadsheet is a single invoice formatted vertically (key-value pairs), let document parser handle it
  if (distinctNumbers.size <= 1 && sheet.headers.length <= 3 && totalCol === -1) return []
  if (dateCol === -1 && partyCol === -1 && distinctNumbers.size === 0) return []

  const drafts: ExtractedVoucherDraft[] = []
  let current: ExtractedVoucherDraft | null = null
  const defType = defaultVoucherTypeForSubType(classification.subType)

  sheet.rows.forEach((row, rIdx) => {
    const rawNum = numCol >= 0 ? String(row[numCol] ?? '').trim() : ''
    const rawDate = dateCol >= 0 ? parseAccountingDateToIso(row[dateCol]) : null
    const rawParty = partyCol >= 0 ? String(row[partyCol] ?? '').trim() : ''
    const rawItem = itemCol >= 0 ? String(row[itemCol] ?? '').trim() : ''
    const qty = qtyCol >= 0 ? parseAmount(row[qtyCol]) : null
    const rate = rateCol >= 0 ? parseAmount(row[rateCol]) : null
    const itemAmt = amountCol >= 0 ? parseAmount(row[amountCol]) : qty && rate ? round2(qty * rate) : null
    const cgst = cgstCol >= 0 ? parseAmount(row[cgstCol]) : null
    const sgst = sgstCol >= 0 ? parseAmount(row[sgstCol]) : null
    const igst = igstCol >= 0 ? parseAmount(row[igstCol]) : null
    const total = totalCol >= 0 ? parseAmount(row[totalCol]) : null

    const startsNew =
      !current ||
      (rawNum !== '' && rawNum !== current.voucherNumber.value) ||
      (rawDate !== null && rawParty !== '' && !rawItem) ||
      (numCol === -1 && rawParty !== '' && rawDate !== null)

    if (startsNew) {
      if (current) {
        finalizeSpreadsheetVoucher(current)
        drafts.push(current)
      }
      const rawTypeStr = typeCol >= 0 ? String(row[typeCol] ?? '').trim() : ''
      const vType: TallyVoucherType = /purchase/i.test(rawTypeStr)
        ? 'Purchase'
        : /credit\s*note/i.test(rawTypeStr)
          ? 'Credit Note'
          : /debit\s*note/i.test(rawTypeStr)
            ? 'Debit Note'
            : /payment/i.test(rawTypeStr)
              ? 'Payment'
              : /receipt/i.test(rawTypeStr)
                ? 'Receipt'
                : /contra/i.test(rawTypeStr)
                  ? 'Contra'
                  : /journal/i.test(rawTypeStr)
                    ? 'Journal'
                    : /sales/i.test(rawTypeStr)
                      ? 'Sales'
                      : defType

      const gstin = gstinCol >= 0 ? String(row[gstinCol] ?? '').trim().toUpperCase() : ''
      current = createEmptyVoucherDraft(doc.id, `${doc.id}-v${drafts.length + 1}`, vType)
      current.voucherDate = tracked(rawDate, rawDate ? 96 : 0, 1, `Row ${rIdx + 2}`)
      current.voucherNumber = tracked(rawNum || `AUTO-${drafts.length + 1}`, rawNum ? 96 : 65, 1, `Row ${rIdx + 2}`)
      current.partyName = tracked(rawParty, rawParty ? 96 : 0, 1, `Row ${rIdx + 2}`)
      current.partyLedgerName = tracked(rawParty, rawParty ? 94 : 0, 1, `Row ${rIdx + 2}`)
      current.partyGstin = tracked(gstin, gstin ? 95 : 0, 1, `Row ${rIdx + 2}`)
      current.partyState = stateFromGstin(gstin)
      current.placeOfSupply = stateFromGstin(gstin)
      current.gstRegistrationType = gstin ? 'Regular' : 'Unregistered/Consumer'
      current.narration = narrCol >= 0 ? String(row[narrCol] ?? '').trim() : ''
      if (total !== null) current.grandTotal = tracked(total, 96, 1, `Row ${rIdx + 2}`)
      if (cgst !== null) current.cgstAmount = tracked(cgst, 95, 1, `Row ${rIdx + 2}`)
      if (sgst !== null) current.sgstAmount = tracked(sgst, 95, 1, `Row ${rIdx + 2}`)
      if (igst !== null) current.igstAmount = tracked(igst, 95, 1, `Row ${rIdx + 2}`)
    } else if (current) {
      // Aggregate line taxes if per-line tax columns present
      if (cgst !== null) current.cgstAmount = tracked(round2((current.cgstAmount.value || 0) + cgst), 95, 1, `Row ${rIdx + 2}`)
      if (sgst !== null) current.sgstAmount = tracked(round2((current.sgstAmount.value || 0) + sgst), 95, 1, `Row ${rIdx + 2}`)
      if (igst !== null) current.igstAmount = tracked(round2((current.igstAmount.value || 0) + igst), 95, 1, `Row ${rIdx + 2}`)
    }

    if (current && rawItem && (itemAmt !== null || qty !== null || rate !== null)) {
      current.lineItems.push({
        id: `${current.id}-li${current.lineItems.length + 1}`,
        itemName: tracked(rawItem, 95, 1, `Row ${rIdx + 2}`),
        hsnSac: tracked(hsnCol >= 0 ? String(row[hsnCol] ?? '').trim() : '', hsnCol >= 0 ? 90 : 0, 1),
        description: '',
        actualQty: qty,
        billedQty: tracked(qty, qty !== null ? 95 : 0, 1, `Row ${rIdx + 2}`),
        uom: tracked(uomCol >= 0 ? String(row[uomCol] ?? '').trim() || 'Nos' : 'Nos', 85, 1),
        rate: tracked(rate, rate !== null ? 95 : 0, 1, `Row ${rIdx + 2}`),
        discountPct: null,
        taxableAmount: tracked(itemAmt, itemAmt !== null ? 95 : 0, 1, `Row ${rIdx + 2}`),
        gstRatePct: null,
        cgstAmount: cgst,
        sgstAmount: sgst,
        igstAmount: igst,
        lineTotal: itemAmt,
        accountingLedger: current.salesOrPurchaseLedger,
      })
    } else if (current && itemAmt !== null && !rawItem && current.grandTotal.value === null) {
      current.grandTotal = tracked(itemAmt, 94, 1, `Row ${rIdx + 2}`)
    }
  })

  if (current) {
    finalizeSpreadsheetVoucher(current)
    drafts.push(current)
  }

  return drafts
}

function finalizeSpreadsheetVoucher(v: ExtractedVoucherDraft) {
  const lineSub = round2(v.lineItems.reduce((s, li) => s + (li.taxableAmount.value || 0), 0))
  if (v.subtotalTaxable.value === null && lineSub > 0) {
    v.subtotalTaxable = tracked(lineSub, 94, 1, 'Computed from items')
  }
  const c = v.cgstAmount.value || 0
  const s = v.sgstAmount.value || 0
  const i = v.igstAmount.value || 0
  if (v.grandTotal.value === null && lineSub > 0) {
    v.grandTotal = tracked(round2(lineSub + c + s + i), 92, 1, 'Computed sum')
  }
  v.changeMode = v.lineItems.length > 0 ? 'Item Invoice' : v.voucherType === 'Sales' || v.voucherType === 'Purchase' ? 'Accounting Invoice' : 'As Voucher'
  v.ledgerEntries = rebuildVoucherLedgerEntries(v)
}

function createEmptyVoucherDraft(
  docId: string,
  voucherId: string,
  voucherType: TallyVoucherType,
): ExtractedVoucherDraft {
  const isSalesSide = voucherType === 'Sales' || voucherType === 'Credit Note' || voucherType === 'POS' || voucherType === 'Sales Order'
  const isPurchaseSide = voucherType === 'Purchase' || voucherType === 'Debit Note' || voucherType === 'Purchase Order'
  return {
    id: voucherId,
    sourceDocumentId: docId,
    voucherDate: tracked<string | null>(null, 0),
    dueDate: null,
    voucherType,
    voucherNumber: tracked('', 0),
    referenceNo: '',
    orderNo: '',
    changeMode: isSalesSide || isPurchaseSide ? 'Item Invoice' : 'As Voucher',
    partyName: tracked('', 0),
    partyLedgerName: tracked('', 0),
    partyGroupHint: isSalesSide ? 'Sundry Debtors' : isPurchaseSide ? 'Sundry Creditors' : 'Unknown',
    partyGstin: tracked('', 0),
    partyPan: '',
    partyState: '',
    partyCountry: 'India',
    partyAddress: '',
    partyPincode: '',
    gstRegistrationType: 'Unknown',
    placeOfSupply: '',
    counterPartyName: '',
    counterPartyGstin: '',
    eWayBillNo: '',
    eWayBillDate: '',
    irn: '',
    ackNo: '',
    ackDate: '',
    currency: 'INR',
    taxInclusive: false,
    supplyNature: 'UNKNOWN',
    subtotalTaxable: tracked<number | null>(null, 0),
    discountAmount: 0,
    otherChargesLedger: 'Freight & Forwarding',
    otherChargesAmount: 0,
    cgstAmount: tracked<number | null>(null, 0),
    sgstAmount: tracked<number | null>(null, 0),
    igstAmount: tracked<number | null>(null, 0),
    cessAmount: 0,
    roundOffAmount: 0,
    grandTotal: tracked<number | null>(null, 0),
    salesOrPurchaseLedger: isSalesSide
      ? voucherType === 'Credit Note'
        ? 'Sales Return'
        : 'Sales'
      : isPurchaseSide
        ? voucherType === 'Debit Note'
          ? 'Purchase Return'
          : 'Purchase'
        : 'Indirect Expenses',
    cgstLedger: isSalesSide ? 'Output CGST' : 'Input CGST',
    sgstLedger: isSalesSide ? 'Output SGST' : 'Input SGST',
    igstLedger: isSalesSide ? 'Output IGST' : 'Input IGST',
    roundOffLedger: 'Round Off',
    narration: '',
    lineItems: [],
    ledgerEntries: [],
  }
}

function extractLineItemsFromTables(tables: ExtractedSheet[], pageNum: number, salesOrPurchaseLedger: string): ExtractedLineItem[] {
  const items: ExtractedLineItem[] = []
  for (const tbl of tables) {
    const hLow = tbl.headers.map((h) => h.toLowerCase().trim())
    const nameCol = hLow.findIndex((h) => /item|product|description|particulars|service|goods/i.test(h))
    const hsnCol = hLow.findIndex((h) => /hsn|sac/i.test(h))
    const qtyCol = hLow.findIndex((h) => /^(qty|quantity|guantity|billed\s*qty|qty\/mtr)$/i.test(h) || /(qty|quantity|guantity)/i.test(h))
    const pcsCol = hLow.findIndex((h) => /^(pcs|pieces|nos|pkg|pcs\/than)$/i.test(h))
    const uomCol = hLow.findIndex((h) => /^(uom|unit|per)$/i.test(h))
    const designCol = hLow.findIndex((h) => /design|sku|code/i.test(h))
    const baleCol = hLow.findIndex((h) => /bale/i.test(h))
    const rateCol = hLow.findIndex((h) => /rate|price|unit\s*price|price\/unit/i.test(h))
    const discCol = hLow.findIndex((h) => /disc/i.test(h))
    const taxPctCol = hLow.findIndex((h) => /^(gst|gst\s*%|tax\s*%|gst\s*rate)$/i.test(h))
    const amtCol = hLow.findIndex((h) => /taxable|amount|value|total/i.test(h))

    if (nameCol === -1 || (amtCol === -1 && rateCol === -1)) continue
    // Skip bank transaction tables
    if (hLow.some((h) => /debit|withdrawal/i.test(h)) && hLow.some((h) => /credit|deposit/i.test(h))) continue

    for (let r = 0; r < tbl.rows.length; r += 1) {
      const row = tbl.rows[r]
      const itemName = String(row[nameCol] ?? '').trim()
      if (!itemName) continue
      // Stop on footer summary rows
      if (/^(sub\s*total|subtotal|taxable|cgst|sgst|igst|cess|round\s*off|discount|grand\s*total|total|tota|net\s*payable|amount\s*in\s*words)\b/i.test(itemName)) {
        continue
      }

      const rawQtyCell = qtyCol >= 0 ? String(row[qtyCol] ?? '').trim() : ''
      const qtyUomMatch = rawQtyCell.match(/^([\d,.]+)\s*([A-Za-z]+)$/)
      const qtySplitMatch = rawQtyCell.match(/^(\d+(?:\.\d+)?)\s+\d+(?:\s+[IT]+)?$/i)
      let qty = qtySplitMatch
        ? parseAmount(qtySplitMatch[1])
        : qtyUomMatch
          ? parseAmount(qtyUomMatch[1])
          : qtyCol >= 0
            ? parseAmount(row[qtyCol])
            : null
      const pieces = pcsCol >= 0 ? parseAmount(row[pcsCol]) : null
      let uom =
        uomCol >= 0 && String(row[uomCol] ?? '').trim()
          ? String(row[uomCol] ?? '').trim()
          : qtyUomMatch
            ? qtyUomMatch[2]
            : 'Nos'
      if (/^\d+$/.test(uom)) uom = 'Nos'
      const rate = rateCol >= 0 ? parseAmount(row[rateCol]) : null
      const discRaw = discCol >= 0 ? parseAmount(row[discCol]) : null
      const gstPct = taxPctCol >= 0 ? parseAmount(String(row[taxPctCol] ?? '').replace(/%/g, '')) : null
      let amt = amtCol >= 0 ? parseAmount(row[amtCol]) : qty !== null && rate !== null ? round2(qty * rate) : null
      if (qty === null && rate !== null && rate > 0 && amt !== null && amt > 0) {
        const ratio = amt / rate
        if (ratio >= 1 && ratio <= 1000 && Math.abs(ratio - Math.round(ratio)) <= 0.005) {
          qty = Math.round(ratio)
        }
      }
      // Distinguish flat discount amount (like Discount: 20 on Price 200) vs discount %
      const disc = discRaw !== null && rate !== null && qty !== null && amt !== null
        ? Math.abs(qty * (rate - discRaw) * (1 + (gstPct || 0) / 100) - amt) <= 2.5
          ? round2((discRaw / Math.max(1, qty * rate)) * 100)
          : discRaw
        : discRaw

      // Arithmetic dot recovery ONLY when exact 100x shift matches qty * rate cleanly
      if (amt !== null && qty !== null && rate !== null && amt > qty * rate * 50 && Math.abs(amt / 100 - qty * rate) <= 1.5) {
        amt = round2(amt / 100)
      }

      // Skip broken OCR fragments that have neither valid amount nor valid (qty + rate)
      const cleanName = itemName.replace(/[\[\]|]+/g, '').trim()
      if (!cleanName || cleanName.length < 2) continue
      if (amt === null && !(qty !== null && rate !== null)) continue

      items.push({
        id: `li-${items.length + 1}`,
        itemName: tracked(itemName, 90, pageNum, `Table Row ${r + 2}`),
        designNo: designCol >= 0 ? String(row[designCol] ?? '').trim() : undefined,
        baleNo: baleCol >= 0 ? String(row[baleCol] ?? '').trim() : undefined,
        hsnSac: tracked(hsnCol >= 0 ? String(row[hsnCol] ?? '').trim() : '', hsnCol >= 0 ? 88 : 0, pageNum),
        description: itemName,
        pieces,
        actualQty: qty,
        billedQty: tracked(qty, qty !== null ? 92 : 0, pageNum, `Table Row ${r + 2}`),
        uom: tracked(uom, 84, pageNum),
        rate: tracked(rate, rate !== null ? 92 : 0, pageNum, `Table Row ${r + 2}`),
        discountPct: disc,
        taxableAmount: tracked(amt, amt !== null ? 93 : 0, pageNum, `Table Row ${r + 2}`),
        gstRatePct: gstPct,
        cgstAmount: null,
        sgstAmount: null,
        igstAmount: null,
        lineTotal: amt,
        accountingLedger: salesOrPurchaseLedger,
      })
    }
  }
  return items
}

function extractLineItemsFallbackFromLines(
  lines: Array<{ page: number; line: { fullText: string } }>,
  salesOrPurchaseLedger: string,
): ExtractedLineItem[] {
  const items: ExtractedLineItem[] = []
  let insideTable = false

  for (let i = 0; i < lines.length; i += 1) {
    const txt = lines[i].line.fullText.trim()
    if (!insideTable) {
      if (/\b(item|description|particulars|product|service)\b/i.test(txt) && /\b(qty|quantity|rate|price|amount|total|hsn|sac)\b/i.test(txt)) {
        insideTable = true
      }
      continue
    }

    if (/^(sub\s*total|subtotal|taxable|cgst|sgst|igst|round\s*off|grand\s*total|total\s+\d+|net\s*payable|amount\s*in\s*words|terms)/i.test(txt)) {
      insideTable = false
      continue
    }

    // Pattern A: Multi-column tax invoice row like "1 Item1 1 2 T 200.00 20 5% 189"
    const multiTaxRow = txt.match(
      /^(?:(\d{1,3})\s+)?([A-Za-z][A-Za-z0-9\s\-\/\(\)&.,]{1,42}?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?|[A-Za-z]{1,6})\s+(?:₹|Rs\.?|INR|\$|S(?=\d)|[ITZE]{1,2}\s+)?(\d[\d,]*(?:\.\d{1,2})?)\s+(\d[\d,]*(?:\.\d{1,2})?)\s+(\d+(?:\.\d+)?)\s*%\s+(?:₹|Rs\.?|INR|\$|S(?=\d)|[ITZE]{1,2}\s+)?(\d[\d,]*(?:\.\d{1,2})?)$/i,
    )
    if (multiTaxRow) {
      const name = multiTaxRow[2].trim()
      const qty = parseAmount(multiTaxRow[3])
      const unitOrAlt = multiTaxRow[4].trim()
      const rate = parseAmount(multiTaxRow[5])
      const discRaw = parseAmount(multiTaxRow[6])
      const gst = parseAmount(multiTaxRow[7])
      const amt = parseAmount(multiTaxRow[8])
      if (name && qty !== null && rate !== null && amt !== null) {
        items.push({
          id: `li-mt-${items.length + 1}`,
          itemName: tracked(name, 90, lines[i].page, `Line ${i + 1}`, txt),
          hsnSac: tracked('', 0, lines[i].page),
          description: name,
          actualQty: qty,
          billedQty: tracked(qty, 90, lines[i].page, `Line ${i + 1}`, txt),
          uom: tracked(/^\d+$/.test(unitOrAlt) ? 'Nos' : unitOrAlt, 82, lines[i].page),
          rate: tracked(rate, 90, lines[i].page, `Line ${i + 1}`, txt),
          discountPct: discRaw !== null && rate > 0 ? round2((discRaw / rate) * 100) : null,
          taxableAmount: tracked(amt, 90, lines[i].page, `Line ${i + 1}`, txt),
          gstRatePct: gst,
          cgstAmount: null,
          sgstAmount: null,
          igstAmount: null,
          lineTotal: amt,
          accountingLedger: salesOrPurchaseLedger,
        })
        continue
      }
    }

    // Pattern B: "[1] Steel Sheets [HSN 7208] 100 [Nos] 500.00 [18%] 50,000.00"
    const m = txt.match(
      /^(?:\d+[\.\)]\s*)?([A-Za-z][A-Za-z0-9\s\-\/\(\)&.,]{2,60}?)\s+(?:(\d{4,8})\s+)?([\d,.]+)\s*(?:([A-Za-z]{1,8})\s+)?(?:@|x|\*)?\s*(?:₹|Rs\.?|INR|\$|S(?=\d)|[TZE]\s+)?([\d,.]+)\s+(?:([\d.]+)%\s+)?(?:₹|Rs\.?|INR|\$|S(?=\d))?\s*([\d,.]+)$/i,
    )
    if (m) {
      const name = m[1].trim()
      const hsn = m[2] || ''
      const qty = parseAmount(m[3])
      const uom = m[4] || 'Nos'
      const rate = parseAmount(m[5])
      const gst = m[6] ? parseAmount(m[6]) : null
      const amt = parseAmount(m[7])
      if (amt !== null && qty !== null && rate !== null) {
        items.push({
          id: `li-f-${items.length + 1}`,
          itemName: tracked(name, 84, lines[i].page, `Line ${i + 1}`, txt),
          hsnSac: tracked(hsn, hsn ? 82 : 0, lines[i].page),
          description: name,
          actualQty: qty,
          billedQty: tracked(qty, 84, lines[i].page, `Line ${i + 1}`, txt),
          uom: tracked(uom, 80, lines[i].page),
          rate: tracked(rate, 84, lines[i].page, `Line ${i + 1}`, txt),
          discountPct: null,
          taxableAmount: tracked(amt, 86, lines[i].page, `Line ${i + 1}`, txt),
          gstRatePct: gst,
          cgstAmount: null,
          sgstAmount: null,
          igstAmount: null,
          lineTotal: amt,
          accountingLedger: salesOrPurchaseLedger,
        })
      }
    }
  }
  return items
}

function extractAmountsOnText(txt: string): number[] {
  const cleaned = txt.replace(/(\d[\d,]*(?:\.\d{1,2})?)\s*\/\-/g, '$1')
  const matches = cleaned.match(/[-+]?(?:\bS(?=\d)|\₹|\$)?(?:\d{1,3}(?:,\d{2,3})+|\d+)(?:[\.,]\d{1,2})?/g) || []
  const out: number[] = []
  for (const m of matches) {
    const n = parseAmount(m)
    if (n !== null) out.push(n)
  }
  return out
}

function normalizeOcrTaxKeywords(s: string): string {
  return s
    .replace(/\b(?:wvoice|imvoice|tnvoice|lnvoice)\s*(?:no|mo|ro)\b/gi, 'INVOICE NO')
    .replace(/\bchallan\s*(?:no|mo)\b/gi, 'Challan No')
    .replace(/\bgst\s*mo\b/gi, 'GST NO')
    .replace(/\bdesign\s*mo\b/gi, 'DESIGN NO')
    .replace(/\b(?:sgst|ss?t)\s*amount\b|\bsas\s*niount\b/gi, 'SGST AMOUNT')
    .replace(/\b(?:cgst|cost)\s*amount\b/gi, 'CGST AMOUNT')
    .replace(/\b(?:10ST|IOST|IG5T|1OST)\s*AMOUNT\b/gi, 'IGST AMOUNT')
    .replace(/\b(?:AMT|AM[IT])\s*BEFORE\s*[GC0O]ST\b/gi, 'AMT BEFORE GST')
    .replace(/\b[GC0OR]ROSS\s*(?:TA\s*)?AMOU[MN]T\b|\bROSS\s*AMOUN\b/gi, 'GROSS AMOUNT')
    .replace(/\bNET\s*AMOU[MN]TS?\b/gi, 'NET AMOUNT')
    .replace(/\b(?:total|votal|jotal|otal|inymp|ngyal)?\s*[gc0o]st\s*(?:tax|yax)\b/gi, 'TOTAL GST TAX')
    .replace(/\bdisc[a-z%0-9\-\s]{0,6}a[mn]{1,2}[il]?t\b/gi, 'DISC%-AMT')
    .replace(/\bH[INS]+BAC\b|\bHSNBAC\b|\bM[3S][WN]B[AE]C\b/gi, 'HSN/SAC')
    .replace(/\b(?:rec[ei]+v?er|restever|res\s*iover)\b/gi, 'RECEIVER')
    .replace(/\b(?:consignee|orbigner|c0nsignee|shipg?r?ed\s*to|shiggrad\s*to)\b/gi, 'CONSIGNEE')
    .replace(/\ba\/?c\s*(?:name|reams)\b|\barc\s*reams\b/gi, 'A/C NAME')
}

function normalizeNumericOcrRow(line: string): string {
  return line
    .replace(/[\[\]|()]/g, ' ')
    .replace(/\b(\d+\.\d{2})1\b/g, '$1')
    .replace(/\b(\d{1,6})\s+(?:00|oo|o0|0o)\b/gi, '$1.00')
    .replace(/\b(\d{2,6})\s+(\d{2})(?=\s|$)/g, '$1.$2')
    .replace(/\b(?:mre|mtk|mtrs?|mirs?)\b/gi, 'MTR')
    .replace(/\b(?:pes|pce)\b/gi, 'PCS')
    .replace(/\s+/g, ' ')
    .trim()
}

function wordsToNumberIndianOrWestern(phrase: string): number | null {
  const words = phrase
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
  const units: Record<string, number> = {
    zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
    ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
    twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  }
  const scales: Record<string, number> = {
    hundred: 100, thousand: 1000, lakh: 100000, lac: 100000, million: 1000000, crore: 10000000,
  }
  let total = 0
  let cur = 0
  let matchedAny = false
  for (const w of words) {
    if (w in units) {
      cur += units[w]
      matchedAny = true
    } else if (w === 'hundred') {
      cur = (cur || 1) * 100
      matchedAny = true
    } else if (w in scales) {
      total += (cur || 1) * scales[w]
      cur = 0
      matchedAny = true
    } else if (w === 'rupees' || w === 'only' || w === 'dollars') {
      break
    }
  }
  const result = total + cur
  return matchedAny && result > 0 ? result : null
}

function repairOcrHsnToken(tok: string): string {
  const clean = tok.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
  if (clean.length < 4 || clean.length > 8) return ''
  if (/^\d{4,8}$/.test(clean)) return clean
  // Only repair minor OCR digit-to-letter substitutions when token already contains >=3 digits
  if ((clean.match(/\d/g) || []).length < 3) return ''
  const rep = clean
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1')
    .replace(/Z/g, '2')
    .replace(/S/g, '5')
    .replace(/[BM]/g, '8')
  return /^\d{4,8}$/.test(rep) ? rep : ''
}

function extractLineItemsFromOcrTextBlob(
  blob: string,
  salesOrPurchaseLedger: string,
  isChallan = false,
): ExtractedLineItem[] {
  const bestByQty = new Map<string, ExtractedLineItem>()
  const scoreItem = (li: ExtractedLineItem) =>
    (li.taxableAmount.value && li.taxableAmount.value > 5 ? 4 : 0) +
    (li.rate.value && li.rate.value > 5 ? 3 : 0) +
    (li.hsnSac.value ? 2 : 0) +
    (li.baleNo ? 1 : 0)
  const upsertItem = (key: string, cand: ExtractedLineItem) => {
    const existing = bestByQty.get(key)
    if (!existing || scoreItem(cand) > scoreItem(existing)) {
      bestByQty.set(key, cand)
    }
  }

  const rawLines = blob.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  let inChallanItemBody = false

  for (let i = 0; i < rawLines.length; i += 1) {
    const rawLine = rawLines[i]
    const normLine = normalizeNumericOcrRow(normalizeOcrTaxKeywords(rawLine))
    if (!normLine) continue

    if (/\b(?:from\s*:|delivery\s*challan|order\s*no|good\s*condition)\b/i.test(normLine)) {
      inChallanItemBody = false
    }
    if (
      /^(sub\s*total|subtotal|gross\s*amount|amt\s*before\s*gst|sgst|cgst|igst|net\s*amount|total\s*gst|bank\s*name|our\s*bank|est\s*no|ist\s*no|gst\s*no|awcooe|hsncode|taxable)/i.test(
        normLine,
      )
    ) {
      if (isChallan && /\btotal\b/i.test(normLine)) inChallanItemBody = false
      continue
    }

    if (isChallan && /(?:discription|description|particulars)/i.test(normLine) && /(?:qty|rate|amount)/i.test(normLine)) {
      inChallanItemBody = true
      continue
    }

    // 1. Printed GST / Trade row with explicit Unit (MTR/PCS/KGS/NOS/etc.)
    const uomRe = normLine.match(
      /^([\s\S]+?)\s+(?:\d{1,4}\s+)?(\d+(?:\.\d+)?)\s*(MTR|PCS|NOS|KGS|KG|LTR|LTRS|BOX|SET|TON|SQF|UNIT)\b([\s\S]*)$/i,
    )
    if (uomRe) {
      const left = uomRe[1].trim()
      const qty = parseAmount(uomRe[2])
      const uom = uomRe[3].toUpperCase()
      const rightNums = extractAmountsOnText(uomRe[4]).filter((n) => n > 0)
      let rate: number | null = rightNums[0] ?? null
      let amt: number | null = null
      if (qty && rightNums.length >= 2) {
        for (let rIdx = 0; rIdx < rightNums.length - 1; rIdx += 1) {
          for (let aIdx = rIdx + 1; aIdx < rightNums.length; aIdx += 1) {
            const rCand = rightNums[rIdx]
            const aCand = rightNums[aIdx]
            if (Math.abs(qty * rCand - aCand) <= Math.max(30, aCand * 0.02)) {
              rate = rCand
              amt = aCand
              break
            }
          }
          if (amt !== null) break
        }
      }
      if (amt === null) {
        amt = rightNums[1] ?? rightNums[rightNums.length - 1] ?? null
      }
      if (rightNums.length === 1 && qty && rate) {
        if (rate > qty * 15) {
          amt = rate
          rate = round2(amt / qty)
        } else {
          amt = round2(qty * rate)
        }
      }
      if (amt !== null && qty !== null && rate !== null && amt > qty * rate * 50 && Math.abs(amt / 100 - qty * rate) <= 2) {
        amt = round2(amt / 100)
      }
      if (qty && rate && amt && Math.abs(qty * rate - amt) > 1 && Math.abs(qty * rate - amt) / (qty * rate) <= 0.02) {
        amt = round2(qty * rate)
      }
      if (qty && rate && !amt) amt = round2(qty * rate)

      const tokens = left.replace(/^\d+\s+/, '').split(/\s+/).filter(Boolean)
      let baleNo = ''
      let idx = 0
      if (tokens.length >= 2 && /^[A-Z]{1,3}$/i.test(tokens[0]) && /^\d{3,5}$/.test(tokens[1])) {
        baleNo = `${tokens[0].toUpperCase()} ${tokens[1]}`
        idx = 2
      } else if (tokens[0] && /^[A-Z]{1,3}\d{3,5}$/i.test(tokens[0])) {
        baleNo = tokens[0].toUpperCase()
        idx = 1
      }
      let hsn = ''
      let designNo = ''
      let pieces: number | null = null
      const nameParts: string[] = []
      for (let t = idx; t < tokens.length; t += 1) {
        const tok = tokens[t]
        const hsnCand = repairOcrHsnToken(tok)
        if (!hsn && hsnCand && hsnCand.length >= 6) {
          hsn = hsnCand
        } else if (!designNo && /^\d{3,5}$/.test(tok) && nameParts.length > 0) {
          designNo = tok
        } else if (/^\d{1,3}$/.test(tok) && nameParts.length > 0 && t >= tokens.length - 2) {
          pieces = Number(tok)
        } else if (/[A-Za-z]{2,}/.test(tok) && !/^(rl|pcs|nos|ton|box|set|rx|ts|ers|ra)$/i.test(tok)) {
          nameParts.push(tok)
        }
      }
      const name = nameParts.join(' ').trim()
      if (
        name &&
        name.replace(/[^A-Za-z]/g, '').length >= 4 &&
        qty &&
        qty > 0 &&
        qty < 100000 &&
        !/^(?:bale|item|hsn|taxable|total|gross|bank|ack|ck|dt|dy|pm|am|irn)/i.test(name)
      ) {
        upsertItem(`uom:${uom}:${qty}`, {
          id: `li-txt-${bestByQty.size + 1}`,
          itemName: tracked(name, 86, 1, 'Item Table', rawLine),
          baleNo: baleNo || undefined,
          designNo: designNo || undefined,
          hsnSac: tracked(hsn, hsn ? 85 : 0, 1),
          description: name,
          pieces,
          actualQty: qty,
          billedQty: tracked(qty, 88, 1, 'Item Table', rawLine),
          uom: tracked(uom, 86, 1),
          rate: tracked(rate, rate !== null ? 84 : 0, 1, 'Item Table', rawLine),
          discountPct: null,
          taxableAmount: tracked(amt, amt !== null ? 85 : 0, 1, 'Item Table', rawLine),
          gstRatePct: null,
          cgstAmount: null,
          sgstAmount: null,
          igstAmount: null,
          lineTotal: amt,
          accountingLedger: salesOrPurchaseLedger,
        })
      }
      continue
    }

    // 2. Numeric-anchored item row even when OCR omitted the UOM text (looks for Qty, Rate, Amount where Qty * Rate ≈ Amount)
    if (!/\b(?:gst|tax|sgst|cgst|igst|ack|irn|phone|mobile|bank|ifsc|date|invoice|challan)\b/i.test(normLine)) {
      const rowNums = extractAmountsOnText(normLine).filter((n) => n > 0 && n < 10000000)
      if (rowNums.length >= 3) {
        const amt = rowNums[rowNums.length - 1]
        const rate = rowNums[rowNums.length - 2]
        const qty = rowNums[rowNums.length - 3]
        const product = qty * rate
        if (
          qty > 0 &&
          qty < 50000 &&
          rate > 1 &&
          amt > 10 &&
          Math.abs(product - amt) <= Math.max(30, amt * 0.02)
        ) {
          const textOnly = normLine
            .replace(new RegExp(`${qty}[\\s\\S]*$`), '')
            .replace(/^\d+\s+/, '')
          const toks = textOnly.split(/\s+/).filter(Boolean)
          let baleNo = ''
          let hsn = ''
          let designNo = ''
          const nameParts: string[] = []
          for (let t = 0; t < toks.length; t += 1) {
            const tok = toks[t]
            if (t === 0 && /^[A-Z]{1,3}\d{3,5}$/i.test(tok)) {
              baleNo = tok.toUpperCase()
            } else if (t === 0 && toks[1] && /^[A-Z]{1,3}$/i.test(tok) && /^\d{3,5}$/.test(toks[1])) {
              baleNo = `${tok.toUpperCase()} ${toks[1]}`
              t += 1
            } else {
              const hc = repairOcrHsnToken(tok)
              if (!hsn && hc && hc.length >= 6) hsn = hc
              else if (!designNo && /^\d{3,5}$/.test(tok) && nameParts.length > 0) designNo = tok
              else if (/[A-Za-z]{2,}/.test(tok)) nameParts.push(tok)
            }
          }
          const name = nameParts.join(' ').trim()
          if (
            name.replace(/[^A-Za-z]/g, '').length >= 4 &&
            /[A-Za-z]{4,}/.test(name) &&
            !/^(?:taxable|total|gross|cgst|sgst|igst|net|disc|dt|dy|pm|am|ack|ck|irn|ek)/i.test(name.replace(/\./g, ''))
          ) {
            const existingSameQty = Array.from(bestByQty.entries()).find(([k]) => k.endsWith(`:${qty}`))
            const item: ExtractedLineItem = {
              id: `li-num-${bestByQty.size + 1}`,
              itemName: tracked(name, 84, 1, 'Item Zone', rawLine),
              baleNo: baleNo || undefined,
              designNo: designNo || undefined,
              hsnSac: tracked(hsn, hsn ? 82 : 0, 1),
              description: name,
              actualQty: qty,
              billedQty: tracked(qty, 85, 1, 'Item Zone', rawLine),
              uom: tracked(existingSameQty?.[1].uom.value || 'MTR', 70, 1),
              rate: tracked(rate, 84, 1, 'Item Zone', rawLine),
              discountPct: null,
              taxableAmount: tracked(round2(qty * rate), 86, 1, 'Item Zone', rawLine),
              gstRatePct: null,
              cgstAmount: null,
              sgstAmount: null,
              igstAmount: null,
              lineTotal: round2(qty * rate),
              accountingLedger: salesOrPurchaseLedger,
            }
            upsertItem(existingSameQty ? existingSameQty[0] : `num:${qty}`, item)
          }
          continue
        }
      }
    }

    // 3. Delivery Challan handwritten simple row under Description | Qty | Rate | Amount
    if (isChallan && inChallanItemBody && /[A-Za-z]{3,}/.test(normLine)) {
      const stripped = normLine.replace(/^[^A-Za-z0-9]+/, '').replace(/^(?:\d+|[A-Za-z])\s+/, '')
      const m = stripped.match(/^([A-Za-z][A-Za-z0-9\-\/\s]{2,32}?)\s+(\d{1,5})\b(.*)$/)
      if (m && !/\b(?:sempal|sem\s*ph|sampl|total|complaints|signatures|ugam|finishing|delivery|challan|deir|business|park|ahmedabad|order|condition)\b/i.test(m[1])) {
        const name = m[1].trim()
        const qty = Number(m[2])
        const tailNums = extractAmountsOnText(m[3].replace(/=/g, '.')).filter((n) => n > 0)
        const rate = tailNums.length >= 1 && tailNums[0] < 100000 ? tailNums[0] : null
        const amt = tailNums.length >= 2 ? tailNums[tailNums.length - 1] : qty && rate ? round2(qty * rate) : null
        if (name.length >= 4 && qty > 0 && (rate !== null || amt !== null || qty >= 10)) {
          upsertItem(`ch:${qty}`, {
            id: `li-ch-${bestByQty.size + 1}`,
            itemName: tracked(name, 52, 1, 'Handwritten Row', rawLine, 'Verify handwritten item description against image.'),
            hsnSac: tracked('', 0, 1),
            description: name,
            actualQty: qty,
            billedQty: tracked(qty, 54, 1, 'Handwritten Row', rawLine),
            uom: tracked('PCS', 50, 1),
            rate: tracked(rate, rate !== null ? 48 : 0, 1, 'Handwritten Row', rawLine),
            discountPct: null,
            taxableAmount: tracked(amt, amt !== null ? 50 : 0, 1, 'Handwritten Row', rawLine),
            gstRatePct: null,
            cgstAmount: null,
            sgstAmount: null,
            igstAmount: null,
            lineTotal: amt,
            accountingLedger: salesOrPurchaseLedger,
          })
        }
      }
    }
  }
  return Array.from(bestByQty.values())
}

function extractSingleVoucherFromDocument(
  doc: SegmentedDocument,
  classification: ClassificationResult,
  workspaceCompanyName?: string | null,
): ExtractedVoucherDraft {
  const isChallan = classification.subType === 'DELIVERY_CHALLAN' || classification.subType === 'JOB_WORK_CHALLAN'
  const vType = defaultVoucherTypeForSubType(classification.subType)
  const v = createEmptyVoucherDraft(doc.id, `${doc.id}-v1`, vType)

  const combinedNormalized = normalizeOcrTaxKeywords(doc.combinedText || '')
  const suppNormalized = normalizeOcrTaxKeywords(doc.supplementalText || '')
  const fullCorpus = [combinedNormalized, suppNormalized].filter(Boolean).join('\n')
  const corpusLines = fullCorpus.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)

  // Locate primary document anchor (skips noisy background paper snippets captured at top of camera photos)
  const anchorIdx = doc.allLines.findIndex((l) =>
    /\b(tax\s+invoice|delivery\s+challan|credit\s+note|debit\s+note|purchase\s+order|sales\s+order|receipt\s+voucher|payment\s+voucher|from\s*:)\b/i.test(
      normalizeOcrTaxKeywords(l.line.fullText),
    ),
  )
  const lines = anchorIdx > 0 && anchorIdx < Math.floor(doc.allLines.length * 0.48)
    ? doc.allLines.slice(anchorIdx)
    : doc.allLines
  const ocrPenalty = doc.ocrAvgConfidence !== null && doc.ocrAvgConfidence < 75 ? 18 : 0

  // 1. Invoice / Challan / Voucher / Order Number
  const docNoPatterns = isChallan
    ? [
        /(?:challan|ch\.?)\s*(?:no\.?|mo\.?|number|#)\s*[:\-_]?\s*([A-Z0-9][A-Z0-9\/\-]{0,20})/i,
      ]
    : [
        /\b([A-Z]?\d{2}-\d{2}\/[A-Z0-9]{1,8}(?:\/\d{1,6})?)\b/i,
        /(?:credit\s*note|debit\s*note|invoice|inv|bill|voucher|receipt|order|chq|ref)\s*(?:no\.?|mo\.?|number|#)\s*[:\-]?\s*([A-Z0-9][A-Z0-9\/\.\-_]{1,28})/i,
        /\bno\.?\s*[:\.\-]?\s*([A-Z0-9]{2,}[A-Z0-9\/\.\-_]{1,24})\b/i,
        /\b(?:inv|bill|voucher)\s*[:\-]\s*([A-Z0-9][A-Z0-9\/\-_]{1,28})/i,
      ]
  for (const re of docNoPatterns) {
    for (let i = 0; i < corpusLines.length; i += 1) {
      if (/\b(?:gst|gstin|phone|mobile|a\/c|alc|acct|account|ifsc|neft|rtgs|hdfc|vcob|tmb|icici|sbi|bank|micr|challan\s*no|bale|e[\-\s]*way)\b/i.test(corpusLines[i])) {
        continue
      }
      const m = corpusLines[i].match(re)
      const cand = m?.[1]?.replace(/[|_]+$/g, '').trim() || ''
      if (
        cand &&
        cand.length >= 2 &&
        /\d/.test(cand) &&
        !/^\d{10,18}$/.test(cand) &&
        !/^(date|no|mo|number|gst|gstin|pan|amount|urp|ack|irn|original|300016|380002|03087)$/i.test(cand)
      ) {
        v.voucherNumber = tracked(cand, 92 - Math.round(ocrPenalty * 0.6), 1, 'Document Header', corpusLines[i])
        break
      }
    }
    if (v.voucherNumber.value) break
  }
  if (!v.voucherNumber.value) {
    v.voucherNumber = tracked('', 0, 1, undefined, undefined, 'Document / Voucher number could not be detected cleanly.')
  }

  // 2. Voucher Date & Due Date (skip Due Date / 30 Days / L.R. Date / DD/MM/YYYY placeholder cleanly)
  for (let i = 0; i < corpusLines.length; i += 1) {
    const t = corpusLines[i]
    if (/ack\s*dt/i.test(t) || /dd\/mm\/yyyy/i.test(t)) continue
    if (/due\s*date|\b\d{1,3}\s*days\b|\bdays\s*[\(\:]/i.test(t)) {
      const d = parseAccountingDateToIso(t.replace(/.*(?:due\s*date|days)\s*[:\-\(\)]?/i, ''))
      if (d) v.dueDate = d
      continue
    }
    if (/\b(?:l\.?r\.?\s*date|challan\s*date)\b/i.test(t)) continue
    if (!v.voucherDate.value && /\b(?:invoice\s*date|bill\s*date|voucher\s*date|receipt\s*date|order\s*date|date)\b/i.test(t)) {
      const afterLabel = t.replace(/.*date\s*[:\-=]?/i, '')
      const d = parseAccountingDateToIso(afterLabel)
      if (d) {
        const isHandwrittenDoc = isChallan || classification.subType === 'LABOUR_BILL' || (doc.ocrAvgConfidence !== null && doc.ocrAvgConfidence < 48)
        v.voucherDate = tracked(
          d,
          isHandwrittenDoc ? 58 : 92 - Math.round(ocrPenalty * 0.6),
          1,
          'Date Field',
          t,
          isHandwrittenDoc ? 'Verify handwritten/OCR date against original image.' : undefined,
        )
        v.rawDateLabel = afterLabel.trim().slice(0, 24)
      }
    }
  }
  if (!v.voucherDate.value) {
    for (let i = 0; i < corpusLines.length; i += 1) {
      const t = corpusLines[i]
      if (/due\s*date|\b\d{1,3}\s*days\b|\bdays\s*[\(\:]|l\.?r\.?\s*date|dd\/mm\/yyyy|challan\s*date|bank|a\/c|ifsc/i.test(t)) continue
      const d = parseAccountingDateToIso(t)
      if (d) {
        v.voucherDate = tracked(d, 74 - Math.round(ocrPenalty * 0.6), 1, 'Header Date', t, 'Verify document date against original image.')
        break
      }
    }
  }

  // 3. GSTINs, PANs, e-Way Bill, IRN, ACK No, Transport
  const gstins = isChallan ? [] : extractGstinCandidates(fullCorpus)
  const pans = isChallan ? [] : Array.from(new Set((fullCorpus.match(PAN_GLOBAL_RE) || []).map((p) => p.toUpperCase())))
  const ewbMatch = fullCorpus.match(/(?:e[\-\s]*way\s*bill\s*(?:no\.?|number)?\s*[:\-]?\s*)(\d{12})/i)
  if (ewbMatch) v.eWayBillNo = ewbMatch[1]
  const irnMatch = fullCorpus.match(/(?:irn\s*(?:no\.?)?\s*[:\-]?\s*)([a-f0-9]{40,64})/i)
  if (irnMatch) v.irn = irnMatch[1]
  const ackMatch = fullCorpus.match(/(?:ack(?:nowledgement)?\s*no\.?\s*[:\-]?\s*)(\d{12,18})/i)
  if (ackMatch) v.ackNo = ackMatch[1]
  const transpMatch = fullCorpus.match(/\btransport\s*[:\-]?\s*([A-Za-z0-9\s]{3,35})/i)
  if (transpMatch) v.transportMode = transpMatch[1].trim()
  const agentMatch = fullCorpus.match(/\bagent\s*[:\-]?\s*([A-Za-z0-9\s]{3,35})/i)
  if (agentMatch) v.agentName = agentMatch[1].trim()
  const dispFromMatch = fullCorpus.match(/\bdisp(?:atch)?\s*from\s*[:\-]?\s*([A-Za-z0-9\s]{3,35})/i)
  if (dispFromMatch) v.dispatchFrom = dispFromMatch[1].replace(/\bto\b.*$/i, '').trim()

  // 4. Seller vs Buyer vs Consignee Separation
  let buyerCandidate = ''
  let sellerCandidate = ''
  let buyerGstin = ''
  let sellerGstin = ''
  let buyerAddress = ''
  let consigneeName = ''
  let consigneeAddress = ''
  let consigneeGstin = ''

  // Check explicit "For, <Supplier Company>" signature block (single line + wrapped firm suffix)
  const forSellerMatch = fullCorpus.match(/\bfor[ \t]*[:,\.][ \t]*([A-Z][A-Za-z0-9 \t&\._]{2,60})(?:\r?\n([A-Za-z0-9 \t&\._]{3,45}))?/i)
  if (forSellerMatch) {
    let baseFor = cleanPartyName(forSellerMatch[1])
    const nextWrapped = cleanPartyName(forSellerMatch[2] || '')
    if (
      baseFor &&
      nextWrapped &&
      baseFor.split(/\s+/).length <= 2 &&
      /^(?:poplin|palace|textile|job\s*work|industries|traders|enterprises|works|mills|creations|fabrics|exports|pvt|llp)\b/i.test(nextWrapped)
    ) {
      baseFor = cleanPartyName(`${baseFor} ${nextWrapped}`)
    }
    if (baseFor && !/authorised|signatory|terms/i.test(baseFor)) {
      sellerCandidate = baseFor
    }
  }

  // Scan columnar cells & lines cleanly (handles side-by-side "Billed to: | From:" columns!)
  const resolveSameColumnNext = (lineIdx: number, cellIdx: number, fullFallback: string): string => {
    if (lineIdx >= 0 && lineIdx + 1 < lines.length && cellIdx >= 0) {
      const curCell = lines[lineIdx].line.cells[cellIdx]
      const nextCells = lines[lineIdx + 1].line.cells
      if (curCell && nextCells.length > 0) {
        let bestCell = nextCells[0]
        let bestDist = Math.abs(bestCell.x - curCell.x)
        for (let c = 1; c < nextCells.length; c += 1) {
          const d = Math.abs(nextCells[c].x - curCell.x)
          if (d < bestDist) {
            bestDist = d
            bestCell = nextCells[c]
          }
        }
        if (bestDist <= 140) {
          const cand = cleanPartyName(bestCell.text)
          if (cand) return cand
        }
      }
    }
    return cleanPartyName(fullFallback)
  }

  // Start from primary document anchor in fullCorpus too so background paper snippets above "FROM:" are skipped!
  const corpusAnchorIdx = corpusLines.findIndex((cl) =>
    /\b(tax\s+invoice|labour\s+bill|delivery\s+challan|from\s*:|receiver|a\/c\s*name|billed?\s*to)\b/i.test(cl),
  )
  const anchoredCorpusLines =
    corpusAnchorIdx > 0 && corpusAnchorIdx < Math.floor(corpusLines.length * 0.48)
      ? corpusLines.slice(corpusAnchorIdx)
      : corpusLines

  const scanSegLists: Array<{ visualLineIdx: number; segs: Array<{ text: string; cellIdx: number }> }> = [
    ...lines.map((l, vIdx) => ({
      visualLineIdx: vIdx,
      segs:
        l.line.cells.length > 1
          ? [
              ...l.line.cells.map((c, cIdx) => ({ text: normalizeOcrTaxKeywords(c.text.trim()), cellIdx: cIdx })),
              { text: normalizeOcrTaxKeywords(l.line.fullText.trim()), cellIdx: -1 },
            ]
          : [{ text: normalizeOcrTaxKeywords(l.line.fullText.trim()), cellIdx: 0 }],
    })),
    ...anchoredCorpusLines.map((cl) => ({ visualLineIdx: -1, segs: [{ text: cl, cellIdx: -1 }] })),
  ]

  for (let i = 0; i < scanSegLists.length; i += 1) {
    const entry = scanSegLists[i]
    const nextT = i + 1 < scanSegLists.length ? scanSegLists[i + 1].segs[0]?.text || '' : ''
    const windowTxt = scanSegLists
      .slice(i, i + 6)
      .map((s) => s.segs[0]?.text || '')
      .join(' ')
    const windowNewline = scanSegLists
      .slice(i, i + 6)
      .map((s) => s.segs[0]?.text || '')
      .join('\n')

    for (const segObj of entry.segs) {
      const seg = segObj.text
      if (!buyerCandidate) {
        const buyerLabel = seg.match(
          /(?:billed?\s*to|buyer(?:\s*name)?|a\/c\s*name|customer(?:\s*name)?|sold\s*to|party\s*name|received\s*from|paid\s*to|bill\s*to|^to\s*[,\.])\s*[:\-]?\s*(.*)$/i,
        )
        if (buyerLabel) {
          const inlineVal = segObj.cellIdx >= 0 || !/\bfrom\s*:/i.test(buyerLabel[1]) ? cleanPartyName(buyerLabel[1]) : ''
          const raw = inlineVal || resolveSameColumnNext(entry.visualLineIdx, segObj.cellIdx, nextT)
          if (raw && raw.length >= 2 && !/^(gstin|address|date|invoice|original|receiver|billed|at[\-\s]*post|from|shipping\s*to)/i.test(raw)) {
            buyerCandidate = raw
            const gms = extractGstinCandidates(windowTxt)
            if (gms[0]) buyerGstin = gms[0]
            const addrLine = windowNewline.match(/address\s*[:\-]?\s*([^\n]{6,90})/i)
            if (addrLine) buyerAddress = addrLine[1].trim()
          }
        }
      }

      if (!consigneeName) {
        const consLabel = seg.match(/(?:shipped\s*to|consignee(?:\s*\(shipped\s*to\))?)\s*[:\-]?\s*(.*)$/i)
        if (consLabel) {
          const rawCons = cleanPartyName(consLabel[1]) || resolveSameColumnNext(entry.visualLineIdx, segObj.cellIdx, nextT)
          if (rawCons && rawCons.length >= 2 && !/^shipped\s*to/i.test(rawCons)) {
            consigneeName = rawCons
            if (/\bURP\b/i.test(windowTxt)) consigneeGstin = 'URP (Unregistered)'
            const addrLine = windowNewline.match(/address\s*[:\-]?\s*([^\n]{6,100})/i)
            if (addrLine) consigneeAddress = addrLine[1].trim()
          }
        }
      }

      if (!sellerCandidate) {
        const sellerLabel = seg.match(
          /(?:sold\s*by|supplier(?:\s*name)?|vendor(?:\s*name)?|billed?\s*by|^from|issued\s*by|seller)\s*[:\-]?\s*(.*)$/i,
        )
        if (sellerLabel) {
          let raw = cleanPartyName(sellerLabel[1])
          if (!raw) {
            raw = resolveSameColumnNext(entry.visualLineIdx, segObj.cellIdx, nextT)
          }
          if (!raw || /^(delivery\s*challan|tax\s*invoice|local)$/i.test(raw)) {
            for (let k = i + 1; k < Math.min(scanSegLists.length, i + 4); k += 1) {
              const cand = cleanPartyName(scanSegLists[k].segs[0]?.text || '')
              if (cand && !/^(delivery\s*challan|tax\s*invoice|local|page|original)/i.test(cand)) {
                raw = cand
                break
              }
            }
          }
          if (raw && raw.length >= 2 && !/^(delivery\s*challan|tax\s*invoice|local|your\s*logo)/i.test(raw)) {
            sellerCandidate = raw
            const gms = extractGstinCandidates(windowTxt)
            if (gms[0]) sellerGstin = gms[0]
          }
        }
      }
    }
  }

  // Fallback header scan around anchored corpus if seller still missing (only reject noisy fragments/placeholders)
  if (!sellerCandidate) {
    for (let i = 0; i < Math.min(anchoredCorpusLines.length, 8); i += 1) {
      const t = cleanPartyName(anchoredCorpusLines[i])
      if (
        t.length >= 5 &&
        /[A-Za-z]{4,}/.test(t) &&
        !/^(tax\s*invoice|invoice|delivery\s*challan|purchase|credit\s*note|debit\s*note|receipt|payment|page|original|from|receiver|a\/c\s*name|your\s*logo|all\s*ma)/i.test(
          t,
        ) &&
        (!buyerCandidate || !isSameCompany(t, buyerCandidate))
      ) {
        sellerCandidate = t
        break
      }
    }
  }
  if (!sellerGstin && gstins.length > 0) {
    // Only take a fallback GSTIN for seller if it is distinct from buyer's GSTIN (even across 1-2 char OCR noise)
    const headerSlice = anchoredCorpusLines.slice(0, 7).join(' ')
    const headerGstins = extractGstinCandidates(headerSlice)
    sellerGstin =
      headerGstins.find((g) => !buyerGstin || diceSimilarity(g.slice(2, 12), buyerGstin.slice(2, 12)) < 0.7) ||
      gstins.find((g) => !buyerGstin || diceSimilarity(g.slice(2, 12), buyerGstin.slice(2, 12)) < 0.7) ||
      ''
  }
  if (!buyerGstin && gstins.length > 1) buyerGstin = gstins.find((g) => g !== sellerGstin) || ''

  // Determine company role (Purchase vs Sales) cleanly without guessing
  let effectiveType = vType
  let needsCompanyConfirmation = false
  let challanDirection: ExtractedVoucherDraft['challanDirection'] = 'UNKNOWN'

  const matchesSeller = Boolean(workspaceCompanyName && isSameCompany(sellerCandidate, workspaceCompanyName))
  const matchesBuyer = Boolean(workspaceCompanyName && isSameCompany(buyerCandidate, workspaceCompanyName))
  if (matchesBuyer && workspaceCompanyName) {
    buyerCandidate = workspaceCompanyName
  } else if (matchesSeller && workspaceCompanyName) {
    sellerCandidate = workspaceCompanyName
  }

  if (isChallan) {
    challanDirection = matchesSeller ? 'OUTWARD' : matchesBuyer ? 'INWARD' : 'UNKNOWN'
  } else if (vType === 'Sales' || vType === 'Purchase') {
    if (matchesBuyer && !matchesSeller) {
      effectiveType = 'Purchase'
    } else if (matchesSeller && !matchesBuyer) {
      effectiveType = 'Sales'
    } else if (!workspaceCompanyName || (!matchesSeller && !matchesBuyer && Boolean(sellerCandidate || buyerCandidate))) {
      needsCompanyConfirmation = true
    }
  }

  v.voucherType = effectiveType
  v.needsCompanyConfirmation = needsCompanyConfirmation
  v.challanDirection = challanDirection
  v.challanConfirmed = isChallan ? false : undefined
  v.supplierName = sellerCandidate
  v.supplierGstin = sellerGstin
  v.buyerName = buyerCandidate
  v.buyerGstin = buyerGstin
  v.buyerAddress = buyerAddress
  v.consigneeName = consigneeName
  v.consigneeAddress = consigneeAddress
  v.consigneeGstin = consigneeGstin

  const isPurchaseDoc = effectiveType === 'Purchase' || effectiveType === 'Debit Note' || effectiveType === 'Purchase Order'
  v.salesOrPurchaseLedger = isPurchaseDoc
    ? effectiveType === 'Debit Note'
      ? 'Purchase Return'
      : 'Purchase'
    : effectiveType === 'Sales' || effectiveType === 'Credit Note'
      ? effectiveType === 'Credit Note'
        ? 'Sales Return'
        : 'Sales'
      : v.salesOrPurchaseLedger
  v.cgstLedger = isPurchaseDoc ? 'Input CGST' : 'Output CGST'
  v.sgstLedger = isPurchaseDoc ? 'Input SGST' : 'Output SGST'
  v.igstLedger = isPurchaseDoc ? 'Input IGST' : 'Output IGST'

  let chosenParty = isPurchaseDoc ? sellerCandidate : buyerCandidate || sellerCandidate
  let chosenGstin = isPurchaseDoc ? sellerGstin : buyerGstin || (gstins.length > 1 ? gstins[1] : '')
  if (workspaceCompanyName && isSameCompany(chosenParty, workspaceCompanyName)) {
    const alt = isPurchaseDoc ? buyerCandidate : sellerCandidate
    if (alt && !isSameCompany(alt, workspaceCompanyName)) {
      chosenParty = alt
      chosenGstin = isPurchaseDoc ? buyerGstin : sellerGstin
    }
  }

  const partyConf = isChallan ? 52 : chosenParty ? 90 - Math.round(ocrPenalty * 0.7) : 0
  v.partyName = tracked(
    chosenParty,
    partyConf,
    1,
    chosenParty ? 'Party Block' : undefined,
    chosenParty,
    isChallan ? 'Handwritten recipient name — verify against document.' : undefined,
  )
  v.partyLedgerName = tracked(chosenParty, Math.max(0, partyConf - 2), 1)
  v.partyGstin = tracked(isChallan ? '' : chosenGstin, !isChallan && chosenGstin ? 92 - Math.round(ocrPenalty * 0.5) : 0, 1)
  v.partyAddress = isPurchaseDoc ? '' : buyerAddress
  v.counterPartyName = isPurchaseDoc ? buyerCandidate : sellerCandidate
  v.counterPartyGstin = isPurchaseDoc ? buyerGstin : sellerGstin
  if (!isChallan && chosenGstin) v.partyPan = chosenGstin.slice(2, 12)
  else if (!isChallan && pans.length > 0) v.partyPan = pans[0]

  const pinMatch = fullCorpus.match(/\b([1-9]\d{5})\b/)
  if (pinMatch) v.partyPincode = pinMatch[1]
  const derivedState = isChallan ? '' : stateFromGstin(chosenGstin)
  if (derivedState) {
    v.partyState = derivedState
    v.placeOfSupply = derivedState
  }
  const posLine = fullCorpus.match(/(?:place\s*of\s*supply|state\s*name|state)\s*[:\-]?\s*([A-Za-z &]{3,32})/i)
  if (!isChallan && !v.placeOfSupply && posLine && !/^(urp|pan)$/i.test(posLine[1].trim())) {
    v.placeOfSupply = posLine[1].replace(/\bcode\b.*$/i, '').trim()
    v.partyState = v.placeOfSupply
  }
  v.gstRegistrationType = isChallan ? 'Unknown' : chosenGstin ? 'Regular' : 'Unregistered/Consumer'

  // 5. Line Items (prefer complete coordinate tables when populated, else richest fallback/OCR blob)
  const tblItems = extractLineItemsFromTables(doc.tables, 1, v.salesOrPurchaseLedger)
  const fallbackItems = extractLineItemsFallbackFromLines(lines, v.salesOrPurchaseLedger)
  const ocrBlobItems = extractLineItemsFromOcrTextBlob(fullCorpus, v.salesOrPurchaseLedger, isChallan)
  const scoreItems = (arr: ExtractedLineItem[], bonus = 0) =>
    arr.reduce(
      (acc, li) =>
        acc + (li.taxableAmount.value && li.rate.value && li.billedQty.value ? 4 : li.taxableAmount.value && li.rate.value ? 3 : li.billedQty.value ? 1 : 0),
      0,
    ) + bonus
  const bestCandidateItems =
    [
      { arr: tblItems, score: scoreItems(tblItems, tblItems.length >= 2 ? 2 : 0) },
      { arr: fallbackItems, score: scoreItems(fallbackItems, 0) },
      { arr: ocrBlobItems, score: scoreItems(ocrBlobItems, 0) },
    ].sort((a, b) => b.score - a.score)[0]?.arr || []
  v.lineItems = bestCandidateItems

  // 6. Financial Taxes & Totals (Skip Supplier Bank Block explicitly & reconcile candidates cleanly!)
  let grossAmount: number | null = null
  let subtotal: number | null = null
  let cgst: number | null = null
  let sgst: number | null = null
  let igst: number | null = null
  let totalTaxAmount: number | null = null
  let cgstRatePct: number | null = null
  let sgstRatePct: number | null = null
  let igstRatePct: number | null = null
  let cess = 0
  let discountPct: number | null = null
  let discount = 0
  let freight = 0
  let roundOff = 0
  let grandTotal: number | null = null
  let wordsTotal: number | null = null
  const handwrittenNotes: string[] = []
  const taxInclusive = /\b(inclusive\s*of\s*(all\s*)?taxes|incl\.?\s*of\s*tax)\b/i.test(fullCorpus)

  const grossCands: number[] = []
  const discPctCands: number[] = []
  const discAmtCands: number[] = []
  const subCands: number[] = []
  const totalTaxCands: number[] = []
  const cgstCands: number[] = []
  const sgstCands: number[] = []
  const igstCands: number[] = []
  const roundOffCands: number[] = []
  const grandTotalCands: number[] = []

  // Detect document currency from symbols/ISO codes
  const dollarHits = (fullCorpus.match(/\$/g) || []).length + (fullCorpus.match(/\bUSD\b/gi) || []).length + (fullCorpus.match(/\bS(?=\d{2,5}\b)/g) || []).length
  const inrHits = (fullCorpus.match(/₹/g) || []).length + (fullCorpus.match(/\b(?:INR|Rs\.?|Rupees|GSTIN)\b/gi) || []).length
  if (dollarHits > inrHits) {
    v.currency = 'USD'
  }

  let seenSummaryBoundary = false
  let nextLineCouldBeLessAmt = false
  for (let i = 0; i < corpusLines.length; i += 1) {
    const rawLine = corpusLines[i]
    // Strip Bank Account / IFSC / GSTIN substrings inline rather than dropping multi-column summary lines
    const safeLine = normalizeNumericOcrRow(rawLine)
      .replace(/\b(?:a\/c|alc|acct?|account)\s*\.?\s*no\.?\s*[:\-]?\s*\d{6,20}\b/gi, ' ')
      .replace(/\b(?:no|ifsc(?:\s*code)?(?:\s*no\.?)?)[\s:\-]*(?:hdfc|vcob|tmbl?|icici|sbi)?[\s:\-]*[a-z0-9\-]{5,18}\b/gi, ' ')
      .replace(/\b(?:hdfc|vcob|tmbl?|icici|sbi)\s*[\s:\-]*[a-z0-9]{4,16}\b/gi, ' ')
      .replace(/\b[A-Z]{4}[0O][A-Z0-9]{6}\b/g, ' ')
      .replace(/\b[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]{3}\b/g, ' ')
    const t = safeLine

    if (!isChallan && /\b(?:amount\s*in\s*words|rupe{1,2}s{1,2})\s*[:\-]/i.test(rawLine)) {
      const parsedWords = wordsToNumberIndianOrWestern(rawLine.replace(/.*(?:amount\s*in\s*words|rupe{1,2}s{1,2})\s*[:\-]?/i, ''))
      if (parsedWords && parsedWords > 0) wordsTotal = parsedWords
    }

    if (/\b(?:sub\s*total|subtotal|taxable\s*(?:value|amount)|cgst|sgst|igst)\b/i.test(t)) {
      seenSummaryBoundary = true
    }

    // Collect sample/handwritten notes cleanly
    if (isChallan && /\b(?:\d+\s*[\-_]?\s*)?(?:s[ea]mp[aeu]l[ec]?|s[ec]m[pf][aeu][lr]?|sem\s*ph|sample|sesempe)\b/i.test(rawLine)) {
      if (!handwrittenNotes.some((h) => h.includes(rawLine))) {
        handwrittenNotes.push(`Handwritten sample note detected: "${rawLine}" (confirm meaning)`)
      }
    }
    if (!isChallan && /\b(?:look\s*at\s*back|lalit\s*at\s*back)\b/i.test(rawLine)) {
      if (!handwrittenNotes.some((h) => h.includes(rawLine))) {
        handwrittenNotes.push(`Handwritten annotation detected: "${rawLine}"`)
      }
    }

    if (isChallan) {
      if (/\b(?:total|tota|tuoi|ak[ae]d|tok[li]dd)\b/i.test(rawLine)) {
        const val = lastAmountOnLine(rawLine.replace(/=/g, '.'))
        if (val !== null && val > 0) grandTotal = val
      }
      continue
    }

    // Strip % / @ tax-rate percentages cleanly BEFORE parsing rupee tax amounts so "2.5%" NEVER becomes Rs 2.50!
    const strippedPctText = t
      .replace(/(\d+(?:\.\d{1,2})?)\s*%/g, ' ')
      .replace(/\b(?:cgst|sgst|igst|utgst)\s*@\s*(\d+(?:\.\d{1,2})?)\b/gi, '$& ')
    const taxCleanLine = t
      .replace(/\b(\d+(?:\.\d{1,2})?)\s*%/g, ' ')
      .replace(/\b(?:cgst|sgst|igst|utgst|disc(?:ount)?)\s*[@qQ]\s*\d+(?:\.\d{1,2})?\b/gi, (m) =>
        m.replace(/[@qQ]\s*\d+(?:\.\d{1,2})?/, ' '),
      )
    // Require explicit @ or % to detect a tax percentage rate; never treat bare "SGST 59.35" amount as a rate!
    const rateMatch = t.match(/\b(?:cgst|sgst|igst)\s*(?:@\s*(\d+(?:\.\d{1,2})?)|(\d+(?:\.\d{1,2})?)\s*%)/i)
    const detectedLineRate = rateMatch ? parseAmount(rateMatch[1] || rateMatch[2]) : null

    const nums = extractAmountsOnText(taxCleanLine).filter((n) => n < 100_000_000)
    const val = nums.length > 0 ? nums[nums.length - 1] : null

    if (/\bless\s*[:\-].*\bdiscount\b/i.test(t) || /\bless\s*[:\-]\s*%?\s*discount\b/i.test(t)) {
      nextLineCouldBeLessAmt = true
      if (val !== null && val > 10) discAmtCands.push(val)
      continue
    }
    if (nextLineCouldBeLessAmt) {
      nextLineCouldBeLessAmt = false
      if (val !== null && val > 5 && !/\b(total\s*taxable|add)\b/i.test(t)) {
        discAmtCands.push(val)
        continue
      }
    }

    if (val === null) continue

    if (/\bgross\s*amount\b/i.test(strippedPctText)) {
      if (val > 0) grossCands.push(val)
    } else if (/\b(?:disc%-?amt|discount)\b/i.test(t)) {
      const pctMatch = t.match(/(\d+(?:\.\d+)?)\s*%/)
      if (pctMatch) {
        const rawPct = parseAmount(pctMatch[1])
        if (rawPct !== null) {
          discPctCands.push(rawPct > 100 && rawPct <= 9900 ? round2(rawPct / 100) : rawPct)
        }
      }
      nums.filter((n) => n > 0 && n !== Number(pctMatch?.[1])).forEach((n) => discAmtCands.push(n))
    } else if (/\b(?:amt\s*before\s*gst|sub\s*total|subtotal|taxable\s*(?:value|amount|amt)|assessable\s*value|value\s*for\s*goods)\b/i.test(t)) {
      if (val > 5) subCands.push(val)
    } else if (/\btotal\s*gst\s*tax\b|\btotal\s*gst\b/i.test(t)) {
      if (val > 0) totalTaxCands.push(val)
    } else if (/\bcgst\s*amount\b/i.test(t) || (/\bcgst\b/i.test(t) && !/\b(sgst|igst)\b/i.test(t))) {
      if (detectedLineRate !== null && !cgstRatePct) cgstRatePct = detectedLineRate
      if (val > 0 && (!cgstRatePct || Math.abs(val - cgstRatePct) > 0.01)) cgstCands.push(val)
    } else if (/\bsgst\s*amount\b/i.test(t) || (/\b(sgst|utgst)\b/i.test(t) && !/\bcgst\b/i.test(t))) {
      if (detectedLineRate !== null && !sgstRatePct) sgstRatePct = detectedLineRate
      if (val > 0 && (!sgstRatePct || Math.abs(val - sgstRatePct) > 0.01)) sgstCands.push(val)
    } else if (/\bigst\s*amount\b/i.test(t) || (/\bigst\b/i.test(t) && !/\b(cgst|sgst)\b/i.test(t))) {
      if (detectedLineRate !== null && !igstRatePct) igstRatePct = detectedLineRate
      igstCands.push(val)
    } else if (/\bcess\s*amount\b/i.test(t)) {
      cess = val
    } else if (/\b(?:freight|shipping|delivery|packing|other\s*add)\b/i.test(t) && !/\bfree\b/i.test(t) && !/\bshipping\s*to\b/i.test(t)) {
      if (val > 0) freight = round2(freight + val)
    } else if (/\b(?:round\s*off|r\s*\/\s*o)\b/i.test(t)) {
      const roNum = nums.find((n) => Math.abs(n) <= 5.0)
      if (roNum !== undefined) roundOffCands.push(roNum)
    } else if (
      /\b(grand\s*total|net\s*amt|net\s*amount|total\s*invoice\s*value|invoice\s*total|net\s*payable|final\s*amount|total\s*amount|amount\s*(?:received|paid))\b/i.test(
        t,
      ) ||
      (/^\s*total\b/i.test(t) && (seenSummaryBoundary || nums.length <= 2) && !/\btotal\s+\d+\s+\d+/i.test(t))
    ) {
      if (val > 0) grandTotalCands.push(val)
    }
  }

  // Reconcile GST decimal scales & arithmetic candidates safely
  const lineItemSum = round2(v.lineItems.reduce((s, li) => s + (li.taxableAmount.value || 0), 0))
  if (!isChallan) {
    if (grandTotalCands.length > 0) {
      grandTotal = wordsTotal
        ? grandTotalCands.find((g) => Math.abs(g - wordsTotal!) <= 2) ?? wordsTotal
        : grandTotalCands[grandTotalCands.length - 1]
    } else if (wordsTotal) {
      grandTotal = wordsTotal
    }

    const preliminaryTaxSum = round2((cgstCands[0] || 0) + (sgstCands[0] || 0) + (igstCands[0] || 0))
    const preDiscountSubMatch =
      discAmtCands.length > 0 && grandTotal !== null
        ? subCands.find((s) =>
            discAmtCands.some((d) => Math.abs(s - d + preliminaryTaxSum - grandTotal!) <= 2.5),
          )
        : undefined
    if (preDiscountSubMatch !== undefined) {
      grossAmount = preDiscountSubMatch
    } else {
      const discountAnchor = grossCands[0] ?? subCands[0] ?? (lineItemSum > 0 ? lineItemSum : null)
      if (lineItemSum > 0) {
        grossAmount = grossCands.find((g) => Math.abs(g - lineItemSum) <= 2) ?? grossCands[0] ?? lineItemSum
      } else {
        grossAmount = grossCands[0] ?? null
      }
      void discountAnchor
    }
    const discountAnchor = grossAmount ?? subCands[0] ?? (lineItemSum > 0 ? lineItemSum : null)
    discountPct = discPctCands[0] ?? null

    if (discAmtCands.length > 0 && discountAnchor) {
      const normalizedDiscs = discAmtCands
        .filter((d) => discountAnchor < 200 || d >= 5)
        .flatMap((d) => (d > discountAnchor * 0.5 && d / 100 < discountAnchor * 0.6 ? [d, round2(d / 100)] : [d]))
      const pctPool = Array.from(
        new Set(
          discPctCands.flatMap((p) => (p > 60 && p <= 9900 ? [round2(p / 100)] : p > 0 && p <= 60 ? [p] : [])),
        ),
      )

      let matchedPct: number | null = pctPool[0] ?? null
      let bestDisc: number | null = null
      for (const p of pctPool) {
        const match = normalizedDiscs.find((d) => Math.abs(d - (discountAnchor * p) / 100) <= 2.5)
        if (match !== undefined) {
          matchedPct = p
          bestDisc = match
          break
        }
      }
      if (bestDisc === null && subCands.length > 0 && grossAmount) {
        const subCand = subCands.find((s) => s > grossAmount! * 0.4 && s < grossAmount!)
        if (subCand !== undefined) {
          const impliedDisc = round2(grossAmount - subCand)
          bestDisc = normalizedDiscs.find((d) => Math.abs(d - impliedDisc) <= 2.5) ?? null
        }
      }
      if (bestDisc === null && grossAmount !== null && grandTotal !== null) {
        const impliedFromGrandTotal = round2(grossAmount + preliminaryTaxSum - grandTotal)
        if (impliedFromGrandTotal > 0 && impliedFromGrandTotal < grossAmount * 0.75) {
          bestDisc = normalizedDiscs.find((d) => Math.abs(d - impliedFromGrandTotal) <= 2.5) ?? null
        }
      }
      if (bestDisc === null && pctPool.length === 0) {
        bestDisc = normalizedDiscs.find((d) => d > 0 && d < discountAnchor * 0.75) ?? null
      }
      if (matchedPct !== null) discountPct = matchedPct
      if (bestDisc !== null) {
        discount = round2(Math.abs(bestDisc))
      } else if (discountPct && discountPct > 0 && discountPct <= 60 && grossAmount) {
        discount = round2((grossAmount * discountPct) / 100)
      }
    } else if (grossAmount && discPctCands.length > 0) {
      const cleanPct = discPctCands.find((p) => p > 0 && p <= 60) ?? null
      if (cleanPct) {
        discountPct = cleanPct
        discount = round2((grossAmount * cleanPct) / 100)
      }
    }

    const expectedSub = grossAmount !== null ? round2(grossAmount - discount) : null
    if (subCands.length > 0) {
      const scaledSubs = subCands
        .filter((s) => grossAmount ? s >= grossAmount * 0.35 : s > 20)
        .map((s) =>
          grossAmount && s > grossAmount * 10 && Math.abs(s / 100 - (expectedSub ?? grossAmount)) <= 5 ? round2(s / 100) : s,
        )
      if (expectedSub !== null) {
        subtotal = scaledSubs.find((s) => Math.abs(s - expectedSub) <= 2.0) ?? expectedSub
      } else {
        subtotal = scaledSubs[0] ?? null
      }
    } else if (expectedSub !== null) {
      subtotal = expectedSub
    } else if (lineItemSum > 0) {
      subtotal = lineItemSum
    }

    if (grandTotalCands.length > 0) {
      grandTotal = wordsTotal
        ? grandTotalCands.find((g) => Math.abs(g - wordsTotal!) <= 2) ?? wordsTotal
        : grandTotalCands[grandTotalCands.length - 1]
    } else if (wordsTotal) {
      grandTotal = wordsTotal
    }

    if (totalTaxCands.length > 0) {
      const scaledTax = totalTaxCands
        .filter((tx) => !subtotal || subtotal < 200 || tx >= 5)
        .flatMap((tx) => (subtotal && tx > subtotal * 0.5 && tx / 100 < subtotal * 0.35 ? [round2(tx / 100)] : [tx]))
      const impliedTax = grandTotal !== null && subtotal !== null ? round2(grandTotal - subtotal - freight) : null
      totalTaxAmount = impliedTax !== null
        ? scaledTax.find((tx) => Math.abs(tx - impliedTax) <= 3.0) ?? scaledTax[0] ?? null
        : scaledTax[0] ?? null
    }

    const fixTaxCand = (c: number) =>
      subtotal && c > subtotal * 0.35 && c / 100 < subtotal * 0.2 ? round2(c / 100) : c

    const cleanCgst = cgstCands.map(fixTaxCand)
    const cleanSgst = sgstCands.map(fixTaxCand)
    const cleanIgst = igstCands.map(fixTaxCand)

    igst = cleanIgst.find((x) => x > 0) ?? (cleanIgst.includes(0) ? 0 : null)
    if (totalTaxAmount !== null && totalTaxAmount > 0 && (!igst || igst === 0)) {
      const halfTax = round2(totalTaxAmount / 2)
      sgst = cleanSgst.find((x) => Math.abs(x - halfTax) <= 1.0) ?? halfTax
      cgst = cleanCgst.find((x) => Math.abs(x - halfTax) <= 1.0) ?? round2(totalTaxAmount - sgst)
    } else {
      cgst = cleanCgst[0] ?? null
      sgst = cleanSgst[0] ?? null
    }

    if (roundOffCands.length > 0) {
      const roMag = roundOffCands[0]
      if (subtotal !== null && grandTotal !== null) {
        const basePlusTax = round2(subtotal + freight + (cgst || 0) + (sgst || 0) + (igst || 0) + cess)
        if (Math.abs(basePlusTax - Math.abs(roMag) - grandTotal) <= 0.05) {
          roundOff = round2(-Math.abs(roMag))
        } else {
          roundOff = roMag
        }
      } else {
        roundOff = roMag
      }
    }

    if (subtotal && subtotal > 0) {
      if (sgst) sgstRatePct = round2((sgst / subtotal) * 100)
      if (cgst) cgstRatePct = round2((cgst / subtotal) * 100)
      if (igst) igstRatePct = round2((igst / subtotal) * 100)
    }
  } else if (v.lineItems.length > 0 && grandTotal === null) {
    grandTotal = lineItemSum > 0 ? lineItemSum : null
  }

  // Detect any standalone formatted margin number (e.g. near Terms/Signature) differing from totals
  if (!isChallan && grandTotal !== null) {
    for (const rawLine of corpusLines) {
      if (/\b(?:terms|conditions|e\.?\s*&\s*o\.?\s*e|authorised|signatory|p\.?\s*o\.?|mat\s*kaat)\b/i.test(rawLine) || /\b\d{1,3},\d{3}(?:\.\d{1,2})?\b/.test(rawLine)) {
        const marginNums = rawLine.match(/\b\d{1,3},\d{3}(?:\.\d{1,2})?\b/g) || []
        for (const mn of marginNums) {
          const val = parseAmount(mn)
          if (
            val !== null &&
            val > 100 &&
            Math.abs(val - grandTotal) > 5 &&
            (!subtotal || Math.abs(val - subtotal) > 5) &&
            (!grossAmount || Math.abs(val - grossAmount) > 5)
          ) {
            handwrittenNotes.push(`Alternate handwritten/margin amount "${mn}" spotted near signature/terms (kept printed Net Amount ${grandTotal.toFixed(2)})`)
          }
        }
      }
    }
  }

  if (grandTotal === null && subtotal !== null) {
    grandTotal = round2(subtotal + freight + (cgst || 0) + (sgst || 0) + (igst || 0) + cess + roundOff)
  }

  v.grossAmount = grossAmount
  v.discountPct = discountPct
  v.discountAmount = isChallan ? 0 : discount
  v.otherChargesAmount = isChallan ? 0 : freight
  v.subtotalTaxable = tracked(subtotal, subtotal !== null ? (isChallan ? 55 : 90 - ocrPenalty) : 0, 1)
  v.cgstRatePct = cgstRatePct
  v.sgstRatePct = sgstRatePct
  v.igstRatePct = igstRatePct
  v.cgstAmount = tracked(isChallan ? null : cgst, !isChallan && cgst !== null ? 88 : 0, 1)
  v.sgstAmount = tracked(isChallan ? null : sgst, !isChallan && sgst !== null ? 88 : 0, 1)
  v.igstAmount = tracked(isChallan ? null : igst, !isChallan && igst !== null ? 88 : 0, 1)
  v.totalTaxAmount = isChallan ? 0 : totalTaxAmount ?? (cgst || sgst || igst ? round2((cgst || 0) + (sgst || 0) + (igst || 0)) : null)
  v.cessAmount = isChallan ? 0 : cess
  v.roundOffAmount = isChallan ? 0 : roundOff
  v.taxInclusive = taxInclusive
  v.grandTotal = tracked(grandTotal, grandTotal !== null ? (isChallan ? 55 : 92 - ocrPenalty) : 0, 1)
  v.supplyNature = isChallan ? 'EXEMPT' : igst ? 'INTERSTATE' : cgst || sgst ? 'INTRASTATE' : 'UNKNOWN'
  v.changeMode = isChallan
    ? 'As Voucher'
    : v.lineItems.length > 0
      ? 'Item Invoice'
      : effectiveType === 'Sales' || effectiveType === 'Purchase'
        ? 'Accounting Invoice'
        : 'As Voucher'
  v.handwrittenNotes = handwrittenNotes

  v.narration = [
    isChallan ? `Delivery Challan ${v.voucherNumber.value}` : v.voucherNumber.value ? `Ref ${v.voucherNumber.value}` : '',
    chosenParty,
    v.transportMode ? `via ${v.transportMode}` : '',
  ]
    .filter(Boolean)
    .join(' - ')

  v.ledgerEntries = isChallan ? [] : rebuildVoucherLedgerEntries(v)
  return v
}

function classifyBankRowRule(desc: string, debit: number | null, credit: number | null): {
  mode: BankTransactionRow['mode']
  refNo: string
  chequeNo: string
  suggestedVoucherType: BankTransactionRow['suggestedVoucherType']
  counterLedger: string
  confidence: number
  needsConfirmation: boolean
  reason?: string
} {
  const upper = desc.toUpperCase()
  const refMatch = desc.match(/(?:UTR|REF|TXN|IMPS|NEFT|RTGS|UPI)[\/:\-\s]*([A-Z0-9]{6,22})/i)
  const chqMatch = desc.match(/(?:CHQ|CHEQUE|INST)\s*(?:NO\.?|#|:)?\s*(\d{4,10})/i)

  const mode: BankTransactionRow['mode'] = /CHQ|CHEQUE|CLG|DD\b/.test(upper)
    ? 'Cheque/DD'
    : /\bATM\b/.test(upper)
      ? 'ATM'
      : /\bPOS\b|\bCARD\b|\bVISA\b|\bMASTERCARD\b/.test(upper)
        ? 'Card'
        : /NEFT|RTGS|IMPS|UPI|TRANSFER|FT\b/.test(upper)
          ? 'e-Fund Transfer'
          : 'Others'

  // Extract trailing counterparty phrase cleanly where present
  const cleanedParty = desc
    .replace(/\b(NEFT|RTGS|IMPS|UPI|CR|DR|TRF|BY|TO|TRANSFER|FROM|REF|TXN)\b/gi, ' ')
    .replace(/\b\d{6,}\b/g, ' ')
    .replace(/[\/\-|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 48)

  if (debit && !credit) {
    if (/\b(BANK\s*CHG|BANK\s*CHARGES|SMS\s*CHG|SMS\s*ALERT|FOLIO|DEMAT\s*CHG|SERVICE\s*CHG|ANNUAL\s*FEE|MAINTENANCE\s*CHG)\b/.test(upper)) {
      return {
        mode,
        refNo: refMatch?.[1] || '',
        chequeNo: chqMatch?.[1] || '',
        suggestedVoucherType: 'Payment',
        counterLedger: 'Bank Charges',
        confidence: 92,
        needsConfirmation: false,
      }
    }
    if (/\b(ATM\s*(?:WDL|WITHDRAWAL|CASH)|CASH\s*WITHDRAWAL|SELF\s*(?:WDL|CHQ))\b/.test(upper)) {
      return {
        mode,
        refNo: refMatch?.[1] || '',
        chequeNo: chqMatch?.[1] || '',
        suggestedVoucherType: 'Contra',
        counterLedger: 'Cash',
        confidence: 93,
        needsConfirmation: false,
      }
    }
    if (cleanedParty.length >= 4 && !/^(opening|closing|balance|debit|withdrawal|misc)$/i.test(cleanedParty)) {
      return {
        mode,
        refNo: refMatch?.[1] || '',
        chequeNo: chqMatch?.[1] || '',
        suggestedVoucherType: 'Payment',
        counterLedger: cleanedParty,
        confidence: 74,
        needsConfirmation: true,
        reason: 'Confirm counterparty / expense ledger for outgoing bank payment.',
      }
    }
    return {
      mode,
      refNo: refMatch?.[1] || '',
      chequeNo: chqMatch?.[1] || '',
      suggestedVoucherType: 'NEEDS_CONFIRMATION',
      counterLedger: 'Suspense A/c (Confirm Ledger)',
      confidence: 48,
      needsConfirmation: true,
      reason: 'Unclear outgoing bank transaction description — confirm Payment vs Contra and select Ledger.',
    }
  }

  if (credit && !debit) {
    if (/\b(CASH\s*DEP|CASH\s*DEPOSIT|CDM)\b/.test(upper)) {
      return {
        mode,
        refNo: refMatch?.[1] || '',
        chequeNo: chqMatch?.[1] || '',
        suggestedVoucherType: 'Contra',
        counterLedger: 'Cash',
        confidence: 92,
        needsConfirmation: false,
      }
    }
    if (/\b(INTEREST\s*(?:CR|EARNED|PAID|ON)|INT\.?\s*PD)\b/.test(upper)) {
      return {
        mode,
        refNo: refMatch?.[1] || '',
        chequeNo: chqMatch?.[1] || '',
        suggestedVoucherType: 'Receipt',
        counterLedger: 'Interest Received',
        confidence: 88,
        needsConfirmation: false,
      }
    }
    if (cleanedParty.length >= 4) {
      return {
        mode,
        refNo: refMatch?.[1] || '',
        chequeNo: chqMatch?.[1] || '',
        suggestedVoucherType: 'Receipt',
        counterLedger: cleanedParty,
        confidence: 74,
        needsConfirmation: true,
        reason: 'Confirm customer / income ledger for incoming bank credit.',
      }
    }
    return {
      mode,
      refNo: refMatch?.[1] || '',
      chequeNo: chqMatch?.[1] || '',
      suggestedVoucherType: 'NEEDS_CONFIRMATION',
      counterLedger: 'Suspense A/c (Confirm Ledger)',
      confidence: 50,
      needsConfirmation: true,
      reason: 'Unclear incoming credit — confirm Receipt vs Contra vs Income ledger.',
    }
  }

  return {
    mode,
    refNo: '',
    chequeNo: '',
    suggestedVoucherType: 'NEEDS_CONFIRMATION',
    counterLedger: '',
    confidence: 35,
    needsConfirmation: true,
    reason: 'Both Debit and Credit are empty or ambiguous.',
  }
}

export function applyConfirmedStatementYear(
  bs: NonNullable<AnalyzedDocument['bankStatement']>,
  confirmedYr: number,
): NonNullable<AnalyzedDocument['bankStatement']> {
  if (!Number.isInteger(confirmedYr) || confirmedYr < 1990 || confirmedYr > 2100) return bs
  const pairs = bs.transactions
    .map((t) => {
      const m = (t.rawDateLabel || '').match(/^(\d{1,2})[\/\-](\d{1,2})$/)
      return m ? [Number(m[1]), Number(m[2])] : null
    })
    .filter((p): p is [number, number] => Boolean(p))
  const firstAlwaysMonth = pairs.length > 0 && pairs.every(([a]) => a >= 1 && a <= 12)
  const secondHasDayGT12 = pairs.some(([, b]) => b > 12 && b <= 31)
  const isMmDd = bs.currency === 'USD' || (firstAlwaysMonth && secondHasDayGT12)

  const updatedTxs = bs.transactions.map((t) => {
    if (t.date.value || !t.rawDateLabel) return t
    const m = t.rawDateLabel.match(/^(\d{1,2})[\/\-](\d{1,2})$/)
    if (!m) return t
    const a = Number(m[1])
    const b = Number(m[2])
    const mm = isMmDd ? a : b
    const dd = isMmDd ? b : a
    if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return t
    const iso = `${confirmedYr}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`
    return {
      ...t,
      date: {
        ...t.date,
        value: iso,
        confidence: 92,
        status: 'verified' as const,
        reason: `Year ${confirmedYr} confirmed by user`,
      },
    }
  })

  return {
    ...bs,
    confirmedStatementYear: confirmedYr,
    missingStatementYear: updatedTxs.some((t) => !t.date.value),
    transactions: updatedTxs,
  }
}

export function bankTransactionsToVouchers(
  docId: string,
  bankLedgerName: string,
  accountNumber: string,
  ifscCode: string,
  bankName: string,
  txs: BankTransactionRow[],
): ExtractedVoucherDraft[] {
  const vouchers: ExtractedVoucherDraft[] = []
  txs.forEach((tx, idx) => {
    const amt = tx.debit && tx.debit > 0 ? tx.debit : tx.credit && tx.credit > 0 ? tx.credit : 0
    if (amt <= 0) return
    const vType: TallyVoucherType =
      tx.suggestedVoucherType === 'NEEDS_CONFIRMATION'
        ? tx.debit
          ? 'Payment'
          : 'Receipt'
        : tx.suggestedVoucherType

    const v = createEmptyVoucherDraft(docId, `${docId}-btx-${idx + 1}`, vType)
    v.currency = tx.currency || 'INR'
    v.voucherDate = tx.date
    v.rawDateLabel = tx.rawDateLabel
    v.voucherNumber = tracked(tx.refNo || tx.chequeNo || `BNK-${idx + 1}`, 85, tx.sourcePage)
    v.referenceNo = tx.refNo || tx.chequeNo
    v.changeMode = 'As Voucher'
    v.partyName = tracked(tx.counterLedger || 'Suspense A/c', tx.confidence, tx.sourcePage)
    v.partyLedgerName = tracked(tx.counterLedger || 'Suspense A/c', tx.confidence, tx.sourcePage)
    v.salesOrPurchaseLedger = bankLedgerName
    v.grandTotal = tracked(amt, 95, tx.sourcePage)
    v.narration = tx.enrichedDetails || tx.description.value
    v.bankAllocation = {
      bankLedger: bankLedgerName,
      transactionType: tx.mode,
      instNo: tx.chequeNo || tx.refNo,
      instDate: tx.date.value || '',
      favouringName: tx.counterLedger,
      accountNo: accountNumber,
      ifsc: ifscCode,
      bankName,
      remarks: tx.enrichedDetails || tx.description.value,
    }
    v.ledgerEntries = rebuildVoucherLedgerEntries(v)
    vouchers.push(v)
  })
  return vouchers
}

function normalizeCheckNoFromText(desc: string): string {
  const m = desc.match(/\bcheck\s*#?\s*(\d{3,8}\*?)\b/i)
  return m ? m[1] : ''
}

function amountsNearlyMatchOrDecimalShift(a: number | null, b: number | null): { matched: boolean; decimalShift: boolean } {
  if (a === null || b === null) return { matched: false, decimalShift: false }
  if (Math.abs(a - b) <= 0.02) return { matched: true, decimalShift: false }
  if (b >= 100 && Math.abs(a - b / 100) <= 0.02) return { matched: true, decimalShift: true }
  return { matched: false, decimalShift: false }
}

function extractBankStatementDocument(doc: SegmentedDocument): {
  bankStatement: NonNullable<AnalyzedDocument['bankStatement']>
  vouchers: ExtractedVoucherDraft[]
} {
  const text = doc.combinedText
  const dollarHits = (text.match(/\$/g) || []).length + (text.match(/\bUSD\b/gi) || []).length
  const inrHits = (text.match(/₹/g) || []).length + (text.match(/\b(?:INR|Rs\.?)\b/gi) || []).length
  const currency = dollarHits > inrHits ? 'USD' : 'INR'

  const bankNameMatch = text.match(
    /(Relationship\s*Checking|HDFC\s*Bank|ICICI\s*Bank|State\s*Bank\s*of\s*India|SBI|Axis\s*Bank|Kotak\s*Mahindra\s*Bank|Kotak\s*Bank|Yes\s*Bank|IndusInd\s*Bank|Punjab\s*National\s*Bank|Bank\s*of\s*Baroda|Canara\s*Bank|Union\s*Bank|IDFC\s*First\s*Bank|[A-Z][A-Za-z\s]{2,24}\sBank)\b/i,
  )
  const bankName = bankNameMatch ? bankNameMatch[0].trim() : 'Bank Account'
  const acMatch = text.match(/(?:account\s*(?:no\.?|number|#)|a\/c\s*(?:no\.?|#))\s*[:\-]?\s*([X\*\d]{6,20})/i)
  const ifscMatch = text.match(/\b([A-Z]{4}0[A-Z0-9]{6})\b/)
  const bankLedgerName = acMatch ? `${bankName} #${acMatch[1]}` : bankName

  let openingBalance: number | null = null
  let closingBalance: number | null = null
  let reportedTotalCredits: number | null = null
  let reportedTotalDebits: number | null = null
  let reportedServiceCharges: number | null = null
  let reportedInterestPaid: number | null = null
  const crossSectionNotes: string[] = []

  // Parse Summary box cleanly using exact metric label followed by its immediate amount (NOT right-side Avg Balance)
  for (const { line } of doc.allLines) {
    const t = line.fullText
    const begM = t.match(/(?:beginning|opening)\s*balance(?:\s+on\s+[A-Za-z]+\s+\d{1,2})?[\s:$₹]*([0-9,]+\.\d{2})/i)
    if (begM && openingBalance === null) openingBalance = parseAmount(begM[1])

    const endM = t.match(/(?:ending|closing)\s*balance(?:\s+on\s+[A-Za-z]+\s+\d{1,2})?[\s:$₹]*([0-9,]+\.\d{2})/i)
    if (endM) {
      const ev = parseAmount(endM[1])
      if (ev !== null) closingBalance = ev
    }

    const depM = t.match(/(?:deposits\s+and\s+other\s+credits)[\s:$₹]*([0-9,]+\.\d{2})/i)
    if (depM) reportedTotalCredits = parseAmount(depM[1])

    const intM = t.match(/(?:interest\s+paid)[\s:$₹]*([0-9,]+\.\d{2})/i)
    if (intM && !/YTD/i.test(t.slice(0, intM.index! + 25))) reportedInterestPaid = parseAmount(intM[1])

    const wdlM = t.match(/(?:withdrawals\s+and\s+other\s+debits)[\s:$₹]*([0-9,]+\.\d{2})/i)
    if (wdlM) reportedTotalDebits = parseAmount(wdlM[1])

    const chgM = t.match(/(?:service\s+charges\s+and\s+fees)[\s:$₹]*([0-9,]+\.\d{2})/i)
    if (chgM) reportedServiceCharges = parseAmount(chgM[1])
  }

  // Separate primary transaction table(s) (with Debit+Credit or Balance column) from Page 2 detail sections
  const primaryTables: Array<{ pageNumber: number; tbl: ExtractedSheet }> = []
  const secondaryDetailTables: Array<{ pageNumber: number; kind: 'DEPOSIT' | 'WITHDRAWAL' | 'FEE' | 'CHECK'; tbl: ExtractedSheet }> = []

  for (const page of doc.pages) {
    for (const tbl of page.tables) {
      const hLow = tbl.headers.map((h) => h.toLowerCase().trim())
      const hasDebitAndCredit = hLow.some((h) => /debit|withdrawal/i.test(h)) && hLow.some((h) => /credit|deposit/i.test(h))
      const hasBalanceCol = hLow.some((h) => /balance/i.test(h))
      if (hasDebitAndCredit || (hasBalanceCol && hLow.some((h) => /date/i.test(h)))) {
        primaryTables.push({ pageNumber: page.pageNumber, tbl })
      } else if (/check/i.test(tbl.name) || hLow.some((h) => /check/i.test(h))) {
        secondaryDetailTables.push({ pageNumber: page.pageNumber, kind: 'CHECK', tbl })
      } else if (/deposit|credit/i.test(tbl.name) && hLow.some((h) => /date/i.test(h))) {
        secondaryDetailTables.push({ pageNumber: page.pageNumber, kind: 'DEPOSIT', tbl })
      } else if (/withdrawal|debit/i.test(tbl.name) && hLow.some((h) => /date/i.test(h))) {
        secondaryDetailTables.push({ pageNumber: page.pageNumber, kind: 'WITHDRAWAL', tbl })
      } else if (/service\s*charge|fee/i.test(tbl.name) && hLow.some((h) => /date/i.test(h))) {
        secondaryDetailTables.push({ pageNumber: page.pageNumber, kind: 'FEE', tbl })
      } else if (hLow.some((h) => /date/i.test(h)) && hLow.some((h) => /amount|debit|credit/i.test(h))) {
        primaryTables.push({ pageNumber: page.pageNumber, tbl })
      }
    }
  }

  const transactions: BankTransactionRow[] = []
  let missingStatementYear = false

  for (const { pageNumber, tbl } of primaryTables) {
    const hLow = tbl.headers.map((h) => h.toLowerCase().trim())
    const dateCol = hLow.findIndex((h) => /date|txn\s*dt/i.test(h))
    const valDateCol = hLow.findIndex((h) => /value\s*date/i.test(h))
    const descCol = hLow.findIndex((h) => /description|particulars|narration|details|remarks/i.test(h))
    const refCol = hLow.findIndex((h) => /ref|chq|cheque|inst/i.test(h))
    const debitCol = hLow.findIndex((h) => /debit|withdrawal|dr\b|paid\s*out/i.test(h))
    const creditCol = hLow.findIndex((h) => /credit|deposit|cr\b|paid\s*in/i.test(h))
    const amtCol = hLow.findIndex((h) => /^amount$/i.test(h))
    const drCrCol = hLow.findIndex((h) => /^dr\s*\/?\s*cr$/i.test(h) || /^type$/i.test(h))
    const balCol = hLow.findIndex((h) => /balance/i.test(h))
    if (dateCol === -1 || (debitCol === -1 && creditCol === -1 && amtCol === -1)) continue

    for (let r = 0; r < tbl.rows.length; r += 1) {
      const row = tbl.rows[r]
      const rawDateStr = String(row[dateCol] ?? '').trim()
      const isoDate = parseAccountingDateToIso(rawDateStr)
      const yearlessDate = !isoDate ? parseYearlessDateLabel(rawDateStr) : null
      const desc = descCol >= 0 ? String(row[descCol] ?? '').trim() : ''

      if (!isoDate && !yearlessDate && /opening\s*balance/i.test(desc) && balCol >= 0) {
        const b = parseAmount(row[balCol])
        if (b !== null && openingBalance === null) openingBalance = b
        continue
      }
      if (!isoDate && !yearlessDate && /closing\s*balance/i.test(desc) && balCol >= 0) {
        const b = parseAmount(row[balCol])
        if (b !== null) closingBalance = b
        continue
      }
      if (!isoDate && !yearlessDate) continue
      if (yearlessDate) missingStatementYear = true

      let debit: number | null = debitCol >= 0 ? parseAmount(row[debitCol]) : null
      let credit: number | null = creditCol >= 0 ? parseAmount(row[creditCol]) : null

      if (debit === null && credit === null && amtCol >= 0) {
        const singleAmt = parseAmount(row[amtCol])
        const dc = drCrCol >= 0 ? String(row[drCrCol] ?? '').trim() : ''
        if (singleAmt !== null) {
          if (/^cr/i.test(dc) || (singleAmt > 0 && /deposit|credit/i.test(tbl.name))) credit = Math.abs(singleAmt)
          else if (/^dr/i.test(dc) || singleAmt < 0 || /withdrawal|debit/i.test(tbl.name)) debit = Math.abs(singleAmt)
          else debit = Math.abs(singleAmt)
        }
      }

      const balance = balCol >= 0 ? parseAmount(row[balCol]) : null
      // Normalize OCR ".26" / "4.23" read as integer "26" / "423" using running balance difference check!
      const prevBalForFix = transactions.length > 0 ? transactions[transactions.length - 1].balance : openingBalance
      if (prevBalForFix !== null && balance !== null) {
        if (debit !== null && debit >= 10 && Math.abs(round2(prevBalForFix - debit / 100) - balance) <= 0.02) {
          debit = round2(debit / 100)
        }
        if (credit !== null && credit >= 10 && Math.abs(round2(prevBalForFix + credit / 100) - balance) <= 0.02) {
          credit = round2(credit / 100)
        }
      }
      if (debit === 0) debit = null
      if (credit === 0) credit = null
      if (debit === null && credit === null) continue

      const rule = classifyBankRowRule(desc, debit, credit)
      const refFromCol = refCol >= 0 ? String(row[refCol] ?? '').trim() : ''
      const checkInDesc = normalizeCheckNoFromText(desc)
      transactions.push({
        id: `${doc.id}-btx-${transactions.length + 1}`,
        sourcePage: pageNumber,
        date: tracked(
          isoDate,
          isoDate ? 95 : 55,
          pageNumber,
          `Row ${r + 2}`,
          rawDateStr,
          yearlessDate ? `Year missing on "${yearlessDate}" — specify statement year before Tally import.` : undefined,
        ),
        rawDateLabel: yearlessDate || isoDate || rawDateStr,
        valueDate: valDateCol >= 0 ? parseAccountingDateToIso(row[valDateCol]) : null,
        currency,
        description: tracked(desc || 'Bank Transaction', desc ? 92 : 40, pageNumber, `Row ${r + 2}`),
        mode: rule.mode,
        refNo: refFromCol || rule.refNo,
        chequeNo: checkInDesc || rule.chequeNo || (/^\d+$/.test(refFromCol) ? refFromCol : ''),
        debit,
        credit,
        balance,
        suggestedVoucherType: rule.suggestedVoucherType,
        counterLedger: rule.counterLedger,
        confidence: rule.confidence,
        needsConfirmation: rule.needsConfirmation,
        reason: rule.reason,
      })
    }
  }

  // Fallback for sparse PDF/OCR bank statements where table columns shift when Debit or Credit cells are blank
  if (transactions.length === 0) {
    let runningBal = openingBalance
    for (const { page, line } of doc.allLines) {
      const txt = line.fullText.trim()
      const dtM = txt.match(/^(\d{1,4}[\/\-]\d{1,2}[\/\-]\d{2,4}|\d{1,2}\s+[A-Za-z]{3}\s+\d{2,4})\b(.*)$/)
      if (!dtM) continue
      const isoDate = parseAccountingDateToIso(dtM[1])
      const yearlessDate = !isoDate ? parseYearlessDateLabel(dtM[1]) : null
      if (!isoDate && !yearlessDate) continue
      if (yearlessDate) missingStatementYear = true

      const rest = dtM[2].trim()
      const nums = extractAmountsOnText(rest)
      if (nums.length < 2) continue
      const balance = nums[nums.length - 1]
      const amt = Math.abs(nums[nums.length - 2])
      if (amt <= 0) continue

      let debit: number | null = null
      let credit: number | null = null
      if (runningBal !== null) {
        if (Math.abs(round2(runningBal - amt) - balance) <= 1.0) debit = amt
        else if (Math.abs(round2(runningBal + amt) - balance) <= 1.0) credit = amt
      }
      if (debit === null && credit === null) {
        if (/\b(cr|credit|receipt|deposit)\b/i.test(rest)) credit = amt
        else debit = amt
      }
      runningBal = balance

      const desc = rest
        .replace(/[-+]?(?:Rs\.?|INR|USD|\$|₹)?\s*(?:\d{1,3}(?:,\d{2,3})+|\d+)(?:\.\d{1,2})?\s*$/i, '')
        .replace(/[-+]?(?:Rs\.?|INR|USD|\$|₹)?\s*(?:\d{1,3}(?:,\d{2,3})+|\d+)(?:\.\d{1,2})?\s*$/i, '')
        .replace(/\|/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
      const rule = classifyBankRowRule(desc, debit, credit)
      transactions.push({
        id: `${doc.id}-btx-${transactions.length + 1}`,
        sourcePage: page,
        date: tracked(isoDate, isoDate ? 90 : 55, page, 'Visual Line', txt),
        rawDateLabel: yearlessDate || isoDate || dtM[1],
        valueDate: null,
        currency,
        description: tracked(desc || 'Bank Transaction', desc ? 88 : 40, page, 'Visual Line'),
        mode: rule.mode,
        refNo: rule.refNo,
        chequeNo: normalizeCheckNoFromText(desc) || rule.chequeNo,
        debit,
        credit,
        balance,
        suggestedVoucherType: rule.suggestedVoucherType,
        counterLedger: rule.counterLedger,
        confidence: rule.confidence,
        needsConfirmation: rule.needsConfirmation,
        reason: rule.reason,
      })
    }
  }

  // Enrich Primary Transactions from Page 2 Detail Sections WITHOUT creating duplicate rows!
  const enrichedIdxSet = new Set<number>()
  for (const sec of secondaryDetailTables) {
    if (sec.kind === 'CHECK') {
      // Checks Paid can have 3 repeating groups per row: Check# | Date | Amount
      for (const r of sec.tbl.rows) {
        for (let g = 0; g + 1 < r.length; g += 1) {
          const chkRaw = String(r[g] ?? '').trim()
          if (!/^\d{3,8}\*?$/.test(chkRaw)) continue
          const chkClean = chkRaw.replace('*', '')
          const cellNext = String(r[g + 1] ?? '').trim()
          const dtM = cellNext.match(/(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)/)
          const amtNext = r[g + 2] !== undefined ? parseAmount(r[g + 2]) : null
          const amtEmbedded = parseAmount(cellNext.replace(/.*\s/, ''))
          const chkDate = dtM ? dtM[1] : ''
          const chkAmt = amtNext ?? amtEmbedded

          const matchIdx = transactions.findIndex(
            (tx) =>
              tx.chequeNo.replace('*', '') === chkClean ||
              (tx.rawDateLabel === chkDate && tx.debit !== null && chkAmt !== null && Math.abs(tx.debit - chkAmt) <= 0.02),
          )
          if (matchIdx >= 0) {
            transactions[matchIdx].chequeNo = chkRaw
            transactions[matchIdx].mode = 'Cheque/DD'
            enrichedIdxSet.add(matchIdx)
          } else if (chkAmt !== null) {
            crossSectionNotes.push(
              `Page ${sec.pageNumber} Checks Paid entry Check #${chkRaw} (${chkDate}, ${currency} ${chkAmt.toFixed(2)}) did not match any main statement row.`,
            )
          }
        }
      }
      continue
    }

    const hLow = sec.tbl.headers.map((h) => h.toLowerCase().trim())
    const dateCol = hLow.findIndex((h) => /date/i.test(h))
    const descCol = hLow.findIndex((h) => /description|particulars|details/i.test(h))
    const amtCol = hLow.findIndex((h) => /amount/i.test(h))
    if (dateCol === -1 || amtCol === -1) continue

    for (const r of sec.tbl.rows) {
      const rDate = parseAccountingDateToIso(r[dateCol]) || parseYearlessDateLabel(r[dateCol])
      const rDesc = descCol >= 0 ? String(r[descCol] ?? '').trim() : ''
      const rAmt = parseAmount(r[amtCol])
      if (!rDate || rAmt === null) continue

      let matched = false
      for (let tIdx = 0; tIdx < transactions.length; tIdx += 1) {
        if (enrichedIdxSet.has(tIdx)) continue
        const tx = transactions[tIdx]
        if (tx.rawDateLabel !== rDate && tx.date.value !== rDate) continue
        const targetAmt = sec.kind === 'DEPOSIT' ? tx.credit : tx.debit
        const cmp = amountsNearlyMatchOrDecimalShift(targetAmt, rAmt)
        if (cmp.matched) {
          tx.enrichedDetails = rDesc
          if (rDesc.length > tx.description.value.length) {
            tx.description = { ...tx.description, value: rDesc }
          }
          const rule = classifyBankRowRule(rDesc, tx.debit, tx.credit)
          if (rule.refNo && !tx.refNo) tx.refNo = rule.refNo
          enrichedIdxSet.add(tIdx)
          matched = true
          if (cmp.decimalShift) {
            crossSectionNotes.push(
              `Detail row "${rDate} ${rDesc.slice(0, 40)}" OCR read amount ${rAmt}, reconciled against Page 1 (${currency} ${targetAmt?.toFixed(2)}).`,
            )
          }
          break
        }
      }

      if (!matched) {
        crossSectionNotes.push(
          `Inconsistency (Page ${sec.pageNumber} ${sec.tbl.name}): "${rDate} ${rDesc} (${currency} ${rAmt.toFixed(2)})" is NOT present in the Page 1 main Account Transactions table.`,
        )
      }
    }
  }

  // Summary box cross-check
  if (
    openingBalance !== null &&
    closingBalance !== null &&
    reportedTotalCredits !== null &&
    reportedTotalDebits !== null
  ) {
    const summaryComputedEnd = round2(
      openingBalance +
        reportedTotalCredits +
        (reportedInterestPaid || 0) -
        reportedTotalDebits -
        (reportedServiceCharges || 0),
    )
    const sumDiff = round2(Math.abs(summaryComputedEnd - closingBalance))
    if (sumDiff > 0.5) {
      crossSectionNotes.push(
        `Account Summary inconsistency: Opening (${openingBalance.toFixed(2)}) + Credits (${reportedTotalCredits.toFixed(2)}) + Interest (${(reportedInterestPaid || 0).toFixed(2)}) - Reported Withdrawals (${reportedTotalDebits.toFixed(2)}) - Service Charges (${(reportedServiceCharges || 0).toFixed(2)}) = ${summaryComputedEnd.toFixed(2)}, which differs from stated Ending Balance ${closingBalance.toFixed(2)} by ${currency} ${sumDiff.toFixed(2)}.`,
      )
    }
  }

  if (closingBalance === null && transactions.length > 0) {
    for (let i = transactions.length - 1; i >= 0; i -= 1) {
      if (transactions[i].balance !== null) {
        closingBalance = transactions[i].balance
        break
      }
    }
  }

  const accountNumber = acMatch ? acMatch[1] : ''
  const ifscCode = ifscMatch ? ifscMatch[1] : ''
  const vouchers = bankTransactionsToVouchers(
    doc.id,
    bankLedgerName,
    accountNumber,
    ifscCode,
    bankName,
    transactions,
  )

  return {
    bankStatement: {
      bankName,
      bankLedgerName,
      accountNumber,
      ifscCode,
      currency,
      statementPeriod:
        transactions.length > 0
          ? `${transactions[0].rawDateLabel || transactions[0].date.value || '?'} to ${transactions[transactions.length - 1].rawDateLabel || transactions[transactions.length - 1].date.value || '?'}`
          : '',
      missingStatementYear,
      openingBalance,
      closingBalance,
      reportedTotalCredits,
      reportedTotalDebits,
      reportedServiceCharges,
      reportedInterestPaid,
      openingBalanceConfidence: openingBalance !== null ? 92 : 0,
      closingBalanceConfidence: closingBalance !== null ? 92 : 0,
      crossSectionNotes,
      transactions,
    },
    vouchers,
  }
}

function extractLedgerMastersFromDocument(
  doc: SegmentedDocument,
  classification: ClassificationResult,
): ExtractedLedgerMasterRow[] {
  const rows: ExtractedLedgerMasterRow[] = []
  const defaultGroup =
    classification.subType === 'CUSTOMER_MASTER'
      ? 'Sundry Debtors'
      : classification.subType === 'SUPPLIER_MASTER'
        ? 'Sundry Creditors'
        : classification.subType === 'BANK_LEDGER_MASTER'
          ? 'Bank Accounts'
          : 'Sundry Debtors'

  for (const tbl of doc.tables) {
    const hLow = tbl.headers.map((h) => h.toLowerCase().trim())
    const nameCol = hLow.findIndex((h) => /^(name|ledger\s*name|party\s*name|customer\s*name|supplier\s*name|vendor\s*name|particulars|account\s*name)$/i.test(h) || /name/i.test(h))
    const grpCol = hLow.findIndex((h) => /group|under|category|type/i.test(h))
    const opCol = hLow.findIndex((h) => /opening|balance|amount|closing/i.test(h))
    const drCrCol = hLow.findIndex((h) => /dr\s*\/?\s*cr/i.test(h))
    const billDateCol = hLow.findIndex((h) => /bill.*date/i.test(h))
    const billNameCol = hLow.findIndex((h) => /bill.*(name|no|number|ref)/i.test(h))
    const billAmtCol = hLow.findIndex((h) => /bill.*amount/i.test(h))
    const billDueCol = hLow.findIndex((h) => /due/i.test(h))
    const addrCol = hLow.findIndex((h) => /address/i.test(h))
    const stateCol = hLow.findIndex((h) => /^state$/i.test(h))
    const countryCol = hLow.findIndex((h) => /country/i.test(h))
    const pinCol = hLow.findIndex((h) => /pin/i.test(h))
    const mobCol = hLow.findIndex((h) => /mobile|phone|contact/i.test(h))
    const emailCol = hLow.findIndex((h) => /mail/i.test(h))
    const panCol = hLow.findIndex((h) => /^pan/i.test(h))
    const gstinCol = hLow.findIndex((h) => /gstin|gst\s*no|uin/i.test(h))
    const bankAcCol = hLow.findIndex((h) => /a\/c\s*no|account\s*no/i.test(h))
    const ifscCol = hLow.findIndex((h) => /ifsc|ifs\s*code/i.test(h))
    const bankNameCol = hLow.findIndex((h) => /bank\s*name/i.test(h))
    const branchCol = hLow.findIndex((h) => /branch/i.test(h))

    if (nameCol === -1) continue

    for (let r = 0; r < tbl.rows.length; r += 1) {
      const row = tbl.rows[r]
      const name = String(row[nameCol] ?? '').trim()
      const billName = billNameCol >= 0 ? String(row[billNameCol] ?? '').trim() : ''
      if (!name && !billName) continue
      if (/^(total|grand\s*total)$/i.test(name)) continue

      const gstin = gstinCol >= 0 ? String(row[gstinCol] ?? '').trim().toUpperCase() : ''
      const rawGroup = grpCol >= 0 ? String(row[grpCol] ?? '').trim() : ''
      const opAmt = opCol >= 0 ? parseAmount(row[opCol]) : null
      const dcRaw = drCrCol >= 0 ? String(row[drCrCol] ?? '').trim() : ''
      const drCr: 'Dr' | 'Cr' | '' =
        /^cr/i.test(dcRaw)
          ? 'Cr'
          : /^dr/i.test(dcRaw)
            ? 'Dr'
            : opAmt !== null
              ? /creditor|supplier|vendor/i.test(rawGroup || defaultGroup)
                ? 'Cr'
                : 'Dr'
              : ''

      rows.push({
        id: `${doc.id}-lm-${rows.length + 1}`,
        name: tracked(name, name ? 94 : 0, 1, `Row ${r + 2}`),
        groupName: tracked(rawGroup || (name ? defaultGroup : ''), rawGroup || name ? 88 : 0, 1),
        openingBalance: opAmt !== null ? Math.abs(opAmt) : null,
        openingDrCr: drCr,
        billDate: billDateCol >= 0 ? parseAccountingDateToIso(row[billDateCol]) || '' : '',
        billName,
        billAmount: billAmtCol >= 0 ? parseAmount(row[billAmtCol]) : null,
        billDrCr: drCr,
        billDueDate: billDueCol >= 0 ? parseAccountingDateToIso(row[billDueCol]) || '' : '',
        address: addrCol >= 0 ? String(row[addrCol] ?? '').trim() : '',
        state: (stateCol >= 0 ? String(row[stateCol] ?? '').trim() : '') || stateFromGstin(gstin),
        country: (countryCol >= 0 ? String(row[countryCol] ?? '').trim() : '') || 'India',
        pincode: pinCol >= 0 ? String(row[pinCol] ?? '').trim() : '',
        mobile: mobCol >= 0 ? String(row[mobCol] ?? '').trim() : '',
        email: emailCol >= 0 ? String(row[emailCol] ?? '').trim() : '',
        pan: (panCol >= 0 ? String(row[panCol] ?? '').trim().toUpperCase() : '') || (gstin.length === 15 ? gstin.slice(2, 12) : ''),
        gstRegistrationType: gstin ? 'Regular' : 'Unregistered/Consumer',
        gstin,
        placeOfSupply: (stateCol >= 0 ? String(row[stateCol] ?? '').trim() : '') || stateFromGstin(gstin),
        bankAcHolder: name,
        bankAcNo: bankAcCol >= 0 ? String(row[bankAcCol] ?? '').trim() : '',
        bankIfsc: ifscCol >= 0 ? String(row[ifscCol] ?? '').trim().toUpperCase() : '',
        bankName: bankNameCol >= 0 ? String(row[bankNameCol] ?? '').trim() : '',
        bankBranch: branchCol >= 0 ? String(row[branchCol] ?? '').trim() : '',
      })
    }
  }
  return rows
}

function extractStockItemMastersFromDocument(doc: SegmentedDocument): ExtractedStockItemMasterRow[] {
  const rows: ExtractedStockItemMasterRow[] = []
  for (const tbl of doc.tables) {
    const hLow = tbl.headers.map((h) => h.toLowerCase().trim())
    const nameCol = hLow.findIndex((h) => /stock\s*item|item\s*name|product|^name$/i.test(h))
    const grpCol = hLow.findIndex((h) => /group/i.test(h))
    const catCol = hLow.findIndex((h) => /category/i.test(h))
    const uomCol = hLow.findIndex((h) => /unit|uom/i.test(h))
    const hsnCol = hLow.findIndex((h) => /hsn|sac/i.test(h))
    const igstCol = hLow.findIndex((h) => /igst|gst\s*%/i.test(h))
    const cgstCol = hLow.findIndex((h) => /cgst/i.test(h))
    const sgstCol = hLow.findIndex((h) => /sgst/i.test(h))
    const opQtyCol = hLow.findIndex((h) => /opening.*qty|opening.*quantity/i.test(h))
    const opRateCol = hLow.findIndex((h) => /opening.*rate/i.test(h))
    const costCol = hLow.findIndex((h) => /std.*cost|standard\s*cost|purchase\s*price|cost/i.test(h))
    const sellCol = hLow.findIndex((h) => /selling|std.*price|sale\s*price|rate/i.test(h))
    const mrpCol = hLow.findIndex((h) => /mrp/i.test(h))

    if (nameCol === -1) continue
    for (let r = 0; r < tbl.rows.length; r += 1) {
      const row = tbl.rows[r]
      const name = String(row[nameCol] ?? '').trim()
      if (!name) continue
      const uom = uomCol >= 0 ? String(row[uomCol] ?? '').trim() || 'Nos' : 'Nos'
      const igst = igstCol >= 0 ? parseAmount(String(row[igstCol] ?? '').replace(/%/g, '')) : null
      let cgst = cgstCol >= 0 ? parseAmount(String(row[cgstCol] ?? '').replace(/%/g, '')) : null
      let sgst = sgstCol >= 0 ? parseAmount(String(row[sgstCol] ?? '').replace(/%/g, '')) : null
      if (igst !== null && cgst === null && sgst === null) {
        cgst = round2(igst / 2)
        sgst = round2(igst / 2)
      }
      const opQty = opQtyCol >= 0 ? parseAmount(row[opQtyCol]) : null
      const opRate = opRateCol >= 0 ? parseAmount(row[opRateCol]) : null

      rows.push({
        id: `${doc.id}-si-${rows.length + 1}`,
        name: tracked(name, 95, 1, `Row ${r + 2}`),
        groupName: grpCol >= 0 ? String(row[grpCol] ?? '').trim() || 'Primary' : 'Primary',
        category: catCol >= 0 ? String(row[catCol] ?? '').trim() : '',
        units: tracked(uom, 92, 1),
        hsnSac: hsnCol >= 0 ? String(row[hsnCol] ?? '').trim() : '',
        hsnDescription: '',
        gstApplicability: igst !== null || hsnCol >= 0 ? 'Applicable' : 'Not Applicable',
        gstTaxabilityType: igst === 0 ? 'Exempt' : 'Taxable',
        igstRate: igst,
        cgstRate: cgst,
        sgstRate: sgst,
        typeOfSupply: 'Goods',
        openingQty: opQty,
        openingRate: opRate,
        openingValue: opQty !== null && opRate !== null ? round2(opQty * opRate) : null,
        stdCostRate: costCol >= 0 ? parseAmount(row[costCol]) : null,
        stdSellingRate: sellCol >= 0 ? parseAmount(row[sellCol]) : null,
        mrpRate: mrpCol >= 0 ? parseAmount(row[mrpCol]) : null,
      })
    }
  }
  return rows
}

function extractSimpleMasters(doc: SegmentedDocument, classification: ClassificationResult): {
  unitMasters: ExtractedUnitMasterRow[]
  godownMasters: ExtractedSimpleMasterRow[]
  costCentreMasters: ExtractedSimpleMasterRow[]
} {
  const unitMasters: ExtractedUnitMasterRow[] = []
  const godownMasters: ExtractedSimpleMasterRow[] = []
  const costCentreMasters: ExtractedSimpleMasterRow[] = []

  for (const tbl of doc.tables) {
    const hLow = tbl.headers.map((h) => h.toLowerCase().trim())
    if (classification.subType === 'UNIT_MASTER') {
      const symCol = hLow.findIndex((h) => /symbol|uom|unit/i.test(h))
      const formalCol = hLow.findIndex((h) => /formal/i.test(h))
      const uqcCol = hLow.findIndex((h) => /uqc|quantity\s*code/i.test(h))
      tbl.rows.forEach((r, idx) => {
        const sym = String(r[Math.max(0, symCol)] ?? '').trim()
        if (!sym) return
        unitMasters.push({
          id: `${doc.id}-u-${idx + 1}`,
          symbol: sym,
          typeOfUnit: 'Simple',
          formalName: formalCol >= 0 ? String(r[formalCol] ?? '').trim() : sym,
          uqc: uqcCol >= 0 ? String(r[uqcCol] ?? '').trim() : '',
          uqcApplicableFrom: '2026-04-01',
          firstUnit: '',
          conversion: null,
          secondUnit: '',
        })
      })
    } else if (classification.subType === 'GODOWN_MASTER') {
      const nameCol = hLow.findIndex((h) => /name|godown|location/i.test(h))
      const addrCol = hLow.findIndex((h) => /address/i.test(h))
      tbl.rows.forEach((r, idx) => {
        const nm = String(r[Math.max(0, nameCol)] ?? '').trim()
        if (nm) godownMasters.push({ id: `${doc.id}-g-${idx + 1}`, name: nm, address: addrCol >= 0 ? String(r[addrCol] ?? '').trim() : '' })
      })
    } else if (classification.subType === 'COST_CENTRE_MASTER') {
      const nameCol = hLow.findIndex((h) => /name|cost\s*centre/i.test(h))
      tbl.rows.forEach((r, idx) => {
        const nm = String(r[Math.max(0, nameCol)] ?? '').trim()
        if (nm) costCentreMasters.push({ id: `${doc.id}-cc-${idx + 1}`, name: nm })
      })
    }
  }
  return { unitMasters, godownMasters, costCentreMasters }
}

/**
 * Converts a classified SegmentedDocument into structured accounting entities
 * with per-field confidence, source locations, and zero invented values.
 */
export function extractAccountingDataFromDocument(
  doc: SegmentedDocument,
  classification: ClassificationResult,
  workspaceCompanyName?: string | null,
): AnalyzedDocument {
  let vouchers: ExtractedVoucherDraft[] = []
  let bankStatement: AnalyzedDocument['bankStatement']
  let ledgerMasters: ExtractedLedgerMasterRow[] = []
  let stockItemMasters: ExtractedStockItemMasterRow[] = []
  let unitMasters: ExtractedUnitMasterRow[] = []
  let godownMasters: ExtractedSimpleMasterRow[] = []
  let costCentreMasters: ExtractedSimpleMasterRow[] = []

  if (!classification.canExportToTally) {
    // Do not attempt to synthesize accounting objects from unreadable/unclassified files
  } else if (
    classification.subType === 'BANK_STATEMENT' ||
    classification.subType === 'BANK_TRANSACTION_REPORT' ||
    classification.subType === 'DEPOSIT_STATEMENT' ||
    classification.subType === 'WITHDRAWAL_STATEMENT' ||
    classification.subType === 'BANK_CHARGES_STATEMENT' ||
    classification.subType === 'BANK_RECONCILIATION'
  ) {
    const bankRes = extractBankStatementDocument(doc)
    bankStatement = bankRes.bankStatement
    vouchers = bankRes.vouchers
  } else if (
    classification.subType === 'LEDGER_MASTER' ||
    classification.subType === 'CUSTOMER_MASTER' ||
    classification.subType === 'SUPPLIER_MASTER' ||
    classification.subType === 'BANK_LEDGER_MASTER' ||
    classification.subType === 'OUTSTANDING_STATEMENT' ||
    classification.subType === 'TRIAL_BALANCE'
  ) {
    ledgerMasters = extractLedgerMastersFromDocument(doc, classification)
  } else if (
    classification.subType === 'STOCK_ITEM_MASTER' ||
    classification.subType === 'STOCK_GROUP_MASTER' ||
    classification.subType === 'STOCK_CATEGORY_MASTER'
  ) {
    stockItemMasters = extractStockItemMastersFromDocument(doc)
  } else if (
    classification.subType === 'UNIT_MASTER' ||
    classification.subType === 'GODOWN_MASTER' ||
    classification.subType === 'COST_CENTRE_MASTER'
  ) {
    const simple = extractSimpleMasters(doc, classification)
    unitMasters = simple.unitMasters
    godownMasters = simple.godownMasters
    costCentreMasters = simple.costCentreMasters
  } else {
    // Sales / Purchase / Credit Note / Debit Note / Order / Payment / Receipt / Journal / Contra / Expense
    const multiFromSheet = tryExtractMultiVoucherSpreadsheet(doc, classification)
    if (multiFromSheet.length > 0) {
      vouchers = multiFromSheet
    } else {
      vouchers = [extractSingleVoucherFromDocument(doc, classification, workspaceCompanyName)]
    }
  }

  let effectiveSubType = classification.subType
  let effectiveFamily = classification.family
  if ((classification.subType === 'GST_SALES_INVOICE' || classification.subType === 'SALES_INVOICE') && vouchers[0]?.voucherType === 'Purchase') {
    effectiveSubType = classification.subType === 'GST_SALES_INVOICE' ? 'GST_PURCHASE_INVOICE' : 'PURCHASE_INVOICE'
    effectiveFamily = 'PURCHASE_DOCUMENT'
  } else if ((classification.subType === 'GST_PURCHASE_INVOICE' || classification.subType === 'PURCHASE_INVOICE') && vouchers[0]?.voucherType === 'Sales') {
    effectiveSubType = classification.subType === 'GST_PURCHASE_INVOICE' ? 'GST_SALES_INVOICE' : 'SALES_INVOICE'
    effectiveFamily = 'SALES_DOCUMENT'
  }

  const title =
    vouchers[0]?.voucherNumber.value
      ? `${effectiveSubType.replace(/_/g, ' ')} #${vouchers[0].voucherNumber.value}`
      : bankStatement
        ? `${bankStatement.bankName} Statement (${bankStatement.transactions.length} txns)`
        : doc.sourceFileName

  const detectedPartyName =
    vouchers[0]?.partyName.value ||
    bankStatement?.bankName ||
    ledgerMasters[0]?.name.value ||
    stockItemMasters[0]?.name.value ||
    ''

  return {
    id: doc.id,
    sourceFileName: doc.sourceFileName,
    sourceFileType: doc.sourceFileType,
    sourceFileSizeBytes: doc.sourceFileSizeBytes,
    pageRange: doc.pageRange,
    layoutSignature: doc.layoutSignature,
    family: effectiveFamily,
    subType: effectiveSubType,
    classificationConfidence: classification.confidence,
    classificationReasons: classification.reasons,
    selectedTemplateId: classification.selectedTemplateId,
    selectedTemplateName: classification.selectedTemplateName,
    selectedSheetName: classification.selectedSheetName,
    title,
    detectedCompanyName: workspaceCompanyName || vouchers[0]?.counterPartyName || '',
    detectedPartyName,
    ocrAvgConfidence: doc.ocrAvgConfidence,
    rotationAppliedDeg: doc.rotationAppliedDeg,
    canExportToTally: classification.canExportToTally,
    cannotExportReason: classification.cannotExportReason,
    vouchers,
    bankStatement,
    ledgerMasters,
    stockItemMasters,
    unitMasters,
    godownMasters,
    costCentreMasters,
    issues: [],
    rawPreviewLines: doc.allLines.slice(0, 60).map((l) => ({ page: l.page, text: l.line.fullText })),
  }
}

function stableHexDigest64(input: string): string {
  let h1 = 0x811c9dc5
  let h2 = 0x9e3779b9
  let h3 = 0x85ebca6b
  let h4 = 0xc2b2ae35
  for (let i = 0; i < input.length; i += 1) {
    const c = input.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0
    h2 = Math.imul(h2 ^ (c + i), 0x01000193) >>> 0
    h3 = Math.imul(h3 ^ (c ^ 0x5a), 0x85ebca6b) >>> 0
    h4 = Math.imul(h4 ^ ((c << 3) + i), 0xc2b2ae35) >>> 0
  }
  return (
    h1.toString(16).padStart(8, '0') +
    h2.toString(16).padStart(8, '0') +
    h3.toString(16).padStart(8, '0') +
    h4.toString(16).padStart(8, '0')
  )
}

export function buildVoucherFingerprintHash(v: ExtractedVoucherDraft): string {
  const normParty = (v.partyLedgerName.value || v.partyName.value || '').toLowerCase().replace(/[^a-z0-9]/g, '')
  const normNum = (v.voucherNumber.value || '').toLowerCase().replace(/[^a-z0-9]/g, '')
  const normDate = (v.voucherDate.value || '').trim()
  const total = v.grandTotal.value !== null ? round2(v.grandTotal.value).toFixed(2) : '0.00'
  return stableHexDigest64(`${v.voucherType}|${normParty}|${normNum}|${normDate}|${total}`)
}
