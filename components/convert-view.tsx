'use client'

import Link from 'next/link'
import { useRef, useState } from 'react'

type PreviewSheet = {
  name: string
  headers: string[]
  rows: string[][]
}

const icon = (name: string) => (
  <span aria-hidden="true" className="material-symbols-outlined">
    {name}
  </span>
)

export default function ConvertView({
  hasAccess,
  isExpired,
  initialUsed,
  limit,
  maxUploadMb,
  canUse = true,
  canDownload = true,
}: {
  hasAccess: boolean
  isExpired: boolean
  initialUsed: number
  limit: number | null
  maxUploadMb: number
  canUse?: boolean
  canDownload?: boolean
}) {
  const [used, setUsed] = useState(initialUsed)
  const [previewMode, setPreviewMode] = useState(false)
  const [busy, setBusy] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [error, setError] = useState('')
  const [statusMsg, setStatusMsg] = useState('')
  const [previewData, setPreviewData] = useState<{ fileType: string; fileSizeBytes: number; sheets: PreviewSheet[] } | null>(null)
  const [activeSheetIdx, setActiveSheetIdx] = useState(0)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const quotaReached = limit !== null && used >= limit
  const quotaPct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0

  if (!hasAccess || isExpired) {
    return (
      <section className="locked-feature-card">
        <span className="locked-icon">{icon('lock')}</span>
        <h2>Convert to Excel is a Plus &amp; Pro Feature</h2>
        <p>
          {isExpired
            ? 'Your subscription or trial has expired. Upgrade or renew your plan to unlock document-to-Excel conversions.'
            : 'Automatically extract tables from PDFs, scanned bills, images, Word documents, CSV, and spreadsheets straight into clean .xlsx files.'}
        </p>
        <Link href="/upgrade" className="primary-button">
          {icon('workspace_premium')} Upgrade Plan
        </Link>
      </section>
    )
  }

  async function processFile(file: File) {
    if (!canUse) {
      setError('Permission denied: your team role does not allow Excel conversions.')
      return
    }
    if (quotaReached) {
      setError(`You have used all ${limit} conversions for this month. Upgrade for higher limits.`)
      return
    }
    setError('')
    setStatusMsg('')
    setBusy(true)
    setPreviewData(null)

    try {
      const fd = new FormData()
      fd.append('file', file)
      fd.append('mode', previewMode ? 'preview' : 'download')

      const res = await fetch('/api/convert', { method: 'POST', body: fd })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.error || 'Conversion failed. Please try another file.')
      }

      if (previewMode) {
        const data = await res.json()
        setPreviewData({ fileType: data.fileType, fileSizeBytes: file.size, sheets: data.sheets })
        setActiveSheetIdx(0)
        setStatusMsg(`Extracted ${data.sheets.length} sheet(s) from ${data.fileType}. Review or edit cells below, then download.`)
      } else {
        const blob = await res.blob()
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        const baseName = file.name.replace(/\.[^.]+$/, '') || 'converted-data'
        a.download = `${baseName}.xlsx`
        document.body.appendChild(a)
        a.click()
        a.remove()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
        setUsed((u) => u + 1)
        setStatusMsg(`Converted and downloaded "${baseName}.xlsx" directly. No file data was stored on the server.`)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Conversion failed.')
    } finally {
      setBusy(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  async function downloadEditedPreview() {
    if (!previewData) return
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/convert/build', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(previewData),
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.error || 'Could not generate Excel file.')
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'converted-data.xlsx'
      a.click()
      URL.revokeObjectURL(url)
      setUsed((u) => u + 1)
      setStatusMsg('Downloaded edited Excel workbook (.xlsx).')
      setPreviewData(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Download failed.')
    } finally {
      setBusy(false)
    }
  }

  const activeSheet = previewData?.sheets[activeSheetIdx]

  return (
    <div className="convert-stack">
      <section className="section-card quota-banner">
        <div>
          <h2>Monthly Conversion Quota</h2>
          <p data-testid="convert-quota-text">
            {limit !== null ? `${used} of ${limit} used this month` : `${used} used this month (Unlimited)`}
          </p>
          {limit !== null && (
            <div className="quota-track">
              <span style={{ width: `${quotaPct}%`, background: quotaReached ? '#DC2626' : '#0B4F4A' }} />
            </div>
          )}
        </div>
        <div className="quota-controls">
          <label className="preview-toggle">
            <input
              type="checkbox"
              checked={previewMode}
              onChange={(e) => setPreviewMode(e.target.checked)}
              disabled={busy}
            />
            <span>Preview before download (edit cells)</span>
          </label>
          {quotaReached && (
            <Link href="/upgrade" className="primary-button">
              {icon('workspace_premium')} Upgrade limit
            </Link>
          )}
        </div>
      </section>

      {error && (
        <div className="action-error" role="alert">
          {icon('error')} <span>{error}</span>
        </div>
      )}
      {statusMsg && (
        <div className="auth-success" role="status">
          {icon('check')} <span>{statusMsg}</span>
        </div>
      )}

      <section
        className={`dropzone-card ${dragOver ? 'dropzone-active' : ''} ${quotaReached ? 'dropzone-disabled' : ''}`}
        onDragOver={(e) => {
          e.preventDefault()
          if (!quotaReached && !busy) setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragOver(false)
          if (quotaReached || busy) return
          const f = e.dataTransfer.files?.[0]
          if (f) void processFile(f)
        }}
      >
        <span className="dropzone-icon">{icon(busy ? 'hourglass_top' : 'upload_file')}</span>
        <h2>{busy ? 'Extracting tables & building Excel…' : 'Drop your file here, or click to select'}</h2>
        <p>
          Supported: <strong>JPG, PNG, WEBP, BMP, TIFF, AVIF</strong> (OCR), <strong>PDF</strong> (bank statements, invoices &amp; multi-page),{' '}
          <strong>CSV, DOC/DOCX, XLSX/XLS, TXT</strong> · Max {maxUploadMb} MB
        </p>
        <p className="privacy-note">
          {icon('verified_user')} Strict Privacy: Files are processed in memory and never stored on the server or database. Failed conversions do not use quota.
        </p>
        <input
          ref={fileInputRef}
          type="file"
          aria-label="Select file to convert to Excel"
          accept=".jpg,.jpeg,.png,.webp,.bmp,.tif,.tiff,.avif,.pdf,.csv,.tsv,.doc,.docx,.xls,.xlsx,.txt"
          disabled={busy || quotaReached || !canUse}
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void processFile(f)
          }}
        />
        <button
          type="button"
          className="primary-button"
          disabled={busy || quotaReached || !canUse}
          onClick={() => fileInputRef.current?.click()}
        >
          {icon('table_view')} {busy ? 'Converting…' : previewMode ? 'Select & Preview' : 'Select & Download .xlsx'}
        </button>
        {!canUse && <p className="action-error" role="alert">Your team role has read-only access and cannot start new conversions.</p>}
      </section>

      {previewData && activeSheet && (
        <section className="section-card">
          <div className="section-card-head">
            <div>
              <h2>Preview &amp; Edit Before Download</h2>
              <p>Click any cell to fix values before exporting your .xlsx workbook.</p>
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button type="button" className="map-button" onClick={() => setPreviewData(null)}>
                Discard
              </button>
              {canDownload && (
                <button type="button" className="primary-button" disabled={busy} onClick={downloadEditedPreview}>
                  {icon('download')} {busy ? 'Building…' : 'Download .xlsx'}
                </button>
              )}
            </div>
          </div>
          {previewData.sheets.length > 1 && (
            <div className="report-range" style={{ marginBottom: '12px' }}>
              {previewData.sheets.map((s, idx) => (
                <button
                  type="button"
                  key={`${s.name}-${idx}`}
                  className={idx === activeSheetIdx ? 'range-active' : ''}
                  onClick={() => setActiveSheetIdx(idx)}
                >
                  {s.name}
                </button>
              ))}
            </div>
          )}
          <div className="table-wrap">
            <table className="editable-preview-table">
              <thead>
                <tr>
                  {activeSheet.headers.map((h, colIdx) => (
                    <th key={colIdx}>
                      <input
                        value={h}
                        onChange={(e) => {
                          const val = e.target.value
                          setPreviewData((prev) => {
                            if (!prev) return prev
                            const nextSheets = [...prev.sheets]
                            const nextHeaders = [...nextSheets[activeSheetIdx].headers]
                            nextHeaders[colIdx] = val
                            nextSheets[activeSheetIdx] = { ...nextSheets[activeSheetIdx], headers: nextHeaders }
                            return { ...prev, sheets: nextSheets }
                          })
                        }}
                      />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {activeSheet.rows.map((row, rowIdx) => (
                  <tr key={rowIdx}>
                    {activeSheet.headers.map((_, colIdx) => (
                      <td key={colIdx}>
                        <input
                          value={row[colIdx] ?? ''}
                          onChange={(e) => {
                            const val = e.target.value
                            setPreviewData((prev) => {
                              if (!prev) return prev
                              const nextSheets = [...prev.sheets]
                              const nextRows = nextSheets[activeSheetIdx].rows.map((r) => [...r])
                              nextRows[rowIdx][colIdx] = val
                              nextSheets[activeSheetIdx] = { ...nextSheets[activeSheetIdx], rows: nextRows }
                              return { ...prev, sheets: nextSheets }
                            })
                          }}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}
