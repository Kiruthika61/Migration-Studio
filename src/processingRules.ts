import type { Worksheet } from './excelReader'

type Rule = {
  id: string
  name: string
  description: string
  generic?: boolean
  calculation?: boolean
  matches: (sheet: Worksheet, workbook: Worksheet[]) => boolean
  process: (sheet: Worksheet) => { sheet: Worksheet } & ChangeCounts
}

export type ChangeCounts = {
  trimmed: number
  removed: number
  calculated?: number
  skipped?: number
  skippedRows?: number[]
}

function headings(sheet: Worksheet) {
  return sheet.columns.map(({ letter }) => {
    const cell = sheet.cells.get(letter + sheet.previewRows[0])
    return !cell?.f && typeof cell?.v === 'string' ? cell.v.trim().toLowerCase() : ''
  })
}

function isTable(sheet: Worksheet) {
  const labels = headings(sheet).filter(Boolean)
  return sheet.rowCount > 1 && labels.length >= 2 && new Set(labels).size === labels.length
}

function clean(sheet: Worksheet, compact: boolean, fields?: Set<string>) {
  const cells: Worksheet['cells'] = new Map()
  const occupied = new Set<number>()
  const first = sheet.previewRows[0]
  let trimmed = 0
  for (const [ref, cell] of sheet.cells) {
    const letter = ref.replace(/\d+$/, '')
    const row = Number(ref.slice(letter.length))
    const value = cell.v
    if (!cell.f && !cell.F && typeof value === 'string' && (!fields || fields.has(letter))) {
      const text = value.trim()
      if (text !== value) {
        trimmed++
        cells.set(ref, { ...cell, v: text, w: text, h: undefined, r: undefined })
      } else cells.set(ref, cell)
      if (text) occupied.add(row)
    } else {
      cells.set(ref, cell)
      if (cell.f || cell.F || (value != null && value !== '')) occupied.add(row)
    }
  }

  const rows = [...occupied].sort((a, b) => a - b)
  const output = { ...sheet, cells }
  if (compact) {
    const positions = new Map(rows.map((row, index) => [row, first + index]))
    output.cells = new Map()
    for (const [ref, cell] of cells) {
      const letter = ref.replace(/\d+$/, '')
      const row = positions.get(Number(ref.slice(letter.length)))
      if (row !== undefined) output.cells.set(letter + row, cell)
    }
    output.rowCount = rows.length
    output.previewRows = rows.slice(0, 6).map((_, i) => first + i)
  }
  output.columns = sheet.columns.map(col => {
    const cell = output.cells.get(col.letter + first)
    return { ...col, heading: cell?.w ?? cell?.v ?? '' }
  })
  return { sheet: output, trimmed, removed: sheet.rowCount - output.rowCount }
}

type Cell = import('xlsx').CellObject

function numeric(cell: Cell | undefined, percentage = false) {
  if (!cell) return
  if (cell.t === 'n' && typeof cell.v === 'number' && Number.isFinite(cell.v)) {
    // Excel stores a formatted 10% as 0.1, but a plain 10 means ten percentage points.
    return percentage && String(cell.z).includes('%') ? cell.v * 100 : cell.v
  }
  if (cell.t !== 's' || typeof cell.v !== 'string') return
  const text = percentage ? cell.v.trim().replace(/%$/, '').trim() : cell.v.trim()
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) return
  const value = Number(text)
  if (Number.isFinite(value)) return value
}

