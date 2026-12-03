'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { adminCreateSubAdmin, adminUpdateSubAdminPermissions } from '@/app/actions/admin-v2'
import { DataPagination, PasswordInput } from '@/components/ui-feedback'
import { ADMIN_PERMISSIONS, AdminPermission } from '@/lib/admin-permissions'

type SubAdminRow = {
  id: string
  name: string
  email: string
  isActive: boolean
  permissionsJson: string | null
  lastLoginAt: string | null
  createdAt: string
}

const icon = (name: string) => (
  <span aria-hidden="true" className="material-symbols-outlined">
    {name}
  </span>
)

export default function AdminSubAdminsView({ subAdmins }: { subAdmins: SubAdminRow[] }) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [selectedPerms, setSelectedPerms] = useState<AdminPermission[]>(['users.view', 'subscriptions.extend'])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const pageCount = Math.max(1, Math.ceil(subAdmins.length / pageSize))
  const safePage = Math.min(page, pageCount)
  const pagedSubAdmins = subAdmins.slice((safePage - 1) * pageSize, safePage * pageSize)

  async function run(fn: () => Promise<void>) {
    setBusy(true)
    setError('')
    setMsg('')
    try {
      await fn()
      router.refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="convert-stack">
      {error && <div className="action-error" role="alert">{icon('error')}<span>{error}</span></div>}
      {msg && <div className="auth-success" role="status">{icon('check')}<span>{msg}</span></div>}

      <form
        className="section-card"
        onSubmit={(e) => {
          e.preventDefault()
          void run(async () => {
            await adminCreateSubAdmin({ name, email, password, permissions: selectedPerms })
            setName('')
            setEmail('')
            setPassword('')
            setMsg('Sub-Admin created with server-enforced permissions.')
          })
        }}
      >
        <div className="section-card-head">
          <div>
            <h2>Create Sub-Admin</h2>
            <p>Assign granular area permissions enforced on every server page &amp; API action.</p>
          </div>
          <button type="submit" className="primary-button" disabled={busy}>{icon('add')} Create Sub-Admin</button>
        </div>
        <div className="profile-grid">
          <label><span>Full Name <span className="req-star">*</span></span><input required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Support Specialist" /></label>
          <label><span>Email <span className="req-star">*</span></span><input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="subadmin@company.com" /></label>
          <label className="full-span"><span>Password (10+ chars with symbol) <span className="req-star">*</span></span><PasswordInput required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Strong password" /></label>
          <div className="full-span">
            <strong style={{ fontSize: '11px', color: '#405A53', display: 'block', marginBottom: '8px' }}>Permissions</strong>
            <div className="perm-checkbox-grid">
              {ADMIN_PERMISSIONS.map((p) => (
                <label key={p.key} className="perm-check-item">
                  <input
                    type="checkbox"
                    checked={selectedPerms.includes(p.key)}
                    onChange={(e) =>
                      setSelectedPerms((cur) =>
                        e.target.checked ? [...cur, p.key] : cur.filter((x) => x !== p.key),
                      )
                    }
                  />
                  <span>{p.label}</span>
                </label>
              ))}
            </div>
          </div>
        </div>
      </form>

      {pagedSubAdmins.map((sa) => (
        <SubAdminCard
          key={sa.id}
          sa={sa}
          busy={busy}
          onSave={(perms, active) =>
            void run(async () => {
              await adminUpdateSubAdminPermissions(sa.id, perms, active)
              setMsg(`Updated permissions for ${sa.email}.`)
            })
          }
        />
      ))}
      {subAdmins.length > 0 && (
        <section className="section-card" style={{ padding: 0 }}>
          <DataPagination
            totalItems={subAdmins.length}
            page={safePage}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            label="sub-admins"
          />
        </section>
      )}
      {subAdmins.length === 0 && <section className="section-card"><p className="empty-row">No Sub-Admins created yet.</p></section>}
    </div>
  )
}

function SubAdminCard({
  sa,
  busy,
  onSave,
}: {
  sa: SubAdminRow
  busy: boolean
  onSave: (perms: AdminPermission[], active: boolean) => void
}) {
  const initialPerms: AdminPermission[] = (() => {
    try {
      return sa.permissionsJson ? JSON.parse(sa.permissionsJson) : []
    } catch {
      return []
    }
  })()

  const [perms, setPerms] = useState<AdminPermission[]>(initialPerms)
  const [isActive, setIsActive] = useState(sa.isActive)

  return (
    <section className="section-card">
      <div className="section-card-head">
        <div>
          <h2>{sa.name}</h2>
          <p>{sa.email} · {isActive ? 'Active' : 'Suspended'}</p>
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <label style={{ fontSize: '12px', display: 'flex', gap: '4px', alignItems: 'center' }}>
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} /> Active
          </label>
          <button type="button" className="primary-button" disabled={busy} onClick={() => onSave(perms, isActive)}>
            Save Permissions
          </button>
        </div>
      </div>
      <div className="perm-checkbox-grid">
        {ADMIN_PERMISSIONS.map((p) => (
          <label key={p.key} className="perm-check-item">
            <input
              type="checkbox"
              checked={perms.includes(p.key)}
              onChange={(e) =>
                setPerms((cur) => (e.target.checked ? [...cur, p.key] : cur.filter((x) => x !== p.key)))
              }
            />
            <span>{p.label}</span>
          </label>
        ))}
      </div>
    </section>
  )
}
