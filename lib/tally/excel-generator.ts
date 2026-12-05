import ExcelJS from 'exceljs'
import { rebuildVoucherLedgerEntries } from '@/lib/tally/accounting-extractor'
import {
  getOfficialTemplateSpec,
  TallyColumnSpec,
} from '@/lib/tally/templates/official-catalog'
import type {
  AnalyzedDocument,
  ExtractedLedgerMasterRow,
  ExtractedSimpleMasterRow,
  ExtractedStockItemMasterRow,
  ExtractedUnitMasterRow,
  ExtractedVoucherDraft,
  TallyTemplateFormatMode,
  TallyTemplateId,
} from '@/lib/tally/types'

export type TallyWorkbookGenerationOptions = {
  templateFormatMode?: TallyTemplateFormatMode
  includeCompanionMasters?: boolean
}

export type TallyWorkbookSummary = {
  sheetNames: string[]
  templatesUsed: Array<{ templateId: TallyTemplateId; sheetName: string; officialName: string; rowCount: number; importMenuPath: string }>
  voucherCount: number
  ledgerMasterCount: number
  stockItemMasterCount: number
}

function toExcelDateOrEmpty(iso: string | null | undefined): Date | '' {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso.trim())) return ''
  const d = new Date(`${iso.trim()}T00:00:00Z`)
  return Number.isNaN(d.getTime()) ? '' : d
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

function safeStringCell(val: unknown): string {
  if (val === null || val === undefined) return ''
  const s = String(val).trim()
  // Guard formula injection while preserving plain text
  if (/^[=+\-@\t\r]/.test(s)) return `'${s}`
  return s
}

function addFormattedTallySheet(
  wb: ExcelJS.Workbook,
  sheetName: string,
  columns: TallyColumnSpec[],
  rowObjects: Record<string, unknown>[],
) {
  const ws = wb.addWorksheet(sheetName, {
    views: [{ state: 'frozen', ySplit: 1 }],
  })

  // Row 1: Exact official TallyPrime field headers
  const headerRow = ws.getRow(1)
  columns.forEach((col, idx) => {
    const cell = headerRow.getCell(idx + 1)
    cell.value = col.header
    cell.font = {
      bold: true,
      size: 10.5,
      color: { argb: col.mandatory ? 'FFFFFFFF' : 'FFEFFAF7' },
    }
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: col.mandatory ? 'FF0B4F4A' : 'FF1C6B64' },
    }
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true }
    cell.border = {
      bottom: { style: 'thin', color: { argb: 'FF083A36' } },
      right: { style: 'thin', color: { argb: 'FF2E7D75' } },
    }
  })
  headerRow.height = 26

  const widths = columns.map((c) => Math.max(c.width, c.header.length + 4))

  for (const rowObj of rowObjects) {
    const values = columns.map((col, idx) => {
      const raw = rowObj[col.key]
      if (raw === undefined || raw === null || raw === '') return ''
      if (col.dataType === 'date') {
        const dt = raw instanceof Date ? raw : toExcelDateOrEmpty(String(raw))
        return dt
      }
      if (col.dataType === 'number') {
        const num = typeof raw === 'number' ? raw : Number(raw)
        if (!Number.isFinite(num)) return ''
        const r = round2(num)
        widths[idx] = Math.min(48, Math.max(widths[idx], String(r).length + 4))
        return r
      }
      if (col.dataType === 'drcr') {
        return String(raw) === 'Cr' ? 'Cr' : String(raw) === 'Dr' ? 'Dr' : ''
      }
      const s = safeStringCell(raw)
      widths[idx] = Math.min(48, Math.max(widths[idx], s.length + 3))
      return s
    })

    const added = ws.addRow(values)
    columns.forEach((col, idx) => {
      const cell = added.getCell(idx + 1)
      if (col.dataType === 'date' && values[idx] instanceof Date) {
        cell.numFmt = col.numFmt || 'dd-mmm-yyyy'
      } else if (col.dataType === 'number' && typeof values[idx] === 'number') {
        cell.numFmt = col.numFmt || '#,##0.00'
      }
    })
  }

  columns.forEach((_, idx) => {
    ws.getColumn(idx + 1).width = widths[idx]
  })
}

