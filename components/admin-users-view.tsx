'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  adminChangeUserPlan,
  adminExtendSubscription,
  adminInspectUser,
  adminRestoreCompany,
  adminSetUserStatus,
  adminStartImpersonation,
  adminUpdateUserPassword,
} from '@/app/actions/admin-v2'
import { DataPagination, PasswordInput } from '@/components/ui-feedback'

export type AdminUserRow = {
  id: string
  name: string
  email: string
  phone: string | null
  isActive: boolean
  deletedAt: string | null
  deletedReason: string | null
  lastLoginAt: string | null
  createdAt: string
  subStatus: string | null
  expiryDate: string | null
  planCode: string | null
  planName: string | null
  companyCount: number
  visitCount: number
  conversionCount: number
}

type InspectionData = Awaited<ReturnType<typeof adminInspectUser>>

const icon = (name: string) => (
  <span aria-hidden="true" className="material-symbols-outlined">
    {name}
  </span>
)

export default function AdminUsersView({
  users,
  plans,
  canManageUsers,
  canExtendSub,
}: {
  users: AdminUserRow[]
  plans: { code: string; name: string }[]
  canManageUsers: boolean
  canExtendSub: boolean
}) {
  const router = useRouter()
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'TRIAL' | 'EXPIRED' | 'SUSPENDED' | 'DELETED'>('ALL')
  const [planFilter, setPlanFilter] = useState('ALL')
  const [signupFrom, setSignupFrom] = useState('')
  const [signupTo, setSignupTo] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [tempPwd, setTempPwd] = useState('')
  const [inspection, setInspection] = useState<InspectionData | null>(null)
  const [customPwdInput, setCustomPwdInput] = useState('')
  const [extendDaysInput, setExtendDaysInput] = useState('30')
  const [freePlanCode, setFreePlanCode] = useState('PLUS')
  const [targetPlanCode, setTargetPlanCode] = useState('PLUS')
  const [customExpiryDay, setCustomExpiryDay] = useState('')

  const nowIso = new Date().toISOString()

  const filtered = useMemo(() => {
    return users.filter((u) => {
      const q = search.trim().toLowerCase()
      if (q && !`${u.name} ${u.email} ${u.phone ?? ''}`.toLowerCase().includes(q)) return false

      if (statusFilter === 'DELETED' && !u.deletedAt) return false
      if (statusFilter !== 'DELETED' && statusFilter !== 'ALL' && u.deletedAt) return false
      if (statusFilter === 'ACTIVE' && (!u.isActive || u.subStatus !== 'ACTIVE')) return false
      if (statusFilter === 'TRIAL' && u.subStatus !== 'TRIAL') return false
      if (statusFilter === 'EXPIRED' && !(u.subStatus === 'EXPIRED' || (u.expiryDate && u.expiryDate <= nowIso))) return false
      if (statusFilter === 'SUSPENDED' && u.isActive) return false

      if (planFilter !== 'ALL' && (u.planCode || 'TRIAL') !== planFilter) return false
      if (signupFrom && u.createdAt.slice(0, 10) < signupFrom) return false
      if (signupTo && u.createdAt.slice(0, 10) > signupTo) return false
      return true
    })
  }, [users, search, statusFilter, planFilter, signupFrom, signupTo, nowIso])
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  const safePage = Math.min(page, pageCount)
  const pagedUsers = filtered.slice((safePage - 1) * pageSize, safePage * pageSize)

  async function runAction(id: string, fn: () => Promise<void>) {
    setBusyId(id)
    setError('')
    setNotice('')
    try {
      await fn()
      router.refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed.')
    } finally {
      setBusyId('')
    }
  }

  return (
    <div className="convert-stack">
      {error && <div className="action-error" role="alert">{icon('error')}<span>{error}</span></div>}
      {notice && <div className="auth-success" role="status">{icon('check')}<span>{notice}</span></div>}
      {tempPwd && (
        <div className="temporary-password">
          <div>
            <strong>Password updated / generated</strong>
            <span>Share securely with the user:</span>
          </div>
          <code>{tempPwd}</code>
          <button type="button" onClick={() => void navigator.clipboard.writeText(tempPwd)}>{icon('content_copy')} Copy</button>
          <button type="button" onClick={() => setTempPwd('')}>{icon('close')}</button>
        </div>
      )}

      <section className="section-card">
        <div className="admin-filters-grid">
          <div className="search-box" style={{ width: '100%' }}>
            {icon('search')}
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, or phone"
              aria-label="Search users"
            />
            {search.length > 0 && (
              <button
                type="button"
                className="search-clear-btn"
                aria-label="Clear search"
                onClick={() => setSearch('')}
              >
                {icon('close')}
              </button>
            )}
          </div>
          <select value={planFilter} onChange={(e) => setPlanFilter(e.target.value)} aria-label="Filter by plan">
            <option value="ALL">All Plans</option>
            {plans.map((p) => (
              <option key={p.code} value={p.code}>{p.name}</option>
            ))}
          </select>
          <input type="date" aria-label="Signup from" value={signupFrom} onChange={(e) => setSignupFrom(e.target.value)} />
          <input type="date" aria-label="Signup to" value={signupTo} onChange={(e) => setSignupTo(e.target.value)} />
        </div>
        <div className="filter-pills" style={{ marginTop: '12px', flexWrap: 'wrap' }}>
          {(['ALL', 'ACTIVE', 'TRIAL', 'EXPIRED', 'SUSPENDED', 'DELETED'] as const).map((f) => (
            <button
              type="button"
              key={f}
              className={statusFilter === f ? 'filter-active' : ''}
              onClick={() => setStatusFilter(f)}
            >
              {f === 'DELETED' ? 'Deleted Accounts' : f === 'ALL' ? 'All Users' : f.charAt(0) + f.slice(1).toLowerCase()}
            </button>
          ))}
        </div>
      </section>

      <section className="admin-table-card" style={{ marginTop: 0 }}>
        <div className="admin-section-heading">
          <div>
            <h2>Users Directory</h2>
            <p>{filtered.length} matching account(s)</p>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>USER</th>
                <th>STATUS</th>
                <th>PLAN</th>
                <th>EXPIRY</th>
                <th>COMPANIES / VISITS</th>
                <th>SIGNUP</th>
                <th>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {pagedUsers.map((u) => (
                <tr key={u.id}>
                  <td>
                    <div className="admin-person">
                      <span>{u.name.split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase()}</span>
                      <div>
                        <strong>{u.name}</strong>
                        <small>{u.email}</small>
                      </div>
                    </div>
                  </td>
                  <td>
                    <span className={`status-chip ${u.deletedAt ? 'status-disabled' : u.isActive ? 'status-complete' : 'status-disabled'}`}>
                      {u.deletedAt ? 'Deleted' : u.isActive ? 'Active' : 'Suspended'}
                    </span>
                  </td>
                  <td>
                    <span className="trial-status">{u.planName || 'Trial'} ({u.subStatus || 'NONE'})</span>
                  </td>
                  <td className="numeric">{u.expiryDate ? u.expiryDate.slice(0, 10) : '—'}</td>
                  <td className="numeric">{u.companyCount} / {u.visitCount}</td>
                  <td className="numeric">{u.createdAt.slice(0, 10)}</td>
                  <td>
                    <div className="admin-actions">
                      <button
                        type="button"
                        title="Inspect user, companies & login history"
                        onClick={() =>
                          void runAction(u.id, async () => {
                            const data = await adminInspectUser(u.id)
                            setInspection(data)
                            setTargetPlanCode(data.subscription?.planCode || 'PLUS')
                            setCustomExpiryDay(data.subscription?.expiryDate.slice(0, 10) || '')
                          })
                        }
                      >
                        {icon('visibility')}
                      </button>
                      {canExtendSub && !u.deletedAt && (
                        <button
                          type="button"
                          title="Quick extend trial +30 days"
                          disabled={busyId === u.id}
                          onClick={() =>
                            void runAction(u.id, async () => {
                              await adminExtendSubscription(u.id, 30, 'Quick +30d extension')
                              setNotice(`Extended ${u.email} by 30 days.`)
                            })
                          }
                        >
                          {icon('event_available')}
                        </button>
                      )}
                      {canManageUsers && !u.deletedAt && (
                        <>
                          <button
                            type="button"
                            title={u.isActive ? 'Suspend user' : 'Activate user'}
                            disabled={busyId === u.id}
                            onClick={() =>
                              void runAction(u.id, async () => {
                                await adminSetUserStatus(u.id, !u.isActive)
                                setNotice(`${u.email} ${u.isActive ? 'suspended' : 'activated'}.`)
                              })
                            }
                          >
                            {icon(u.isActive ? 'person_off' : 'person_check')}
                          </button>
                          <button
                            type="button"
                            title="Reset temporary password"
                            disabled={busyId === u.id}
                            onClick={() =>
                              void runAction(u.id, async () => {
                                const res = await adminUpdateUserPassword(u.id)
                                if (res.temporaryPassword) setTempPwd(res.temporaryPassword)
                              })
                            }
                          >
                            {icon('key')}
                          </button>
                          <button
                            type="button"
                            title="Impersonate for support"
                            disabled={busyId === u.id || !u.isActive}
                            onClick={() =>
                              void runAction(u.id, async () => {
                                await adminStartImpersonation(u.id)
                                window.location.assign('/')
                              })
                            }
                          >
                            {icon('manage_accounts')}
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="empty-row">No matching users found.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <DataPagination
          totalItems={filtered.length}
          page={safePage}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          label="users"
        />
      </section>

      {inspection && (
        <div className="modal-backdrop" onClick={() => setInspection(null)}>
          <section className="modal inspection-modal" style={{ width: 'min(100%, 720px)' }} onClick={(e) => e.stopPropagation()}>
            <button type="button" className="modal-close" aria-label="Close" onClick={() => setInspection(null)}>
              {icon('close')}
            </button>
            <span className="modal-symbol">{icon('manage_accounts')}</span>
            <h2>{inspection.user.name}</h2>
            <p>
              {inspection.user.email} · {inspection.user.phone || 'No phone'} ·{' '}
              {inspection.user.deletedAt ? `Deleted (${inspection.user.deletedAt.slice(0, 10)})` : inspection.user.isActive ? 'Active' : 'Suspended'}
            </p>
            {inspection.user.deletedReason && (
              <p className="action-error" style={{ marginTop: '8px' }}>Deletion reason: {inspection.user.deletedReason}</p>
            )}

            <div className="billing-summary-grid" style={{ marginTop: '14px' }}>
              <div><small>PLAN</small><strong>{inspection.subscription?.planName || 'Trial'} ({inspection.subscription?.status || 'NONE'})</strong></div>
              <div><small>EXPIRY</small><strong>{inspection.subscription?.expiryDate.slice(0, 10) || '—'}</strong></div>
              <div><small>USAGE (MONTH)</small><strong>{inspection.usage.visitsThisMonth} visits · {inspection.usage.conversionsThisMonth} Excel</strong></div>
              <div><small>COMPANIES</small><strong>{inspection.companies.length} total</strong></div>
            </div>

            {!inspection.user.deletedAt && (canExtendSub || canManageUsers) && (
              <div className="admin-detail-actions">
                {canExtendSub && (
                  <div className="admin-action-box">
                    <strong>Extend Trial / Grant Free Period</strong>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '6px' }}>
                      <input
                        type="number"
                        min={1}
                        max={1825}
                        value={extendDaysInput}
                        onChange={(e) => setExtendDaysInput(e.target.value)}
                        style={{ width: '80px' }}
                      />
                      <select value={freePlanCode} onChange={(e) => setFreePlanCode(e.target.value)}>
                        <option value="">Keep current plan</option>
                        {plans.map((p) => (
                          <option key={p.code} value={p.code}>Grant {p.name}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="primary-button"
                        onClick={() =>
                          void runAction(inspection.user.id, async () => {
                            await adminExtendSubscription(
                              inspection.user.id,
                              Number(extendDaysInput) || 30,
                              'Admin drawer extension',
                              freePlanCode || undefined,
                            )
                            setInspection(await adminInspectUser(inspection.user.id))
                            setNotice('Subscription updated.')
                          })
                        }
                      >
                        Apply Days
                      </button>
                    </div>
                  </div>
                )}

                {canManageUsers && (
                  <>
                    <div className="admin-action-box">
                      <strong>Change Plan &amp; Expiry Override</strong>
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '6px' }}>
                        <select value={targetPlanCode} onChange={(e) => setTargetPlanCode(e.target.value)}>
                          {plans.map((p) => (
                            <option key={p.code} value={p.code}>{p.name}</option>
                          ))}
                        </select>
                        <input type="date" value={customExpiryDay} onChange={(e) => setCustomExpiryDay(e.target.value)} />
                        <button
                          type="button"
                          className="primary-button"
                          onClick={() =>
                            void runAction(inspection.user.id, async () => {
                              await adminChangeUserPlan(inspection.user.id, targetPlanCode, customExpiryDay || undefined)
                              setInspection(await adminInspectUser(inspection.user.id))
                              setNotice('Plan & expiry updated.')
                            })
                          }
                        >
                          Save Plan
                        </button>
                      </div>
                    </div>

                    <div className="admin-action-box">
                      <strong>Set New Password Directly</strong>
                      <div style={{ display: 'flex', gap: '6px', marginTop: '6px' }}>
                        <PasswordInput
                          value={customPwdInput}
                          onChange={(e) => setCustomPwdInput(e.target.value)}
                          placeholder="10+ chars with symbol"
                        />
                        <button
                          type="button"
                          className="map-button"
                          onClick={() =>
                            void runAction(inspection.user.id, async () => {
                              await adminUpdateUserPassword(inspection.user.id, customPwdInput)
                              setCustomPwdInput('')
                              setNotice('User password updated.')
                            })
                          }
                        >
                          Update Password
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            <div className="inspection-list">
              <strong>Companies ({inspection.companies.length}) — User-wise View</strong>
              {inspection.companies.map((c) => (
                <div key={c.id}>
                  <div>
                    <span>
                      {c.name}{' '}
                      {c.deletedAt ? (
                        <span className="status-chip status-disabled" style={{ marginLeft: '6px' }}>
                          Deleted / Inactive ({c.deletedAt.slice(0, 10)})
                        </span>
                      ) : c.isArchived ? (
                        <span className="status-chip status-live" style={{ marginLeft: '6px' }}>Archived</span>
                      ) : null}
                    </span>
                    <small style={{ display: 'block', marginTop: '2px' }}>{c.city || 'No city'} · {c.priority} · {c.contactPerson || 'No contact'}</small>
                  </div>
                  {c.deletedAt && canManageUsers && inspection.canViewDeletedCompanies && (
                    <button
                      type="button"
                      className="map-button"
                      style={{ flex: 'none', minHeight: '26px', padding: '0 8px' }}
                      onClick={() =>
                        void runAction(inspection.user.id, async () => {
                          await adminRestoreCompany(c.id)
                          setInspection(await adminInspectUser(inspection.user.id))
                          setNotice(`Restored "${c.name}" to active directory.`)
                        })
                      }
                    >
                      Restore
                    </button>
                  )}
                </div>
              ))}
              {inspection.companies.length === 0 && <small>No companies created yet.</small>}

              <strong>Recent Logins ({inspection.loginHistory.length})</strong>
              {inspection.loginHistory.slice(0, 5).map((l) => (
                <div key={l.id}>
                  <span>{l.createdAt.slice(0, 19).replace('T', ' ')}</span>
                  <small>{l.ipAddress || 'web'}</small>
                </div>
              ))}
              {inspection.loginHistory.length === 0 && <small>No logins recorded yet.</small>}
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
