import {
  buildVoucherFingerprintHash,
  INDIAN_STATE_CODES,
} from '@/lib/tally/accounting-extractor'
import type {
  AnalyzedDocument,
  ExtractedVoucherDraft,
  ValidationIssue,
} from '@/lib/tally/types'

const GSTIN_CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

export function validateGstinFormatAndChecksum(gstin: string): {
  validFormat: boolean
  validChecksum: boolean
  validStateCode: boolean
  stateName: string
} {
  const clean = (gstin || '').trim().toUpperCase()
  const validFormat = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(clean)
  const stateCode = clean.slice(0, 2)
  const stateName = INDIAN_STATE_CODES[stateCode] || ''
  const validStateCode = Boolean(stateName)

  if (!validFormat) {
    return { validFormat: false, validChecksum: false, validStateCode, stateName }
  }

  let factor = 1
  let sum = 0
  for (let i = 0; i < 14; i += 1) {
    const codePoint = GSTIN_CHARSET.indexOf(clean[i])
    if (codePoint < 0) return { validFormat: false, validChecksum: false, validStateCode, stateName }
    const digit = codePoint * factor
    factor = factor === 1 ? 2 : 1
    sum += Math.floor(digit / 36) + (digit % 36)
  }
  const rem = sum % 36
  const checkCode = GSTIN_CHARSET[(36 - rem) % 36]
  return {
    validFormat: true,
    validChecksum: clean[14] === checkCode,
    validStateCode,
    stateName,
  }
}