function buildVoucherRowsForDefaultTemplate(
  vouchers: ExtractedVoucherDraft[],
  includeItemCols: boolean,
  includeBankCols: boolean,
): Record<string, unknown>[] {
  const rows: Record<string, unknown>[] = []

  for (const v of vouchers) {
    const rebuilt = rebuildVoucherLedgerEntries(v)
    const partyEntry = rebuilt.find((l) => l.role === 'PARTY') || rebuilt[0]
    if (!partyEntry) continue

    const isItemMode = includeItemCols && v.lineItems.length > 0 && v.changeMode === 'Item Invoice'
    const changeMode = isItemMode
      ? 'Item Invoice'
      : v.voucherType === 'Sales' || v.voucherType === 'Purchase' || v.voucherType === 'Credit Note' || v.voucherType === 'Debit Note'
        ? v.changeMode
        : 'As Voucher'

    const currencyNote = v.currency && v.currency !== 'INR' && !(v.narration || '').includes(v.currency)
      ? `[${v.currency}] `
      : ''

    // Row 1 of Voucher: Voucher header + Party GST/Address + Primary Party Ledger + Bill Ref
    const headerRow: Record<string, unknown> = {
      voucherDate: v.voucherDate.value || '',
      voucherTypeName: v.voucherType,
      voucherNumber: v.voucherNumber.value || '',
      referenceNo: v.referenceNo || v.voucherNumber.value || '',
      referenceDate: v.voucherDate.value || '',
      partyAddress: v.partyAddress || '',
      partyCountry: v.partyCountry || 'India',
      partyState: v.partyState || v.placeOfSupply || '',
      partyPincode: v.partyPincode || '',
      gstRegType: v.partyGstin.value ? (v.gstRegistrationType === 'Unknown' ? 'Regular' : v.gstRegistrationType) : 'Unregistered/Consumer',
      partyGstin: v.partyGstin.value || '',
      placeOfSupply: v.placeOfSupply || v.partyState || '',
      ledgerName: partyEntry.ledgerName,
      ledgerAmount: partyEntry.amount,
      ledgerDrCr: partyEntry.drCr,
      changeMode,
      billTypeOfRef: partyEntry.billRefType || '',
      billName: partyEntry.billName || '',
      billAmount: partyEntry.billRefType ? partyEntry.amount : '',
      billDrCr: partyEntry.billRefType ? partyEntry.drCr : '',
      narration: `${currencyNote}${v.narration || ''}`.trim(),
    }
    rows.push(headerRow)

    // Remaining ledger entries (Sales/Purchase ledger, Tax ledgers, Bank/Cash ledger, Round Off)
    const otherLedgers = rebuilt.filter((l) => l.id !== partyEntry.id)
    const mainLedgerIdx = otherLedgers.findIndex((l) => l.role === 'SALES' || l.role === 'PURCHASE')

    if (isItemMode) {
      // Main Sales/Purchase ledger pairs with Line Item #1
      const mainLedger = mainLedgerIdx >= 0 ? otherLedgers[mainLedgerIdx] : null
      const firstItem = v.lineItems[0]
      rows.push({
        ledgerName: mainLedger ? mainLedger.ledgerName : v.salesOrPurchaseLedger || v.voucherType,
        ledgerAmount: mainLedger ? mainLedger.amount : round2(v.subtotalTaxable.value || 0),
        ledgerDrCr: mainLedger ? mainLedger.drCr : partyEntry.drCr === 'Dr' ? 'Cr' : 'Dr',
        itemName: firstItem.itemName.value,
        hsnSac: firstItem.hsnSac.value || '',
        billedQty: firstItem.billedQty.value ?? '',
        itemRate: firstItem.rate.value ?? '',
        itemRatePer: firstItem.uom.value || 'Nos',
        discPct: firstItem.discountPct ?? '',
        itemAmount: firstItem.taxableAmount.value ?? '',
      })

      // Continuation item rows (blank Voucher & Ledger headers — grouped into SAME voucher)
      for (let i = 1; i < v.lineItems.length; i += 1) {
        const li = v.lineItems[i]
        rows.push({
          itemName: li.itemName.value,
          hsnSac: li.hsnSac.value || '',
          billedQty: li.billedQty.value ?? '',
          itemRate: li.rate.value ?? '',
          itemRatePer: li.uom.value || 'Nos',
          discPct: li.discountPct ?? '',
          itemAmount: li.taxableAmount.value ?? '',
        })
      }

      // Tax, freight, discount, round-off ledger rows
      otherLedgers.forEach((le, idx) => {
        if (idx === mainLedgerIdx) return
        if (le.amount <= 0) return
        rows.push({
          ledgerName: le.ledgerName,
          ledgerAmount: le.amount,
          ledgerDrCr: le.drCr,
        })
      })
    } else {
      // Non-item mode (Receipt / Payment / Contra / Journal / Accounting Invoice / Bank Statement)
      otherLedgers.forEach((le) => {
        if (le.amount <= 0 && otherLedgers.length > 1) return
        const rowObj: Record<string, unknown> = {
          ledgerName: le.ledgerName,
          ledgerAmount: le.amount,
          ledgerDrCr: le.drCr,
        }
        if (includeBankCols && (le.role === 'BANK' || le.role === 'CASH') && v.bankAllocation) {
          rowObj.bankTxType = v.bankAllocation.transactionType
          rowObj.bankAmount = le.amount
          rowObj.bankInstNo = v.bankAllocation.instNo
          rowObj.bankInstDate = v.bankAllocation.instDate || v.voucherDate.value || ''
          rowObj.bankFavouring = v.bankAllocation.favouringName || ''
          rowObj.bankAcNo = v.bankAllocation.accountNo || ''
          rowObj.bankName = v.bankAllocation.bankName || ''
          rowObj.bankIfsc = v.bankAllocation.ifsc || ''
          rowObj.bankTxId = v.referenceNo || v.bankAllocation.instNo || ''
          rowObj.bankDate = v.voucherDate.value || ''
          rowObj.bankRemarks = v.bankAllocation.remarks || ''
        }
        rows.push(rowObj)
      })
    }
  }

  return rows
}

