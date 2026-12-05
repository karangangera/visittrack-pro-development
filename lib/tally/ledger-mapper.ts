import { and, desc, eq, inArray } from 'drizzle-orm'
import { buildVoucherFingerprintHash, rebuildVoucherLedgerEntries } from '@/lib/tally/accounting-extractor'
import { db, pool } from '@/lib/db'
import {
  tallyCorrectionLogs,
  tallyLedgerMappings,
  tallyVoucherFingerprints,
} from '@/lib/db/schema'
import type {
  AnalyzedDocument,
  DocumentSubType,
  LearnedMappingSuggestion,
} from '@/lib/tally/types'

let tallyTablesEnsured = false

/**
 * Ensures tenant-isolated Tally tables exist even if running against a fresh DB
 * where migration 0006 has not yet been executed manually.
 */
export async function ensureTallyTablesExist() {
  if (tallyTablesEnsured) return
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS "visittrack_tally_ledger_mappings" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
        "tenant_id" uuid NOT NULL REFERENCES "visittrack_users"("id") ON DELETE CASCADE,
        "mapping_kind" text NOT NULL,
        "source_key" text NOT NULL,
        "source_display" text NOT NULL,
        "target_ledger_name" text NOT NULL,
        "tally_group_name" text,
        "voucher_type_hint" text,
        "gstin" text,
        "hsn_sac" text,
        "confirm_count" integer DEFAULT 1 NOT NULL,
        "last_used_at" timestamp with time zone DEFAULT now() NOT NULL,
        "created_at" timestamp with time zone DEFAULT now() NOT NULL,
        "updated_at" timestamp with time zone DEFAULT now() NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS "visittrack_tally_mapping_tenant_kind_key"
        ON "visittrack_tally_ledger_mappings" ("tenant_id","mapping_kind","source_key");
      CREATE TABLE IF NOT EXISTS "visittrack_tally_correction_logs" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
        "tenant_id" uuid NOT NULL REFERENCES "visittrack_users"("id") ON DELETE CASCADE,
        "user_id" uuid REFERENCES "visittrack_users"("id") ON DELETE SET NULL,
        "document_category" text NOT NULL,
        "corrected_category" text,
        "layout_signature" text NOT NULL,
        "field_corrections_json" text NOT NULL,
        "created_at" timestamp with time zone DEFAULT now() NOT NULL
      );
      CREATE TABLE IF NOT EXISTS "visittrack_tally_voucher_fingerprints" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
        "tenant_id" uuid NOT NULL REFERENCES "visittrack_users"("id") ON DELETE CASCADE,
        "fingerprint_hash" text NOT NULL,
        "voucher_type" text NOT NULL,
        "party_name" text NOT NULL,
        "voucher_number" text NOT NULL,
        "voucher_date" text NOT NULL,
        "grand_total" text NOT NULL,
        "created_at" timestamp with time zone DEFAULT now() NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS "visittrack_tally_fp_tenant_hash"
        ON "visittrack_tally_voucher_fingerprints" ("tenant_id","fingerprint_hash");
    `)
    tallyTablesEnsured = true
  } catch {
    // Do not mark ensured so subsequent requests can retry if transient
  }
}

export function normalizeMappingKey(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/\b(pvt|private|ltd|limited|llp|inc|m\/s)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export async function loadTenantTallyMemory(tenantId: string): Promise<{
  mappings: LearnedMappingSuggestion[]
  categoryByLayoutSig: Map<string, DocumentSubType>
  historicalFingerprints: Set<string>
}> {
  await ensureTallyTablesExist()
  const [mapRows, corrRows, fpRows] = await Promise.all([
    db
      .select()
      .from(tallyLedgerMappings)
      .where(eq(tallyLedgerMappings.tenantId, tenantId))
      .orderBy(desc(tallyLedgerMappings.confirmCount), desc(tallyLedgerMappings.lastUsedAt))
      .limit(400),
    db
      .select()
      .from(tallyCorrectionLogs)
      .where(eq(tallyCorrectionLogs.tenantId, tenantId))
      .orderBy(desc(tallyCorrectionLogs.createdAt))
      .limit(120),
    db
      .select({ fingerprintHash: tallyVoucherFingerprints.fingerprintHash })
      .from(tallyVoucherFingerprints)
      .where(eq(tallyVoucherFingerprints.tenantId, tenantId))
      .orderBy(desc(tallyVoucherFingerprints.createdAt))
      .limit(500),
  ])

  const categoryByLayoutSig = new Map<string, DocumentSubType>()
  for (const c of corrRows) {
    if (c.correctedCategory && !categoryByLayoutSig.has(c.layoutSignature)) {
      categoryByLayoutSig.set(c.layoutSignature, c.correctedCategory as DocumentSubType)
    }
  }

  return {
    mappings: mapRows.map((m) => ({
      id: m.id,
      mappingKind: m.mappingKind,
      sourceKey: m.sourceKey,
      sourceDisplay: m.sourceDisplay,
      targetLedgerName: m.targetLedgerName,
      tallyGroupName: m.tallyGroupName,
      voucherTypeHint: m.voucherTypeHint,
      gstin: m.gstin,
      hsnSac: m.hsnSac,
      confirmCount: m.confirmCount,
    })),
    categoryByLayoutSig,
    historicalFingerprints: new Set(fpRows.map((r) => r.fingerprintHash)),
  }
}

export function applyLearnedMappingsToDocument(
  doc: AnalyzedDocument,
  mappings: LearnedMappingSuggestion[],
): AnalyzedDocument {
  if (mappings.length === 0) return doc

  const partyByKey = new Map<string, LearnedMappingSuggestion>()
  const partyByGstin = new Map<string, LearnedMappingSuggestion>()
  const voucherRuleByKey = new Map<string, LearnedMappingSuggestion>()
  const taxMap = new Map<string, string>()

  for (const m of mappings) {
    if (m.mappingKind === 'PARTY') {
      partyByKey.set(m.sourceKey, m)
      if (m.gstin) partyByGstin.set(m.gstin.toUpperCase(), m)
    } else if (m.mappingKind === 'VOUCHER_RULE' || m.mappingKind === 'BANK' || m.mappingKind === 'EXPENSE') {
      voucherRuleByKey.set(m.sourceKey, m)
    } else if (m.mappingKind === 'TAX' || m.mappingKind === 'SALES' || m.mappingKind === 'PURCHASE') {
      taxMap.set(m.sourceKey, m.targetLedgerName)
    }
  }

  const updatedVouchers = doc.vouchers.map((v) => {
    const next = { ...v }
    const pKey = normalizeMappingKey(next.partyName.value)
    const learnedParty =
      (next.partyGstin.value && partyByGstin.get(next.partyGstin.value.toUpperCase())) ||
      (pKey && partyByKey.get(pKey)) ||
      undefined

    if (learnedParty) {
      next.partyLedgerName = {
        ...next.partyLedgerName,
        value: learnedParty.targetLedgerName,
        confidence: Math.min(99, Math.max(next.partyLedgerName.confidence, 95)),
        status: 'verified',
        reason: `Matched confirmed workspace ledger (${learnedParty.confirmCount}x confirmed)`,
      }
    }

    const salesKey = normalizeMappingKey(`${next.voucherType}_${next.salesOrPurchaseLedger}`)
    if (taxMap.has(salesKey)) next.salesOrPurchaseLedger = taxMap.get(salesKey) || next.salesOrPurchaseLedger
    const cgstKey = normalizeMappingKey(`${next.voucherType}_cgst`)
    if (taxMap.has(cgstKey)) next.cgstLedger = taxMap.get(cgstKey) || next.cgstLedger
    const sgstKey = normalizeMappingKey(`${next.voucherType}_sgst`)
    if (taxMap.has(sgstKey)) next.sgstLedger = taxMap.get(sgstKey) || next.sgstLedger
    const igstKey = normalizeMappingKey(`${next.voucherType}_igst`)
    if (taxMap.has(igstKey)) next.igstLedger = taxMap.get(igstKey) || next.igstLedger

    next.ledgerEntries = rebuildVoucherLedgerEntries(next)
    return next
  })

  let updatedBank = doc.bankStatement
  if (updatedBank) {
    const bTxs = updatedBank.transactions.map((tx) => {
      const descKey = normalizeMappingKey(tx.description.value)
      for (const [k, rule] of voucherRuleByKey.entries()) {
        if (k.length >= 3 && descKey.includes(k)) {
          return {
            ...tx,
            counterLedger: rule.targetLedgerName,
            suggestedVoucherType:
              (rule.voucherTypeHint as typeof tx.suggestedVoucherType) || tx.suggestedVoucherType,
            confidence: 95,
            needsConfirmation: false,
            reason: `Applied workspace bank rule (${rule.confirmCount}x confirmed)`,
          }
        }
      }
      return tx
    })
    updatedBank = { ...updatedBank, transactions: bTxs }
  }

  return {
    ...doc,
    vouchers: updatedVouchers,
    bankStatement: updatedBank,
  }
}

async function upsertMapping(params: {
  tenantId: string
  mappingKind: string
  sourceDisplay: string
  targetLedgerName: string
  tallyGroupName?: string
  voucherTypeHint?: string
  gstin?: string
  hsnSac?: string
}) {
  const sourceKey = normalizeMappingKey(params.sourceDisplay)
  if (!sourceKey || !params.targetLedgerName.trim()) return

  const [existing] = await db
    .select()
    .from(tallyLedgerMappings)
    .where(
      and(
        eq(tallyLedgerMappings.tenantId, params.tenantId),
        eq(tallyLedgerMappings.mappingKind, params.mappingKind),
        eq(tallyLedgerMappings.sourceKey, sourceKey),
      ),
    )
    .limit(1)

  if (existing) {
    await db
      .update(tallyLedgerMappings)
      .set({
        sourceDisplay: params.sourceDisplay.slice(0, 140),
        targetLedgerName: params.targetLedgerName.trim().slice(0, 140),
        tallyGroupName: params.tallyGroupName || existing.tallyGroupName,
        voucherTypeHint: params.voucherTypeHint || existing.voucherTypeHint,
        gstin: params.gstin || existing.gstin,
        hsnSac: params.hsnSac || existing.hsnSac,
        confirmCount: existing.confirmCount + 1,
        lastUsedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(tallyLedgerMappings.id, existing.id))
  } else {
    await db.insert(tallyLedgerMappings).values({
      tenantId: params.tenantId,
      mappingKind: params.mappingKind,
      sourceKey,
      sourceDisplay: params.sourceDisplay.slice(0, 140),
      targetLedgerName: params.targetLedgerName.trim().slice(0, 140),
      tallyGroupName: params.tallyGroupName || null,
      voucherTypeHint: params.voucherTypeHint || null,
      gstin: params.gstin || null,
      hsnSac: params.hsnSac || null,
      confirmCount: 1,
    })
  }
}

/**
 * Records user-confirmed mappings and voucher fingerprints strictly within `tenantId`.
 */
export async function persistConfirmedTallyLearnings(
  tenantId: string,
  userId: string,
  documents: AnalyzedDocument[],
  saveMappings: boolean,
): Promise<void> {
  await ensureTallyTablesExist()

  const fpRows: Array<{
    tenantId: string
    fingerprintHash: string
    voucherType: string
    partyName: string
    voucherNumber: string
    voucherDate: string
    grandTotal: string
  }> = []

  for (const doc of documents) {
    if (!doc.canExportToTally) continue

    if (saveMappings) {
      for (const v of doc.vouchers) {
        if (v.partyName.value && v.partyLedgerName.value) {
          await upsertMapping({
            tenantId,
            mappingKind: 'PARTY',
            sourceDisplay: v.partyName.value,
            targetLedgerName: v.partyLedgerName.value,
            tallyGroupName: v.partyGroupHint,
            gstin: v.partyGstin.value || undefined,
          })
        }
        if ((v.cgstAmount.value || 0) > 0 && v.cgstLedger) {
          await upsertMapping({
            tenantId,
            mappingKind: 'TAX',
            sourceDisplay: `${v.voucherType}_cgst`,
            targetLedgerName: v.cgstLedger,
          })
        }
        if ((v.sgstAmount.value || 0) > 0 && v.sgstLedger) {
          await upsertMapping({
            tenantId,
            mappingKind: 'TAX',
            sourceDisplay: `${v.voucherType}_sgst`,
            targetLedgerName: v.sgstLedger,
          })
        }
        if ((v.igstAmount.value || 0) > 0 && v.igstLedger) {
          await upsertMapping({
            tenantId,
            mappingKind: 'TAX',
            sourceDisplay: `${v.voucherType}_igst`,
            targetLedgerName: v.igstLedger,
          })
        }
      }

      if (doc.bankStatement) {
        for (const tx of doc.bankStatement.transactions) {
          if (!tx.needsConfirmation && tx.counterLedger && !tx.counterLedger.includes('Suspense')) {
            await upsertMapping({
              tenantId,
              mappingKind: 'VOUCHER_RULE',
              sourceDisplay: tx.description.value.slice(0, 80),
              targetLedgerName: tx.counterLedger,
              voucherTypeHint: tx.suggestedVoucherType,
            })
          }
        }
      }

      await db.insert(tallyCorrectionLogs).values({
        tenantId,
        userId,
        documentCategory: doc.subType,
        correctedCategory: doc.subType,
        layoutSignature: doc.layoutSignature,
        fieldCorrectionsJson: JSON.stringify({
          voucherCount: doc.vouchers.length,
          templateId: doc.selectedTemplateId,
        }),
      })
    }

    for (const v of doc.vouchers) {
      if (v.voucherNumber.value && v.grandTotal.value) {
        fpRows.push({
          tenantId,
          fingerprintHash: buildVoucherFingerprintHash(v),
          voucherType: v.voucherType,
          partyName: (v.partyLedgerName.value || v.partyName.value || '').slice(0, 120),
          voucherNumber: v.voucherNumber.value.slice(0, 60),
          voucherDate: v.voucherDate.value || '',
          grandTotal: String(v.grandTotal.value),
        })
      }
    }
  }

  if (fpRows.length > 0) {
    const hashes = fpRows.map((r) => r.fingerprintHash)
    const existing = await db
      .select({ fingerprintHash: tallyVoucherFingerprints.fingerprintHash })
      .from(tallyVoucherFingerprints)
      .where(
        and(
          eq(tallyVoucherFingerprints.tenantId, tenantId),
          inArray(tallyVoucherFingerprints.fingerprintHash, hashes),
        ),
      )
    const existSet = new Set(existing.map((e) => e.fingerprintHash))
    const toInsert = fpRows.filter((r) => !existSet.has(r.fingerprintHash))
    if (toInsert.length > 0) {
      await db.insert(tallyVoucherFingerprints).values(toInsert).onConflictDoNothing()
    }
  }
}
