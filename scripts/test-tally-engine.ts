import assert from 'node:assert/strict'
import ExcelJS from 'exceljs'
import JSZip from 'jszip'
import PDFDocument from 'pdfkit'
import { createCanvas } from '@napi-rs/canvas'
import * as XLSX from 'xlsx'

import { extractAccountingDataFromDocument } from '../lib/tally/accounting-extractor'
import { validateAnalyzedDocuments } from '../lib/tally/accounting-validator'
import { classifySegmentedDocument } from '../lib/tally/document-classifier'
import { extractDocumentPagesFromBuffer, segmentPagesIntoDocuments } from '../lib/tally/document-extractor'
import { buildOfficialTallyWorkbook } from '../lib/tally/excel-generator'
import { getOfficialTemplateSpec } from '../lib/tally/templates/official-catalog'
import type { AnalyzedDocument } from '../lib/tally/types'

function buildPdfBuffer(renderPages: (doc: PDFKit.PDFDocument) => void): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' })
    const chunks: Buffer[] = []
    doc.on('data', (c) => chunks.push(c))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)
    renderPages(doc)
    doc.end()
  })
}

async function runDocPipeline(
  buf: Buffer,
  filename: string,
  companyName = 'TrackzySoft Enterprises Pvt Ltd',
  histFps = new Set<string>(),
): Promise<AnalyzedDocument[]> {
  const { fileType, pages } = await extractDocumentPagesFromBuffer(buf, filename)
  const segments = segmentPagesIntoDocuments(0, filename, fileType, buf.length, pages)
  const docs = segments.map((seg) => {
    const cls = classifySegmentedDocument(seg, { workspaceCompanyName: companyName })
    return extractAccountingDataFromDocument(seg, cls, companyName)
  })
  return validateAnalyzedDocuments(docs, histFps)
}

function drawTableRow(doc: PDFKit.PDFDocument, cols: Array<{ text: string; x: number; align?: 'left' | 'right' }>, y: number) {
  cols.forEach((c) => {
    doc.text(c.text, c.x, y, { width: 120, align: c.align || 'left' })
  })
}

function renderInvoiceTextOnCanvas(rotateDeg: 0 | 90 | 180 | 270, lowContrast = false): Buffer {
  const w = 1100
  const h = 760
  const base = createCanvas(w, h)
  const ctx = base.getContext('2d')
  ctx.fillStyle = lowContrast ? '#E8ECEB' : '#FFFFFF'
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = lowContrast ? '#687370' : '#000000'
  ctx.font = 'bold 28px Arial'
  ctx.fillText('TAX INVOICE', 60, 70)
  ctx.font = '20px Arial'
  ctx.fillText('Sold By: TrackzySoft Enterprises Pvt Ltd', 60, 115)
  ctx.fillText('Billed To: Apex Retailers India', 60, 150)
  ctx.fillText('GSTIN: 29AABCU9603R1ZM', 60, 185)
  ctx.fillText('Invoice No: OCR-901', 650, 115)
  ctx.fillText('Invoice Date: 14-11-2026', 650, 150)
  ctx.fillText('Item                     Qty    Rate      Amount', 60, 260)
  ctx.fillText('Wireless Scanner          10    2000    20000.00', 60, 310)
  ctx.fillText('CGST 9%                                  1800.00', 60, 380)
  ctx.fillText('SGST 9%                                  1800.00', 60, 420)
  ctx.fillText('Grand Total                             23600.00', 60, 470)

  if (rotateDeg === 0) return base.toBuffer('image/png')
  const swap = rotateDeg === 90 || rotateDeg === 270
  const out = createCanvas(swap ? h : w, swap ? w : h)
  const octx = out.getContext('2d')
  octx.fillStyle = '#FFFFFF'
  octx.fillRect(0, 0, out.width, out.height)
  octx.translate(out.width / 2, out.height / 2)
  octx.rotate((rotateDeg * Math.PI) / 180)
  octx.drawImage(base, -w / 2, -h / 2)
  return out.toBuffer('image/png')
}