function buildOrderVoucherRows(vouchers: ExtractedVoucherDraft[]): Record<string, unknown>[] {
  const rows: Record<string, unknown>[] = []
  for (const v of vouchers) {
    const items = v.lineItems.length > 0 ? v.lineItems : []
    const firstItem = items[0]
    rows.push({
      voucherDate: v.voucherDate.value || '',
      voucherTypeName: v.voucherType === 'Purchase Order' ? 'Purchase Order' : 'Sales Order',
      voucherNumber: v.voucherNumber.value || '',
      orderNo: v.orderNo || v.voucherNumber.value || '',
      ledgerName: v.partyLedgerName.value || v.partyName.value,
      ledgerAmount: v.grandTotal.value ?? 0,
      ledgerDrCr: v.voucherType === 'Purchase Order' ? 'Cr' : 'Dr',
      itemName: firstItem?.itemName.value || '',
      billedQty: firstItem?.billedQty.value ?? '',
      itemRate: firstItem?.rate.value ?? '',
      itemRatePer: firstItem?.uom.value || 'Nos',
      itemAmount: firstItem?.taxableAmount.value ?? '',
      allocOrderNo: v.orderNo || v.voucherNumber.value || '',
      allocOrderDue: v.dueDate || v.voucherDate.value || '',
      allocLedger: v.salesOrPurchaseLedger || (v.voucherType === 'Purchase Order' ? 'Purchase' : 'Sales'),
      allocAmount: firstItem?.taxableAmount.value ?? (v.subtotalTaxable.value ?? ''),
    })

    for (let i = 1; i < items.length; i += 1) {
      const li = items[i]
      rows.push({
        itemName: li.itemName.value,
        billedQty: li.billedQty.value ?? '',
        itemRate: li.rate.value ?? '',
        itemRatePer: li.uom.value || 'Nos',
        itemAmount: li.taxableAmount.value ?? '',
        allocOrderNo: v.orderNo || v.voucherNumber.value || '',
        allocOrderDue: v.dueDate || v.voucherDate.value || '',
        allocLedger: v.salesOrPurchaseLedger || (v.voucherType === 'Purchase Order' ? 'Purchase' : 'Sales'),
        allocAmount: li.taxableAmount.value ?? '',
      })
    }
  }
  return rows
}

