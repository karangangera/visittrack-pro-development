import type { TallyTemplateId } from '@/lib/tally/types'

export type TallyColumnType = 'string' | 'number' | 'date' | 'drcr'

export type TallyColumnSpec = {
  header: string
  key: string
  mandatory?: boolean
  dataType: TallyColumnType
  width: number
  numFmt?: string
  notes?: string
}

export type OfficialTallyTemplateSpec = {
  id: TallyTemplateId
  officialName: string
  sourceSampleFile: string
  tallyPrimeVersions: string
  importCategory: 'Masters' | 'Transactions'
  importMenuPath: string
  sheetName: string
  supportsDefaultTemplate: boolean
  description: string
  columns: TallyColumnSpec[]
}

/**
 * Version-controlled library of official TallyPrime Excel Import templates.
 * Verified verbatim against the official sample workbooks & Read Me sheets from:
 * https://help.tallysolutions.com/download-sample-excel-files-with-data-for-import/
 */
export const OFFICIAL_TALLY_TEMPLATES: Record<TallyTemplateId, OfficialTallyTemplateSpec> = {
  DEFAULT_ACCOUNTING_VOUCHER_ITEM: {
    id: 'DEFAULT_ACCOUNTING_VOUCHER_ITEM',
    officialName: 'Default Template — Accounting Voucher (Item / Tax Invoice & GST)',
    sourceSampleFile:
      'Sales-Voucher-in-Default-Template-with-GST-E-way-and-E-invoice-details.xlsx & Sales-Voucher-with-bill-allocations.xlsx',
    tallyPrimeVersions: 'TallyPrime 4.0, 4.1, 5.0, 5.1, 6.0+',
    importCategory: 'Transactions',
    importMenuPath: 'Alt+O (Import) -> Transactions -> Excel -> Default Template -> Accounting Voucher',
    sheetName: 'Accounting Voucher',
    supportsDefaultTemplate: true,
    description:
      'Official multi-row Default Template for Sales, Purchase, Credit Note, Debit Note, Receipt, Payment, and POS vouchers with Item Invoice lines, party GSTIN/Place of Supply, Bill Allocations, and e-Way/e-Invoice metadata.',
    columns: [
      { header: 'Voucher Date', key: 'voucherDate', mandatory: true, dataType: 'date', width: 14, numFmt: 'dd-mmm-yyyy' },
      { header: 'Voucher Type Name', key: 'voucherTypeName', mandatory: true, dataType: 'string', width: 18 },
      { header: 'Voucher Number', key: 'voucherNumber', mandatory: true, dataType: 'string', width: 18 },
      { header: 'Reference No.', key: 'referenceNo', dataType: 'string', width: 16 },
      { header: 'Reference Date', key: 'referenceDate', dataType: 'date', width: 14, numFmt: 'dd-mmm-yyyy' },
      { header: 'Buyer/Supplier - Address', key: 'partyAddress', dataType: 'string', width: 28 },
      { header: 'Buyer/Supplier - Country', key: 'partyCountry', dataType: 'string', width: 14 },
      { header: 'Buyer/Supplier - State', key: 'partyState', dataType: 'string', width: 18 },
      { header: 'Buyer/Supplier - Pincode', key: 'partyPincode', dataType: 'string', width: 12 },
      { header: 'Buyer/Supplier - GST Registration Type', key: 'gstRegType', dataType: 'string', width: 22 },
      { header: 'Buyer/Supplier - GSTIN/UIN', key: 'partyGstin', dataType: 'string', width: 20 },
      { header: 'Buyer/Supplier - Place of Supply', key: 'placeOfSupply', dataType: 'string', width: 20 },
      { header: 'Ledger Name', key: 'ledgerName', mandatory: true, dataType: 'string', width: 30 },
      { header: 'Ledger Amount', key: 'ledgerAmount', mandatory: true, dataType: 'number', width: 16, numFmt: '#,##0.00' },
      { header: 'Ledger Amount Dr/Cr', key: 'ledgerDrCr', mandatory: true, dataType: 'drcr', width: 12 },
      { header: 'Item Name', key: 'itemName', dataType: 'string', width: 28 },
      { header: 'HSN/SAC', key: 'hsnSac', dataType: 'string', width: 12 },
      { header: 'Billed Quantity', key: 'billedQty', dataType: 'number', width: 14, numFmt: '#,##0.##' },
      { header: 'Item Rate', key: 'itemRate', dataType: 'number', width: 14, numFmt: '#,##0.00' },
      { header: 'Item Rate per', key: 'itemRatePer', dataType: 'string', width: 12 },
      { header: 'Disc%', key: 'discPct', dataType: 'number', width: 10, numFmt: '0.00' },
      { header: 'Item Amount', key: 'itemAmount', dataType: 'number', width: 16, numFmt: '#,##0.00' },
      { header: 'Change Mode', key: 'changeMode', dataType: 'string', width: 18 },
      { header: 'Bill Type of Ref', key: 'billTypeOfRef', dataType: 'string', width: 15 },
      { header: 'Bill Name', key: 'billName', dataType: 'string', width: 18 },
      { header: 'Bill Amount', key: 'billAmount', dataType: 'number', width: 15, numFmt: '#,##0.00' },
      { header: 'Bill Amount - Dr/Cr', key: 'billDrCr', dataType: 'drcr', width: 12 },
      { header: 'Voucher Narration', key: 'narration', dataType: 'string', width: 34 },
    ],
  },

  DEFAULT_ACCOUNTING_VOUCHER_BASIC: {
    id: 'DEFAULT_ACCOUNTING_VOUCHER_BASIC',
    officialName: 'Default Template — Accounting Voucher (Receipt / Payment / Contra / Journal)',
    sourceSampleFile: 'Vouchers in Default Template.xlsx',
    tallyPrimeVersions: 'TallyPrime 4.0, 4.1, 5.0, 5.1, 6.0+',
    importCategory: 'Transactions',
    importMenuPath: 'Alt+O (Import) -> Transactions -> Excel -> Default Template -> Accounting Voucher',
    sheetName: 'Accounting Voucher',
    supportsDefaultTemplate: true,
    description:
      'Exact Default Template from Vouchers in Default Template.xlsx for pure double-entry accounting vouchers without inventory items (Payment, Receipt, Contra, Journal, Expense/Service Bills).',
    columns: [
      { header: 'Voucher Date', key: 'voucherDate', mandatory: true, dataType: 'date', width: 14, numFmt: 'dd-mmm-yyyy' },
      { header: 'Voucher Type Name', key: 'voucherTypeName', mandatory: true, dataType: 'string', width: 18 },
      { header: 'Voucher Number', key: 'voucherNumber', mandatory: true, dataType: 'string', width: 18 },
      { header: 'Reference No.', key: 'referenceNo', dataType: 'string', width: 18 },
      { header: 'Reference Date', key: 'referenceDate', dataType: 'date', width: 14, numFmt: 'dd-mmm-yyyy' },
      { header: 'Ledger Name', key: 'ledgerName', mandatory: true, dataType: 'string', width: 32 },
      { header: 'Ledger Amount', key: 'ledgerAmount', mandatory: true, dataType: 'number', width: 16, numFmt: '#,##0.00' },
      { header: 'Ledger Amount Dr/Cr', key: 'ledgerDrCr', mandatory: true, dataType: 'drcr', width: 14 },
      { header: 'Change Mode', key: 'changeMode', dataType: 'string', width: 18 },
      { header: 'Bill Type of Ref', key: 'billTypeOfRef', dataType: 'string', width: 14 },
      { header: 'Bill Name', key: 'billName', dataType: 'string', width: 18 },
      { header: 'Bill Amount', key: 'billAmount', dataType: 'number', width: 15, numFmt: '#,##0.00' },
      { header: 'Bill Amount - Dr/Cr', key: 'billDrCr', dataType: 'drcr', width: 12 },
      { header: 'Voucher Narration', key: 'narration', dataType: 'string', width: 38 },
    ],
  },

  DEFAULT_ACCOUNTING_VOUCHER_BANK: {
    id: 'DEFAULT_ACCOUNTING_VOUCHER_BANK',
    officialName: 'Default Template — Accounting Voucher with Bank Allocations',
    sourceSampleFile: 'Accounting Voucher (Read Me) & Vouchers with Bank Allocations in Multiple Rows.xlsx',
    tallyPrimeVersions: 'TallyPrime 4.0, 4.1, 5.0, 5.1, 6.0+',
    importCategory: 'Transactions',
    importMenuPath: 'Alt+O (Import) -> Transactions -> Excel -> Default Template -> Accounting Voucher',
    sheetName: 'Accounting Voucher',
    supportsDefaultTemplate: true,
    description:
      'Official Accounting Voucher Default Template extended with Accounting Voucher (Read Me) Bank Allocations columns for Bank Statements, NEFT/RTGS/IMPS/UPI, Cheques, Receipts, Payments & Contra entries.',
    columns: [
      { header: 'Voucher Date', key: 'voucherDate', mandatory: true, dataType: 'date', width: 14, numFmt: 'dd-mmm-yyyy' },
      { header: 'Voucher Type Name', key: 'voucherTypeName', mandatory: true, dataType: 'string', width: 18 },
      { header: 'Voucher Number', key: 'voucherNumber', mandatory: true, dataType: 'string', width: 18 },
      { header: 'Ledger Name', key: 'ledgerName', mandatory: true, dataType: 'string', width: 30 },
      { header: 'Ledger Amount', key: 'ledgerAmount', mandatory: true, dataType: 'number', width: 16, numFmt: '#,##0.00' },
      { header: 'Ledger Amount Dr/Cr', key: 'ledgerDrCr', mandatory: true, dataType: 'drcr', width: 14 },
      { header: 'Bank Allocations - Transaction Type', key: 'bankTxType', dataType: 'string', width: 22 },
      { header: 'Bank Allocations - Amount', key: 'bankAmount', dataType: 'number', width: 16, numFmt: '#,##0.00' },
      { header: 'Bank Allocations - Inst No.', key: 'bankInstNo', dataType: 'string', width: 18 },
      { header: 'Bank Allocations - Inst Date', key: 'bankInstDate', dataType: 'date', width: 14, numFmt: 'dd-mmm-yyyy' },
      { header: 'Bank Allocations - Favouring Name', key: 'bankFavouring', dataType: 'string', width: 24 },
      { header: 'Bank Allocations - A/c No.', key: 'bankAcNo', dataType: 'string', width: 18 },
      { header: 'Bank Allocations - Bank Name', key: 'bankName', dataType: 'string', width: 24 },
      { header: 'Bank Allocations - IFS Code', key: 'bankIfsc', dataType: 'string', width: 15 },
      { header: 'Bank Allocations - Transaction ID', key: 'bankTxId', dataType: 'string', width: 20 },
      { header: 'Bank Allocations - Bank Date', key: 'bankDate', dataType: 'date', width: 14, numFmt: 'dd-mmm-yyyy' },
      { header: 'Bank Allocations - Remarks', key: 'bankRemarks', dataType: 'string', width: 28 },
      { header: 'Voucher Narration', key: 'narration', dataType: 'string', width: 38 },
    ],
  },

  DEFAULT_ORDER_VOUCHER: {
    id: 'DEFAULT_ORDER_VOUCHER',
    officialName: 'Default Template — Order Voucher (Sales Order / Purchase Order)',
    sourceSampleFile: 'Sales-Order-with-Accounting-Allocation.xlsx & Sales-order-with-Accounting-Allocations-for-Sales-and-Expens-Ledger.xlsx',
    tallyPrimeVersions: 'TallyPrime 4.0, 4.1, 5.0, 5.1, 6.0+',
    importCategory: 'Transactions',
    importMenuPath: 'Alt+O (Import) -> Transactions -> Excel -> Default Template -> Order Voucher',
    sheetName: 'Order Voucher',
    supportsDefaultTemplate: true,
    description: 'Official Order Voucher template for Sales Orders and Purchase Orders with item & order due-date allocations.',
    columns: [
      { header: 'Voucher Date', key: 'voucherDate', mandatory: true, dataType: 'date', width: 14, numFmt: 'dd-mmm-yyyy' },
      { header: 'Voucher Type Name', key: 'voucherTypeName', mandatory: true, dataType: 'string', width: 18 },
      { header: 'Voucher Number', key: 'voucherNumber', mandatory: true, dataType: 'string', width: 18 },
      { header: 'Order No.', key: 'orderNo', mandatory: true, dataType: 'string', width: 18 },
      { header: 'Ledger Name', key: 'ledgerName', mandatory: true, dataType: 'string', width: 28 },
      { header: 'Ledger Amount', key: 'ledgerAmount', mandatory: true, dataType: 'number', width: 16, numFmt: '#,##0.00' },
      { header: 'Ledger Amount Dr/Cr', key: 'ledgerDrCr', mandatory: true, dataType: 'drcr', width: 12 },
      { header: 'Item Name', key: 'itemName', dataType: 'string', width: 26 },
      { header: 'Billed Quantity', key: 'billedQty', dataType: 'number', width: 14, numFmt: '#,##0.##' },
      { header: 'Item Rate', key: 'itemRate', dataType: 'number', width: 14, numFmt: '#,##0.00' },
      { header: 'Item Rate per', key: 'itemRatePer', dataType: 'string', width: 12 },
      { header: 'Item Amount', key: 'itemAmount', dataType: 'number', width: 16, numFmt: '#,##0.00' },
      { header: 'Item Allocations - Order No.', key: 'allocOrderNo', dataType: 'string', width: 18 },
      { header: 'Item Allocations - Order Due on', key: 'allocOrderDue', dataType: 'date', width: 16, numFmt: 'dd-mmm-yyyy' },
      { header: 'Accounting Allocation - Ledger', key: 'allocLedger', dataType: 'string', width: 24 },
      { header: 'Accounting Allocation - Amount', key: 'allocAmount', dataType: 'number', width: 16, numFmt: '#,##0.00' },
    ],
  },

  DEFAULT_INVENTORY_VOUCHER: {
    id: 'DEFAULT_INVENTORY_VOUCHER',
    officialName: 'Default Template — Inventory Voucher (Stock Journal)',
    sourceSampleFile: 'StockJournal-Vouchers.xlsx',
    tallyPrimeVersions: 'TallyPrime 4.0, 4.1, 5.0, 5.1, 6.0+',
    importCategory: 'Transactions',
    importMenuPath: 'Alt+O (Import) -> Transactions -> Excel -> Default Template -> Inventory Voucher',
    sheetName: 'Inventory Voucher',
    supportsDefaultTemplate: true,
    description: 'Official Inventory Voucher template for Stock Journal consumption, production, and inter-godown transfers.',
    columns: [
      { header: 'Voucher Date', key: 'voucherDate', mandatory: true, dataType: 'date', width: 14, numFmt: 'dd-mmm-yyyy' },
      { header: 'Voucher Type Name', key: 'voucherTypeName', mandatory: true, dataType: 'string', width: 18 },
      { header: 'Voucher Number', key: 'voucherNumber', mandatory: true, dataType: 'string', width: 16 },
      { header: 'Item Name', key: 'itemName', mandatory: true, dataType: 'string', width: 28 },
      { header: 'Billed Quantity', key: 'billedQty', mandatory: true, dataType: 'number', width: 14, numFmt: '#,##0.##' },
      { header: 'Item Rate', key: 'itemRate', dataType: 'number', width: 14, numFmt: '#,##0.00' },
      { header: 'Item Rate per', key: 'itemRatePer', dataType: 'string', width: 12 },
      { header: 'Item Amount', key: 'itemAmount', dataType: 'number', width: 16, numFmt: '#,##0.00' },
      { header: 'Item Allocations - Godown Name', key: 'godownName', dataType: 'string', width: 22 },
      { header: 'Consumption/Production (Stock Journal)', key: 'consumptionProduction', dataType: 'string', width: 20 },
      { header: 'Change Mode', key: 'changeMode', dataType: 'string', width: 22 },
    ],
  },

  DEFAULT_LEDGER_MASTER: {
    id: 'DEFAULT_LEDGER_MASTER',
    officialName: 'Default Template — Ledger Master (Parties / Tax / Expense / Opening Balances)',
    sourceSampleFile: 'Ledgers in Default Template.xlsx & Ledger (Read Me)',
    tallyPrimeVersions: 'TallyPrime 4.0, 4.1, 5.0, 5.1, 6.0+',
    importCategory: 'Masters',
    importMenuPath: 'Alt+O (Import) -> Masters -> Excel -> Default Template -> Ledger',
    sheetName: 'Ledger',
    supportsDefaultTemplate: true,
    description: 'Official TallyPrime Ledger master template with Group, Opening Balance, Address, PAN, and GSTIN statutory fields.',
    columns: [
      { header: 'Name', key: 'name', mandatory: true, dataType: 'string', width: 30 },
      { header: 'Group Name', key: 'groupName', mandatory: true, dataType: 'string', width: 24 },
      { header: 'Ledger - Opening Balance', key: 'openingBalance', dataType: 'number', width: 18, numFmt: '#,##0.00' },
      { header: 'Ledger Opening Balance - Dr/Cr', key: 'openingDrCr', dataType: 'drcr', width: 14 },
      { header: 'Address', key: 'address', dataType: 'string', width: 32 },
      { header: 'State', key: 'state', dataType: 'string', width: 18 },
      { header: 'Country', key: 'country', dataType: 'string', width: 14 },
      { header: 'Pincode', key: 'pincode', dataType: 'string', width: 12 },
      { header: 'Primary Mobile No.', key: 'mobile', dataType: 'string', width: 16 },
      { header: 'E-mail', key: 'email', dataType: 'string', width: 24 },
      { header: 'PAN/IT No.', key: 'pan', dataType: 'string', width: 16 },
      { header: 'GST Registration Type', key: 'gstRegType', dataType: 'string', width: 20 },
      { header: 'GST Registration - GSTIN/UIN', key: 'gstin', dataType: 'string', width: 20 },
      { header: 'Place of Supply (for Outwards)', key: 'placeOfSupply', dataType: 'string', width: 20 },
    ],
  },

  DEFAULT_LEDGER_BANK_MASTER: {
    id: 'DEFAULT_LEDGER_BANK_MASTER',
    officialName: 'Default Template — Bank Ledger Master with Bank Details',
    sourceSampleFile: 'Bank Ledger with bank details.xlsx',
    tallyPrimeVersions: 'TallyPrime 4.0, 4.1, 5.0, 5.1, 6.0+',
    importCategory: 'Masters',
    importMenuPath: 'Alt+O (Import) -> Masters -> Excel -> Default Template -> Ledger',
    sheetName: 'Ledger',
    supportsDefaultTemplate: true,
    description: 'Official TallyPrime Bank Ledger master template preserving exact bank account, IFSC, bank name, and branch columns.',
    columns: [
      { header: 'Name', key: 'name', mandatory: true, dataType: 'string', width: 28 },
      { header: 'Group Name', key: 'groupName', mandatory: true, dataType: 'string', width: 20 },
      { header: "Bank Account Details - A/c Holder's Name", key: 'bankAcHolder', dataType: 'string', width: 26 },
      { header: 'Bank Account Details - A/c No.', key: 'bankAcNo', dataType: 'string', width: 22 },
      { header: 'Bank Account Details - IFS Code', key: 'bankIfsc', dataType: 'string', width: 16 },
      { header: 'Bank Account Details - Bank Name', key: 'bankName', dataType: 'string', width: 26 },
      { header: 'Bank Account Details - Branch', key: 'bankBranch', dataType: 'string', width: 22 },
    ],
  },

  DEFAULT_LEDGER_OUTSTANDING: {
    id: 'DEFAULT_LEDGER_OUTSTANDING',
    officialName: 'Default Template — Ledger Master with Opening Balance & Bill-wise Details',
    sourceSampleFile: 'Ledger-with-opening-balance-and-multiple-bill-wise-details.xlsx',
    tallyPrimeVersions: 'TallyPrime 4.0, 4.1, 5.0, 5.1, 6.0+',
    importCategory: 'Masters',
    importMenuPath: 'Alt+O (Import) -> Masters -> Excel -> Default Template -> Ledger',
    sheetName: 'Ledger',
    supportsDefaultTemplate: true,
    description: 'Official TallyPrime template for party opening balances and bill-by-bill outstanding statements using continuation rows.',
    columns: [
      { header: 'Name', key: 'name', mandatory: true, dataType: 'string', width: 28 },
      { header: 'Group Name', key: 'groupName', mandatory: true, dataType: 'string', width: 22 },
      { header: 'Ledger - Opening Balance', key: 'openingBalance', dataType: 'number', width: 18, numFmt: '#,##0.00' },
      { header: 'Ledger Opening Balance - Dr/Cr', key: 'openingDrCr', dataType: 'drcr', width: 14 },
      { header: 'Bill - Date', key: 'billDate', dataType: 'date', width: 14, numFmt: 'dd-mmm-yyyy' },
      { header: 'Bill - Name', key: 'billName', dataType: 'string', width: 18 },
      { header: 'Bill - Amount', key: 'billAmount', dataType: 'number', width: 16, numFmt: '#,##0.00' },
      { header: 'Bill Amount - Dr/Cr', key: 'billDrCr', dataType: 'drcr', width: 14 },
      { header: 'Bill - Due Date', key: 'billDueDate', dataType: 'date', width: 14, numFmt: 'dd-mmm-yyyy' },
      { header: 'Address', key: 'address', dataType: 'string', width: 28 },
      { header: 'State', key: 'state', dataType: 'string', width: 16 },
      { header: 'Country', key: 'country', dataType: 'string', width: 14 },
      { header: 'Pincode', key: 'pincode', dataType: 'string', width: 12 },
    ],
  },

  DEFAULT_STOCK_ITEM_MASTER: {
    id: 'DEFAULT_STOCK_ITEM_MASTER',
    officialName: 'Default Template — Stock Item Master (GST, HSN & Pricing)',
    sourceSampleFile: 'Stock-Iitem-with-Std-price-and-std-cost.xlsx & Stock Item (Read Me)',
    tallyPrimeVersions: 'TallyPrime 4.0, 4.1, 5.0, 5.1, 6.0+',
    importCategory: 'Masters',
    importMenuPath: 'Alt+O (Import) -> Masters -> Excel -> Default Template -> Stock Item',
    sheetName: 'Stock Item',
    supportsDefaultTemplate: true,
    description: 'Official TallyPrime Stock Item master template with Group, Category, Units, HSN/SAC, GST rates, Opening Balance, and Standard Cost/Selling rates.',
    columns: [
      { header: 'Name', key: 'name', mandatory: true, dataType: 'string', width: 30 },
      { header: 'Group Name', key: 'groupName', dataType: 'string', width: 20 },
      { header: 'Category', key: 'category', dataType: 'string', width: 18 },
      { header: 'Units', key: 'units', mandatory: true, dataType: 'string', width: 12 },
      { header: 'GST Applicability', key: 'gstApplicability', dataType: 'string', width: 16 },
      { header: 'HSN/SAC Details', key: 'hsnDetails', dataType: 'string', width: 20 },
      { header: 'HSN/SAC', key: 'hsnSac', dataType: 'string', width: 14 },
      { header: 'HSN Description', key: 'hsnDescription', dataType: 'string', width: 24 },
      { header: 'GST Rate Details', key: 'gstRateDetails', dataType: 'string', width: 20 },
      { header: 'GST - Taxability Type', key: 'gstTaxability', dataType: 'string', width: 18 },
      { header: 'IGST Rate', key: 'igstRate', dataType: 'number', width: 12, numFmt: '0.##' },
      { header: 'CGST Rate', key: 'cgstRate', dataType: 'number', width: 12, numFmt: '0.##' },
      { header: 'SGST/UTGST Rate', key: 'sgstRate', dataType: 'number', width: 14, numFmt: '0.##' },
      { header: 'Type of Supply', key: 'typeOfSupply', dataType: 'string', width: 14 },
      { header: 'Opening Balance - Quantity', key: 'openingQty', dataType: 'number', width: 16, numFmt: '#,##0.##' },
      { header: 'Opening Balance - Rate', key: 'openingRate', dataType: 'number', width: 15, numFmt: '#,##0.00' },
      { header: 'Opening Balance - Value', key: 'openingValue', dataType: 'number', width: 16, numFmt: '#,##0.00' },
      { header: 'Standard Cost - Rate', key: 'stdCostRate', dataType: 'number', width: 15, numFmt: '#,##0.00' },
      { header: 'Standard Selling Price - Rate', key: 'stdSellingRate', dataType: 'number', width: 16, numFmt: '#,##0.00' },
      { header: 'MRP Rate', key: 'mrpRate', dataType: 'number', width: 14, numFmt: '#,##0.00' },
    ],
  },

  DEFAULT_UNIT_MASTER: {
    id: 'DEFAULT_UNIT_MASTER',
    officialName: 'Default Template — Unit Master',
    sourceSampleFile: 'Units-Default-Template-Import.xlsx',
    tallyPrimeVersions: 'TallyPrime 4.0, 4.1, 5.0, 5.1, 6.0+',
    importCategory: 'Masters',
    importMenuPath: 'Alt+O (Import) -> Masters -> Excel -> Default Template -> Unit',
    sheetName: 'Unit',
    supportsDefaultTemplate: true,
    description: 'Official Unit master template supporting Simple and Compound Units with UQC.',
    columns: [
      { header: 'Symbol', key: 'symbol', mandatory: true, dataType: 'string', width: 14 },
      { header: 'Type of Unit', key: 'typeOfUnit', mandatory: true, dataType: 'string', width: 14 },
      { header: 'Formal name', key: 'formalName', dataType: 'string', width: 20 },
      { header: 'Unit Quantity Code (UQC)', key: 'uqc', dataType: 'string', width: 22 },
      { header: 'Unit Quantity Code (UQC) - Applicable From', key: 'uqcFrom', dataType: 'date', width: 20, numFmt: 'dd-mmm-yyyy' },
      { header: 'First unit', key: 'firstUnit', dataType: 'string', width: 14 },
      { header: 'Conversion', key: 'conversion', dataType: 'number', width: 12, numFmt: '#,##0.##' },
      { header: 'Second unit', key: 'secondUnit', dataType: 'string', width: 14 },
    ],
  },

  DEFAULT_COST_CENTRE_MASTER: {
    id: 'DEFAULT_COST_CENTRE_MASTER',
    officialName: 'Default Template — Cost Centre Master',
    sourceSampleFile: 'CostCentre.xlsx',
    tallyPrimeVersions: 'TallyPrime 4.0, 4.1, 5.0, 5.1, 6.0+',
    importCategory: 'Masters',
    importMenuPath: 'Alt+O (Import) -> Masters -> Excel -> Default Template -> Cost Centre',
    sheetName: 'Cost Centre',
    supportsDefaultTemplate: true,
    description: 'Official Cost Centre master template.',
    columns: [{ header: 'Name', key: 'name', mandatory: true, dataType: 'string', width: 32 }],
  },

  DEFAULT_GODOWN_MASTER: {
    id: 'DEFAULT_GODOWN_MASTER',
    officialName: 'Default Template — Godown or Location Master',
    sourceSampleFile: 'Godown or Location.xlsx',
    tallyPrimeVersions: 'TallyPrime 4.0, 4.1, 5.0, 5.1, 6.0+',
    importCategory: 'Masters',
    importMenuPath: 'Alt+O (Import) -> Masters -> Excel -> Default Template -> Godown or Location',
    sheetName: 'Godown or Location',
    supportsDefaultTemplate: true,
    description: 'Official Godown / Warehouse master template.',
    columns: [
      { header: 'Name', key: 'name', mandatory: true, dataType: 'string', width: 28 },
      { header: 'Address', key: 'address', dataType: 'string', width: 40 },
    ],
  },

  FIXED_SALES_MULTI_COLUMN: {
    id: 'FIXED_SALES_MULTI_COLUMN',
    officialName: 'Mapping Template — Sales Voucher in Multiple Columns',
    sourceSampleFile: 'Sales Voucher in Multiple Columns.xlsx + Sales Horizontal.tsf',
    tallyPrimeVersions: 'TallyPrime 4.0+ (Requires Mapping Template)',
    importCategory: 'Transactions',
    importMenuPath: 'Alt+O (Import) -> Transactions -> Excel -> Select Mapping Template -> Sales Voucher',
    sheetName: 'Sales Voucher',
    supportsDefaultTemplate: false,
    description: 'Official Sales Horizontal column-wise format for Sales invoices with SGST/CGST columns.',
    columns: [
      { header: 'Date', key: 'voucherDate', mandatory: true, dataType: 'date', width: 14, numFmt: 'dd-mmm-yyyy' },
      { header: 'Voucher Type ', key: 'voucherTypeName', mandatory: true, dataType: 'string', width: 16 },
      { header: 'Invoice Number', key: 'voucherNumber', mandatory: true, dataType: 'string', width: 18 },
      { header: 'Party Name', key: 'partyName', mandatory: true, dataType: 'string', width: 28 },
      { header: 'Invoice Value', key: 'invoiceValue', mandatory: true, dataType: 'number', width: 16, numFmt: '#,##0.00' },
      { header: 'Item Name', key: 'itemName', dataType: 'string', width: 28 },
      { header: 'Quantity', key: 'qty', dataType: 'number', width: 12, numFmt: '#,##0.##' },
      { header: 'Item Rate', key: 'itemRatePer', dataType: 'string', width: 12 },
      { header: 'Item Rate per', key: 'itemRate', dataType: 'number', width: 14, numFmt: '#,##0.00' },
      { header: 'Item Amount', key: 'itemAmount', dataType: 'number', width: 16, numFmt: '#,##0.00' },
      { header: 'SGST', key: 'sgst', dataType: 'number', width: 14, numFmt: '#,##0.00' },
      { header: 'CGST', key: 'cgst', dataType: 'number', width: 14, numFmt: '#,##0.00' },
    ],
  },
}

export function getOfficialTemplateSpec(id: TallyTemplateId): OfficialTallyTemplateSpec {
  return OFFICIAL_TALLY_TEMPLATES[id]
}
