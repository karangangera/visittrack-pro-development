export type DocumentFamily =
  | 'ACCOUNTING_MASTER'
  | 'SALES_DOCUMENT'
  | 'PURCHASE_DOCUMENT'
  | 'BANKING_DOCUMENT'
  | 'OTHER_ACCOUNTING'
  | 'UNCLASSIFIED'

export type DocumentSubType =
  // A. Accounting Masters
  | 'LEDGER_MASTER'
  | 'CUSTOMER_MASTER'
  | 'SUPPLIER_MASTER'
  | 'BANK_LEDGER_MASTER'
  | 'STOCK_ITEM_MASTER'
  | 'STOCK_GROUP_MASTER'
  | 'STOCK_CATEGORY_MASTER'
  | 'UNIT_MASTER'
  | 'GODOWN_MASTER'
  | 'COST_CENTRE_MASTER'
  // B. Sales Documents
  | 'SALES_INVOICE'
  | 'GST_SALES_INVOICE'
  | 'RETAIL_POS_INVOICE'
  | 'EXPORT_INVOICE'
  | 'SERVICE_INVOICE'
  | 'CREDIT_NOTE'
  | 'SALES_ORDER'
  // C. Purchase Documents
  | 'PURCHASE_INVOICE'
  | 'GST_PURCHASE_INVOICE'
  | 'EXPENSE_PURCHASE_BILL'
  | 'DEBIT_NOTE'
  | 'PURCHASE_ORDER'
  // D. Banking Documents
  | 'BANK_STATEMENT'
  | 'BANK_TRANSACTION_REPORT'
  | 'DEPOSIT_STATEMENT'
  | 'WITHDRAWAL_STATEMENT'
  | 'CHEQUE_REGISTER'
  | 'BANK_CHARGES_STATEMENT'
  | 'BANK_RECONCILIATION'
  // E. Other Accounting & Movement Documents
  | 'DELIVERY_CHALLAN'
  | 'JOB_WORK_CHALLAN'
  | 'LABOUR_BILL'
  | 'PAYMENT_VOUCHER'
  | 'RECEIPT_VOUCHER'
  | 'CONTRA_VOUCHER'
  | 'JOURNAL_VOUCHER'
  | 'EXPENSE_STATEMENT'
  | 'CASH_BOOK'
  | 'OUTSTANDING_STATEMENT'
  | 'CUSTOMER_ACCOUNT_STATEMENT'
  | 'SUPPLIER_ACCOUNT_STATEMENT'
  | 'TRIAL_BALANCE'
  | 'GENERAL_LEDGER_REPORT'
  | 'STOCK_JOURNAL'
  | 'UNKNOWN'

export type TallyVoucherType =
  | 'Sales'
  | 'Purchase'
  | 'Receipt'
  | 'Payment'
  | 'Contra'
  | 'Journal'
  | 'Credit Note'
  | 'Debit Note'
  | 'Sales Order'
  | 'Purchase Order'
  | 'Stock Journal'
  | 'POS'

export type TallyTemplateId =
  | 'DEFAULT_ACCOUNTING_VOUCHER_ITEM'
  | 'DEFAULT_ACCOUNTING_VOUCHER_BASIC'
  | 'DEFAULT_ACCOUNTING_VOUCHER_BANK'
  | 'DEFAULT_ORDER_VOUCHER'
  | 'DEFAULT_INVENTORY_VOUCHER'
  | 'DEFAULT_LEDGER_MASTER'
  | 'DEFAULT_LEDGER_BANK_MASTER'
  | 'DEFAULT_LEDGER_OUTSTANDING'
  | 'DEFAULT_STOCK_ITEM_MASTER'
  | 'DEFAULT_UNIT_MASTER'
  | 'DEFAULT_COST_CENTRE_MASTER'
  | 'DEFAULT_GODOWN_MASTER'
  | 'FIXED_SALES_MULTI_COLUMN'

export type TallyTemplateFormatMode = 'DEFAULT_TEMPLATE' | 'MULTI_COLUMN_SALES'

export type FieldValidationStatus = 'verified' | 'review' | 'missing'

export type TrackedField<T = string | number | null> = {
  value: T
  confidence: number // 0..100
  sourcePage?: number
  sourceLocation?: string // e.g. "Page 1, y=142..156"
  sourceSnippet?: string
  status: FieldValidationStatus
  reason?: string
}

export type ValidationSeverity = 'error' | 'warning' | 'info'

export type ValidationIssue = {
  id: string
  documentId: string
  severity: ValidationSeverity
  code:
    | 'MATH_MISMATCH'
    | 'GST_CALC_MISMATCH'
    | 'INVALID_GSTIN'
    | 'STATE_CODE_MISMATCH'
    | 'UNBALANCED_DR_CR'
    | 'MISSING_REQUIRED_FIELD'
    | 'LOW_CONFIDENCE_FIELD'
    | 'DUPLICATE_INVOICE_IN_BATCH'
    | 'DUPLICATE_INVOICE_IN_HISTORY'
    | 'AMBIGUOUS_BANK_TX'
    | 'BALANCE_CONTINUITY_GAP'
    | 'CROSS_TABLE_DISCREPANCY'
    | 'SUMMARY_ARITHMETIC_MISMATCH'
    | 'HANDWRITING_REVIEW'
    | 'NON_LIABILITY_CHALLAN'
    | 'MISSING_STATEMENT_YEAR'
    | 'AMBIGUOUS_CLASSIFICATION'
    | 'UNMAPPABLE_DOCUMENT'
  title: string
  message: string
  field?: string
  blocking?: boolean
}