function buildSalesMultiColumnRows(vouchers: ExtractedVoucherDraft[]): Record<string, unknown>[] {
  const rows: Record<string, unknown>[] = []
  for (const v of vouchers) {
    const items = v.lineItems
    if (items.length === 0) {
      rows.push({
        voucherDate: v.voucherDate.value || '',
        voucherTypeName: v.voucherType,
        voucherNumber: v.voucherNumber.value || '',
        partyName: v.partyLedgerName.value || v.partyName.value,
        invoiceValue: v.grandTotal.value ?? 0,
        itemName: v.salesOrPurchaseLedger || 'Services',
        qty: 1,
        itemRatePer: 'Nos',
        itemRate: v.subtotalTaxable.value ?? v.grandTotal.value ?? 0,
        itemAmount: v.subtotalTaxable.value ?? v.grandTotal.value ?? 0,
        sgst: v.sgstAmount.value ?? 0,
        cgst: v.cgstAmount.value ?? 0,
      })
      continue
    }

    items.forEach((li, idx) => {
      rows.push({
        voucherDate: idx === 0 ? v.voucherDate.value || '' : '',
        voucherTypeName: idx === 0 ? v.voucherType : '',
        voucherNumber: idx === 0 ? v.voucherNumber.value || '' : '',
        partyName: idx === 0 ? v.partyLedgerName.value || v.partyName.value : '',
        invoiceValue: idx === 0 ? v.grandTotal.value ?? 0 : '',
        itemName: li.itemName.value,
        qty: li.billedQty.value ?? '',
        itemRatePer: li.uom.value || 'Nos',
        itemRate: li.rate.value ?? '',
        itemAmount: li.taxableAmount.value ?? '',
        sgst: idx === 0 ? v.sgstAmount.value ?? 0 : '',
        cgst: idx === 0 ? v.cgstAmount.value ?? 0 : '',
      })
    })
  }
  return rows
}

function buildInventoryJournalRows(vouchers: ExtractedVoucherDraft[]): Record<string, unknown>[] {
  const rows: Record<string, unknown>[] = []
  for (const v of vouchers) {
    const dirMode = v.challanDirection === 'INWARD' ? 'Production' : 'Consumption'
    if (v.lineItems.length === 0) {
      rows.push({
        voucherDate: v.voucherDate.value || '',
        voucherTypeName: 'Stock Journal',
        voucherNumber: v.voucherNumber.value || '',
        itemName: v.partyName.value ? `Movement - ${v.partyName.value}` : 'Goods Movement Item',
        billedQty: 1,
        itemRate: v.grandTotal.value ?? 0,
        itemRatePer: 'Nos',
        itemAmount: v.grandTotal.value ?? 0,
        godownName: 'Main Location',
        consumptionProduction: dirMode,
        changeMode: 'Use for Stock Journal',
      })
      continue
    }
    v.lineItems.forEach((li, idx) => {
      rows.push({
        voucherDate: idx === 0 ? v.voucherDate.value || '' : '',
        voucherTypeName: idx === 0 ? 'Stock Journal' : '',
        voucherNumber: idx === 0 ? v.voucherNumber.value || '' : '',
        itemName: li.itemName.value,
        billedQty: li.billedQty.value ?? '',
        itemRate: li.rate.value ?? '',
        itemRatePer: li.uom.value || 'Nos',
        itemAmount: li.taxableAmount.value ?? '',
        godownName: li.godown || 'Main Location',
        consumptionProduction: dirMode,
        changeMode: idx === 0 ? 'Use for Stock Journal' : '',
      })
    })
  }
  return rows
}

