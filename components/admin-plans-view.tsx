'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  adminCreateFeature,
  adminCreatePlan,
  adminSaveSettings,
  adminUpdatePlan,
  adminUpdatePlanFeature,
} from '@/app/actions/admin-v2'

type PlanRow = {
  id: string
  code: string
  name: string
  description: string | null
  monthlyPriceInr: number
  monthlyDiscountInr: number
  yearlyPriceInr: number
  yearlyDiscountPct: number
  trialDays: number
  isActive: boolean
}

type FeatureRow = {
  id: string
  key: string
  name: string
  valueType: string
  category: string
}

type CellRow = {
  planId: string
  featureId: string
  enabled: boolean
  limitValue: number | null
  tierValue: string | null
  displayValue: string
}

const icon = (name: string) => (
  <span aria-hidden="true" className="material-symbols-outlined">
    {name}
  </span>
)

export default function AdminPlansView({
  plans,
  features,
  cells,
  defaultTrialDays,
}: {
  plans: PlanRow[]
  features: FeatureRow[]
  cells: CellRow[]
  defaultTrialDays: number
}) {
  const router = useRouter()
  const [trialDays, setTrialDays] = useState(String(defaultTrialDays))
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  // New plan form
  const [newPlanCode, setNewPlanCode] = useState('')
  const [newPlanName, setNewPlanName] = useState('')
  const [newPlanMonthly, setNewPlanMonthly] = useState('999')
  const [newPlanYearly, setNewPlanYearly] = useState('9990')

  // New feature form
  const [newFeatKey, setNewFeatKey] = useState('')
  const [newFeatName, setNewFeatName] = useState('')
  const [newFeatType, setNewFeatType] = useState<'BOOLEAN' | 'LIMIT' | 'TIER'>('BOOLEAN')

  const cellMap = new Map(cells.map((c) => [`${c.planId}:${c.featureId}`, c]))

  async function run(fn: () => Promise<void>) {
    setBusy(true)
    setError('')
    setMsg('')
    try {
      await fn()
      router.refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="convert-stack">
      {error && <div className="action-error" role="alert">{icon('error')}<span>{error}</span></div>}
      {msg && <div className="auth-success" role="status">{icon('check')}<span>{msg}</span></div>}

      <section className="section-card">
        <div className="section-card-head">
          <div>
            <h2>Global Trial Settings</h2>
            <p>Default free trial days assigned to newly registered accounts.</p>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <input
              type="number"
              min={1}
              max={365}
              value={trialDays}
              onChange={(e) => setTrialDays(e.target.value)}
              style={{ width: '90px', minHeight: '36px', border: '1px solid #EDE6D8', borderRadius: '8px', padding: '0 8px' }}
            />
            <button
              type="button"
              className="primary-button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await adminSaveSettings({ default_trial_days: trialDays })
                  setMsg(`Global default trial length updated to ${trialDays} days.`)
                })
              }
            >
              Save Trial Days
            </button>
          </div>
        </div>
      </section>

      <section className="section-card">
        <div className="section-card-head">
          <div>
            <h2>Plans &amp; Pricing</h2>
            <p>Edit plan names, monthly/yearly prices, discounts, and trial length live.</p>
          </div>
        </div>
        <div className="plans-grid">
          {plans.map((plan) => (
            <PlanEditorCard
              key={plan.id}
              plan={plan}
              busy={busy}
              onSave={(updated) =>
                void run(async () => {
                  await adminUpdatePlan(updated)
                  setMsg(`Saved ${updated.name} plan.`)
                })
              }
            />
          ))}
        </div>

        <form
          className="inline-create-form"
          onSubmit={(e) => {
            e.preventDefault()
            void run(async () => {
              await adminCreatePlan({
                code: newPlanCode,
                name: newPlanName,
                description: 'Custom admin-created plan',
                monthlyPriceInr: Number(newPlanMonthly),
                yearlyPriceInr: Number(newPlanYearly),
                yearlyDiscountPct: 17,
                trialDays: 0,
              })
              setNewPlanCode('')
              setNewPlanName('')
              setMsg('Created new plan.')
            })
          }}
        >
          <strong>Add New Plan:</strong>
          <input required placeholder="Code (e.g. ENTERPRISE)" value={newPlanCode} onChange={(e) => setNewPlanCode(e.target.value)} />
          <input required placeholder="Display Name" value={newPlanName} onChange={(e) => setNewPlanName(e.target.value)} />
          <input required type="number" placeholder="Monthly Rs" value={newPlanMonthly} onChange={(e) => setNewPlanMonthly(e.target.value)} />
          <input required type="number" placeholder="Yearly Rs" value={newPlanYearly} onChange={(e) => setNewPlanYearly(e.target.value)} />
          <button type="submit" className="primary-button" disabled={busy}>{icon('add')} Add Plan</button>
        </form>
      </section>

      <section className="admin-table-card" style={{ marginTop: 0 }}>
        <div className="admin-section-heading">
          <div>
            <h2>Feature Registry &amp; Plan Matrix (Server-Enforced)</h2>
            <p>Toggle features, set numeric limits (leave blank for Unlimited), and update display labels.</p>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>FEATURE</th>
                <th>TYPE</th>
                {plans.map((p) => (
                  <th key={p.id}>{p.name.toUpperCase()}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {features.map((feat) => (
                <tr key={feat.id}>
                  <td>
                    <strong>{feat.name}</strong>
                    <br />
                    <small>{feat.key}</small>
                  </td>
                  <td>{feat.valueType}</td>
                  {plans.map((p) => {
                    const cell = cellMap.get(`${p.id}:${feat.id}`)
                    return (
                      <td key={`${p.id}:${feat.id}`}>
                        <MatrixCellEditor
                          planId={p.id}
                          feature={feat}
                          cell={cell}
                          busy={busy}
                          onSave={(payload) =>
                            void run(async () => {
                              await adminUpdatePlanFeature(payload)
                              setMsg(`Updated "${feat.name}" on ${p.name}.`)
                            })
                          }
                        />
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <form
          className="inline-create-form"
          style={{ padding: '14px 17px' }}
          onSubmit={(e) => {
            e.preventDefault()
            void run(async () => {
              await adminCreateFeature({ key: newFeatKey, name: newFeatName, valueType: newFeatType })
              setNewFeatKey('')
              setNewFeatName('')
              setMsg('New feature added to registry.')
            })
          }}
        >
          <strong>Add Feature to Registry:</strong>
          <input required placeholder="Key (e.g. api_access)" value={newFeatKey} onChange={(e) => setNewFeatKey(e.target.value)} />
          <input required placeholder="Display Name" value={newFeatName} onChange={(e) => setNewFeatName(e.target.value)} />
          <select value={newFeatType} onChange={(e) => setNewFeatType(e.target.value as 'BOOLEAN' | 'LIMIT' | 'TIER')}>
            <option value="BOOLEAN">On / Off</option>
            <option value="LIMIT">Numeric Limit</option>
            <option value="TIER">Tier</option>
          </select>
          <button type="submit" className="primary-button" disabled={busy}>{icon('add')} Add Feature</button>
        </form>
      </section>
    </div>
  )
}

function PlanEditorCard({
  plan,
  busy,
  onSave,
}: {
  plan: PlanRow
  busy: boolean
  onSave: (p: {
    id: string
    name: string
    description: string
    monthlyPriceInr: number
    monthlyDiscountInr: number
    yearlyPriceInr: number
    yearlyDiscountPct: number
    trialDays: number
    isActive: boolean
  }) => void
}) {
  const [name, setName] = useState(plan.name)
  const [description, setDescription] = useState(plan.description || '')
  const [monthly, setMonthly] = useState(String(plan.monthlyPriceInr))
  const [monthlyDiscount, setMonthlyDiscount] = useState(String(plan.monthlyDiscountInr ?? 0))
  const [yearly, setYearly] = useState(String(plan.yearlyPriceInr))
  const [discountPct, setDiscountPct] = useState(String(plan.yearlyDiscountPct))
  const [trialDays, setTrialDays] = useState(String(plan.trialDays))
  const [isActive, setIsActive] = useState(plan.isActive)

  const baseMonthlyNum = Math.max(0, Number(monthly) || 0)
  const discNum = baseMonthlyNum > 0 ? Math.min(baseMonthlyNum - 1, Math.max(0, Number(monthlyDiscount) || 0)) : 0
  const effectiveMonthly = Math.max(0, baseMonthlyNum - discNum)
  const effectivePct = baseMonthlyNum > 0 && discNum > 0 ? Math.round((discNum / baseMonthlyNum) * 100) : 0

  return (
    <div className="plan-card">
      <div className="plan-card-head">
        <span className="eyebrow">{plan.code}</span>
        <label style={{ fontSize: '11px', display: 'flex', gap: '4px', alignItems: 'center' }}>
          <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} /> Active
        </label>
      </div>
      <div className="profile-grid" style={{ gridTemplateColumns: '1fr' }}>
        <label>Name <input value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>Description <input value={description} onChange={(e) => setDescription(e.target.value)} /></label>
        <label>Monthly Price (Rs) <input type="number" min={0} value={monthly} onChange={(e) => setMonthly(e.target.value)} /></label>
        <label>
          Monthly Discount (Rs)
          <input type="number" min={0} max={Math.max(0, baseMonthlyNum - 1)} value={monthlyDiscount} onChange={(e) => setMonthlyDiscount(e.target.value)} />
          {baseMonthlyNum > 0 && (
            <small style={{ color: discNum > 0 ? '#0B4F4A' : '#7E8B86', fontSize: '10px', marginTop: '3px', fontWeight: 600 }}>
              {discNum > 0
                ? `Shown to users: Rs ${effectiveMonthly} / Rs ${baseMonthlyNum} (${effectivePct}% OFF · Save Rs ${discNum})`
                : 'No monthly discount applied'}
            </small>
          )}
        </label>
        <label>Yearly Price (Rs) <input type="number" min={0} value={yearly} onChange={(e) => setYearly(e.target.value)} /></label>
        <label>Yearly Discount (%) <input type="number" min={0} max={90} value={discountPct} onChange={(e) => setDiscountPct(e.target.value)} /></label>
        <label>Trial Days <input type="number" min={0} value={trialDays} onChange={(e) => setTrialDays(e.target.value)} /></label>
      </div>
      <button
        type="button"
        className="primary-button full-button"
        disabled={busy}
        onClick={() =>
          onSave({
            id: plan.id,
            name,
            description,
            monthlyPriceInr: Number(monthly),
            monthlyDiscountInr: Number(monthlyDiscount) || 0,
            yearlyPriceInr: Number(yearly),
            yearlyDiscountPct: Number(discountPct),
            trialDays: Number(trialDays),
            isActive,
          })
        }
      >
        Save {plan.code}
      </button>
    </div>
  )
}

function MatrixCellEditor({
  planId,
  feature,
  cell,
  busy,
  onSave,
}: {
  planId: string
  feature: FeatureRow
  cell?: CellRow
  busy: boolean
  onSave: (payload: {
    planId: string
    featureId: string
    enabled: boolean
    limitValue: number | null
    tierValue: string | null
    displayValue: string
  }) => void
}) {
  const [enabled, setEnabled] = useState(cell?.enabled ?? false)
  const [limitStr, setLimitStr] = useState(cell?.limitValue !== null && cell?.limitValue !== undefined ? String(cell.limitValue) : '')
  const [tierValue, setTierValue] = useState(cell?.tierValue ?? 'NO')
  const [displayValue, setDisplayValue] = useState(cell?.displayValue ?? 'No')

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', minWidth: '140px' }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '10px' }}>
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
        <span>Enabled</span>
      </label>
      {feature.valueType === 'LIMIT' && (
        <input
          type="number"
          placeholder="Unlimited"
          value={limitStr}
          onChange={(e) => setLimitStr(e.target.value)}
          style={{ width: '100px', padding: '3px 5px', border: '1px solid #EDE6D8', borderRadius: '5px', fontSize: '10px' }}
        />
      )}
      {feature.valueType === 'TIER' && (
        <select
          value={tierValue}
          onChange={(e) => setTierValue(e.target.value)}
          style={{ width: '100px', padding: '3px 5px', border: '1px solid #EDE6D8', borderRadius: '5px', fontSize: '10px' }}
        >
          <option value="NO">NO</option>
          <option value="LIMITED">LIMITED</option>
          <option value="BASIC">BASIC</option>
          <option value="FULL">FULL</option>
          <option value="YES">YES</option>
        </select>
      )}
      <div style={{ display: 'flex', gap: '4px' }}>
        <input
          value={displayValue}
          onChange={(e) => setDisplayValue(e.target.value)}
          placeholder="Label"
          style={{ width: '92px', padding: '3px 5px', border: '1px solid #EDE6D8', borderRadius: '5px', fontSize: '10px' }}
        />
        <button
          type="button"
          className="map-button"
          style={{ flex: 'none', minHeight: '24px', padding: '0 6px', fontSize: '10px' }}
          disabled={busy}
          onClick={() =>
            onSave({
              planId,
              featureId: feature.id,
              enabled,
              limitValue: feature.valueType === 'LIMIT' && limitStr.trim() !== '' ? Number(limitStr) : null,
              tierValue: feature.valueType === 'TIER' ? tierValue : null,
              displayValue,
            })
          }
        >
          Save
        </button>
      </div>
    </div>
  )
}