export function validateVoucherDraft(
  docId: string,
  v: ExtractedVoucherDraft,
  options?: { suppressMissingDate?: boolean; isChallan?: boolean },
): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  let seq = 1
  const push = (issue: Omit<ValidationIssue, 'id' | 'documentId'>) => {
    issues.push({
      id: `${v.id}-iss-${seq++}`,
      documentId: docId,
      ...issue,
    })
  }

  // 0. Company Role & Handwritten Annotation & Challan Non-Liability Gates
  if (v.needsCompanyConfirmation) {
    push({
      severity: 'error',
      code: 'AMBIGUOUS_CLASSIFICATION',
      field: 'voucherType',
      title: 'Confirm Your Accounting Company (Sales vs Purchase)',
      message: `Cannot determine whether "${v.voucherNumber.value || 'this invoice'}" between Supplier "${v.supplierName || 'Unknown'}" and Buyer "${v.buyerName || 'Unknown'}" is a Purchase or Sales Voucher because your Accounting Company name did not match either party. Select Sales or Purchase before exporting.`,
      blocking: true,
    })
  }

  if (v.handwrittenNotes && v.handwrittenNotes.length > 0) {
    push({
      severity: 'warning',
      code: 'HANDWRITING_REVIEW',
      title: 'Handwritten / Floating Annotations Detected',
      message: `${v.handwrittenNotes.join(' | ')}. Printed invoice figures were preserved; do NOT apply handwritten deductions without explicit confirmation.`,
    })
  }

  // 1. Required fields check (never fabricate missing financial numbers or dates)
  if (!v.voucherDate.value) {
    if (!options?.suppressMissingDate) {
      push({
        severity: 'error',
        code: 'MISSING_REQUIRED_FIELD',
        field: 'voucherDate',
        title: 'Missing Voucher Date',
        message: `Voucher ${v.voucherNumber.value || '(no number)'} has no valid date. Enter the document date before importing into TallyPrime.`,
        blocking: true,
      })
    }
  } else if (v.voucherDate.confidence < 75) {
    push({
      severity: 'warning',
      code: 'LOW_CONFIDENCE_FIELD',
      field: 'voucherDate',
      title: 'Verify Voucher Date',
      message: `Date "${v.voucherDate.value}" was extracted at ${v.voucherDate.confidence}% confidence. Confirm before export.`,
    })
  }

  if (!v.voucherNumber.value) {
    push({
      severity: 'warning',
      code: 'MISSING_REQUIRED_FIELD',
      field: 'voucherNumber',
      title: 'Missing Invoice / Voucher Number',
      message: 'Document number could not be reliably identified. Assign a unique Voucher Number for TallyPrime.',
    })
  }

  const party = v.partyLedgerName.value || v.partyName.value
  if (!party) {
    push({
      severity: 'error',
      code: 'MISSING_REQUIRED_FIELD',
      field: 'partyLedgerName',
      title: 'Missing Party Ledger',
      message: 'Supplier/Customer ledger could not be determined cleanly. Select or enter the exact Tally Ledger Name.',
      blocking: true,
    })
  }

  if ((v.grandTotal.value === null || v.grandTotal.value <= 0) && !options?.isChallan) {
    push({
      severity: 'error',
      code: 'MISSING_REQUIRED_FIELD',
      field: 'grandTotal',
      title: 'Missing or Zero Grand Total',
      message: 'Grand Total / Voucher Amount is missing or zero. Verify and fill the exact document total.',
      blocking: true,
    })
  } else if ((v.grandTotal.value === null || v.grandTotal.value <= 0) && options?.isChallan) {
    push({
      severity: 'warning',
      code: 'LOW_CONFIDENCE_FIELD',
      field: 'grandTotal',
      title: 'Verify Challan Memo Amount',
      message: 'Challan amount could not be confirmed automatically. Confirm item quantity, rate, and memo value if needed.',
    })
  }

  // 2. GSTIN validation
  if (v.partyGstin.value) {
    const gRes = validateGstinFormatAndChecksum(v.partyGstin.value)
    if (!gRes.validFormat) {
      push({
        severity: 'error',
        code: 'INVALID_GSTIN',
        field: 'partyGstin',
        title: 'Invalid GSTIN Format',
        message: `GSTIN "${v.partyGstin.value}" does not match the 15-character Indian GSTIN structure.`,
      })
    } else if (!gRes.validChecksum) {
      push({
        severity: 'warning',
        code: 'INVALID_GSTIN',
        field: 'partyGstin',
        title: 'GSTIN Checksum Warning',
        message: `GSTIN "${v.partyGstin.value}" failed the check-digit verification (possible OCR typo). Verify carefully.`,
      })
    } else if (!gRes.validStateCode) {
      push({
        severity: 'warning',
        code: 'STATE_CODE_MISMATCH',
        field: 'partyGstin',
        title: 'Unknown GSTIN State Code',
        message: `GSTIN prefix "${v.partyGstin.value.slice(0, 2)}" is not a standard GST state code.`,
      })
    }
  } else if (
    (v.voucherType === 'Sales' || v.voucherType === 'Purchase') &&
    ((v.cgstAmount.value || 0) > 0 || (v.sgstAmount.value || 0) > 0 || (v.igstAmount.value || 0) > 0)
  ) {
    push({
      severity: 'warning',
      code: 'MISSING_REQUIRED_FIELD',
      field: 'partyGstin',
      title: 'Tax Charged Without Party GSTIN',
      message: 'Invoice includes GST taxes, but party GSTIN is missing. Confirm whether B2C/Unregistered or enter GSTIN.',
    })
  }

  // 3. Line item Qty * Rate arithmetic check
  let sumLines = 0
  v.lineItems.forEach((li, idx) => {
    const qty = li.billedQty.value
    const rate = li.rate.value
    const taxable = li.taxableAmount.value
    if (taxable !== null) sumLines += taxable
    if (qty !== null && rate !== null && taxable !== null) {
      const discFactor = li.discountPct !== null ? 1 - li.discountPct / 100 : 1
      const preTaxExpected = round2(qty * rate * discFactor)
      const gstInclusiveExpected = li.gstRatePct ? round2(preTaxExpected * (1 + li.gstRatePct / 100)) : preTaxExpected
      const diff = round2(Math.min(Math.abs(preTaxExpected - taxable), Math.abs(gstInclusiveExpected - taxable)))
      if (diff > 1.0) {
        push({
          severity: 'warning',
          code: 'MATH_MISMATCH',
          field: `lineItems[${idx}]`,
          title: `Line ${idx + 1} Math Mismatch`,
          message: `"${li.itemName.value}": Qty (${qty}) × Rate (${rate})${li.discountPct ? ` less ${li.discountPct}%` : ''} = ${preTaxExpected.toFixed(2)}, but extracted amount is ${taxable.toFixed(2)} (diff ${diff.toFixed(2)}).`,
        })
      }
    }
  })

  // 4. GST & Invoice Grand Total reconciliation
  const c = v.cgstAmount.value || 0
  const s = v.sgstAmount.value || 0
  const ig = v.igstAmount.value || 0
  if (ig > 0 && (c > 0 || s > 0)) {
    push({
      severity: 'warning',
      code: 'GST_CALC_MISMATCH',
      title: 'Mixed IGST & CGST/SGST',
      message: `Both IGST (${ig.toFixed(2)}) and CGST/SGST (${(c + s).toFixed(2)}) appear on voucher ${v.voucherNumber.value}. Verify tax components.`,
    })
  }
  if ((c > 0 || s > 0) && Math.abs(c - s) > 1.0) {
    push({
      severity: 'warning',
      code: 'GST_CALC_MISMATCH',
      title: 'CGST vs SGST Unequal',
      message: `CGST (${c.toFixed(2)}) and SGST (${s.toFixed(2)}) normally match equally.`,
    })
  }

  const sub = v.subtotalTaxable.value
  const gt = v.grandTotal.value
  const gross = v.grossAmount ?? (sumLines > 0 ? round2(sumLines) : null)
  if (sub !== null && gt !== null && (v.voucherType === 'Sales' || v.voucherType === 'Purchase' || v.voucherType === 'Credit Note' || v.voucherType === 'Debit Note')) {
    const linesMatchTaxInclusiveTotal = v.lineItems.some((li) => (li.gstRatePct || 0) > 0) && Math.abs(sumLines - gt) <= 2.0
    if (sumLines > 0 && gross !== null && Math.abs(sumLines - gross) > 2.0 && Math.abs(sumLines - sub) > 2.0 && !linesMatchTaxInclusiveTotal) {
      push({
        severity: 'warning',
        code: 'MATH_MISMATCH',
        field: 'subtotalTaxable',
        title: 'Line Items Sum vs Subtotal Mismatch',
        message: `Sum of extracted items (${sumLines.toFixed(2)}) differs from invoice gross (${gross.toFixed(2)}) / taxable subtotal (${sub.toFixed(2)}). Check for missed lines or discounts.`,
      })
    }

    // Check pre-GST discount consistency cleanly without double-subtracting discount
    const expectedFromPostDiscSub = round2(sub + v.otherChargesAmount + c + s + ig + v.cessAmount + v.roundOffAmount)
    const expectedFromPreDiscSub = round2(sub - v.discountAmount + v.otherChargesAmount + c + s + ig + v.cessAmount + v.roundOffAmount)
    const diffPost = round2(Math.abs(expectedFromPostDiscSub - gt))
    const diffPre = round2(Math.abs(expectedFromPreDiscSub - gt))
    const bestDiff = Math.min(diffPost, diffPre)
    const bestExpected = diffPost <= diffPre ? expectedFromPostDiscSub : expectedFromPreDiscSub

    if (bestDiff > 1.5 && !v.taxInclusive) {
      push({
        severity: 'warning',
        code: 'MATH_MISMATCH',
        field: 'grandTotal',
        title: 'Invoice Total Discrepancy',
        message: `Computed total (${bestExpected.toFixed(2)}) differs from extracted Grand Total (${gt.toFixed(2)}) by ${bestDiff.toFixed(2)}. Review before export.`,
      })
    }
  }

  // 5. Double-entry Debit vs Credit balance check
  let totalDr = 0
  let totalCr = 0
  for (const le of v.ledgerEntries) {
    if (le.drCr === 'Dr') totalDr += le.amount
    else totalCr += le.amount
  }
  const drCrDiff = round2(Math.abs(totalDr - totalCr))
  if (v.ledgerEntries.length > 0 && drCrDiff > 0.05) {
    push({
      severity: 'error',
      code: 'UNBALANCED_DR_CR',
      title: 'Debit / Credit Imbalance',
      message: `Total Debit (${totalDr.toFixed(2)}) does not equal Total Credit (${totalCr.toFixed(2)}), difference ${drCrDiff.toFixed(2)}. Adjust Round Off or Ledger amounts to balance.`,
      blocking: true,
    })
  }

  return issues
}