function buildLedgerMasterRows(rows: ExtractedLedgerMasterRow[]): Record<string, unknown>[] {
  return rows.map((m) => ({
    name: m.name.value,
    groupName: m.groupName.value,
    openingBalance: m.openingBalance ?? '',
    openingDrCr: m.openingBalance !== null ? m.openingDrCr || 'Dr' : '',
    billDate: m.billDate || '',
    billName: m.billName || '',
    billAmount: m.billAmount ?? '',
    billDrCr: m.billAmount !== null ? m.billDrCr || 'Dr' : '',
    billDueDate: m.billDueDate || '',
    address: m.address || '',
    state: m.state || '',
    country: m.country || 'India',
    pincode: m.pincode || '',
    mobile: m.mobile || '',
    email: m.email || '',
    pan: m.pan || '',
    gstRegType: m.gstin ? m.gstRegistrationType || 'Regular' : 'Unregistered/Consumer',
    gstin: m.gstin || '',
    placeOfSupply: m.placeOfSupply || m.state || '',
    bankAcHolder: m.bankAcHolder || m.name.value,
    bankAcNo: m.bankAcNo || '',
    bankIfsc: m.bankIfsc || '',
    bankName: m.bankName || '',
    bankBranch: m.bankBranch || '',
  }))
}

function buildStockItemRows(rows: ExtractedStockItemMasterRow[]): Record<string, unknown>[] {
  return rows.map((s) => ({
    name: s.name.value,
    groupName: s.groupName || 'Primary',
    category: s.category || '',
    units: s.units.value || 'Nos',
    gstApplicability: s.gstApplicability,
    hsnDetails: s.hsnSac ? 'Specify Details Here' : 'As per Company/Group',
    hsnSac: s.hsnSac || '',
    hsnDescription: s.hsnDescription || '',
    gstRateDetails: s.igstRate !== null ? 'Specify Details Here' : 'As per Company/Group',
    gstTaxability: s.gstTaxabilityType,
    igstRate: s.igstRate ?? '',
    cgstRate: s.cgstRate ?? '',
    sgstRate: s.sgstRate ?? '',
    typeOfSupply: s.typeOfSupply,
    openingQty: s.openingQty ?? '',
    openingRate: s.openingRate ?? '',
    openingValue: s.openingValue ?? '',
    stdCostRate: s.stdCostRate ?? '',
    stdSellingRate: s.stdSellingRate ?? '',
    mrpRate: s.mrpRate ?? '',
  }))
}

/**
 * Generates a strict official TallyPrime-compatible Excel workbook (.xlsx).
 * Every worksheet uses Row 1 exact headers with zero non-standard banner rows.
 */