function calculation(config: {
  id: string
  name: string
  description: string
  columns: [string, string, string]
  percentage?: boolean
  money?: boolean
  compute: (left: number, right: number) => number
}): Rule {
  function locate(sheet: Worksheet) {
    const labels = headings(sheet)
    return ['product', ...config.columns].map(label => {
      const index = labels.indexOf(label)
      if (index < 0 || index !== labels.lastIndexOf(label)) return ''
      return sheet.columns[index].letter
    })
  }

  return {
    id: config.id, name: config.name, description: config.description, calculation: true,
    matches: sheet => locate(sheet).every(Boolean),
    process(sheet) {
      const [product, left, right, output] = locate(sheet)
      if (!product || !left || !right || !output) throw new Error('Missing or duplicate calculation columns.')
      const cells = new Map(sheet.cells)
      const rows = new Set<number>()
      for (const address of cells.keys()) {
        const row = Number(address.replace(/^[A-Z]+/, ''))
        if (row > sheet.previewRows[0]) rows.add(row)
      }
      const skippedRows: number[] = []
      let calculated = 0
      for (const row of rows) {
        const key = cells.get(product + row)
        const a = numeric(cells.get(left + row))
        const b = numeric(cells.get(right + row), config.percentage)
        const target = output + row
        const value = a === undefined || b === undefined ? NaN : config.compute(a, b)
        if (!key || key.t === 'e' || !String(key.v ?? '').trim() || !Number.isFinite(value) || cells.get(target)?.F) {
          skippedRows.push(row)
          continue
        }
        cells.set(target, { t: 'n', v: value, z: config.money ? '0.00' : 'General' })
        calculated++
      }
      const formulas = sheet.formulas.filter(address => cells.get(address)?.f)
      return { sheet: { ...sheet, cells, formulas }, trimmed: 0, removed: 0,
        calculated, skipped: skippedRows.length, skippedRows }
    },
  }
}

export const rules: Rule[] = [
  calculation({
    id: 'discount-v1', name: 'Discount Calculation',
    description: 'Final Price = Original Price × (1 − Discount Percentage / 100). Accepts both 10 and 10% for ten percent.',
    columns: ['original price', 'discount percentage', 'final price'],
    percentage: true, money: true,
    compute: (price, discount) => price * (1 - discount / 100),
  }),
  calculation({
    id: 'stock-v1', name: 'Remaining Stock Calculation',
    description: 'Remaining Stock = Opening Stock − Sold Quantity.',
    columns: ['opening stock', 'sold quantity', 'remaining stock'],
    compute: (opening, sold) => opening - sold,
  }),
  calculation({
    id: 'sales-v1', name: 'Total Sales Calculation',
    description: 'Total Sales = Quantity × Unit Price.',
    columns: ['quantity', 'unit price', 'total sales'],
    money: true,
    compute: (quantity, price) => quantity * price,
  }),
  {
    id: 'contacts-v1',
    name: 'Contact fields',
    description: 'Trim outer spaces only in Name and Email columns on Contacts or Directory sheets.',
    matches(sheet) {
      const labels = headings(sheet)
      return /^(contacts|directory)$/i.test(sheet.name.trim()) && isTable(sheet) &&
        labels.includes('name') && labels.includes('email')
    },
    process(sheet) {
      const labels = headings(sheet)
      const fields = sheet.columns.filter((_, i) => ['name', 'email'].includes(labels[i]))
      return clean(sheet, false, new Set(fields.map(col => col.letter)))
    },
  },
  {
    id: 'table-v1',
    generic: true,
    name: 'Table cleanup',
    description: 'Trim outer spaces in text and remove completely blank rows from tables with distinct headings. Available for workbooks without formulas.',
    matches: (sheet, workbook) => isTable(sheet) && !workbook.some(s => s.formulas.length),
    process: sheet => clean(sheet, true),
  },
  {
    id: 'trim-v1',
    generic: true,
    name: 'Trim text',
    description: 'Trim outer spaces in text cells on sheets with a text heading and data below it. Keep all row positions and formulas.',
    matches: sheet => sheet.rowCount > 1 && headings(sheet).some(Boolean),
    process: sheet => clean(sheet, false),
  },
]

export function matchingRules(sheets: Worksheet[]) {
  return rules.map(rule => ({
    ...rule,
    targets: sheets.filter(sheet => rule.matches(sheet, sheets)).map(sheet => sheet.name),
  })).filter(rule => rule.targets.length)
}

export function suggestedRule(matches: ReturnType<typeof matchingRules>) {
  const specific = matches.filter(rule => !rule.generic)
  return specific.length > 1 ? undefined : specific[0] ?? matches[0]
}

export function ruleSummary(matches: ReturnType<typeof matchingRules>) {
  if (!matches.length) return 'No matching rule available'
  const suggested = suggestedRule(matches)
  return suggested ? 'Suggested rule · ' + suggested.name : 'Multiple compatible rules identified'
}
