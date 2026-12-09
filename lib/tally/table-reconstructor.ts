export type ExtractedSheet = {
  name: string
  headers: string[]
  rows: (string | number | boolean | Date | null)[][]
}

export type PositionedItem = { text: string; x: number; y: number; width: number; height: number }
export type CellSpan = { x: number; endX: number; text: string }
export type VisualLine = { y: number; height: number; fullText: string; cells: CellSpan[] }

const NUMERIC_VALUE_RE =
  /^[-+]?(?:\$|₹|Rs\.?\s*)?(?:\d{1,3}(?:,\d{2,3})+|\d+)?\.\d+$|^[-+]?(?:\$|₹|Rs\.?\s*)?(?:\d{1,3}(?:,\d{2,3})+|\d+)(?:\/\-)?$/i

export function isNumericLike(raw: string): boolean {
  const s = raw.trim()
  if (!s) return false
  if (s.includes('/') && !/\/-$/.test(s)) return false
  if (s.includes(':')) return false
  return NUMERIC_VALUE_RE.test(s)
}

export function parseTypedCell(raw: unknown): string | number | boolean | Date | null {
  if (raw === null || raw === undefined) return ''
  if (raw instanceof Date) return raw
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : ''
  if (typeof raw === 'boolean') return raw

  const s = String(raw).trim()
  if (!s) return ''

  const normalizedCurr = s
    .replace(/\/-\s*$/, '')
    .replace(/^(Rs\.?|INR|USD|\$|₹)\s*/i, '')
    .replace(/^([-+])\s*(Rs\.?|INR|USD|\$|₹)\s*/i, '$1')
    .trim()

  if (/^-?(?:\d{1,3}(?:,\d{2,3})+|\d+)?\.\d+$|^-?(?:\d{1,3}(?:,\d{2,3})+|\d+)$/.test(normalizedCurr)) {
    const bare = normalizedCurr.replace(/,/g, '')
    const unsigned = bare.replace(/^-/, '')
    if (!/^0\d+$/.test(unsigned)) {
      const n = Number(bare)
      if (Number.isFinite(n)) return n
    }
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const d = new Date(`${s}T00:00:00Z`)
    if (!Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s) return d
  }

  const dmy = s.match(/^(\d{2})[\/\-](\d{2})[\/\-](\d{4})$/)
  if (dmy) {
    const day = Number(dmy[1])
    const month = Number(dmy[2])
    const year = Number(dmy[3])
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const d = new Date(Date.UTC(year, month - 1, day))
      if (d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day) {
        return d
      }
    }
  }

  return s
}

export function normalizeGridToSheet(name: string, rawGrid: unknown[][]): ExtractedSheet | null {
  const nonEmptyRows = rawGrid
    .map((row) => (Array.isArray(row) ? row : [row]))
    .filter((row) => row.some((cell) => String(cell ?? '').trim() !== ''))

  if (nonEmptyRows.length === 0) return null

  const maxCols = Math.max(1, ...nonEmptyRows.map((r) => r.length))
  const firstRow = nonEmptyRows[0]
  const headers = Array.from({ length: maxCols }, (_, idx) => {
    const h = String(firstRow[idx] ?? '').trim()
    return h || `Column ${idx + 1}`
  })

  const dataRows = nonEmptyRows.slice(1).map((row) =>
    Array.from({ length: maxCols }, (_, idx) => parseTypedCell(row[idx] ?? '')),
  )

  return {
    name: name.slice(0, 31) || 'Sheet1',
    headers,
    rows: dataRows,
  }
}

export function parseDelimitedText(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '')
  const sampleLines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0).slice(0, 10)
  if (sampleLines.length === 0) return []

  const candidates = [',', ';', '\t', '|']
  let bestDelim = ','
  let bestScore = -1
  for (const delim of candidates) {
    const counts = sampleLines.map((l) => l.split(delim).length - 1)
    const total = counts.reduce((a, b) => a + b, 0)
    if (total > bestScore) {
      bestScore = total
      bestDelim = delim
    }
  }
  if (bestScore <= 0) {
    const spaceGrid = clean
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0)
      .map((l) => l.trim().split(/\s{2,}/))
    if (spaceGrid.some((r) => r.length > 1)) return spaceGrid
    return clean
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0)
      .map((l) => [l.trim()])
  }

  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i]
    const next = clean[i + 1]
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"'
        i += 1
      } else if (ch === '"') {
        inQuotes = false
      } else {
        field += ch
      }
    } else if (ch === '"' && field.trim() === '') {
      inQuotes = true
      field = ''
    } else if (ch === bestDelim) {
      row.push(field.trim())
      field = ''
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim())
      rows.push(row)
      row = []
      field = ''
      i += 1
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim())
      rows.push(row)
      row = []
      field = ''
    } else {
      field += ch
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim())
    rows.push(row)
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ''))
}

