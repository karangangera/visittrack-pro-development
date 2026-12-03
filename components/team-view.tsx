'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { inviteTeamMember, removeTeamMember, updateTeamMemberPermissions } from '@/app/actions/user-pages'
import { DataPagination, showToast } from '@/components/ui-feedback'
import {
  buildInitialNewMemberPermissions,
  countCustomizations,
  PermissionMatrixRow,
  StoredTeamPermissions,
  TEAM_ACTION_DEFS,
  TEAM_PAGE_DEFS,
  TEAM_PERMISSION_MATRIX_ROWS,
  TEAM_ROLE_PRESETS,
  TeamActionKey,
  TeamPageKey,
  TeamRoleKey,
} from '@/lib/team-permissions'

type TeamMemberRow = {
  id: string
  name: string
  email: string
  teamRole: TeamRoleKey
  permissions: StoredTeamPermissions
  lastLoginAt: string | null
  activeCompany: string | null
  todayVisits: number
  monthVisits: number
  monthWorkSeconds: number
}

type AuditRow = {
  id: string
  actorName: string
  actorEmail: string
  action: string
  entityType: string
  detailsJson: string | null
  createdAt: string
}

const ROLE_OPTIONS: { value: TeamRoleKey; label: string }[] = [
  { value: 'FIELD_REP', label: 'Field Rep' },
  { value: 'SENIOR_REP', label: 'Senior Rep' },
  { value: 'SUPERVISOR', label: 'Supervisor' },
  { value: 'ACCOUNTANT', label: 'Accountant' },
  { value: 'CA', label: 'CA' },
  { value: 'CUSTOM', label: 'Custom' },
]

const icon = (name: string) => (
  <span aria-hidden="true" className="material-symbols-outlined">
    {name}
  </span>
)

const fmt = (seconds: number) =>
  `${String(Math.floor(Math.max(0, seconds) / 3600)).padStart(2, '0')}:${String(Math.floor((Math.max(0, seconds) % 3600) / 60)).padStart(2, '0')}:${String(Math.max(0, seconds) % 60).padStart(2, '0')}`

function getRowActionKeys(row: PermissionMatrixRow): TeamActionKey[] {
  const keys: TeamActionKey[] = [...row.viewActions]
  if (row.addAction) keys.push(row.addAction)
  if (row.updateAction) keys.push(row.updateAction)
  if (row.deleteAction) keys.push(row.deleteAction)
  if (row.extraActions) {
    for (const ex of row.extraActions) keys.push(ex.key)
  }
  return keys
}

