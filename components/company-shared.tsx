'use client'

export type CompanyItem = {
  id: string
  userId: string
  name: string
  contactPerson: string | null
  phone: string | null
  address: string
  city: string
  priority: 'HIGH' | 'MEDIUM' | 'LOW'
  isArchived: boolean
  notes: string | null
  createdAt: string
}

export type ActiveVisitInfo = {
  id: string
  companyId: string
  companyName: string
  punchIn: string
  isOnBreak: boolean
  breakStart: string | null
  breakSeconds: number
}

const priorityLabel = { HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low' }
const icon = (name: string) => (
  <span aria-hidden="true" className="material-symbols-outlined">
    {name}
  </span>
)
const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

export function CompanyCard({
  company,
  visits,
  lastVisit,
  active,
  busy,
  canAddData,
  canPunch = true,
  canUpdate = true,
  canDelete = true,
  onPunch,
  onEdit,
  onArchive,
  onDelete,
  showArchive = false,
}: {
  company: CompanyItem
  visits: number
  lastVisit: string | null
  active: ActiveVisitInfo | null
  busy: boolean
  canAddData: boolean
  canPunch?: boolean
  canUpdate?: boolean
  canDelete?: boolean
  onPunch: () => void
  onEdit: () => void
  onArchive?: () => void
  onDelete?: () => void
  showArchive?: boolean
}) {
  const isCurrent = active?.companyId === company.id
  const disabled = busy || !canAddData || !canPunch || Boolean(active) || company.isArchived

  return (
    <article className="company-card">
      <div className="company-card-top">
        <span className={`priority priority-${company.priority.toLowerCase()}`}>
          <i />
          {priorityLabel[company.priority]} priority
        </span>
        <span className="visit-count">{visits} visits</span>
      </div>
      <h3>{company.name}</h3>
      <p className="company-location">
        {icon('location_on')}
        {[company.address, company.city].filter(Boolean).join(', ') || 'No address added'}
      </p>
      <p className="last-visit">
        Last visit:{' '}
        {lastVisit
          ? new Intl.DateTimeFormat('en-IN', {
              timeZone: 'Asia/Kolkata',
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            }).format(new Date(lastVisit))
          : 'Never visited'}
      </p>
      <div className="contact-line">
        <span className="contact-avatar">{initials(company.contactPerson || company.name)}</span>
        <span className="contact-name">{company.contactPerson || 'No contact added'}</span>
        {company.phone && <a href={`tel:${company.phone.replaceAll(' ', '')}`}>{company.phone}</a>}
      </div>
      <div className="company-card-actions">
        <a
          className="map-button"
          target="_blank"
          rel="noreferrer"
          href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
            [company.name, company.address, company.city].filter(Boolean).join(' '),
          )}`}
        >
          {icon('near_me')} Map
        </a>
        <button
          type="button"
          className={`punch-button ${isCurrent ? 'is-punched' : ''}`}
          disabled={disabled}
          title={
            !canPunch
              ? 'Your team role cannot punch in'
              : company.isArchived
              ? 'Restore this company before visiting'
              : active
                ? isCurrent
                  ? 'Use the active visit bar to punch out'
                  : 'Punch out of active visit first'
                : undefined
          }
          onClick={onPunch}
        >
          {icon(isCurrent ? 'stop_circle' : 'play_arrow')} {isCurrent ? 'In progress' : active ? 'In progress' : 'Punch in'}
        </button>
        {canUpdate && (
          <button
            type="button"
            className="archive-button"
            aria-label="Edit company"
            title="Edit company"
            disabled={busy || !canAddData}
            onClick={onEdit}
          >
            {icon('edit')}
          </button>
        )}
        {canUpdate && showArchive && onArchive && (
          <button
            type="button"
            className="archive-button"
            aria-label={company.isArchived ? 'Restore company' : 'Archive company'}
            title={company.isArchived ? 'Restore company' : 'Archive company'}
            disabled={busy || !canAddData}
            onClick={onArchive}
          >
            {icon(company.isArchived ? 'unarchive' : 'archive')}
          </button>
        )}
        {canDelete && onDelete && (
          <button
            type="button"
            className="archive-button company-delete-btn"
            aria-label="Delete company"
            title="Delete company (hides from directory, preserves history)"
            disabled={busy || !canAddData || isCurrent}
            onClick={onDelete}
          >
            {icon('delete')}
          </button>
        )}
      </div>
    </article>
  )
}

export function CompanyFormModal({
  editingCompany,
  busy,
  onClose,
  onSubmit,
}: {
  editingCompany: CompanyItem | null
  busy: boolean
  onClose: () => void
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void
}) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form className="modal add-modal" onSubmit={onSubmit} onClick={(event) => event.stopPropagation()}>
        <button type="button" className="modal-close" aria-label="Close" onClick={onClose}>
          {icon('close')}
        </button>
        <span className="modal-symbol">{icon('domain_add')}</span>
        <h2>{editingCompany ? 'Edit company' : 'Add a company'}</h2>
        <p>{editingCompany ? 'Update this client in your field directory.' : 'Add a client to your field directory.'}</p>
        <label>
          <span className="add-modal-label-row">Company name <span className="req-star">*</span></span>
          <input
            name="name"
            required
            minLength={2}
            maxLength={160}
            defaultValue={editingCompany?.name ?? ''}
            placeholder="e.g. Northstar Systems"
          />
        </label>
        <div className="form-row">
          <label>
            <span className="add-modal-label-row">City</span>
            <input name="city" maxLength={120} defaultValue={editingCompany?.city ?? ''} placeholder="Pune, Maharashtra" />
          </label>
          <label>
            <span className="add-modal-label-row">Priority <span className="req-star">*</span></span>
            <select name="priority" defaultValue={editingCompany?.priority ?? 'MEDIUM'}>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>
          </label>
        </div>
        <label>
          <span className="add-modal-label-row">Address</span>
          <input name="address" maxLength={250} defaultValue={editingCompany?.address ?? ''} placeholder="Street address" />
        </label>
        <div className="form-row">
          <label>
            <span className="add-modal-label-row">Contact person</span>
            <input name="contact" maxLength={120} defaultValue={editingCompany?.contactPerson ?? ''} placeholder="Full name" />
          </label>
          <label>
            <span className="add-modal-label-row">Phone</span>
            <input name="phone" type="tel" maxLength={32} defaultValue={editingCompany?.phone ?? ''} placeholder="+91 ..." />
          </label>
        </div>
        <label>
          <span className="add-modal-label-row">Notes</span>
          <input name="notes" maxLength={1000} defaultValue={editingCompany?.notes ?? ''} placeholder="Optional visit context" />
        </label>
        <button className="primary-button full-button" type="submit" disabled={busy}>
          {busy ? 'Saving…' : editingCompany ? 'Save changes' : 'Save company'}
        </button>
      </form>
    </div>
  )
}

export type VisitDetailsModalData = {
  companyName: string
  dateIst?: string
  punchIn: string
  punchOut: string | null
  durationSeconds: number
  breakSeconds: number
  status: 'IN_PROGRESS' | 'COMPLETED'
  workNote: string | null
  detailedNotes?: string | null
  attachmentDataUrl?: string | null
  attachmentName?: string | null
}

const fmtDurationHms = (seconds: number) =>
  `${String(Math.floor(Math.max(0, seconds) / 3600)).padStart(2, '0')}:${String(Math.floor((Math.max(0, seconds) % 3600) / 60)).padStart(2, '0')}:${String(Math.max(0, seconds) % 60).padStart(2, '0')}`

const fmtTimeIst = (value: string | null) =>
  value
    ? new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(new Date(value))
    : '—'

export function VisitDetailsModal({
  visit,
  onClose,
}: {
  visit: VisitDetailsModalData
  onClose: () => void
}) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section
        className="modal visit-details-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="visit-details-title"
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="modal-close" aria-label="Close" onClick={onClose}>
          {icon('close')}
        </button>
        <span className="modal-symbol">{icon('visibility')}</span>
        <h2 id="visit-details-title">{visit.companyName}</h2>
        <p>
          {visit.dateIst ? `${visit.dateIst} · ` : ''}
          Punch In {fmtTimeIst(visit.punchIn)} IST · Punch Out {fmtTimeIst(visit.punchOut)} IST
        </p>
        <div className="visit-details-meta">
          <div>
            <small>WORK TIME</small>
            <strong className="numeric">{fmtDurationHms(visit.durationSeconds)}</strong>
          </div>
          <div>
            <small>BREAK TIME</small>
            <strong className="numeric">{fmtDurationHms(visit.breakSeconds)}</strong>
          </div>
          <div>
            <small>QUICK NOTE</small>
            <strong>{visit.workNote || '—'}</strong>
          </div>
        </div>
        {visit.detailedNotes && (
          <div className="visit-details-notes">
            <strong>Detailed Notes</strong>
            <p>{visit.detailedNotes}</p>
          </div>
        )}
        {visit.attachmentDataUrl && (
          <div className="visit-details-photo-wrap">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <strong style={{ fontSize: '11px', color: '#405A53' }}>
                Visit Photo {visit.attachmentName ? `(${visit.attachmentName})` : ''}
              </strong>
              <a
                download={visit.attachmentName || 'visit-photo.webp'}
                href={visit.attachmentDataUrl}
                className="map-button"
                style={{ flex: 'none', minHeight: '28px', padding: '0 10px' }}
              >
                {icon('download')} Download
              </a>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={visit.attachmentDataUrl} alt={`Visit attachment for ${visit.companyName}`} className="visit-detail-photo" />
          </div>
        )}
        {!visit.detailedNotes && !visit.attachmentDataUrl && (
          <p style={{ marginTop: '14px', fontSize: '12px', color: '#7E8B86' }}>
            No detailed notes or photo attachment recorded for this visit.
          </p>
        )}
      </section>
    </div>
  )
}