export function linesFromRawText(rawText: string): VisualLine[] {
  const rows = rawText
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0)

  return rows.map((lineText, idx) => {
    const parts = lineText.split(/\s{2,}|\t+/).filter((p) => p.trim().length > 0)
    let curX = 10
    const cells = parts.map((p) => {
      const w = Math.max(20, p.length * 6)
      const cell = { x: curX, endX: curX + w, text: p.trim() }
      curX += w + 18
      return cell
    })
    return {
      y: (idx + 1) * 16,
      height: 12,
      fullText: lineText.trim(),
      cells: cells.length > 0 ? cells : [{ x: 10, endX: 200, text: lineText.trim() }],
    }
  })
}

const HEADER_KEYWORDS = new Set([
  'date',
  'description',
  'particulars',
  'details',
  'debit',
  'credit',
  'balance',
  'amount',
  'total',
  'qty',
  'quantity',
  'price',
  'rate',
  'item',
  'name',
  'unit',
  'uom',
  'hsn',
  'sac',
  'discount',
  'gst',
  'bale',
  'pcs',
  'mtr',
  'status',
  'check',
  'cheque',
  'invoice',
  'tax',
  'withdrawals',
  'deposits',
  'fee',
  'fees',
  'charges',
  'reference',
  'ref',
])

function canonicalSectionName(heading: string): string | null {
  const clean = heading.replace(/\s+/g, ' ').trim()
  if (/summary\s+of\s+your\s+account|account\s+summary/i.test(clean)) return 'Account Summary'
  if (/account\s+transactions|transaction\s+history|transactions\s+by\s+date/i.test(clean)) return 'Account Transactions'
  if (/deposits(\s+and\s+other\s+credits)?/i.test(clean)) return 'Deposits'
  if (/withdrawals(\s+and\s+other\s+debits)?/i.test(clean)) return 'Withdrawals'
  if (/(account\s+)?service\s+charges(\s+and\s+fees)?/i.test(clean)) return 'Service Charges'
  if (/checks\s+paid/i.test(clean)) return 'Checks Paid'
  return null
}