export type ExtractedLineItem = {
  id: string
  itemName: TrackedField<string>
  designNo?: string
  baleNo?: string
  hsnSac: TrackedField<string>
  description: string
  pieces?: number | null
  actualQty: number | null
  billedQty: TrackedField<number | null>
  uom: TrackedField<string>
  rate: TrackedField<number | null>
  discountPct: number | null
  taxableAmount: TrackedField<number | null>
  gstRatePct: number | null
  cgstAmount: number | null
  sgstAmount: number | null
  igstAmount: number | null
  lineTotal: number | null
  accountingLedger: string
  godown?: string
}

export type ExtractedLedgerLine = {
  id: string
  ledgerName: string
  amount: number
  drCr: 'Dr' | 'Cr'
  role: 'PARTY' | 'SALES' | 'PURCHASE' | 'EXPENSE' | 'INCOME' | 'TAX' | 'DISCOUNT' | 'ROUND_OFF' | 'BANK' | 'CASH' | 'OTHER'
  gstComponent?: 'CGST' | 'SGST' | 'IGST' | 'CESS'
  billRefType?: 'New Ref' | 'Agst Ref' | 'Advance' | 'On Account'
  billName?: string
}

export type BankTransactionRow = {
  id: string
  sourcePage: number
  date: TrackedField<string | null> // YYYY-MM-DD when year present, null when year missing
  rawDateLabel?: string // e.g. "10/02" preserved without fabricating year
  valueDate: string | null
  currency: string
  description: TrackedField<string>
  enrichedDetails?: string
  mode: 'Cheque/DD' | 'e-Fund Transfer' | 'ATM' | 'Card' | 'Others'
  refNo: string
  chequeNo: string
  debit: number | null
  credit: number | null
  balance: number | null
  suggestedVoucherType: 'Payment' | 'Receipt' | 'Contra' | 'Journal' | 'NEEDS_CONFIRMATION'
  counterLedger: string
  confidence: number
  needsConfirmation: boolean
  reason?: string
}

export type ExtractedVoucherDraft = {
  id: string
  sourceDocumentId: string
  voucherDate: TrackedField<string | null> // YYYY-MM-DD
  rawDateLabel?: string
  dueDate: string | null
  voucherType: TallyVoucherType
  voucherNumber: TrackedField<string>
  referenceNo: string
  orderNo: string
  changeMode: 'Item Invoice' | 'Accounting Invoice' | 'As Voucher'
  partyName: TrackedField<string>
  partyLedgerName: TrackedField<string>
  partyGroupHint: 'Sundry Debtors' | 'Sundry Creditors' | 'Bank Accounts' | 'Cash-in-Hand' | 'Indirect Expenses' | 'Direct Expenses' | 'Unknown'
  partyGstin: TrackedField<string>
  partyPan: string
  partyState: string
  partyCountry: string
  partyAddress: string
  partyPincode: string
  gstRegistrationType: 'Regular' | 'Composition' | 'Unregistered/Consumer' | 'Unknown'
  placeOfSupply: string
  supplierName?: string
  supplierGstin?: string
  supplierAddress?: string
  buyerName?: string
  buyerGstin?: string
  buyerAddress?: string
  consigneeName?: string
  consigneeAddress?: string
  consigneeState?: string
  consigneeGstin?: string
  transportMode?: string
  dispatchFrom?: string
  dispatchTo?: string
  agentName?: string
  lrNo?: string
  counterPartyName: string
  counterPartyGstin: string
  eWayBillNo: string
  eWayBillDate: string
  irn: string
  ackNo: string
  ackDate: string
  currency: string
  taxInclusive: boolean
  supplyNature: 'INTRASTATE' | 'INTERSTATE' | 'EXPORT' | 'EXEMPT' | 'UNKNOWN'
  grossAmount?: number | null
  subtotalTaxable: TrackedField<number | null>
  discountPct?: number | null
  discountAmount: number
  otherChargesLedger: string
  otherChargesAmount: number
  cgstRatePct?: number | null
  sgstRatePct?: number | null
  igstRatePct?: number | null
  cgstAmount: TrackedField<number | null>
  sgstAmount: TrackedField<number | null>
  igstAmount: TrackedField<number | null>
  totalTaxAmount?: number | null
  cessAmount: number
  roundOffAmount: number
  grandTotal: TrackedField<number | null>
  salesOrPurchaseLedger: string
  cgstLedger: string
  sgstLedger: string
  igstLedger: string
  roundOffLedger: string
  narration: string
  handwrittenNotes?: string[]
  needsCompanyConfirmation?: boolean
  challanDirection?: 'OUTWARD' | 'INWARD' | 'JOB_WORK' | 'UNKNOWN'
  challanConfirmed?: boolean
  lineItems: ExtractedLineItem[]
  bankAllocation?: {
    bankLedger: string
    transactionType: 'Cheque/DD' | 'e-Fund Transfer' | 'Others' | 'ATM' | 'Card'
    instNo: string
    instDate: string
    favouringName: string
    accountNo: string
    ifsc: string
    bankName: string
    remarks: string
  }
  ledgerEntries: ExtractedLedgerLine[]
  isDuplicateInBatch?: boolean
  isDuplicateInHistory?: boolean
  duplicateOfRef?: string
}

