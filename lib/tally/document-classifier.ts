import { OFFICIAL_TALLY_TEMPLATES } from '@/lib/tally/templates/official-catalog'
import { SegmentedDocument } from '@/lib/tally/document-extractor'
import type {
  DocumentFamily,
  DocumentSubType,
  TallyTemplateFormatMode,
  TallyTemplateId,
} from '@/lib/tally/types'

export type ClassificationResult = {
  family: DocumentFamily
  subType: DocumentSubType
  confidence: number
  reasons: string[]
  selectedTemplateId: TallyTemplateId
  selectedTemplateName: string
  selectedSheetName: string
  canExportToTally: boolean
  cannotExportReason?: string
}

type ClassificationContext = {
  workspaceCompanyName?: string | null
  learnedCategoryOverride?: DocumentSubType | null
  templateFormatMode?: TallyTemplateFormatMode
}

function normalizeName(s: string | null | undefined): string {
  return (s || '')
    .toLowerCase()
    .replace(/\b(pvt|private|ltd|limited|llp|inc|co|company|traders|enterprises|industries)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function tableHeadersText(doc: SegmentedDocument): string {
  return doc.tables
    .flatMap((t) => t.headers)
    .join(' | ')
    .toLowerCase()
}

/**
 * Classifies a SegmentedDocument strictly by its actual content, layout headers,
 * accounting keywords, and workspace ownership context — NEVER by filename.
 */
export function classifySegmentedDocument(
  doc: SegmentedDocument,
  ctx: ClassificationContext = {},
): ClassificationResult {
  const text = [doc.combinedText, doc.supplementalText].filter(Boolean).join('\n')
  const lower = text.toLowerCase()
  const headersLower = tableHeadersText(doc)
  const reasons: string[] = []

  // Unreadable / non-accounting check
  const meaningfulTokens = text.replace(/[^a-zA-Z0-9]/g, '').length
  if (meaningfulTokens < 12) {
    return {
      family: 'UNCLASSIFIED',
      subType: 'UNKNOWN',
      confidence: 12,
      reasons: ['Insufficient readable characters extracted to classify as a valid accounting document.'],
      selectedTemplateId: 'DEFAULT_ACCOUNTING_VOUCHER_BASIC',
      selectedTemplateName: OFFICIAL_TALLY_TEMPLATES.DEFAULT_ACCOUNTING_VOUCHER_BASIC.officialName,
      selectedSheetName: OFFICIAL_TALLY_TEMPLATES.DEFAULT_ACCOUNTING_VOUCHER_BASIC.sheetName,
      canExportToTally: false,
      cannotExportReason:
        'Document contains fewer than 12 alphanumeric characters or could not be decoded cleanly. No fabricated Tally data can be generated.',
    }
  }

  // If workspace user previously corrected this exact layout signature, prioritize learned classification
  if (ctx.learnedCategoryOverride && ctx.learnedCategoryOverride !== 'UNKNOWN') {
    reasons.push(`Matched workspace-confirmed layout classification (${ctx.learnedCategoryOverride}).`)
    return mapSubTypeToTemplate(ctx.learnedCategoryOverride, 94, reasons, ctx.templateFormatMode)
  }

  const scores: Partial<Record<DocumentSubType, number>> = {}
  const add = (sub: DocumentSubType, pts: number, reason: string) => {
    scores[sub] = (scores[sub] || 0) + pts
    reasons.push(`[${sub} +${pts}] ${reason}`)
  }

  // 1. MASTER DATA DETECTION (structured columns or lists without invoice voucher totals)
  const hasInvoiceTotals =
    /\b(grand\s+total|invoice\s+value|sub\s*total|taxable\s+value|net\s+payable|total\s+payable|invoice\s*total)\b/i.test(lower)
  const hasOpeningDrCr = /\bopening\s+balance\b|\bdr\s*\/\s*cr\b|\bsundry\s+(debtors|creditors)\b/i.test(lower)

  if (
    /\b(uqc|unit\s+quantity\s+code|formal\s+name|type\s+of\s+unit|symbol)\b/i.test(`${headersLower} ${lower.slice(0, 600)}`) &&
    !/\b(stock\s*item|hsn|sac|mrp|gstin|invoice|qty|quantity)\b/i.test(headersLower)
  ) {
    add('UNIT_MASTER', 75, 'Detected Unit of Measure / UQC columns.')
  }
  if (/\b(godown|warehouse\s+name|godown\s+or\s+location)\b/i.test(headersLower) && !/\bstock\s+journal\b/i.test(lower)) {
    add('GODOWN_MASTER', 72, 'Detected Godown / Location master columns.')
  }
  if (/\bcost\s*centre\b/i.test(headersLower) && doc.tables.every((t) => t.headers.length <= 4)) {
    add('COST_CENTRE_MASTER', 72, 'Detected Cost Centre master directory.')
  }
  if (
    (/\b(stock\s*item|product\s+list|item\s+master|sku|catalog|opening\s+stock|mrp|standard\s+cost|selling\s+price)\b/i.test(
      `${headersLower} ${lower.slice(0, 500)}`,
    ) ||
      (/\bhsn/i.test(headersLower) && /\b(gst\s*%?|igst|sgst|cgst|mrp|unit|uom)\b/i.test(headersLower) && !/\bqty\b|\bquantity\b/i.test(headersLower))) &&
    !hasInvoiceTotals &&
    !/\binvoice\s*(no|number|#)\b/i.test(lower.slice(0, 500))
  ) {
    add('STOCK_ITEM_MASTER', 84, 'Detected product catalog / Stock Item master schema without transaction totals.')
  }

  if (
    (/\b(customer\s+master|supplier\s+master|vendor\s+master|party\s+master|ledger\s+master|group\s+name)\b/i.test(
      `${headersLower} ${lower.slice(0, 600)}`,
    ) ||
      (/\b(name|party\s+name|customer\s+name|supplier\s+name|vendor\s+name)\b/i.test(headersLower) &&
        /\b(gstin|pan|opening\s+balance|ifsc|address|state|pincode|sundry)\b/i.test(headersLower))) &&
    !hasInvoiceTotals &&
    !/\b(debit|withdrawal)\b.*\b(credit|deposit)\b.*\bbalance\b/i.test(headersLower)
  ) {
    if (/\b(bank\s+name|ifs\s*code|ifsc|a\/c\s*no|account\s*no)\b/i.test(headersLower) && !/\bopening\s+balance\b/i.test(headersLower)) {
      add('BANK_LEDGER_MASTER', 74, 'Detected Bank Ledger master columns (Account No, IFSC, Bank Name).')
    } else if (/\bcustomer/i.test(`${headersLower} ${lower.slice(0, 400)}`)) {
      add('CUSTOMER_MASTER', 76, 'Detected Customer directory / master structure.')
    } else if (/\bsupplier|vendor/i.test(`${headersLower} ${lower.slice(0, 400)}`)) {
      add('SUPPLIER_MASTER', 76, 'Detected Supplier / Vendor directory structure.')
    } else {
      add('LEDGER_MASTER', 74, 'Detected Ledger master table.')
    }
  }

  if (/\btrial\s+balance\b/i.test(lower.slice(0, 600)) || (hasOpeningDrCr && /\bclosing\s+balance\b/i.test(headersLower) && !/\bdate\b/i.test(headersLower))) {
    add('TRIAL_BALANCE', 78, 'Detected Trial Balance report layout.')
  }
  if (/\boutstanding\b|\bageing\b|\bbill[\s\-]*wise\b/i.test(lower.slice(0, 600)) && /\b(bill\s*no|due\s*date|pending|overdue)\b/i.test(lower)) {
    add('OUTSTANDING_STATEMENT', 74, 'Detected Bill-wise Outstanding statement.')
  }

  // 2. BANKING DOCUMENTS
  const bankPhraseHits =
    (/\b(bank\s+statement|statement\s+of\s+account|account\s+statement|e-statement|account\s+summary|passbook)\b/i.test(lower) ? 35 : 0) +
    (/\b(opening\s+balance|closing\s+balance|available\s+balance|brought\s+forward)\b/i.test(lower) ? 25 : 0) +
    (/\b(ifsc|micr|branch\s+code|a\/c\s*no|account\s*#)\b/i.test(lower) ? 15 : 0) +
    (/\b(neft|rtgs|imps|upi|chq|cheque|atm|nach|ecs)\b/i.test(lower) ? 20 : 0) +
    (/\b(debit|withdrawal|withdrawals|dr)\b/i.test(`${headersLower} ${lower}`) &&
    /\b(credit|deposit|deposits|cr)\b/i.test(`${headersLower} ${lower}`) &&
    /\b(balance|closing)\b/i.test(`${headersLower} ${lower}`)
      ? 35
      : 0)

  if (bankPhraseHits >= 55) {
    if (/\breconciliation\b|\bbrs\b|\bunreconciled\b/i.test(lower.slice(0, 600))) {
      add('BANK_RECONCILIATION', bankPhraseHits, 'Detected Bank Reconciliation statement.')
    } else if (/\bbank\s+charges\b/i.test(lower.slice(0, 500)) && !/\bopening\s+balance\b/i.test(lower)) {
      add('BANK_CHARGES_STATEMENT', bankPhraseHits, 'Detected Bank Charges statement.')
    } else {
      add('BANK_STATEMENT', bankPhraseHits, 'Detected multi-column Bank Statement (Date, Particulars, Debit/Credit, Balance).')
    }
  }

  // 3. OTHER ACCOUNTING VOUCHERS / CHALLANS / STATEMENTS
  const hasGstInvoiceBlock =
    /\b(tax\s+invoice|gst\s+invoice|amt\s*before\s*gst|sgst\s*amount|cgst\s*amount|igst\s*amount|total\s*gst\s*tax|irn\s*no|hsn\s*\/\s*[sb]ac)\b/i.test(
      lower,
    )

  if (
    /\b(delivery\s+challan|please\s+receive\s+the\s+following\s+goods)\b/i.test(lower) &&
    !/\blabour\s+bill\b|\bjob\s*work\s+bill\b/i.test(lower) &&
    !hasGstInvoiceBlock
  ) {
    add(
      /\bjob\s*work\b/i.test(lower.slice(0, 900)) ? 'JOB_WORK_CHALLAN' : 'DELIVERY_CHALLAN',
      88,
      'Detected Delivery Challan / goods movement document without GST tax-invoice breakdown.',
    )
  } else if (/\bchallan\s*no\b/i.test(lower) && !hasGstInvoiceBlock && !/\b(labour\s+bill|job\s*work|sgst|cgst|igst|invoice)\b/i.test(lower)) {
    add(
      /\bjob\s*work\b/i.test(lower.slice(0, 900)) ? 'JOB_WORK_CHALLAN' : 'DELIVERY_CHALLAN',
      78,
      'Detected Challan movement document.',
    )
  }
  if (/\bstock\s+journal\b|\bconsumption\b.*\bproduction\b|\binter[\-\s]*godown\b/i.test(lower)) {
    add('STOCK_JOURNAL', 75, 'Detected Stock Journal consumption/production/transfer vocabulary.')
  }
  if (/\bcredit\s+note\b|\bsales\s+return\b/i.test(lower.slice(0, 900))) {
    add('CREDIT_NOTE', 82, 'Detected Credit Note / Sales Return header.')
  }
  if (/\bdebit\s+note\b|\bpurchase\s+return\b/i.test(lower.slice(0, 900))) {
    add('DEBIT_NOTE', 82, 'Detected Debit Note / Purchase Return header.')
  }
  if (/\bsales\s+order\b/i.test(lower.slice(0, 900))) {
    add('SALES_ORDER', 80, 'Detected Sales Order header.')
  }
  if (/\bpurchase\s+order\b|\bpo\s+number\b|\bp\.o\.\s*no\b/i.test(lower.slice(0, 900)) && !/\btax\s+invoice\b/i.test(lower.slice(0, 500))) {
    add('PURCHASE_ORDER', 80, 'Detected Purchase Order header.')
  }
  if (/\bpayment\s+voucher\b|\bpayment\s+advice\b|\bpaid\s+to\b|\bsupplier\s+payment\b|\bremittance\s+advice\b/i.test(lower.slice(0, 900))) {
    add('PAYMENT_VOUCHER', 78, 'Detected Payment Voucher / Supplier Payment proof cues.')
  }
  if (/\breceipt\s+voucher\b|\bpayment\s+receipt\b|\breceived\s+with\s+thanks\b|\bofficial\s+receipt\b|\bfee\s+receipt\b/i.test(lower.slice(0, 900))) {
    add('RECEIPT_VOUCHER', 78, 'Detected Receipt Voucher / Received with thanks cues.')
  }
  if (/\bcontra\s+voucher\b|\bcash\s+deposit\s+slip\b|\bcash\s+withdrawal\b/i.test(lower.slice(0, 800))) {
    add('CONTRA_VOUCHER', 76, 'Detected Contra Voucher / Cash-Bank transfer cues.')
  }
  if (/\bjournal\s+voucher\b|\badjustment\s+entry\b|\bdepreciation\s+entry\b/i.test(lower.slice(0, 800))) {
    add('JOURNAL_VOUCHER', 76, 'Detected Journal Voucher cues.')
  }
  if (/\bcash\s+book\b|\bpetty\s+cash\b/i.test(lower.slice(0, 600))) {
    add('CASH_BOOK', 74, 'Detected Cash Book / Petty Cash register.')
  }
  if (/\bexpense\s+(statement|sheet|report|register|claim|summary)\b/i.test(`${headersLower} ${lower.slice(0, 600)}`)) {
    add('EXPENSE_STATEMENT', 76, 'Detected Expense Statement / Claim register.')
  }

  // 4. INVOICES & LABOUR BILLS: SALES vs PURCHASE DISAMBIGUATION
  const isPos = /\bpos\s+invoice\b|\bcash\s+tendered\b|\bpoint\s+of\s+sale\b|\bretail\s+receipt\b/i.test(lower.slice(0, 800))
  const isExport = /\bexport\s+invoice\b|\bshipping\s+bill\b|\bport\s+of\s+loading\b|\bport\s+code\b|\blut\b/i.test(lower)
  const isLabourBill =
    (/\b(labour\s+bill|job\s*work\s+bill|job\s*work)\b/i.test(lower) || /\blabour\b[\s\S]{0,24}\bbill\b/i.test(lower.slice(0, 600))) &&
    !/\bdelivery\s+challan\b/i.test(lower.slice(0, 500))
  const hasBilledFromPair = /\bbilled?\s*to\b/i.test(lower) && /\bfrom\s*:/i.test(lower)
  const hasTableAmountCue =
    (/\b(item|particulars|description)\b/i.test(lower) && /\b(qty|quantity|rate|price)\b/i.test(lower) && /\b(amount|total)\b/i.test(lower)) ||
    /\b(hsn|sac|cgst|sgst|igst|sgst%|cgst%|bale\s*no|design\s*no)\b/i.test(lower)
  const hasInvoiceCue =
    isLabourBill ||
    hasBilledFromPair ||
    /\b(tax\s+invoice|gst\s+invoice|retail\s+invoice|commercial\s+invoice|proforma|invoice\s*no|inv\s*no|bill\s*no|bill\s+of\s+supply|amt\s*before\s*gst|sgst\s*amount|cgst\s*amount|total\s*gst\s*tax|gross\s*amount|irn\s*no)\b/i.test(
      lower,
    ) ||
    (/(^|\n)\s*invoice\b/i.test(text) && (hasTableAmountCue || /\bno\.?\s*\d{3,}\b/i.test(lower))) ||
    (hasTableAmountCue && (hasInvoiceTotals || /\bnet\s*amt\b|\bnet\s*amount\b|\bround\s*off\b|\btotal\s+[$₹]?\s*\d/i.test(lower)))

  if (hasInvoiceCue) {
    let salesScore = 54
    let purchaseScore = isLabourBill ? 64 : 52

    const headerChunk = lower.slice(0, 1400)
    if (/\bpurchase\s+(invoice|bill|voucher|register|entry)\b|\bvendor\s+bill\b|\bsupplier\s+bill\b|\binward\s+supply\b/i.test(headerChunk)) {
      purchaseScore += 45
      reasons.push('Explicit Purchase Bill / Vendor Bill terminology found in header.')
    }
    if (isLabourBill) {
      reasons.push('Detected Labour Bill / Job Work billing header.')
    }
    if (/\b(sales\s+invoice|sales\s+register|tax\s+invoice\s+issued|outward\s+supply)\b/i.test(headerChunk)) {
      salesScore += 30
      reasons.push('Explicit Sales Invoice / Outward Supply terminology found.')
    }
    if (/\b(billed\s+to|billed?\s*to|buyer|rec[ei]+ver|customer\s+name|sold\s+to|ship\s+to|shipped\s+to|consignee|a\/c\s*name|m\/s\.?)\b/i.test(lower)) {
      // Compare workspace company name against top seller block vs buyer/billed-to block
      const wsNorm = normalizeName(ctx.workspaceCompanyName)
      if (wsNorm && wsNorm.length >= 3) {
        const wsTokens = wsNorm.split(' ').filter((w) => w.length >= 3)
        const billedBlockMatch = lower.match(
          /(?:billed?\s*to|rec[ei]+ver|buyer|customer|sold\s*to|ship\s*to|consignee|a\/c\s*name|m\/s\.?)[\s\S]{0,260}/i,
        )
        const sellerTop = lower.slice(0, 480)
        const sellerBottom = lower.match(/for\s*[,:\.]\s*([^\n]{3,60})/i)?.[1] || ''

        const bigramsMatch = (a: string, b: string) => {
          if (a.length < 4 || b.length < 4) return false
          const bgA = new Map<string, number>()
          for (let i = 0; i < a.length - 1; i += 1) bgA.set(a.slice(i, i + 2), (bgA.get(a.slice(i, i + 2)) || 0) + 1)
          let hits = 0
          for (let i = 0; i < b.length - 1; i += 1) {
            const k = b.slice(i, i + 2)
            const c = bgA.get(k) || 0
            if (c > 0) { hits += 1; bgA.set(k, c - 1) }
          }
          return (2 * hits) / (a.length + b.length - 2) >= 0.62
        }

        const matchTokens = (block: string) => {
          const nb = normalizeName(block)
          if (nb.includes(wsNorm)) return true
          if (wsTokens.length === 0) return false
          const nbWords = nb.split(/\s+/).filter((w) => w.length >= 3)
          let hits = 0
          for (const t of wsTokens) {
            if (nbWords.some((w) => w === t || (w.length >= 5 && t.length >= 5 && bigramsMatch(w, t)))) {
              hits += 1
            }
          }
          return hits >= Math.min(2, wsTokens.length)
        }

        if (billedBlockMatch && matchTokens(billedBlockMatch[0])) {
          purchaseScore += 44
          reasons.push(`Workspace company "${ctx.workspaceCompanyName}" appears as Buyer/Receiver -> classified as Purchase.`)
        } else if (matchTokens(sellerTop) || matchTokens(sellerBottom)) {
          salesScore += 44
          reasons.push(`Workspace company "${ctx.workspaceCompanyName}" appears as Supplier/Issuer -> classified as Sales.`)
        }
      }
    }

    // Check voucher_type column inside spreadsheets/CSV
    if (/\bvoucher\s*type\b/i.test(headersLower)) {
      if (/\bpurchase\b/i.test(lower)) purchaseScore += 35
      if (/\bsales\b/i.test(lower)) salesScore += 35
    }

    if (isPos) {
      add('RETAIL_POS_INVOICE', salesScore + 15, 'Detected POS / Cash-Tendered Retail Invoice.')
    } else if (isExport) {
      add('EXPORT_INVOICE', salesScore + 12, 'Detected Export Invoice / Shipping Bill / Port fields.')
    } else if (isLabourBill) {
      add('LABOUR_BILL', Math.max(purchaseScore, salesScore, 78), 'Detected Labour Bill / Job Work Service Invoice.')
    } else if (purchaseScore > salesScore) {
      const hasExpenseOnly = !/\bhsn\b|\bqty\b|\bquantity\b|\buom\b/i.test(lower) && /\bservice|consulting|rent|subscription|utility|repair/i.test(lower)
      add(
        hasExpenseOnly ? 'EXPENSE_PURCHASE_BILL' : /\bcgst|sgst|igst|gstin/i.test(lower) ? 'GST_PURCHASE_INVOICE' : 'PURCHASE_INVOICE',
        purchaseScore,
        'Invoice evidence indicates incoming supplier/vendor bill (Purchase).',
      )
    } else {
      const hasService = !/\bqty\b|\bnos\b|\bpcs\b|\bkg\b/i.test(headersLower) && /\bsac\b|\bservice\s+charges\b|\bconsulting\b/i.test(lower)
      add(
        hasService ? 'SERVICE_INVOICE' : /\bcgst|sgst|igst|gstin/i.test(lower) ? 'GST_SALES_INVOICE' : 'SALES_INVOICE',
        salesScore,
        'Invoice evidence indicates outward Tax / Sales Invoice.',
      )
    }
  }

  // Fallback for Ledger Account / General Ledger report if not caught above
  if (Object.keys(scores).length === 0) {
    if (/\b(ledger\s+account|statement\s+of\s+account)\b/i.test(lower) && /\b(debit|credit|balance|dr|cr)\b/i.test(lower)) {
      add(/\bsupplier|vendor|creditor/i.test(lower) ? 'SUPPLIER_ACCOUNT_STATEMENT' : 'CUSTOMER_ACCOUNT_STATEMENT', 62, 'Detected party account ledger statement.')
    } else if (/\bgeneral\s+ledger\b/i.test(lower)) {
      add('GENERAL_LEDGER_REPORT', 62, 'Detected General Ledger report.')
    } else if (/\b(amount|total|rs\.?|inr|₹|date)\b/i.test(lower) && /\b\d[\d,]*\.\d{2}\b/.test(lower)) {
      add('EXPENSE_STATEMENT', 45, 'Detected generic financial table with dates and monetary amounts; needs review.')
    }
  }

  const ranked = (Object.entries(scores) as Array<[DocumentSubType, number]>).sort((a, b) => b[1] - a[1])
  if (ranked.length === 0) {
    return {
      family: 'UNCLASSIFIED',
      subType: 'UNKNOWN',
      confidence: 20,
      reasons: ['Could not identify an accounting document structure, master list, statement, or voucher in this file.'],
      selectedTemplateId: 'DEFAULT_ACCOUNTING_VOUCHER_BASIC',
      selectedTemplateName: OFFICIAL_TALLY_TEMPLATES.DEFAULT_ACCOUNTING_VOUCHER_BASIC.officialName,
      selectedSheetName: OFFICIAL_TALLY_TEMPLATES.DEFAULT_ACCOUNTING_VOUCHER_BASIC.sheetName,
      canExportToTally: false,
      cannotExportReason:
        'Unrecognized document type. Upload a GST/Sales/Purchase invoice, Bank Statement, Payment/Receipt/Journal voucher, Ledger master, or Stock Item list.',
    }
  }

  const [bestType, rawScore] = ranked[0]
  const confidence = Math.max(35, Math.min(98, Math.round(rawScore)))
  return mapSubTypeToTemplate(bestType, confidence, reasons, ctx.templateFormatMode)
}

export function mapSubTypeToTemplate(
  subType: DocumentSubType,
  confidence: number,
  reasons: string[],
  formatMode: TallyTemplateFormatMode = 'DEFAULT_TEMPLATE',
): ClassificationResult {
  let family: DocumentFamily = 'OTHER_ACCOUNTING'
  let templateId: TallyTemplateId = 'DEFAULT_ACCOUNTING_VOUCHER_BASIC'

  switch (subType) {
    case 'LEDGER_MASTER':
    case 'CUSTOMER_MASTER':
    case 'SUPPLIER_MASTER':
    case 'TRIAL_BALANCE':
      family = 'ACCOUNTING_MASTER'
      templateId = 'DEFAULT_LEDGER_MASTER'
      break
    case 'BANK_LEDGER_MASTER':
      family = 'ACCOUNTING_MASTER'
      templateId = 'DEFAULT_LEDGER_BANK_MASTER'
      break
    case 'OUTSTANDING_STATEMENT':
      family = 'OTHER_ACCOUNTING'
      templateId = 'DEFAULT_LEDGER_OUTSTANDING'
      break
    case 'STOCK_ITEM_MASTER':
    case 'STOCK_GROUP_MASTER':
    case 'STOCK_CATEGORY_MASTER':
      family = 'ACCOUNTING_MASTER'
      templateId = 'DEFAULT_STOCK_ITEM_MASTER'
      break
    case 'UNIT_MASTER':
      family = 'ACCOUNTING_MASTER'
      templateId = 'DEFAULT_UNIT_MASTER'
      break
    case 'COST_CENTRE_MASTER':
      family = 'ACCOUNTING_MASTER'
      templateId = 'DEFAULT_COST_CENTRE_MASTER'
      break
    case 'GODOWN_MASTER':
      family = 'ACCOUNTING_MASTER'
      templateId = 'DEFAULT_GODOWN_MASTER'
      break

    case 'SALES_INVOICE':
    case 'GST_SALES_INVOICE':
    case 'RETAIL_POS_INVOICE':
    case 'EXPORT_INVOICE':
    case 'SERVICE_INVOICE':
    case 'CREDIT_NOTE':
      family = 'SALES_DOCUMENT'
      templateId =
        formatMode === 'MULTI_COLUMN_SALES' ? 'FIXED_SALES_MULTI_COLUMN' : 'DEFAULT_ACCOUNTING_VOUCHER_ITEM'
      break
    case 'SALES_ORDER':
      family = 'SALES_DOCUMENT'
      templateId = 'DEFAULT_ORDER_VOUCHER'
      break

    case 'PURCHASE_INVOICE':
    case 'GST_PURCHASE_INVOICE':
    case 'EXPENSE_PURCHASE_BILL':
    case 'DEBIT_NOTE':
      family = 'PURCHASE_DOCUMENT'
      templateId = 'DEFAULT_ACCOUNTING_VOUCHER_ITEM'
      break
    case 'PURCHASE_ORDER':
      family = 'PURCHASE_DOCUMENT'
      templateId = 'DEFAULT_ORDER_VOUCHER'
      break

    case 'BANK_STATEMENT':
    case 'BANK_TRANSACTION_REPORT':
    case 'DEPOSIT_STATEMENT':
    case 'WITHDRAWAL_STATEMENT':
    case 'CHEQUE_REGISTER':
    case 'BANK_CHARGES_STATEMENT':
    case 'BANK_RECONCILIATION':
      family = 'BANKING_DOCUMENT'
      templateId = 'DEFAULT_ACCOUNTING_VOUCHER_BANK'
      break

    case 'STOCK_JOURNAL':
    case 'DELIVERY_CHALLAN':
    case 'JOB_WORK_CHALLAN':
      family = 'OTHER_ACCOUNTING'
      templateId = 'DEFAULT_INVENTORY_VOUCHER'
      break

    case 'LABOUR_BILL':
      family = 'PURCHASE_DOCUMENT'
      templateId = 'DEFAULT_ACCOUNTING_VOUCHER_BASIC'
      break

    case 'PAYMENT_VOUCHER':
    case 'RECEIPT_VOUCHER':
    case 'CONTRA_VOUCHER':
    case 'JOURNAL_VOUCHER':
    case 'EXPENSE_STATEMENT':
    case 'CASH_BOOK':
    case 'CUSTOMER_ACCOUNT_STATEMENT':
    case 'SUPPLIER_ACCOUNT_STATEMENT':
    case 'GENERAL_LEDGER_REPORT':
      family = 'OTHER_ACCOUNTING'
      templateId = 'DEFAULT_ACCOUNTING_VOUCHER_BASIC'
      break

    default:
      family = 'UNCLASSIFIED'
      templateId = 'DEFAULT_ACCOUNTING_VOUCHER_BASIC'
      return {
        family,
        subType: 'UNKNOWN',
        confidence: 15,
        reasons,
        selectedTemplateId: templateId,
        selectedTemplateName: OFFICIAL_TALLY_TEMPLATES[templateId].officialName,
        selectedSheetName: OFFICIAL_TALLY_TEMPLATES[templateId].sheetName,
        canExportToTally: false,
        cannotExportReason: 'Could not map document reliably to an official TallyPrime template.',
      }
  }

  const spec = OFFICIAL_TALLY_TEMPLATES[templateId]
  return {
    family,
    subType,
    confidence,
    reasons,
    selectedTemplateId: templateId,
    selectedTemplateName: spec.officialName,
    selectedSheetName: spec.sheetName,
    canExportToTally: true,
  }
}