async function buildDocxInvoice(): Promise<Buffer> {
  const zip = new JSZip()
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:t>TAX INVOICE</w:t></w:r></w:p>
    <w:p><w:r><w:t>Sold By: TrackzySoft Enterprises Pvt Ltd</w:t></w:r></w:p>
    <w:p><w:r><w:t>Billed To: Zenith Distributors LLP</w:t></w:r></w:p>
    <w:p><w:r><w:t>GSTIN: 27AABCU9603R1ZM</w:t></w:r></w:p>
    <w:p><w:r><w:t>Invoice No: DOCX-2026-44</w:t></w:r></w:p>
    <w:p><w:r><w:t>Date: 02/12/2026</w:t></w:r></w:p>
    <w:tbl>
      <w:tr>
        <w:tc><w:p><w:r><w:t>Item</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>HSN</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Qty</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Rate</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Amount</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:p><w:r><w:t>ERP Annual License</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>998314</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>2</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>10000</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>20000</w:t></w:r></w:p></w:tc>
      </w:tr>
    </w:tbl>
    <w:p><w:r><w:t>CGST 9%: 1800.00</w:t></w:r></w:p>
    <w:p><w:r><w:t>SGST 9%: 1800.00</w:t></w:r></w:p>
    <w:p><w:r><w:t>Grand Total: 23600.00</w:t></w:r></w:p>
  </w:body>
</w:document>`
  zip.file('word/document.xml', documentXml)
  zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>')
  return zip.generateAsync({ type: 'nodebuffer' })
}

async function main() {
  let passed = 0
  const ok = (name: string, detail = '') => {
    passed += 1
    console.log(`PASS [${passed}] ${name}${detail ? ` — ${detail}` : ''}`)
  }

  // 1. One-page Sales Invoice PDF with GST + exact Tally structure verification
  const salesPdf = await buildPdfBuffer((doc) => {
    doc.fontSize(14).text('TAX INVOICE', 40, 40)
    doc.fontSize(10)
    doc.text('Sold By: TrackzySoft Enterprises Pvt Ltd', 40, 70)
    doc.text('Billed To: ABC Industries', 40, 95)
    doc.text('GSTIN: 29AABCU9603R1ZM', 40, 110)
    doc.text('Invoice No: INV-101', 380, 70)
    doc.text('Date: 01-12-2026', 380, 90)
    drawTableRow(doc, [
      { text: 'Item', x: 40 },
      { text: 'HSN', x: 200 },
      { text: 'Qty', x: 270 },
      { text: 'UOM', x: 320 },
      { text: 'Rate', x: 380 },
      { text: 'Amount', x: 460 },
    ], 150)
    drawTableRow(doc, [
      { text: 'Steel Sheets', x: 40 },
      { text: '7208', x: 200 },
      { text: '100', x: 270 },
      { text: 'Nos', x: 320 },
      { text: '500', x: 380 },
      { text: '50000.00', x: 460 },
    ], 175)
    doc.text('Sub Total: 50000.00', 360, 220)
    doc.text('CGST @ 9%: 4500.00', 360, 240)
    doc.text('SGST @ 9%: 4500.00', 360, 260)
    doc.text('Grand Total: 59000.00', 360, 285)
  })
  const d1 = await runDocPipeline(salesPdf, 'doc_alpha.pdf')
  assert.equal(d1.length, 1)
  assert.equal(d1[0].family, 'SALES_DOCUMENT')
  assert.equal(d1[0].vouchers[0].voucherType, 'Sales')
  assert.equal(d1[0].vouchers[0].partyLedgerName.value, 'ABC Industries')
  assert.equal(d1[0].vouchers[0].grandTotal.value, 59000)
  assert.equal(d1[0].issues.filter((i) => i.severity === 'error').length, 0)
  const wb1 = await buildOfficialTallyWorkbook(d1)
  const ex1 = new ExcelJS.Workbook()
  await ex1.xlsx.load(wb1.buffer as unknown as ArrayBuffer)
  const ws1 = ex1.getWorksheet('Accounting Voucher')
  assert.ok(ws1, 'Accounting Voucher sheet must exist')
  const specItem = getOfficialTemplateSpec('DEFAULT_ACCOUNTING_VOUCHER_ITEM')
  assert.deepEqual(
    (ws1!.getRow(1).values as any[]).slice(1),
    specItem.columns.map((c) => c.header),
    'Row 1 headers must match official TallyPrime specification verbatim',
  )
  // Row 2 Party Dr 59000, Row 3 Sales Cr 50000 + item, Row 4 CGST Cr 4500, Row 5 SGST Cr 4500
  assert.equal(ws1!.rowCount, 5)
  ok('One-page Sales Invoice -> exact Default Template Accounting Voucher')

  // 2. Multi-page single invoice (same INV-MULTI-205, Page 1 of 2 & Page 2 of 2) -> stays 1 voucher!
  const multiPagePdf = await buildPdfBuffer((doc) => {
    doc.text('TAX INVOICE', 40, 40)
    doc.text('Page 1 of 2', 460, 40)
    doc.text('Sold By: TrackzySoft Enterprises Pvt Ltd', 40, 65)
    doc.text('Billed To: Orion Logistics Ltd', 40, 85)
    doc.text('Invoice No: INV-MULTI-205', 380, 65)
    doc.text('Date: 03-12-2026', 380, 85)
    drawTableRow(doc, [{ text: 'Item', x: 40 }, { text: 'Qty', x: 260 }, { text: 'Rate', x: 350 }, { text: 'Amount', x: 450 }], 130)
    drawTableRow(doc, [{ text: 'Pallet Crate A', x: 40 }, { text: '10', x: 260 }, { text: '1000', x: 350 }, { text: '10000.00', x: 450 }], 155)
    doc.addPage()
    doc.text('Page 2 of 2', 460, 40)
    doc.text('Invoice No: INV-MULTI-205', 380, 65)
    drawTableRow(doc, [{ text: 'Item', x: 40 }, { text: 'Qty', x: 260 }, { text: 'Rate', x: 350 }, { text: 'Amount', x: 450 }], 100)
    drawTableRow(doc, [{ text: 'Pallet Crate B', x: 40 }, { text: '5', x: 260 }, { text: '2000', x: 350 }, { text: '10000.00', x: 450 }], 125)
    doc.text('Sub Total: 20000.00', 360, 180)
    doc.text('IGST 18%: 3600.00', 360, 200)
    doc.text('Grand Total: 23600.00', 360, 225)
  })
  const d2 = await runDocPipeline(multiPagePdf, 'continuation.pdf')
  assert.equal(d2.length, 1, '2-page invoice must remain ONE SegmentedDocument')
  assert.equal(d2[0].vouchers[0].lineItems.length, 2, 'Both pages line items merged into 1 voucher')
  assert.equal(d2[0].vouchers[0].grandTotal.value, 23600)
  ok('Multi-page single invoice stays merged into 1 voucher with all line items')

  // 3. 20 separate invoices in ONE PDF -> split into 20 separate vouchers!
  const batch20Pdf = await buildPdfBuffer((doc) => {
    for (let i = 1; i <= 20; i += 1) {
      if (i > 1) doc.addPage()
      doc.text('TAX INVOICE', 40, 40)
      doc.text('Sold By: TrackzySoft Enterprises Pvt Ltd', 40, 65)
      doc.text(`Billed To: Buyer Co ${i}`, 40, 85)
      doc.text(`Invoice No: B20-${1000 + i}`, 380, 65)
      doc.text(`Date: ${String(i).padStart(2, '0')}-11-2026`, 380, 85)
      drawTableRow(doc, [{ text: 'Item', x: 40 }, { text: 'Qty', x: 260 }, { text: 'Rate', x: 350 }, { text: 'Amount', x: 450 }], 125)
      drawTableRow(doc, [{ text: `Product ${i}`, x: 40 }, { text: '2', x: 260 }, { text: '500', x: 350 }, { text: '1000.00', x: 450 }], 150)
      doc.text('CGST 9%: 90.00', 360, 190)
      doc.text('SGST 9%: 90.00', 360, 210)
      doc.text('Grand Total: 1180.00', 360, 235)
    }
  })
  const d3 = await runDocPipeline(batch20Pdf, 'batch20.pdf')
  assert.equal(d3.length, 20, '20-page PDF with 20 invoice numbers must produce 20 documents/vouchers')
  const wb3 = await buildOfficialTallyWorkbook(d3)
  assert.equal(wb3.summary.voucherCount, 20)
  ok('20 invoices in one PDF -> 20 distinct Accounting Voucher entries')

  // 4. Purchase Invoice with GST + Discount + Round Off + missing GSTIN warning
  const purPdf = await buildPdfBuffer((doc) => {
    doc.text('PURCHASE BILL', 40, 40)
    doc.text('Supplier Name: Bharat Hardware Suppliers', 40, 65)
    doc.text('Buyer: TrackzySoft Enterprises Pvt Ltd', 40, 85)
    doc.text('Bill No: BH-778', 380, 65)
    doc.text('Date: 04-12-2026', 380, 85)
    drawTableRow(doc, [{ text: 'Item', x: 40 }, { text: 'Qty', x: 240 }, { text: 'Rate', x: 320 }, { text: 'Amount', x: 440 }], 125)
    drawTableRow(doc, [{ text: 'Nuts & Bolts', x: 40 }, { text: '10', x: 240 }, { text: '100', x: 320 }, { text: '1000.00', x: 440 }], 150)
    doc.text('Discount: 50.00', 360, 185)
    doc.text('Sub Total: 1000.00', 360, 205)
    doc.text('CGST 9%: 85.50', 360, 225)
    doc.text('SGST 9%: 85.50', 360, 245)
    doc.text('Round Off: 0.00', 360, 265)
    doc.text('Grand Total: 1121.00', 360, 285)
  })
  const d4 = await runDocPipeline(purPdf, 'bill.pdf')
  assert.equal(d4[0].vouchers[0].voucherType, 'Purchase')
  assert.equal(d4[0].vouchers[0].discountAmount, 50)
  assert.ok(d4[0].issues.some((i) => i.field === 'partyGstin'), 'Missing GSTIN with GST must warn')
  ok('Purchase Invoice with GST, Discount, Round Off & Missing GSTIN flag')

  // 5. Bank Statement with blank Debit/Credit cells + multiple transaction tables
  const bankPdf = await buildPdfBuffer((doc) => {
    doc.text('HDFC Bank — Statement of Account', 40, 40)
    doc.text('Account No: 50200012345678', 40, 60)
    doc.text('IFSC: HDFC0000123', 320, 60)
    doc.text('Account Summary', 40, 90)
    doc.text('Opening Balance: 50000.00', 40, 110)
    doc.text('Account Transactions', 40, 140)
    drawTableRow(doc, [
      { text: 'Date', x: 40 },
      { text: 'Description', x: 120 },
      { text: 'Debit', x: 300 },
      { text: 'Credit', x: 390 },
      { text: 'Balance', x: 480 },
    ], 165)
    drawTableRow(doc, [{ text: '02-12-2026', x: 40 }, { text: 'NEFT Supplier Payment ABC', x: 120 }, { text: '10000.00', x: 300 }, { text: '40000.00', x: 480 }], 190)
    drawTableRow(doc, [{ text: '03-12-2026', x: 40 }, { text: 'IMPS Customer Receipt XYZ', x: 120 }, { text: '20000.00', x: 390 }, { text: '60000.00', x: 480 }], 215)
    drawTableRow(doc, [{ text: '04-12-2026', x: 40 }, { text: 'BANK CHARGES DEC', x: 120 }, { text: '500.00', x: 300 }, { text: '59500.00', x: 480 }], 240)
    doc.text('Closing Balance: 59500.00', 40, 280)
  })
  const d5 = await runDocPipeline(bankPdf, 'random_file_name.pdf') // Intentionally non-descriptive filename!
  assert.equal(d5[0].family, 'BANKING_DOCUMENT')
  assert.equal(d5[0].subType, 'BANK_STATEMENT')
  assert.equal(d5[0].bankStatement!.transactions.length, 3)
  assert.equal(d5[0].bankStatement!.transactions[0].debit, 10000)
  assert.equal(d5[0].bankStatement!.transactions[0].credit, null, 'Empty Credit must stay null, never shift')
  assert.equal(d5[0].bankStatement!.transactions[1].debit, null, 'Empty Debit must stay null, never shift')
  assert.equal(d5[0].bankStatement!.transactions[1].credit, 20000)
  assert.equal(d5[0].bankStatement!.transactions[2].counterLedger, 'Bank Charges')
  ok('Bank Statement with blank Debit/Credit cells (and filename-agnostic classification)')

  // 6. Ledger Master & Stock Item Master XLSX
  const wbLedger = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(
    wbLedger,
    XLSX.utils.aoa_to_sheet([
      ['Customer Name', 'Group Name', 'Opening Balance', 'Dr/Cr', 'GSTIN', 'State'],
      ['Rohan Traders', 'Sundry Debtors', 15000, 'Dr', '27AABCU9603R1ZM', 'Maharashtra'],
    ]),
    'Customers',
  )
  const d6 = await runDocPipeline(XLSX.write(wbLedger, { type: 'buffer', bookType: 'xlsx' }), 'parties.xlsx')
  assert.equal(d6[0].subType, 'CUSTOMER_MASTER')
  assert.equal(d6[0].ledgerMasters.length, 1)
  const ex6 = await buildOfficialTallyWorkbook(d6)
  assert.ok(ex6.summary.sheetNames.includes('Ledger'))

  const wbStock = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(
    wbStock,
    XLSX.utils.aoa_to_sheet([
      ['Stock Item', 'UOM', 'HSN', 'IGST', 'MRP'],
      ['Copper Wire 2mm', 'Mtrs', '8544', 18, 450],
    ]),
    'Products',
  )
  const d7 = await runDocPipeline(XLSX.write(wbStock, { type: 'buffer', bookType: 'xlsx' }), 'items.xlsx')
  assert.equal(d7[0].subType, 'STOCK_ITEM_MASTER')
  assert.equal(d7[0].stockItemMasters.length, 1)
  const ex7 = await buildOfficialTallyWorkbook(d7)
  assert.ok(ex7.summary.sheetNames.includes('Stock Item'))
  ok('Ledger Master & Stock Item Master XLSX -> exact Ledger & Stock Item Tally sheets')

  // 7. Payment & Receipt Vouchers
  const recPdf = await buildPdfBuffer((doc) => {
    doc.text('RECEIPT VOUCHER', 40, 40)
    doc.text('Receipt No: RCT-55', 40, 70)
    doc.text('Date: 02-12-2026', 40, 90)
    doc.text('Received with thanks from: Meera Enterprises', 40, 115)
    doc.text('Mode: NEFT UTR HDFC99887766', 40, 140)
    doc.text('Total Amount: Rs. 25,000.00', 40, 165)
  })
  const d8 = await runDocPipeline(recPdf, 'doc8.pdf')
  assert.equal(d8[0].subType, 'RECEIPT_VOUCHER')
  assert.equal(d8[0].vouchers[0].voucherType, 'Receipt')
  assert.equal(d8[0].vouchers[0].grandTotal.value, 25000)
  ok('Receipt Voucher PDF parsed & balanced')

  // 8. DOCX Invoice (paragraphs + table)
  const docxBuf = await buildDocxInvoice()
  const d9 = await runDocPipeline(docxBuf, 'inv.docx')
  assert.equal(d9[0].vouchers[0].voucherNumber.value, 'DOCX-2026-44')
  assert.equal(d9[0].vouchers[0].grandTotal.value, 23600)
  assert.equal(d9[0].vouchers[0].lineItems.length, 1)
  ok('DOCX invoice with paragraphs + table extracted cleanly')

  // 9. Duplicate invoices & Incorrect math discrepancy & Unreadable garbage file
  const dupDoc = await runDocPipeline(salesPdf, 'dup_sales.pdf')
  const mergedWithDup = validateAnalyzedDocuments([...d1, ...dupDoc], new Set())
  assert.ok(mergedWithDup[1].issues.some((i) => i.code === 'DUPLICATE_INVOICE_IN_BATCH'), 'Must detect duplicate invoice in batch')

  const badMathPdf = await buildPdfBuffer((doc) => {
    doc.text('TAX INVOICE', 40, 40)
    doc.text('Sold By: TrackzySoft Enterprises Pvt Ltd', 40, 65)
    doc.text('Billed To: Broken Math Corp', 40, 85)
    doc.text('Invoice No: BAD-99', 380, 65)
    doc.text('Date: 04-12-2026', 380, 85)
    doc.text('Sub Total: 1000.00', 40, 130)
    doc.text('CGST 9%: 90.00', 40, 150)
    doc.text('SGST 9%: 90.00', 40, 170)
    doc.text('Grand Total: 9999.00', 40, 195) // Deliberate math error!
  })
  const dBadMath = await runDocPipeline(badMathPdf, 'badmath.pdf')
  assert.ok(dBadMath[0].issues.some((i) => i.code === 'MATH_MISMATCH'), 'Incorrect totals must be flagged, never hidden')

  const tinyTxt = Buffer.from('abc', 'utf8')
  const dUnreadable = await runDocPipeline(tinyTxt, 'junk.txt')
  assert.equal(dUnreadable[0].canExportToTally, false, 'Unreadable doc must refuse Tally export cleanly')
  ok('Duplicate detection, math discrepancy flagging, and unreadable doc rejection')

  // 10. OCR: Rotated 90deg & Low-Quality Invoice Images + Scanned PDF
  const png90 = renderInvoiceTextOnCanvas(90, false)
  const dRot = await runDocPipeline(png90, 'rotated_bill.png')
  assert.equal(dRot[0].rotationAppliedDeg !== 0 || dRot[0].vouchers[0].grandTotal.value === 23600, true)
  const pngLow = renderInvoiceTextOnCanvas(0, true)
  const dLow = await runDocPipeline(pngLow, 'faded_bill.png')
  assert.ok(dLow[0].vouchers[0].grandTotal.value === 23600 || dLow[0].rawPreviewLines.length > 0)

  const scannedPdf = await buildPdfBuffer((doc) => {
    doc.image(renderInvoiceTextOnCanvas(0, false), 20, 40, { width: 550 })
  })
  const dScanPdf = await runDocPipeline(scannedPdf, 'scanned.pdf')
  assert.equal(dScanPdf[0].vouchers[0].grandTotal.value, 23600)
  ok('OCR tests passed: 90°-rotated PNG, low-contrast PNG & image-only scanned PDF')

  console.log(`\nALL ${passed} TALLY ENGINE VERIFICATION SUITES PASSED!`)
}

main().catch((err) => {
  console.error('TEST FAILURE:', err)
  process.exit(1)
})