/**
 * Validates an entire batch of analyzed documents: arithmetic, GSTINs,
 * bank continuity, ambiguity, in-batch duplicates, and historical duplicates.
 */
export function validateAnalyzedDocuments(
  docs: AnalyzedDocument[],
  historicalFingerprints: Set<string>,
): AnalyzedDocument[] {
  const seenBatchKeys = new Map<string, string>()

  return docs.map((doc) => {
    const issues: ValidationIssue[] = []

    if (!doc.canExportToTally) {
      issues.push({
        id: `${doc.id}-unmap`,
        documentId: doc.id,
        severity: 'error',
        code: 'UNMAPPABLE_DOCUMENT',
        title: 'Cannot Map to TallyPrime Template',
        message: doc.cannotExportReason || 'Document cannot be mapped reliably.',
        blocking: true,
      })
    }

    if (doc.ocrAvgConfidence !== null && doc.ocrAvgConfidence < 65) {
      issues.push({
        id: `${doc.id}-lowocr`,
        documentId: doc.id,
        severity: 'warning',
        code: 'LOW_CONFIDENCE_FIELD',
        title: `Low OCR Quality (${doc.ocrAvgConfidence}%)`,
        message: `Document image/scan OCR confidence is ${doc.ocrAvgConfidence}%${doc.rotationAppliedDeg ? ` (auto-rotated ${doc.rotationAppliedDeg}°)` : ''}. Carefully verify numbers & party names below.`,
      })
    }

    // Bank statement reconciliation checks
    if (doc.bankStatement) {
      const bs = doc.bankStatement
      let totalDebits = 0
      let totalCredits = 0
      let ambiguousCount = 0
      let prevBal = bs.openingBalance
      let continuityGaps = 0

      bs.transactions.forEach((tx) => {
        if (tx.debit) totalDebits += tx.debit
        if (tx.credit) totalCredits += tx.credit
        if (tx.needsConfirmation || tx.suggestedVoucherType === 'NEEDS_CONFIRMATION') {
          ambiguousCount += 1
        }
        if (prevBal !== null && tx.balance !== null) {
          const expectedBal = round2(prevBal + (tx.credit || 0) - (tx.debit || 0))
          if (Math.abs(expectedBal - tx.balance) > 1.0) {
            continuityGaps += 1
          }
        }
        if (tx.balance !== null) prevBal = tx.balance
      })

      if (bs.openingBalance !== null && bs.closingBalance !== null) {
        const expectedClose = round2(bs.openingBalance + totalCredits - totalDebits)
        const closeDiff = round2(Math.abs(expectedClose - bs.closingBalance))
        if (closeDiff > 2.0) {
          issues.push({
            id: `${doc.id}-bankclose`,
            documentId: doc.id,
            severity: 'warning',
            code: 'BALANCE_CONTINUITY_GAP',
            title: 'Bank Statement Closing Balance Mismatch',
            message: `Opening (${bs.openingBalance.toFixed(2)}) + Credits (${totalCredits.toFixed(2)}) − Debits (${totalDebits.toFixed(2)}) = ${expectedClose.toFixed(2)}, but statement shows Closing Balance ${bs.closingBalance.toFixed(2)} (diff ${closeDiff.toFixed(2)}).`,
          })
        }
      }

      if (continuityGaps > 0) {
        issues.push({
          id: `${doc.id}-bankgaps`,
          documentId: doc.id,
          severity: 'warning',
          code: 'BALANCE_CONTINUITY_GAP',
          title: `${continuityGaps} Running Balance Step Mismatch(es)`,
          message: 'One or more rows have a running balance jump (possible missed row or OCR digit error). Verify transactions before export.',
        })
      }

      if (bs.missingStatementYear && bs.transactions.some((tx) => !tx.date.value)) {
        issues.push({
          id: `${doc.id}-missingyr`,
          documentId: doc.id,
          severity: 'error',
          code: 'MISSING_STATEMENT_YEAR',
          field: 'statementYear',
          title: 'Transaction Year Missing on Statement',
          message: `Statement dates (e.g. "${bs.transactions[0]?.rawDateLabel || '10/02'}") do not include a year. Supply the statement year before generating dated TallyPrime vouchers.`,
          blocking: true,
        })
      }

      if (bs.crossSectionNotes && bs.crossSectionNotes.length > 0) {
        bs.crossSectionNotes.forEach((note, nIdx) => {
          issues.push({
            id: `${doc.id}-xsec-${nIdx}`,
            documentId: doc.id,
            severity: 'warning',
            code: /summary/i.test(note) ? 'SUMMARY_ARITHMETIC_MISMATCH' : 'CROSS_TABLE_DISCREPANCY',
            title: /summary/i.test(note) ? 'Account Summary vs Statement Discrepancy' : 'Cross-Table Transaction Discrepancy',
            message: note,
          })
        })
      }

      if (ambiguousCount > 0) {
        issues.push({
          id: `${doc.id}-bankambig`,
          documentId: doc.id,
          severity: 'warning',
          code: 'AMBIGUOUS_BANK_TX',
          title: `${ambiguousCount} Bank Entry/Entries Need Ledger Confirmation`,
          message: 'Review suggested voucher types (Payment/Receipt/Contra) and assign target Tally ledgers for flagged bank rows.',
        })
      }
    }

    // Delivery Challan & Job Work non-liability gate (stays blocking until user explicitly confirms mapping)
    const isChallanDoc = doc.subType === 'DELIVERY_CHALLAN' || doc.subType === 'JOB_WORK_CHALLAN'
    const challanAlreadyConfirmed = isChallanDoc && doc.vouchers.length > 0 && doc.vouchers.every((v) => v.challanConfirmed)
    if (isChallanDoc && !challanAlreadyConfirmed) {
      issues.push({
        id: `${doc.id}-challangate`,
        documentId: doc.id,
        severity: 'error',
        code: 'NON_LIABILITY_CHALLAN',
        title: 'Delivery Challan — Movement Only (Confirm Mapping)',
        message:
          'A Delivery Challan is a non-GST goods movement memo and does not create a financial liability by itself. Verify handwritten quantities/party details and explicitly confirm Stock Journal (Inventory Movement) or Order Voucher before exporting to TallyPrime.',
        blocking: true,
      })
    }

    // Voucher-level checks & duplicate checks
    const updatedVouchers = doc.vouchers.map((v) => {
      const vIssues = validateVoucherDraft(doc.id, v, {
        suppressMissingDate: Boolean(doc.bankStatement?.missingStatementYear && !doc.bankStatement?.confirmedStatementYear),
        isChallan: isChallanDoc,
      })
      issues.push(...vIssues)

      let dupBatch = false
      let dupHist = false
      let dupRef = ''

      const normParty = (v.partyLedgerName.value || v.partyName.value || '').toLowerCase().replace(/[^a-z0-9]/g, '')
      const normNum = (v.voucherNumber.value || '').toLowerCase().replace(/[^a-z0-9]/g, '')
      if (normNum && !/^auto\d+$/i.test(normNum) && !/^bnk\d+$/i.test(normNum)) {
        const batchKey = `${v.voucherType}|${normParty}|${normNum}`
        if (seenBatchKeys.has(batchKey)) {
          dupBatch = true
          dupRef = seenBatchKeys.get(batchKey) || batchKey
          issues.push({
            id: `${v.id}-dupbatch`,
            documentId: doc.id,
            severity: 'warning',
            code: 'DUPLICATE_INVOICE_IN_BATCH',
            field: 'voucherNumber',
            title: 'Duplicate Invoice in Upload Batch',
            message: `${v.voucherType} #${v.voucherNumber.value} for "${v.partyName.value || 'Party'}" already appeared in this batch (${dupRef}). Review before importing twice into Tally.`,
          })
        } else {
          seenBatchKeys.set(batchKey, `${doc.sourceFileName} (#${v.voucherNumber.value})`)
        }
      }

      const fp = buildVoucherFingerprintHash(v)
      if (historicalFingerprints.has(fp)) {
        dupHist = true
        issues.push({
          id: `${v.id}-duphist`,
          documentId: doc.id,
          severity: 'warning',
          code: 'DUPLICATE_INVOICE_IN_HISTORY',
          field: 'voucherNumber',
          title: 'Previously Converted Invoice Detected',
          message: `${v.voucherType} #${v.voucherNumber.value} (${v.voucherDate.value || 'no date'}) matches a previously exported Tally voucher in your workspace.`,
        })
      }

      return {
        ...v,
        isDuplicateInBatch: dupBatch,
        isDuplicateInHistory: dupHist,
        duplicateOfRef: dupRef || undefined,
      }
    })

    // Master row completeness checks
    if (
      doc.family === 'ACCOUNTING_MASTER' &&
      doc.ledgerMasters.length === 0 &&
      doc.stockItemMasters.length === 0 &&
      doc.unitMasters.length === 0 &&
      doc.godownMasters.length === 0 &&
      doc.costCentreMasters.length === 0
    ) {
      issues.push({
        id: `${doc.id}-nomaster`,
        documentId: doc.id,
        severity: 'error',
        code: 'MISSING_REQUIRED_FIELD',
        title: 'No Master Records Extracted',
        message: 'Document was classified as master data, but no valid master rows were parsed.',
        blocking: true,
      })
    }

    return {
      ...doc,
      vouchers: updatedVouchers,
      issues,
    }
  })
}
