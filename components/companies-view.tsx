'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { archiveCompany, createCompany, softDeleteCompany, startVisit, updateCompany } from '@/app/actions/visits'
import { ActiveVisitInfo, CompanyCard, CompanyFormModal, CompanyItem } from '@/components/company-shared'
import { DataPagination, showToast } from '@/components/ui-feedback'

const icon = (name: string) => (
  <span aria-hidden="true" className="material-symbols-outlined">
    {name}
  </span>
)

export default function CompaniesView({
  initialCompanies,
  initialActive,
  canAddData,
  companyStats,
  canCreate = true,
  canUpdate = true,
  canDelete = true,
  canPunch = true,
}: {
  initialCompanies: CompanyItem[]
  initialActive: ActiveVisitInfo | null
  canAddData: boolean
  companyStats: Record<string, { count: number; lastVisit: string | null }>
  canCreate?: boolean
  canUpdate?: boolean
  canDelete?: boolean
  canPunch?: boolean
}) {
  const router = useRouter()
  const [companies, setCompanies] = useState(initialCompanies)
  const [active, setActive] = useState(initialActive)
  const [search, setSearch] = useState('')
  const [listFilter, setListFilter] = useState<'ACTIVE' | 'ARCHIVED' | 'ALL'>('ACTIVE')
  const [addOpen, setAddOpen] = useState(false)
  const [editingCompany, setEditingCompany] = useState<CompanyItem | null>(null)
  const [deletingCompany, setDeletingCompany] = useState<CompanyItem | null>(null)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const filteredCompanies = useMemo(
    () =>
      companies.filter(
        (company) =>
          (listFilter === 'ALL' || (listFilter === 'ARCHIVED' ? company.isArchived : !company.isArchived)) &&
          `${company.name} ${company.city} ${company.address} ${company.contactPerson ?? ''}`
            .toLowerCase()
            .includes(search.toLowerCase()),
      ),
    [companies, listFilter, search],
  )
  const pageCount = Math.max(1, Math.ceil(filteredCompanies.length / pageSize))
  const safePage = Math.min(page, pageCount)
  const pagedCompanies = filteredCompanies.slice((safePage - 1) * pageSize, safePage * pageSize)

  async function run<T>(op: () => Promise<T>, onSuccess: (val: T) => void) {
    setError('')
    setBusy(true)
    try {
      const val = await op()
      onSuccess(val)
      router.refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  async function handleSaveCompany(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const payload = {
      name: String(data.get('name') ?? ''),
      city: String(data.get('city') ?? ''),
      address: String(data.get('address') ?? ''),
      contactPerson: String(data.get('contact') ?? ''),
      phone: String(data.get('phone') ?? ''),
      priority: String(data.get('priority')) as CompanyItem['priority'],
      notes: String(data.get('notes') ?? ''),
    }
    await run(
      () => (editingCompany ? updateCompany(editingCompany.id, payload) : createCompany(payload)),
      (company) => {
        const savedName = (company as CompanyItem).name
        setCompanies((current) =>
          editingCompany
            ? current.map((item) => (item.id === editingCompany.id ? (company as CompanyItem) : item))
            : [(company as CompanyItem), ...current],
        )
        setAddOpen(false)
        setEditingCompany(null)
        showToast({
          type: 'success',
          title: editingCompany ? 'Company Updated' : 'Company Added',
          message: editingCompany ? `${savedName} details saved.` : `${savedName} added to your directory.`,
        })
      },
    )
  }

  return (
    <section className="directory-card">
      {error && (
        <div className="action-error" role="alert">
          {icon('error')}
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} aria-label="Dismiss error">
            {icon('close')}
          </button>
        </div>
      )}
      <div className="directory-top">
        <div>
          <h2>Your companies</h2>
          <p>Manage your client relationships and field visits.</p>
        </div>
        {canCreate && (
          <button
            type="button"
            className="primary-button"
            disabled={!canAddData || busy}
            onClick={() => {
              setEditingCompany(null)
              setAddOpen(true)
            }}
          >
            {icon('add')} Add company
          </button>
        )}
      </div>
      <div className="directory-tools">
        <div className="search-box">
          {icon('search')}
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search name, city or contact"
            aria-label="Search companies"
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
        <div className="filter-pills">
          {(['ACTIVE', 'ARCHIVED', 'ALL'] as const).map((filter) => (
            <button
              type="button"
              key={filter}
              className={listFilter === filter ? 'filter-active' : ''}
              onClick={() => setListFilter(filter)}
            >
              {filter === 'ACTIVE' ? 'Active' : filter === 'ARCHIVED' ? 'Archived' : 'All'}{' '}
              <span>
                {
                  companies.filter((company) =>
                    filter === 'ALL' ? true : filter === 'ARCHIVED' ? company.isArchived : !company.isArchived,
                  ).length
                }
              </span>
            </button>
          ))}
        </div>
      </div>
      <div className="directory-grid">
        {pagedCompanies.map((company) => {
          const stats = companyStats[company.id]
          return (
            <CompanyCard
              key={company.id}
              company={company}
              visits={stats?.count ?? 0}
              lastVisit={stats?.lastVisit ?? null}
              active={active}
              busy={busy}
              canAddData={canAddData}
              canPunch={canPunch}
              canUpdate={canUpdate}
              canDelete={canDelete}
              onPunch={() =>
                run(
                  () => startVisit(company.id),
                  (rec) => {
                    setActive({
                      id: rec.id,
                      companyId: company.id,
                      companyName: company.name,
                      punchIn: rec.punchIn,
                      isOnBreak: false,
                      breakStart: null,
                      breakSeconds: 0,
                    })
                    showToast({ type: 'success', title: 'Punched In', message: `Visit started for ${company.name}.` })
                    router.push('/')
                  },
                )
              }
              onEdit={() => {
                setEditingCompany(company)
                setAddOpen(true)
              }}
              onArchive={
                canUpdate
                  ? () =>
                      run(
                        () => archiveCompany(company.id, !company.isArchived),
                        () => {
                          setCompanies((current) =>
                            current.map((item) =>
                              item.id === company.id ? { ...item, isArchived: !item.isArchived } : item,
                            ),
                          )
                          showToast({
                            type: 'success',
                            title: company.isArchived ? 'Company Restored' : 'Company Archived',
                            message: `${company.name} ${company.isArchived ? 'is active again' : 'moved to archive'}.`,
                          })
                        },
                      )
                  : undefined
              }
              onDelete={canDelete ? () => setDeletingCompany(company) : undefined}
              showArchive={canUpdate}
            />
          )
        })}
      </div>
      {filteredCompanies.length === 0 && <div className="empty-state">No companies match your search yet.</div>}
      {filteredCompanies.length > 0 && (
        <DataPagination
          totalItems={filteredCompanies.length}
          page={safePage}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          label="companies"
        />
      )}
      {addOpen && (
        <CompanyFormModal
          editingCompany={editingCompany}
          busy={busy}
          onClose={() => {
            setAddOpen(false)
            setEditingCompany(null)
          }}
          onSubmit={handleSaveCompany}
        />
      )}
      {deletingCompany && (
        <div className="modal-backdrop" onClick={() => setDeletingCompany(null)}>
          <section className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Confirm delete company">
            <button type="button" className="modal-close" aria-label="Close" onClick={() => setDeletingCompany(null)}>
              {icon('close')}
            </button>
            <span className="modal-symbol" style={{ background: '#FEF3F2', color: '#B42318' }}>{icon('delete_outline')}</span>
            <h2>Delete {deletingCompany.name}?</h2>
            <p>
              This company will become inactive and hidden from your view. Historical visit reports remain intact, and platform admins can still review or restore it.
            </p>
            <div style={{ display: 'flex', gap: '8px', marginTop: '20px' }}>
              <button type="button" className="map-button" onClick={() => setDeletingCompany(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="punch-out"
                style={{ flex: 1, minHeight: '36px', borderRadius: '8px', border: 0, fontWeight: 700, fontSize: '12px' }}
                disabled={busy}
                onClick={() => {
                  const target = deletingCompany
                  void run(
                    () => softDeleteCompany(target.id),
                    () => {
                      setCompanies((cur) => cur.filter((c) => c.id !== target.id))
                      setDeletingCompany(null)
                      showToast({
                        type: 'success',
                        title: 'Company Removed',
                        message: `${target.name} has been hidden from your active directory.`,
                      })
                    },
                  )
                }}
              >
                {busy ? 'Deleting…' : 'Confirm Delete'}
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  )
}
