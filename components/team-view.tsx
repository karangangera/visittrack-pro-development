'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { inviteTeamMember, removeTeamMember } from '@/app/actions/user-pages'

type TeamMemberRow = {
  id: string
  name: string
  email: string
  activeCompany: string | null
  todayVisits: number
  monthVisits: number
  monthWorkSeconds: number
}

const icon = (name: string) => (
  <span aria-hidden="true" className="material-symbols-outlined">
    {name}
  </span>
)

const fmt = (seconds: number) =>
  `${String(Math.floor(Math.max(0, seconds) / 3600)).padStart(2, '0')}:${String(Math.floor((Math.max(0, seconds) % 3600) / 60)).padStart(2, '0')}:${String(Math.max(0, seconds) % 60).padStart(2, '0')}`

export default function TeamView({
  hasAccess,
  limit,
  members,
}: {
  hasAccess: boolean
  limit: number | null
  members: TeamMemberRow[]
}) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')
  const [tempPwd, setTempPwd] = useState('')

  if (!hasAccess) {
    return (
      <section className="locked-feature-card">
        <span className="locked-icon">{icon('lock')}</span>
        <h2>Team Management is a Plus &amp; Pro Feature</h2>
        <p>Invite field reps under your team, monitor live punch-ins, and review team visit totals.</p>
        <Link href="/upgrade" className="primary-button">{icon('workspace_premium')} Upgrade Plan</Link>
      </section>
    )
  }

  return (
    <div className="convert-stack">
      {error && <div className="action-error" role="alert">{icon('error')}<span>{error}</span></div>}
      {msg && <div className="auth-success" role="status">{icon('check')}<span>{msg}</span></div>}
      {tempPwd && (
        <div className="temporary-password">
          <div><strong>Team Member Created</strong><span>Share this temporary login password:</span></div>
          <code>{tempPwd}</code>
          <button type="button" onClick={() => setTempPwd('')}>{icon('close')}</button>
        </div>
      )}

      <form
        className="section-card"
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          setError('')
          setMsg('')
          setTempPwd('')
          try {
            const res = await inviteTeamMember({ name, email })
            setName('')
            setEmail('')
            if (res.temporaryPassword) setTempPwd(res.temporaryPassword)
            setMsg('Team member added.')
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
            <p>View live punch-in status and monthly reports for every member on your team.</p>
          </div>
          <button type="submit" className="primary-button" disabled={busy || (limit !== null && members.length >= limit)}>
            {icon('person_add')} Invite Member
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
        </div>
      </form>

      <section className="admin-table-card" style={{ marginTop: 0 }}>
        <div className="admin-section-heading">
          <div><h2>Team Punch-ins &amp; Reports</h2><p>{members.length} active member(s)</p></div>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>MEMBER</th><th>LIVE STATUS</th><th>TODAY VISITS</th><th>MONTH VISITS</th><th>MONTH WORK TIME</th><th>ACTIONS</th></tr></thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.id}>
                  <td><strong>{m.name}</strong><br /><small>{m.email}</small></td>
                  <td>
                    <span className={`status-chip ${m.activeCompany ? 'status-live' : 'status-complete'}`}>
                      {m.activeCompany ? `Punched in: ${m.activeCompany}` : 'Idle / Checked out'}
                    </span>
                  </td>
                  <td className="numeric">{m.todayVisits}</td>
                  <td className="numeric">{m.monthVisits}</td>
                  <td className="numeric">{fmt(m.monthWorkSeconds)}</td>
                  <td>
                    <button
                      type="button"
                      className="map-button"
                      style={{ flex: 'none' }}
                      onClick={async () => {
                        await removeTeamMember(m.id)
                        router.refresh()
                      }}
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
              {members.length === 0 && <tr><td colSpan={6} className="empty-row">No team members added yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
