'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { inviteTeamMember, removeTeamMember, updateTeamMemberPermissions } from '@/app/actions/user-pages'
import { DataPagination, showToast } from '@/components/ui-feedback'
import {
  buildInitialNewMemberPermissions,
  countCustomizations,
  DEFAULT_NEW_MEMBER_PAGES,
  StoredTeamPermissions,
  TEAM_ACTION_DEFS,
  TEAM_PAGE_DEFS,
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

const icon = (name: string) => (
  <span aria-hidden="true" className="material-symbols-outlined">
    {name}
  </span>
)

const fmt = (seconds: number) =>
  `${String(Math.floor(Math.max(0, seconds) / 3600)).padStart(2, '0')}:${String(Math.floor((Math.max(0, seconds) % 3600) / 60)).padStart(2, '0')}:${String(Math.max(0, seconds) % 60).padStart(2, '0')}`

const ACTION_MODULES = Array.from(new Set(TEAM_ACTION_DEFS.map((a) => a.module)))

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
  const [inviteRole, setInviteRole] = useState<'CUSTOM' | Exclude<TeamRoleKey, 'CUSTOM'>>('CUSTOM')
  const [copyOnInviteId, setCopyOnInviteId] = useState('')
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
        <p>Invite field reps under your shared workspace, enforce granular permissions, and view team visit reports.</p>
        <Link href="/upgrade" className="primary-button">{icon('workspace_premium')} Upgrade Plan</Link>
      </section>
    )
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
          <span>Active field reps right now</span>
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
                copyFromMemberId: copyOnInviteId || undefined,
              })
              setName('')
              setEmail('')
              if (res.temporaryPassword) setTempPwd(res.temporaryPassword)
              setMsg('Team member added with default workspace pages enabled.')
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
                New members automatically get access to <strong>Upgrade Plans</strong>, <strong>Billing &amp; Invoices</strong>, <strong>Usage &amp; Quotas</strong>, and <strong>Team</strong> plus their chosen Role Preset.
              </p>
            </div>
            <button type="submit" className="primary-button" disabled={busy || (limit !== null && members.length >= limit)}>
              {icon('person_add')} {busy ? 'Adding…' : 'Invite Member'}
            </button>
          </div>
          <div className="profile-grid">
            <label>
              <span>Member Name <span className="req-star">*</span></span>
              <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Arjun Verma" />
            </label>
            <label>
              <span>Member Email <span className="req-star">*</span></span>
              <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="arjun@company.com" />
            </label>
            <label>
              <span>Starting Role Preset</span>
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as 'CUSTOM' | Exclude<TeamRoleKey, 'CUSTOM'>)}
                disabled={Boolean(copyOnInviteId)}
              >
                <option value="CUSTOM">Default New Member (Upgrade, Billing, Usage &amp; Team only)</option>
                <option value="FIELD_REP">Field Rep Preset (Dashboard, Companies, Reports, Follow-ups + Defaults)</option>
                <option value="SENIOR_REP">Senior Rep Preset (Create/Edit + Excel + Defaults)</option>
                <option value="SUPERVISOR">Supervisor Preset (Full Team Reports &amp; Approvals)</option>
              </select>
            </label>
            <label>
              <span>Or Clone Access From Existing Member</span>
              <select value={copyOnInviteId} onChange={(e) => setCopyOnInviteId(e.target.value)}>
                <option value="">Use selected role preset</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    Clone from {m.name} ({m.teamRole})
                  </option>
                ))}
              </select>
            </label>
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
              {(['ALL', 'FIELD_REP', 'SENIOR_REP', 'SUPERVISOR', 'CUSTOM'] as const).map((rf) => (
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
                      <small className={diff.isCustomized ? 'perm-badge-custom' : 'perm-badge-inherited'}>
                        {diff.isCustomized ? `${overrideCount} custom override(s)` : `Inherited from ${m.permissions.baseRole.replace('_', ' ')}`}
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
          allMembers={members}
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
  allMembers,
  onClose,
  onSaved,
}: {
  member: TeamMemberRow
  allMembers: TeamMemberRow[]
  onClose: () => void
  onSaved: () => void
}) {
  const [selectedRole, setSelectedRole] = useState<TeamRoleKey>(member.teamRole)
  const [draft, setDraft] = useState<StoredTeamPermissions>(() => ({
    baseRole: member.permissions.baseRole,
    pages: [...member.permissions.pages],
    actions: [...member.permissions.actions],
  }))
  const [activeTab, setActiveTab] = useState<'pages' | 'actions' | 'review'>('pages')
  const [cloneSourceId, setCloneSourceId] = useState('')
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')

  const basePreset = TEAM_ROLE_PRESETS[draft.baseRole]
  const diff = useMemo(() => countCustomizations(draft), [draft])
  const effectiveRole: TeamRoleKey = diff.isCustomized ? 'CUSTOM' : selectedRole === 'CUSTOM' ? draft.baseRole : selectedRole

  const sensitiveGranted = useMemo(
    () =>
      draft.actions.filter((k) => {
        const def = TEAM_ACTION_DEFS.find((d) => d.key === k)
        return Boolean(def?.sensitive)
      }),
    [draft.actions],
  )

  function applyPreset(presetKey: Exclude<TeamRoleKey, 'CUSTOM'>) {
    const next = buildInitialNewMemberPermissions(presetKey)
    setSelectedRole(presetKey)
    setDraft(next)
    setCloneSourceId('')
  }

  function togglePage(pageKey: TeamPageKey) {
    setDraft((cur) => {
      const exists = cur.pages.includes(pageKey)
      return {
        ...cur,
        pages: exists ? cur.pages.filter((p) => p !== pageKey) : [...cur.pages, pageKey],
      }
    })
  }

  function toggleAction(actionKey: TeamActionKey) {
    setDraft((cur) => {
      const exists = cur.actions.includes(actionKey)
      return {
        ...cur,
        actions: exists ? cur.actions.filter((a) => a !== actionKey) : [...cur.actions, actionKey],
      }
    })
  }

  function toggleModuleAll(moduleName: string, enable: boolean) {
    const modKeys = TEAM_ACTION_DEFS.filter((a) => a.module === moduleName).map((a) => a.key)
    setDraft((cur) => {
      const next = new Set(cur.actions)
      for (const k of modKeys) {
        if (enable) next.add(k)
        else next.delete(k)
      }
      return { ...cur, actions: Array.from(next) }
    })
  }

  function cloneFrom(sourceId: string) {
    setCloneSourceId(sourceId)
    const src = allMembers.find((m) => m.id === sourceId)
    if (!src) return
    setSelectedRole(src.teamRole)
    setDraft({
      baseRole: src.permissions.baseRole,
      pages: [...src.permissions.pages],
      actions: [...src.permissions.actions],
    })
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
        message: `Access saved (Security v${res.teamPermissionVersion}). All child team sessions were logged out; your session stays active.`,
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
                {member.email} · Base Role: <strong>{draft.baseRole.replace('_', ' ')}</strong>
                {diff.isCustomized && <span className="perm-badge-custom" style={{ marginLeft: '8px' }}>Customized</span>}
              </p>
            </div>
          </div>
          <div className="perm-studio-tools">
            <select
              aria-label="Clone permissions from member"
              value={cloneSourceId}
              onChange={(e) => cloneFrom(e.target.value)}
            >
              <option value="">Clone from teammate…</option>
              {allMembers
                .filter((m) => m.id !== member.id)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.teamRole})
                  </option>
                ))}
            </select>
            <button
              type="button"
              className="map-button"
              style={{ flex: 'none' }}
              onClick={() => applyPreset(draft.baseRole)}
            >
              {icon('restart_alt')} Reset to Role
            </button>
          </div>
        </div>

        {/* Role Preset Switcher */}
        <div className="perm-role-grid">
          {(['FIELD_REP', 'SENIOR_REP', 'SUPERVISOR'] as const).map((rk) => {
            const preset = TEAM_ROLE_PRESETS[rk]
            const active = draft.baseRole === rk && !diff.isCustomized
            return (
              <button
                type="button"
                key={rk}
                className={`perm-role-card ${active ? 'perm-role-active' : ''}`}
                onClick={() => applyPreset(rk)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong>{preset.name}</strong>
                  {active && icon('check_circle')}
                </div>
                <small>{preset.tagline}</small>
              </button>
            )
          })}
        </div>

        {/* Section tabs */}
        <div className="perm-studio-tabs">
          <button type="button" className={activeTab === 'pages' ? 'filter-active' : ''} onClick={() => setActiveTab('pages')}>
            {icon('web')} Page Visibility ({draft.pages.length}/{TEAM_PAGE_DEFS.length})
          </button>
          <button type="button" className={activeTab === 'actions' ? 'filter-active' : ''} onClick={() => setActiveTab('actions')}>
            {icon('checklist')} Module Actions ({draft.actions.length}/{TEAM_ACTION_DEFS.length})
          </button>
          <button type="button" className={activeTab === 'review' ? 'filter-active' : ''} onClick={() => setActiveTab('review')}>
            {icon('verified_user')} Summary &amp; Security ({diff.addedPages.length + diff.removedPages.length + diff.addedActions.length + diff.removedActions.length} changes)
          </button>
        </div>

        {err && <div className="action-error" role="alert">{icon('error')}<span>{err}</span></div>}

        <div className="perm-studio-body">
          {activeTab === 'pages' && (
            <div className="perm-pages-grid">
              {TEAM_PAGE_DEFS.map((p) => {
                const enabled = draft.pages.includes(p.key)
                const baseHas = basePreset.pages.includes(p.key)
                const isDefaultPage = (DEFAULT_NEW_MEMBER_PAGES as readonly string[]).includes(p.key)
                const isCustomDiff = enabled !== baseHas
                return (
                  <label key={p.key} className={`perm-toggle-card ${enabled ? 'perm-on' : 'perm-off'}`}>
                    <div className="perm-toggle-meta">
                      <span className="perm-toggle-icon">{icon(p.icon)}</span>
                      <div>
                        <strong>{p.label}</strong>
                        <small>{p.module}</small>
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      {isDefaultPage && <span className="perm-badge-default">Default</span>}
                      <span className={isCustomDiff ? 'perm-badge-custom' : 'perm-badge-inherited'}>
                        {isCustomDiff ? 'Custom' : 'Role'}
                      </span>
                      <input
                        type="checkbox"
                        checked={enabled}
                        onChange={() => togglePage(p.key)}
                        aria-label={`Allow page ${p.label}`}
                      />
                    </div>
                  </label>
                )
              })}
            </div>
          )}

          {activeTab === 'actions' && (
            <div className="perm-modules-stack">
              {ACTION_MODULES.map((mod) => {
                const defs = TEAM_ACTION_DEFS.filter((a) => a.module === mod)
                const enabledCount = defs.filter((d) => draft.actions.includes(d.key)).length
                const allOn = enabledCount === defs.length
                return (
                  <div key={mod} className="perm-module-box">
                    <div className="perm-module-head">
                      <div>
                        <strong>{mod}</strong>
                        <span>{enabledCount} / {defs.length} enabled</span>
                      </div>
                      <button
                        type="button"
                        className="map-button"
                        style={{ flex: 'none', minHeight: '26px', padding: '0 8px' }}
                        onClick={() => toggleModuleAll(mod, !allOn)}
                      >
                        {allOn ? 'Disable All' : 'Enable All'}
                      </button>
                    </div>
                    <div className="perm-actions-list">
                      {defs.map((act) => {
                        const checked = draft.actions.includes(act.key)
                        const baseHas = basePreset.actions.includes(act.key)
                        const isCustom = checked !== baseHas
                        return (
                          <label key={act.key} className="perm-action-row">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleAction(act.key)}
                            />
                            <span className="perm-action-type">{act.actionType}</span>
                            <span style={{ flex: 1 }}>{act.label}</span>
                            {act.sensitive && <span className="perm-badge-sensitive">Sensitive</span>}
                            <span className={isCustom ? 'perm-badge-custom' : 'perm-badge-inherited'}>
                              {isCustom ? 'Custom' : 'Inherited'}
                            </span>
                          </label>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {activeTab === 'review' && (
            <div className="perm-review-box">
              <div className="subscription-notice" style={{ marginBottom: '12px' }}>
                {icon('security')}
                <span>
                  <strong>Tenant-Scoped Auto Logout:</strong> Saving permission changes increments your Team Security Version so every team member under your workspace must log in again with their refreshed permissions. Your own session and other workspaces remain completely untouched.
                </span>
              </div>
              <div className="billing-summary-grid">
                <div><small>FINAL ROLE TYPE</small><strong>{effectiveRole.replace('_', ' ')}</strong></div>
                <div><small>VISIBLE PAGES</small><strong>{draft.pages.length} of {TEAM_PAGE_DEFS.length}</strong></div>
                <div><small>ALLOWED ACTIONS</small><strong>{draft.actions.length} of {TEAM_ACTION_DEFS.length}</strong></div>
                <div><small>SENSITIVE GRANTS</small><strong>{sensitiveGranted.length}</strong></div>
              </div>
              {sensitiveGranted.length > 0 && (
                <p style={{ fontSize: '12px', color: '#B45309', marginTop: '12px', fontWeight: 600 }}>
                  Sensitive actions enabled: {sensitiveGranted.join(', ')}
                </p>
              )}
              {diff.isCustomized && (
                <div style={{ marginTop: '12px', fontSize: '12px', color: '#405A53' }}>
                  <strong>Overrides vs {draft.baseRole.replace('_', ' ')}:</strong>
                  <ul style={{ margin: '6px 0 0 18px' }}>
                    {diff.addedPages.length > 0 && <li>+ Pages added: {diff.addedPages.join(', ')}</li>}
                    {diff.removedPages.length > 0 && <li>- Pages hidden: {diff.removedPages.join(', ')}</li>}
                    {diff.addedActions.length > 0 && <li>+ Actions added: {diff.addedActions.join(', ')}</li>}
                    {diff.removedActions.length > 0 && <li>- Actions removed: {diff.removedActions.join(', ')}</li>}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="perm-studio-foot">
          <button type="button" className="map-button" style={{ flex: 'none' }} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="primary-button" style={{ flex: 'none' }} disabled={saving} onClick={handleSave}>
            {icon('save')} {saving ? 'Saving & Invalidating Team Sessions…' : 'Save Access & Re-Authenticate Team'}
          </button>
        </div>
      </section>
    </div>
  )
}