export async function buildOfficialTallyWorkbook(
  documents: AnalyzedDocument[],
  options: TallyWorkbookGenerationOptions = {},
): Promise<{ buffer: Buffer; summary: TallyWorkbookSummary }> {
  const wb = new ExcelJS.Workbook()
  wb.creator = 'TrackzySoft TallyPrime Engine'
  wb.created = new Date()

  const templatesUsed: TallyWorkbookSummary['templatesUsed'] = []
  const sheetNames: string[] = []

  const exportableDocs = documents.filter((d) => d.canExportToTally)
  if (exportableDocs.length === 0) {
    throw new Error('No exportable accounting documents in this batch. Resolve classification or unreadable errors first.')
  }

  // Group records by official Tally sheet family so mixed batches output clean official worksheets
  const accountingVouchers: ExtractedVoucherDraft[] = []
  const bankVouchers: ExtractedVoucherDraft[] = []
  const orderVouchers: ExtractedVoucherDraft[] = []
  const stockJournals: ExtractedVoucherDraft[] = []
  const ledgerMasters: ExtractedLedgerMasterRow[] = []
  const stockItemMasters: ExtractedStockItemMasterRow[] = []
  const unitMasters: ExtractedUnitMasterRow[] = []
  const godownMasters: ExtractedSimpleMasterRow[] = []
  const costCentreMasters: ExtractedSimpleMasterRow[] = []

  for (const doc of exportableDocs) {
    if (doc.bankStatement) {
      bankVouchers.push(...doc.vouchers)
    } else if (doc.selectedTemplateId === 'DEFAULT_ORDER_VOUCHER') {
      orderVouchers.push(...doc.vouchers)
    } else if (doc.selectedTemplateId === 'DEFAULT_INVENTORY_VOUCHER') {
      stockJournals.push(...doc.vouchers)
    } else {
      accountingVouchers.push(...doc.vouchers)
    }

    ledgerMasters.push(...doc.ledgerMasters)
    stockItemMasters.push(...doc.stockItemMasters)
    unitMasters.push(...doc.unitMasters)
    godownMasters.push(...doc.godownMasters)
    costCentreMasters.push(...doc.costCentreMasters)
  }

  // Companion masters synthesis when explicitly enabled & vouchers exist
  if (options.includeCompanionMasters) {
    const existingLedgerSet = new Set(ledgerMasters.map((l) => l.name.value.toLowerCase()))
    const existingItemSet = new Set(stockItemMasters.map((s) => s.name.value.toLowerCase()))
    const allV = [...accountingVouchers, ...bankVouchers, ...orderVouchers]
    for (const v of allV) {
      const pName = (v.partyLedgerName.value || v.partyName.value || '').trim()
      if (pName && !existingLedgerSet.has(pName.toLowerCase())) {
        existingLedgerSet.add(pName.toLowerCase())
        ledgerMasters.push({
          id: `comp-${pName}`,
          name: { value: pName, confidence: 90, status: 'verified' },
          groupName: {
            value:
              v.partyGroupHint !== 'Unknown'
                ? v.partyGroupHint
                : v.voucherType === 'Purchase' || v.voucherType === 'Debit Note'
                  ? 'Sundry Creditors'
                  : 'Sundry Debtors',
            confidence: 85,
            status: 'verified',
          },
          openingBalance: null,
          openingDrCr: '',
          billDate: '',
          billName: '',
          billAmount: null,
          billDrCr: '',
          billDueDate: '',
          address: v.partyAddress,
          state: v.partyState,
          country: v.partyCountry || 'India',
          pincode: v.partyPincode,
          mobile: '',
          email: '',
          pan: v.partyPan,
          gstRegistrationType: v.partyGstin.value ? 'Regular' : 'Unregistered/Consumer',
          gstin: v.partyGstin.value,
          placeOfSupply: v.placeOfSupply,
          bankAcHolder: pName,
          bankAcNo: '',
          bankIfsc: '',
          bankName: '',
          bankBranch: '',
        })
      }
      for (const li of v.lineItems) {
        const iName = li.itemName.value.trim()
        if (iName && !existingItemSet.has(iName.toLowerCase())) {
          existingItemSet.add(iName.toLowerCase())
          stockItemMasters.push({
            id: `comp-si-${iName}`,
            name: { value: iName, confidence: 90, status: 'verified' },
            groupName: 'Primary',
            category: '',
            units: { value: li.uom.value || 'Nos', confidence: 85, status: 'verified' },
            hsnSac: li.hsnSac.value || '',
            hsnDescription: '',
            gstApplicability: li.hsnSac.value || li.gstRatePct ? 'Applicable' : 'Not Applicable',
            gstTaxabilityType: 'Taxable',
            igstRate: li.gstRatePct ?? null,
            cgstRate: li.gstRatePct ? round2(li.gstRatePct / 2) : null,
            sgstRate: li.gstRatePct ? round2(li.gstRatePct / 2) : null,
            typeOfSupply: 'Goods',
            openingQty: null,
            openingRate: null,
            openingValue: null,
            stdCostRate: v.voucherType === 'Purchase' ? li.rate.value : null,
            stdSellingRate: v.voucherType === 'Sales' ? li.rate.value : null,
            mrpRate: null,
          })
        }
      }
    }
  }

  // 1. Ledger Master Sheet
  if (ledgerMasters.length > 0) {
    const hasBills = ledgerMasters.some((m) => m.billName || m.billAmount !== null)
    const hasBankCols = ledgerMasters.some((m) => m.groupName.value === 'Bank Accounts' || m.bankIfsc || m.bankAcNo)
    const tid: TallyTemplateId = hasBills
      ? 'DEFAULT_LEDGER_OUTSTANDING'
      : hasBankCols
        ? 'DEFAULT_LEDGER_BANK_MASTER'
        : 'DEFAULT_LEDGER_MASTER'
    const spec = getOfficialTemplateSpec(tid)
    const rows = buildLedgerMasterRows(ledgerMasters)
    addFormattedTallySheet(wb, spec.sheetName, spec.columns, rows)
    sheetNames.push(spec.sheetName)
    templatesUsed.push({
      templateId: spec.id,
      sheetName: spec.sheetName,
      officialName: spec.officialName,
      rowCount: rows.length,
      importMenuPath: spec.importMenuPath,
    })
  }

  // 2. Unit Master Sheet
  if (unitMasters.length > 0) {
    const spec = getOfficialTemplateSpec('DEFAULT_UNIT_MASTER')
    const rows = unitMasters.map((u) => ({ ...u }))
    addFormattedTallySheet(wb, spec.sheetName, spec.columns, rows)
    sheetNames.push(spec.sheetName)
    templatesUsed.push({
      templateId: spec.id,
      sheetName: spec.sheetName,
      officialName: spec.officialName,
      rowCount: rows.length,
      importMenuPath: spec.importMenuPath,
    })
  }

  // 3. Stock Item Master Sheet
  if (stockItemMasters.length > 0) {
    const spec = getOfficialTemplateSpec('DEFAULT_STOCK_ITEM_MASTER')
    const rows = buildStockItemRows(stockItemMasters)
    addFormattedTallySheet(wb, spec.sheetName, spec.columns, rows)
    sheetNames.push(spec.sheetName)
    templatesUsed.push({
      templateId: spec.id,
      sheetName: spec.sheetName,
      officialName: spec.officialName,
      rowCount: rows.length,
      importMenuPath: spec.importMenuPath,
    })
  }

  // 4. Cost Centre & Godown Sheets
  if (costCentreMasters.length > 0) {
    const spec = getOfficialTemplateSpec('DEFAULT_COST_CENTRE_MASTER')
    const rows = costCentreMasters.map((c) => ({ name: c.name }))
    addFormattedTallySheet(wb, spec.sheetName, spec.columns, rows)
    sheetNames.push(spec.sheetName)
    templatesUsed.push({
      templateId: spec.id,
      sheetName: spec.sheetName,
      officialName: spec.officialName,
      rowCount: rows.length,
      importMenuPath: spec.importMenuPath,
    })
  }

  if (godownMasters.length > 0) {
    const spec = getOfficialTemplateSpec('DEFAULT_GODOWN_MASTER')
    const rows = godownMasters.map((g) => ({ name: g.name, address: g.address || '' }))
    addFormattedTallySheet(wb, spec.sheetName, spec.columns, rows)
    sheetNames.push(spec.sheetName)
    templatesUsed.push({
      templateId: spec.id,
      sheetName: spec.sheetName,
      officialName: spec.officialName,
      rowCount: rows.length,
      importMenuPath: spec.importMenuPath,
    })
  }

  // 5. Accounting Vouchers (+ optional Bank Allocations / Multi-Column Sales)
  const combinedVouchers = [...accountingVouchers, ...bankVouchers]
  if (combinedVouchers.length > 0) {
    const useMultiColSales =
      options.templateFormatMode === 'MULTI_COLUMN_SALES' &&
      bankVouchers.length === 0 &&
      combinedVouchers.every((v) => v.voucherType === 'Sales')

    if (useMultiColSales) {
      const spec = getOfficialTemplateSpec('FIXED_SALES_MULTI_COLUMN')
      const rows = buildSalesMultiColumnRows(combinedVouchers)
      addFormattedTallySheet(wb, spec.sheetName, spec.columns, rows)
      sheetNames.push(spec.sheetName)
      templatesUsed.push({
        templateId: spec.id,
        sheetName: spec.sheetName,
        officialName: spec.officialName,
        rowCount: rows.length,
        importMenuPath: spec.importMenuPath,
      })
    } else {
      const hasAnyItems = combinedVouchers.some((v) => v.lineItems.length > 0)
      const hasBankAllocs = combinedVouchers.some((v) => Boolean(v.bankAllocation))
      const tid: TallyTemplateId = hasAnyItems
        ? 'DEFAULT_ACCOUNTING_VOUCHER_ITEM'
        : hasBankAllocs
          ? 'DEFAULT_ACCOUNTING_VOUCHER_BANK'
          : 'DEFAULT_ACCOUNTING_VOUCHER_BASIC'

      const baseSpec = getOfficialTemplateSpec(tid)
      // If both items and bank allocations appear together, merge columns seamlessly while keeping official order
      const columns =
        hasAnyItems && hasBankAllocs
          ? [
              ...baseSpec.columns,
              ...getOfficialTemplateSpec('DEFAULT_ACCOUNTING_VOUCHER_BANK').columns.filter(
                (c) => c.key.startsWith('bank') && !baseSpec.columns.some((bc) => bc.key === c.key),
              ),
            ]
          : baseSpec.columns

      const rows = buildVoucherRowsForDefaultTemplate(combinedVouchers, hasAnyItems, hasBankAllocs)
      addFormattedTallySheet(wb, baseSpec.sheetName, columns, rows)
      sheetNames.push(baseSpec.sheetName)
      templatesUsed.push({
        templateId: tid,
        sheetName: baseSpec.sheetName,
        officialName: baseSpec.officialName,
        rowCount: rows.length,
        importMenuPath: baseSpec.importMenuPath,
      })
    }
  }

  // 6. Order Vouchers
  if (orderVouchers.length > 0) {
    const spec = getOfficialTemplateSpec('DEFAULT_ORDER_VOUCHER')
    const rows = buildOrderVoucherRows(orderVouchers)
    addFormattedTallySheet(wb, spec.sheetName, spec.columns, rows)
    sheetNames.push(spec.sheetName)
    templatesUsed.push({
      templateId: spec.id,
      sheetName: spec.sheetName,
      officialName: spec.officialName,
      rowCount: rows.length,
      importMenuPath: spec.importMenuPath,
    })
  }

  // 7. Inventory Vouchers (Stock Journal)
  if (stockJournals.length > 0) {
    const spec = getOfficialTemplateSpec('DEFAULT_INVENTORY_VOUCHER')
    const rows = buildInventoryJournalRows(stockJournals)
    addFormattedTallySheet(wb, spec.sheetName, spec.columns, rows)
    sheetNames.push(spec.sheetName)
    templatesUsed.push({
      templateId: spec.id,
      sheetName: spec.sheetName,
      officialName: spec.officialName,
      rowCount: rows.length,
      importMenuPath: spec.importMenuPath,
    })
  }

  if (sheetNames.length === 0) {
    throw new Error('Documents did not produce any valid TallyPrime rows to export.')
  }

  const ab = await wb.xlsx.writeBuffer()
  return {
    buffer: Buffer.from(ab),
    summary: {
      sheetNames,
      templatesUsed,
      voucherCount: combinedVouchers.length + orderVouchers.length + stockJournals.length,
      ledgerMasterCount: ledgerMasters.length,
      stockItemMasterCount: stockItemMasters.length,
    },
  }
}