export type ExtractedLedgerMasterRow = {
  id: string
  name: TrackedField<string>
  groupName: TrackedField<string>
  openingBalance: number | null
  openingDrCr: 'Dr' | 'Cr' | ''
  billDate: string
  billName: string
  billAmount: number | null
  billDrCr: 'Dr' | 'Cr' | ''
  billDueDate: string
  address: string
  state: string
  country: string
  pincode: string
  mobile: string
  email: string
  pan: string
  gstRegistrationType: string
  gstin: string
  placeOfSupply: string
  bankAcHolder: string
  bankAcNo: string
  bankIfsc: string
  bankName: string
  bankBranch: string
}

export type ExtractedStockItemMasterRow = {
  id: string
  name: TrackedField<string>
  groupName: string
  category: string
  units: TrackedField<string>
  hsnSac: string
  hsnDescription: string
  gstApplicability: 'Applicable' | 'Not Applicable'
  gstTaxabilityType: 'Taxable' | 'Exempt' | 'Nill Rated' | 'Non-GST'
  igstRate: number | null
  cgstRate: number | null
  sgstRate: number | null
  typeOfSupply: 'Goods' | 'Services' | 'Capital Goods'
  openingQty: number | null
  openingRate: number | null
  openingValue: number | null
  stdCostRate: number | null
  stdSellingRate: number | null
  mrpRate: number | null
}

export type ExtractedUnitMasterRow = {
  id: string
  symbol: string
  typeOfUnit: 'Simple' | 'Compound'
  formalName: string
  uqc: string
  uqcApplicableFrom: string
  firstUnit: string
  conversion: number | null
  secondUnit: string
}

export type ExtractedSimpleMasterRow = {
  id: string
  name: string
  address?: string
  parent?: string
}

export type AnalyzedDocument = {
  id: string
  sourceFileName: string
  sourceFileType: string
  sourceFileSizeBytes: number
  pageRange: [number, number]
  layoutSignature: string
  family: DocumentFamily
  subType: DocumentSubType
  classificationConfidence: number
  classificationReasons: string[]
  selectedTemplateId: TallyTemplateId
  selectedTemplateName: string
  selectedSheetName: string
  title: string
  detectedCompanyName: string
  detectedPartyName: string
  ocrAvgConfidence: number | null
  rotationAppliedDeg: number
  canExportToTally: boolean
  cannotExportReason?: string
  vouchers: ExtractedVoucherDraft[]
  bankStatement?: {
    bankName: string
    bankLedgerName: string
    accountNumber: string
    ifscCode: string
    currency: string
    statementPeriod: string
    missingStatementYear: boolean
    confirmedStatementYear?: number | null
    openingBalance: number | null
    closingBalance: number | null
    reportedTotalCredits?: number | null
    reportedTotalDebits?: number | null
    reportedServiceCharges?: number | null
    reportedInterestPaid?: number | null
    openingBalanceConfidence: number
    closingBalanceConfidence: number
    crossSectionNotes: string[]
    transactions: BankTransactionRow[]
  }
  ledgerMasters: ExtractedLedgerMasterRow[]
  stockItemMasters: ExtractedStockItemMasterRow[]
  unitMasters: ExtractedUnitMasterRow[]
  godownMasters: ExtractedSimpleMasterRow[]
  costCentreMasters: ExtractedSimpleMasterRow[]
  issues: ValidationIssue[]
  rawPreviewLines: { page: number; text: string }[]
}

export type LearnedMappingSuggestion = {
  id: string
  mappingKind: string
  sourceKey: string
  sourceDisplay: string
  targetLedgerName: string
  tallyGroupName: string | null
  voucherTypeHint: string | null
  gstin: string | null
  hsnSac: string | null
  confirmCount: number
}

export type TallyAnalysisResponse = {
  ok: true
  analysisId: string
  workspaceCompanyName: string
  tallyVersionCompatibility: 'TallyPrime 4.x / 5.x / 6.x Default Template' | 'TallyPrime Multi-Column Sales Mapping'
  summary: {
    totalFiles: number
    totalDocuments: number
    totalVouchers: number
    totalBankTransactions: number
    totalMasters: number
    errorCount: number
    warningCount: number
    duplicateCount: number
    exportableDocuments: number
  }
  documents: AnalyzedDocument[]
  learnedMappings: LearnedMappingSuggestion[]
}