function PermissionMatrixTable({
  draft,
  onChange,
  onManualEdit,
}: {
  draft: StoredTeamPermissions
  onChange: (next: StoredTeamPermissions) => void
  onManualEdit?: () => void
}) {
  const pageSet = new Set(draft.pages)
  const actionSet = new Set(draft.actions)

  function toggleView(row: PermissionMatrixRow, checked: boolean) {
    const nextPages = new Set(draft.pages)
    const nextActions = new Set(draft.actions)
    if (checked) {
      nextPages.add(row.pageKey)
      for (const k of row.viewActions) nextActions.add(k)
    } else {
      nextPages.delete(row.pageKey)
      for (const k of getRowActionKeys(row)) nextActions.delete(k)
    }
    onChange({ ...draft, pages: Array.from(nextPages), actions: Array.from(nextActions) })
    onManualEdit?.()
  }

  function toggleActionCell(row: PermissionMatrixRow, actionKey: TeamActionKey, checked: boolean) {
    const nextPages = new Set(draft.pages)
    const nextActions = new Set(draft.actions)
    if (checked) {
      nextActions.add(actionKey)
      nextPages.add(row.pageKey)
      for (const vk of row.viewActions) nextActions.add(vk)
    } else {
      nextActions.delete(actionKey)
    }
    onChange({ ...draft, pages: Array.from(nextPages), actions: Array.from(nextActions) })
    onManualEdit?.()
  }

  function toggleAllView(checked: boolean) {
    if (checked) {
      const nextPages = new Set<TeamPageKey>(TEAM_PERMISSION_MATRIX_ROWS.map((r) => r.pageKey))
      const nextActions = new Set(draft.actions)
      for (const r of TEAM_PERMISSION_MATRIX_ROWS) {
        for (const vk of r.viewActions) nextActions.add(vk)
      }
      onChange({ ...draft, pages: Array.from(nextPages), actions: Array.from(nextActions) })
    } else {
      onChange({ ...draft, pages: [], actions: [] })
    }
    onManualEdit?.()
  }

  const allViewChecked = TEAM_PERMISSION_MATRIX_ROWS.every((r) => pageSet.has(r.pageKey))

  return (
    <div className="table-wrap perm-matrix-wrap">
      <table className="perm-matrix-table">
        <thead>
          <tr>
            <th>PAGE NAME</th>
            <th className="perm-col-check">
              <label className="perm-th-check">
                <input
                  type="checkbox"
                  checked={allViewChecked}
                  onChange={(e) => toggleAllView(e.target.checked)}
                />
                <span>VIEW</span>
              </label>
            </th>
            <th className="perm-col-check">ADD</th>
            <th className="perm-col-check">UPDATE</th>
            <th className="perm-col-check">DELETE</th>
            <th>SPECIAL / EXPORT / APPROVE</th>
          </tr>
        </thead>
        <tbody>
          {TEAM_PERMISSION_MATRIX_ROWS.map((row) => {
            const viewChecked = pageSet.has(row.pageKey)
            const def = TEAM_PAGE_DEFS.find((p) => p.key === row.pageKey)
            return (
              <tr key={row.pageKey} className={viewChecked ? 'perm-row-active' : 'perm-row-muted'}>
                <td>
                  <div className="perm-page-cell">
                    {def && <span className="perm-page-ico">{icon(def.icon)}</span>}
                    <strong>{row.label}</strong>
                    {row.defaultChecked && <span className="perm-badge-default">Default</span>}
                  </div>
                </td>
                <td className="perm-col-check">
                  <input
                    type="checkbox"
                    aria-label={`${row.label} View`}
                    checked={viewChecked}
                    onChange={(e) => toggleView(row, e.target.checked)}
                  />
                </td>
                <td className="perm-col-check">
                  {row.addAction ? (
                    <input
                      type="checkbox"
                      aria-label={`${row.label} Add`}
                      checked={actionSet.has(row.addAction)}
                      onChange={(e) => toggleActionCell(row, row.addAction!, e.target.checked)}
                    />
                  ) : (
                    <span className="perm-dash">—</span>
                  )}
                </td>
                <td className="perm-col-check">
                  {row.updateAction ? (
                    <input
                      type="checkbox"
                      aria-label={`${row.label} Update`}
                      checked={actionSet.has(row.updateAction)}
                      onChange={(e) => toggleActionCell(row, row.updateAction!, e.target.checked)}
                    />
                  ) : (
                    <span className="perm-dash">—</span>
                  )}
                </td>
                <td className="perm-col-check">
                  {row.deleteAction ? (
                    <input
                      type="checkbox"
                      aria-label={`${row.label} Delete`}
                      checked={actionSet.has(row.deleteAction)}
                      onChange={(e) => toggleActionCell(row, row.deleteAction!, e.target.checked)}
                    />
                  ) : (
                    <span className="perm-dash">—</span>
                  )}
                </td>
                <td>
                  {row.extraActions && row.extraActions.length > 0 ? (
                    <div className="perm-extra-checks">
                      {row.extraActions.map((ex) => (
                        <label key={ex.key} className="perm-extra-pill">
                          <input
                            type="checkbox"
                            aria-label={`${row.label} ${ex.label}`}
                            checked={actionSet.has(ex.key)}
                            onChange={(e) => toggleActionCell(row, ex.key, e.target.checked)}
                          />
                          <span>{ex.label}</span>
                        </label>
                      ))}
                    </div>
                  ) : (
                    <span className="perm-dash">—</span>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export default function TeamView({
  hasAccess,
  isParent,
  canInvite,
  canManagePermissions,
  canRemove,
  limit,
  teamPermissionVersion,
  ownerName,
  members,
  audits,
}: {
  hasAccess: boolean
  isParent: boolean
  canInvite: boolean
  canManagePermissions: boolean
  canRemove: boolean
  limit: number | null
  teamPermissionVersion: number
  ownerName: string
  members: TeamMemberRow[]
  audits: AuditRow[]
}) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<TeamRoleKey>('CUSTOM')
  const [invitePerms, setInvitePerms] = useState<StoredTeamPermissions>(() => buildInitialNewMemberPermissions('DEFAULT_ONLY'))
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState<'ALL' | TeamRoleKey>('ALL')

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')
  const [tempPwd, setTempPwd] = useState('')

  const [editingMember, setEditingMember] = useState<TeamMemberRow | null>(null)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [auditPage, setAuditPage] = useState(1)
  const [auditSize, setAuditSize] = useState(10)

  const filteredMembers = useMemo(
    () =>
      members.filter((m) => {
        if (roleFilter !== 'ALL' && m.teamRole !== roleFilter) return false
        const q = search.trim().toLowerCase()
        if (q && !`${m.name} ${m.email} ${m.teamRole}`.toLowerCase().includes(q)) return false
        return true
      }),
    [members, roleFilter, search],
  )

  const pageCount = Math.max(1, Math.ceil(filteredMembers.length / pageSize))
  const safePage = Math.min(page, pageCount)
  const pagedMembers = filteredMembers.slice((safePage - 1) * pageSize, safePage * pageSize)
  const pagedAudits = audits.slice((auditPage - 1) * auditSize, auditPage * auditSize)

  if (!hasAccess) {
    return (
      <section className="locked-feature-card">
        <span className="locked-icon">{icon('lock')}</span>
        <h2>Team Management is a Plus &amp; Pro Feature</h2>
        <p>Invite team members under your shared workspace, enforce granular permissions, and view team visit reports.</p>
        <Link href="/upgrade" className="primary-button">{icon('workspace_premium')} Upgrade Plan</Link>
      </section>
    )
  }

  function handleInviteRoleChange(role: TeamRoleKey) {
    setInviteRole(role)
    setInvitePerms(role === 'CUSTOM' ? buildInitialNewMemberPermissions('DEFAULT_ONLY') : buildInitialNewMemberPermissions(role))
  }

  const activeLiveCount = members.filter((m) => Boolean(m.activeCompany)).length

  return (
    <div className="convert-stack">
      {error && <div className="action-error" role="alert">{icon('error')}<span>{error}</span></div>}
      {msg && <div className="auth-success" role="status">{icon('check')}<span>{msg}</span></div>}
      {tempPwd && (
        <div className="temporary-password">
          <div><strong>Team Member Created</strong><span>Share this one-time temporary login password:</span></div>
          <code>{tempPwd}</code>
          <button type="button" onClick={() => void navigator.clipboard.writeText(tempPwd)}>{icon('content_copy')} Copy</button>
          <button type="button" onClick={() => setTempPwd('')}>{icon('close')}</button>
        </div>
      )}

      {/* Workspace overview & security bar */}
      <section className="team-kpi-strip">
        <div className="team-kpi-card">
          <small>WORKSPACE OWNER</small>
          <strong>{ownerName}</strong>
          <span>{isParent ? 'You own this workspace' : 'Shared tenant workspace'}</span>
        </div>
        <div className="team-kpi-card">
          <small>TEAM SEATS</small>
          <strong className="numeric">{members.length} / {limit ?? '∞'}</strong>
          <span>Shared companies &amp; plan quota</span>
        </div>
        <div className="team-kpi-card">
          <small>LIVE PUNCHED IN</small>
          <strong className="numeric">{activeLiveCount}</strong>
          <span>Active team reps right now</span>
        </div>
        <div className="team-kpi-card">
          <small>SECURITY VERSION</small>
          <strong className="numeric">v{teamPermissionVersion}</strong>
          <span>Auto-invalidates child sessions on change</span>
        </div>
      </section>

      {canInvite && (
        <form
          className="section-card"
          onSubmit={async (e) => {
            e.preventDefault()
            setBusy(true)
            setError('')
            setMsg('')
            setTempPwd('')
            try {
              const res = await inviteTeamMember({
                name,
                email,
                rolePreset: inviteRole,
                permissions: invitePerms,
              })
              setName('')
              setEmail('')
              handleInviteRoleChange('CUSTOM')
              if (res.temporaryPassword) setTempPwd(res.temporaryPassword)
              setMsg('Team member created with the selected permissions.')
              showToast({ type: 'success', title: 'Team Member Invited', message: 'Member added to your shared workspace.' })
              router.refresh()
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Could not invite member.')
            } finally {
              setBusy(false)
            }
          }}
        >
          <div className="section-card-head">
            <div>
              <h2>Invite Team Member ({members.length} / {limit ?? '∞'} seats used)</h2>
              <p>
                Select a role or customize page-level <strong>View</strong>, <strong>Add</strong>, <strong>Update</strong>, and <strong>Delete</strong> checkboxes below.
                <strong> Upgrade Plans</strong>, <strong>Billing &amp; Invoices</strong>, <strong>Usage &amp; Quotas</strong>, and <strong>Team</strong> are enabled by default.
              </p>
            </div>
            <button type="submit" className="primary-button" disabled={busy || (limit !== null && members.length >= limit)}>
              {icon('person_add')} {busy ? 'Adding…' : 'Invite Member'}
            </button>
          </div>
          <div className="profile-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', marginBottom: '16px' }}>
            <label>
              <span>Member Name <span className="req-star">*</span></span>
              <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Arjun Verma" />
            </label>
            <label>
              <span>Member Email <span className="req-star">*</span></span>
              <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="arjun@company.com" />
            </label>
            <label>
              <span>Select Role</span>
              <select
                aria-label="Select Role"
                value={inviteRole}
                onChange={(e) => handleInviteRoleChange(e.target.value as TeamRoleKey)}
              >
                {ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="perm-invite-matrix-block">
            <div className="perm-invite-matrix-head">
              <strong>Page &amp; Action Permissions ({invitePerms.pages.length}/{TEAM_PAGE_DEFS.length} pages · {invitePerms.actions.length} actions)</strong>
              <small>Pages without View permission are hidden from the member&apos;s navbar and blocked on direct access.</small>
            </div>
            <PermissionMatrixTable
              draft={invitePerms}
              onChange={setInvitePerms}
              onManualEdit={() => setInviteRole('CUSTOM')}
            />
          </div>
        </form>
      )}

      {/* Team Directory & Permission Overview */}
      <section className="admin-table-card" style={{ marginTop: 0 }}>
        <div className="admin-section-heading" style={{ flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h2>Team Directory &amp; Access Matrix</h2>
            <p>{filteredMembers.length} active member(s) sharing workspace companies</p>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <div className="search-box" style={{ minWidth: '210px' }}>
              {icon('search')}
              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value)
                  setPage(1)
                }}
                placeholder="Search member name or email"
                aria-label="Search team members"
              />
              {search && (
                <button type="button" className="search-clear-btn" aria-label="Clear search" onClick={() => setSearch('')}>
                  {icon('close')}
                </button>
              )}
            </div>
            <div className="filter-pills">
              {(['ALL', 'FIELD_REP', 'SENIOR_REP', 'SUPERVISOR', 'ACCOUNTANT', 'CA', 'CUSTOM'] as const).map((rf) => (
                <button
                  type="button"
                  key={rf}
                  className={roleFilter === rf ? 'filter-active' : ''}
                  onClick={() => {
                    setRoleFilter(rf)
                    setPage(1)
                  }}
                >
                  {rf === 'ALL' ? 'All' : rf.replace('_', ' ')}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>MEMBER</th>
                <th>ROLE &amp; CUSTOMIZATION</th>
                <th>ACCESS SUMMARY</th>
                <th>LIVE STATUS</th>
                <th>TODAY / MONTH</th>
                <th>MONTH WORK TIME</th>
                {(canManagePermissions || canRemove) && <th>ACTIONS</th>}
              </tr>
            </thead>
            <tbody>
              {pagedMembers.map((m) => {
                const diff = countCustomizations(m.permissions)
                const overrideCount =
                  diff.addedPages.length + diff.removedPages.length + diff.addedActions.length + diff.removedActions.length
                return (
                  <tr key={m.id}>
                    <td>
                      <strong>{m.name}</strong>
                      <br />
                      <small>{m.email}</small>
                    </td>
                    <td>
                      <span className="pro-badge">{m.teamRole.replace('_', ' ')}</span>
                      <br />
                      <small className={m.teamRole === 'CUSTOM' || diff.isCustomized ? 'perm-badge-custom' : 'perm-badge-inherited'}>
                        {m.teamRole === 'CUSTOM'
                          ? `${m.permissions.pages.length} custom page(s)`
                          : diff.isCustomized
                            ? `${overrideCount} custom override(s)`
                            : `Role preset`}
                      </small>
                    </td>
                    <td>
                      <span className="perm-summary-pill">
                        {m.permissions.pages.length}/{TEAM_PAGE_DEFS.length} pages · {m.permissions.actions.length} actions
                      </span>
                    </td>
                    <td>
                      <span className={`status-chip ${m.activeCompany ? 'status-live' : 'status-complete'}`}>
                        {m.activeCompany ? `Punched in: ${m.activeCompany}` : 'Idle / Checked out'}
                      </span>
                    </td>
                    <td className="numeric">{m.todayVisits} / {m.monthVisits}</td>
                    <td className="numeric">{fmt(m.monthWorkSeconds)}</td>
                    {(canManagePermissions || canRemove) && (
                      <td>
                        <div className="admin-actions" style={{ gap: '6px' }}>
                          {canManagePermissions && (
                            <button
                              type="button"
                              className="map-button"
                              style={{ width: 'auto', flex: 'none', padding: '0 10px', height: '30px' }}
                              onClick={() => setEditingMember(m)}
                            >
                              {icon('tune')} Permissions
                            </button>
                          )}
                          {canRemove && (
                            <button
                              type="button"
                              title="Remove from team"
                              className="company-delete-btn"
                              onClick={async () => {
                                await removeTeamMember(m.id)
                                showToast({ type: 'success', title: 'Member Removed', message: `${m.name} removed and session invalidated.` })
                                router.refresh()
                              }}
                            >
                              {icon('person_remove')}
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                )
              })}
              {filteredMembers.length === 0 && (
                <tr>
                  <td colSpan={canManagePermissions || canRemove ? 7 : 6} className="empty-row">
                    No team members match your filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <DataPagination
          totalItems={filteredMembers.length}
          page={safePage}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          label="team members"
        />
      </section>

      {canManagePermissions && audits.length > 0 && (
        <section className="admin-table-card" style={{ marginTop: 0 }}>
          <div className="admin-section-heading">
            <div>
              <h2>Workspace Audit Trail</h2>
              <p>Actor-attributed logs for company changes, visit approvals, and permission updates</p>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>TIMESTAMP</th><th>ACTOR</th><th>ACTION</th><th>ENTITY</th><th>DETAILS</th></tr>
              </thead>
              <tbody>
                {pagedAudits.map((a) => (
                  <tr key={a.id}>
                    <td className="numeric">{a.createdAt.slice(0, 19).replace('T', ' ')}</td>
                    <td><strong>{a.actorName}</strong><br /><small>{a.actorEmail}</small></td>
                    <td><span className="pro-badge">{a.action}</span></td>
                    <td>{a.entityType}</td>
                    <td><small>{a.detailsJson || '—'}</small></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <DataPagination
            totalItems={audits.length}
            page={auditPage}
            pageSize={auditSize}
            onPageChange={setAuditPage}
            onPageSizeChange={setAuditSize}
            label="audit entries"
          />
        </section>
      )}

      {editingMember && (
        <PermissionStudioModal
          member={editingMember}
          onClose={() => setEditingMember(null)}
          onSaved={() => {
            setEditingMember(null)
            router.refresh()
          }}
        />
      )}
    </div>
  )
}

function PermissionStudioModal({
  member,
  onClose,
  onSaved,
}: {
  member: TeamMemberRow
  onClose: () => void
  onSaved: () => void
}) {
  const [selectedRole, setSelectedRole] = useState<TeamRoleKey>(member.teamRole)
  const [draft, setDraft] = useState<StoredTeamPermissions>(() => ({
    baseRole: member.permissions.baseRole,
    pages: [...member.permissions.pages],
    actions: [...member.permissions.actions],
  }))
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')

  const diff = useMemo(() => countCustomizations(draft), [draft])
  const effectiveRole: TeamRoleKey = selectedRole === 'CUSTOM' ? 'CUSTOM' : diff.isCustomized ? 'CUSTOM' : selectedRole

  const sensitiveGranted = useMemo(
    () =>
      draft.actions.filter((k) => {
        const def = TEAM_ACTION_DEFS.find((d) => d.key === k)
        return Boolean(def?.sensitive)
      }),
    [draft.actions],
  )

  function handleRoleChange(role: TeamRoleKey) {
    setSelectedRole(role)
    if (role === 'CUSTOM') {
      setDraft(buildInitialNewMemberPermissions('DEFAULT_ONLY'))
    } else {
      setDraft(buildInitialNewMemberPermissions(role))
    }
  }

  async function handleSave() {
    setSaving(true)
    setErr('')
    try {
      const res = await updateTeamMemberPermissions({
        memberId: member.id,
        teamRole: effectiveRole,
        permissions: draft,
      })
      showToast({
        type: 'success',
        title: 'Permissions Updated',
        message: `Access saved (Security v${res.teamPermissionVersion}). All team member sessions were logged out; your session stays active.`,
      })
      onSaved()
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not update permissions.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section
        className="modal perm-studio-modal"
        role="dialog"
        aria-modal="true"
        aria-label={`Manage permissions for ${member.name}`}
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="modal-close" aria-label="Close" onClick={onClose}>
          {icon('close')}
        </button>

        <div className="perm-studio-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <span className="modal-symbol">{icon('admin_panel_settings')}</span>
            <div>
              <h2 style={{ margin: 0 }}>{member.name}</h2>
              <p style={{ margin: '2px 0 0', fontSize: '11px', color: '#65736F' }}>
                {member.email} · Current Role: <strong>{effectiveRole.replace('_', ' ')}</strong>
              </p>
            </div>
          </div>
          <div className="perm-studio-tools">
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', fontWeight: 600 }}>
              <span>Role:</span>
              <select
                aria-label="Select Role"
                value={selectedRole}
                onChange={(e) => handleRoleChange(e.target.value as TeamRoleKey)}
              >
                {ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="map-button"
              style={{ flex: 'none' }}
              onClick={() => handleRoleChange(draft.baseRole)}
            >
              {icon('restart_alt')} Reset to {TEAM_ROLE_PRESETS[draft.baseRole]?.name || 'Preset'}
            </button>
          </div>
        </div>

        {err && <div className="action-error" role="alert" style={{ margin: '10px 24px 0' }}>{icon('error')}<span>{err}</span></div>}

        <div className="perm-studio-body">
          <div className="subscription-notice" style={{ marginBottom: 0 }}>
            {icon('security')}
            <span>
              <strong>Security Notice:</strong> Only pages with <strong>View</strong> checked appear in this member&apos;s navbar. Saving logs out Team Members under your workspace only; you and other workspaces stay logged in.
              {sensitiveGranted.length > 0 ? ` Sensitive actions active: ${sensitiveGranted.join(', ')}.` : ''}
            </span>
          </div>

          <PermissionMatrixTable
            draft={draft}
            onChange={setDraft}
            onManualEdit={() => setSelectedRole('CUSTOM')}
          />
        </div>

        <div className="perm-studio-foot">
          <span className="perm-summary-pill">
            {draft.pages.length}/{TEAM_PAGE_DEFS.length} pages · {draft.actions.length} actions enabled
          </span>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="button" className="map-button" style={{ flex: 'none' }} onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="primary-button" style={{ flex: 'none' }} disabled={saving} onClick={handleSave}>
              {icon('save')} {saving ? 'Saving & Re-Authenticating Team…' : 'Save Permissions'}
            </button>
          </div>
        </div>
      </section>
    </div>
  )
}