function isNoiseLine(text: string): boolean {
  const s = text.trim()
  if (!s) return true
  if (/^page\s+\d+\s+of\s+\d+$/i.test(s)) return true
  if (/^\(\*?indicates\s+out\s+of\s+sequence\)$/i.test(s)) return true
  if (/^check\s+images\s+for/i.test(s) || /^check\s+images\s+are\s+not\s+shown/i.test(s)) return true
  if (/^activity\s+for\s+.*continued$/i.test(s) || /^account\s+#\s*\d+$/i.test(s)) return true
  if (/^you\s+have\s+successfully\s+opened\s+a\s+sample\s+statement/i.test(s) || /^please\s+continue\s+with\s+your\s+e-statement/i.test(s)) return true
  return false
}

export function buildVisualLines(items: PositionedItem[]): VisualLine[] {
  const splitItems: PositionedItem[] = []
  for (const item of items) {
    const raw = item.text
    if (!raw.trim()) continue
    if (/\S\s{3,}\S/.test(raw)) {
      const charW = raw.length > 0 ? Math.max(3, item.width / raw.length) : 5
      let offset = 0
      for (const seg of raw.split(/(\s{3,})/)) {
        if (!seg) continue
        if (seg.trim().length > 0) {
          splitItems.push({
            text: seg,
            x: item.x + offset * charW,
            y: item.y,
            width: Math.max(4, seg.length * charW),
            height: item.height,
          })
        }
        offset += seg.length
      }
    } else {
      splitItems.push(item)
    }
  }

  const clean = splitItems.filter((i) => i.text.trim().length > 0)
  if (clean.length === 0) return []

  const avgHeight = clean.reduce((s, i) => s + (i.height || 11), 0) / clean.length
  const yTol = Math.max(4, avgHeight * 0.55)

  const sortedByY = [...clean].sort((a, b) => a.y - b.y || a.x - b.x)
  const rawLines: PositionedItem[][] = []
  for (const item of sortedByY) {
    const lastLine = rawLines[rawLines.length - 1]
    if (!lastLine || Math.abs(item.y - lastLine[0].y) > yTol) {
      rawLines.push([item])
    } else {
      lastLine.push(item)
    }
  }

  return rawLines.map((line) => {
    const ordered = [...line].sort((a, b) => a.x - b.x)
    const lineHeight = ordered.reduce((s, t) => s + (t.height || avgHeight), 0) / ordered.length
    const gapThreshold = Math.max(7, lineHeight * 0.85)
    const cells: CellSpan[] = []

    for (const token of ordered) {
      const text = token.text.trim()
      if (!text) continue
      const prev = cells[cells.length - 1]
      const tokenEnd = token.x + Math.max(token.width, text.length * 4)
      if (!prev) {
        cells.push({ x: token.x, endX: tokenEnd, text })
      } else if (token.x - prev.endX <= gapThreshold) {
        prev.text = `${prev.text} ${text}`
        prev.endX = Math.max(prev.endX, tokenEnd)
      } else {
        cells.push({ x: token.x, endX: tokenEnd, text })
      }
    }

    const fullText = cells.map((c) => c.text).join(' ').trim()
    return { y: ordered[0].y, height: lineHeight, fullText, cells }
  })
}

function isColumnHeaderLine(line: VisualLine): boolean {
  if (line.cells.length < 2) return false
  let keywordHits = 0
  let numericCells = 0
  for (const c of line.cells) {
    const lower = c.text.toLowerCase().trim()
    if (isNumericLike(c.text)) numericCells += 1
    const words = lower.split(/[^a-z#]+/).filter(Boolean)
    if (HEADER_KEYWORDS.has(lower) || words.some((w) => HEADER_KEYWORDS.has(w))) {
      keywordHits += 1
    }
  }
  if (numericCells > 0) return false
  // Require at least 3 header words OR 2 clean header cells without ":" form label markers
  const colonCount = line.cells.filter((c) => c.text.trim().endsWith(':')).length
  if (colonCount >= 2) return false
  return keywordHits >= 3 || (keywordHits >= 2 && line.cells.length <= 6 && !/\b(address|email|phone|gstin)\b/i.test(line.fullText))
}

type ColumnAnchor = {
  header: string
  minX: number
  maxX: number
  rightX: number
  isNumericCol: boolean
}

function detectRepeatingHeaderGroupSize(headers: string[]): number {
  const n = headers.length
  if (n < 4) return 1
  for (let size = 2; size <= Math.floor(n / 2); size += 1) {
    if (n % size !== 0) continue
    const base = headers.slice(0, size).map((h) => h.toLowerCase().trim())
    let allMatch = true
    for (let offset = size; offset < n; offset += size) {
      for (let j = 0; j < size; j += 1) {
        if (headers[offset + j].toLowerCase().trim() !== base[j]) {
          allMatch = false
          break
        }
      }
      if (!allMatch) break
    }
    if (allMatch) return size
  }
  return 1
}

function isNumericHeaderName(h: string): boolean {
  return /^(debit|credit|balance|amount|total|price|qty|quantity|rate|tax|fee|charges|deposits|withdrawals|discount|gst)$/i.test(
    h.trim(),
  )
}

function alignRowsWithHeader(headerLine: VisualLine, dataLines: VisualLine[]): { headers: string[]; rows: string[][] } {
  const hCells = headerLine.cells
  const anchors: ColumnAnchor[] = hCells.map((c) => ({
    header: c.text.trim(),
    minX: c.x,
    maxX: c.endX,
    rightX: c.endX,
    isNumericCol: isNumericHeaderName(c.text),
  }))

  for (const line of dataLines) {
    for (const cell of line.cells) {
      if (!isNumericLike(cell.text)) continue
      let bestIdx = -1
      let bestRightDist = Infinity
      for (let i = 0; i < anchors.length; i += 1) {
        if (!anchors[i].isNumericCol) continue
        const rightDist = Math.abs(cell.endX - anchors[i].rightX)
        const centerDist = Math.abs((cell.x + cell.endX) / 2 - (anchors[i].minX + anchors[i].maxX) / 2)
        const d = Math.min(rightDist, centerDist)
        if (d < bestRightDist && d <= 48) {
          bestRightDist = d
          bestIdx = i
        }
      }
      if (bestIdx >= 0) {
        anchors[bestIdx].minX = Math.min(anchors[bestIdx].minX, cell.x - 4)
        anchors[bestIdx].maxX = Math.max(anchors[bestIdx].maxX, cell.endX + 4)
      }
    }
  }

  const leftBounds: number[] = Array(anchors.length).fill(0)
  const rightBounds: number[] = Array(anchors.length).fill(Infinity)
  leftBounds[0] = -Infinity

  for (let i = 1; i < anchors.length; i += 1) {
    const prev = anchors[i - 1]
    const curr = anchors[i]
    const split =
      curr.isNumericCol && !prev.isNumericCol
        ? Math.max(prev.minX + 20, curr.minX - 10)
        : (prev.maxX + curr.minX) / 2
    rightBounds[i - 1] = split
    leftBounds[i] = split
  }

  const mappedRows: string[][] = []
  for (const line of dataLines) {
    const row = Array(anchors.length).fill('')
    for (const cell of line.cells) {
      const center = (cell.x + cell.endX) / 2
      let colIdx = -1
      if (isNumericLike(cell.text)) {
        let bestDist = Infinity
        for (let i = 0; i < anchors.length; i += 1) {
          if (center >= leftBounds[i] && center < rightBounds[i]) {
            colIdx = i
            break
          }
          if (anchors[i].isNumericCol) {
            const d = Math.min(Math.abs(cell.endX - anchors[i].rightX), Math.abs(center - (anchors[i].minX + anchors[i].maxX) / 2))
            if (d < bestDist) {
              bestDist = d
              colIdx = i
            }
          }
        }
      } else {
        for (let i = 0; i < anchors.length; i += 1) {
          if (cell.x >= leftBounds[i] && cell.x < rightBounds[i]) {
            colIdx = i
            break
          }
        }
        if (colIdx === -1) colIdx = anchors.length - 1
      }
      if (colIdx < 0) colIdx = 0
      row[colIdx] = row[colIdx] ? `${row[colIdx]} ${cell.text}` : cell.text
    }
    if (row.some((v) => v.trim() !== '')) {
      mappedRows.push(row)
    }
  }

  const rawHeaders = anchors.map((a) => a.header)
  const groupSize = detectRepeatingHeaderGroupSize(rawHeaders)
  if (groupSize > 1 && rawHeaders.length > groupSize) {
    const unifiedHeaders = rawHeaders.slice(0, groupSize)
    const unrolled: string[][] = []
    const numGroups = rawHeaders.length / groupSize
    for (let g = 0; g < numGroups; g += 1) {
      const startCol = g * groupSize
      for (const r of mappedRows) {
        const slice = r.slice(startCol, startCol + groupSize)
        if (slice.some((v) => v.trim() !== '')) unrolled.push(slice)
      }
    }
    return { headers: unifiedHeaders, rows: unrolled }
  }

  return { headers: rawHeaders, rows: mappedRows }
}

function alignRowsWithoutHeader(lines: VisualLine[], sectionName: string): { headers: string[]; rows: string[][] } {
  if (sectionName === 'Account Summary' || /summary/i.test(sectionName)) {
    const leftPairs: [string, string][] = []
    const rightPairs: [string, string][] = []
    const singlePairs: [string, string][] = []
    let structuredSummaryRows = 0

    for (const line of lines) {
      const cells = line.cells
      if (cells.length === 4 && !isNumericLike(cells[0].text) && isNumericLike(cells[1].text) && !isNumericLike(cells[2].text) && isNumericLike(cells[3].text)) {
        leftPairs.push([cells[0].text, cells[1].text])
        rightPairs.push([cells[2].text, cells[3].text])
        structuredSummaryRows += 1
      } else if (cells.length === 2 && !isNumericLike(cells[0].text) && isNumericLike(cells[1].text)) {
        if (cells[0].x > 250) rightPairs.push([cells[0].text, cells[1].text])
        else leftPairs.push([cells[0].text, cells[1].text])
        structuredSummaryRows += 1
      } else if (cells.length >= 2) {
        singlePairs.push([cells.slice(0, -1).map((c) => c.text).join(' '), cells[cells.length - 1].text])
      }
    }

    if (structuredSummaryRows >= 2) {
      return {
        headers: ['Metric', 'Value'],
        rows: [...leftPairs, ...rightPairs, ...singlePairs],
      }
    }
  }

  const allXs = lines.flatMap((l) => l.cells.map((c) => c.x)).sort((a, b) => a - b)
  const anchors: number[] = []
  for (const x of allXs) {
    const last = anchors[anchors.length - 1]
    if (last === undefined || x - last > 34) anchors.push(x)
  }
  const cappedAnchors = anchors.slice(0, 12)
  const grid = lines.map((line) => {
    const row = Array(Math.max(1, cappedAnchors.length)).fill('')
    for (const c of line.cells) {
      let best = 0
      let bestDist = Infinity
      cappedAnchors.forEach((ax, i) => {
        const d = Math.abs(c.x - ax)
        if (d < bestDist) {
          bestDist = d
          best = i
        }
      })
      row[best] = row[best] ? `${row[best]} ${c.text}` : c.text
    }
    return row
  })
  if (grid.length === 0) return { headers: ['Column 1'], rows: [] }
  return { headers: grid[0], rows: grid.slice(1) }
}

export function extractStructuredTablesFromPage(items: PositionedItem[], pageNum: number): ExtractedSheet[] {
  const visualLines = buildVisualLines(items).filter((l) => !isNoiseLine(l.fullText))
  if (visualLines.length === 0) return []

  const avgLineGap =
    visualLines.length > 1
      ? visualLines.slice(1).reduce((s, l, i) => s + Math.max(0, l.y - visualLines[i].y), 0) / (visualLines.length - 1)
      : 14

  type RawSection = { title: string | null; headerLine: VisualLine | null; lines: VisualLine[] }
  const sections: RawSection[] = []
  let current: RawSection = { title: null, headerLine: null, lines: [] }
  let pendingHeading: string | null = null

  for (let i = 0; i < visualLines.length; i += 1) {
    const line = visualLines[i]
    const prevLine = i > 0 ? visualLines[i - 1] : null
    const dy = prevLine ? line.y - prevLine.y : 0

    const namedSec = canonicalSectionName(line.fullText)
    if (namedSec) {
      if (current.headerLine || current.lines.length > 0) sections.push(current)
      current = { title: namedSec, headerLine: null, lines: [] }
      pendingHeading = namedSec
      continue
    }

    if (isColumnHeaderLine(line)) {
      if (current.headerLine || current.lines.length > 1) {
        sections.push(current)
        current = { title: pendingHeading, headerLine: line, lines: [] }
      } else {
        current = { title: current.title || pendingHeading, headerLine: line, lines: [] }
      }
      pendingHeading = null
      continue
    }

    if (current.headerLine && dy > Math.max(26, avgLineGap * 2.3) && line.cells.length <= 2 && !/^\d{1,2}\/\d{1,2}/.test(line.fullText)) {
      sections.push(current)
      current = { title: null, headerLine: null, lines: [] }
    }

    if (!current.headerLine && line.cells.length === 1 && !isNumericLike(line.fullText) && line.fullText.length <= 60) {
      pendingHeading = line.fullText
    }
    current.lines.push(line)
  }
  if (current.headerLine || current.lines.length > 0) sections.push(current)

  const sheets: ExtractedSheet[] = []
  const namedSections = sections.filter((s) => s.headerLine || s.title === 'Account Summary')

  if (namedSections.length > 0) {
    for (let idx = 0; idx < namedSections.length; idx += 1) {
      const sec = namedSections[idx]
      const sheetName = sec.title || (sections.length === 1 ? `Page ${pageNum}` : `Page ${pageNum} Table ${idx + 1}`)
      const aligned = sec.headerLine
        ? alignRowsWithHeader(sec.headerLine, sec.lines)
        : alignRowsWithoutHeader(sec.lines, sheetName)
      const sheet = normalizeGridToSheet(sheetName, [aligned.headers, ...aligned.rows])
      if (sheet) sheets.push(sheet)
    }
    return sheets
  }

  const genericAligned = alignRowsWithoutHeader(visualLines, `Page ${pageNum}`)
  const genericSheet = normalizeGridToSheet(`Page ${pageNum}`, [genericAligned.headers, ...genericAligned.rows])
  return genericSheet ? [genericSheet] : []
}
