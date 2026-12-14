import { read, utils, type CellObject, type WorkBook, type WorkSheet } from 'xlsx'

type Package = WorkBook & {
  files: Record<string, { content: Uint8Array }>
  Workbook: { Sheets: { id: string }[] }
}

// SheetJS can supply a numeric zero for formulas with no stored result.
// Check the original worksheet XML only when a zero needs disambiguation.
function cachedAddresses(book: Package, index: number) {
  const xml = (path: string) => new TextDecoder().decode(book.files[path]?.content)
  const id = book.Workbook.Sheets[index].id
  const rel = xml('xl/_rels/workbook.xml.rels').match(/<Relationship\s[^>]*>/g)
    ?.find(tag => tag.match(/\bId=["']([^"']+)/)?.[1] === id)
  const target = rel?.match(/\bTarget=["']([^"']+)/)?.[1]
  if (!target) throw new Error('Missing worksheet reference')
  const path = new URL(target, 'https://workbook.invalid/xl/').pathname.slice(1)
  const addresses = new Set<string>()
  for (const match of xml(path).matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
    const ref = match[1].match(/\br=["']([^"']+)/)?.[1]
    if (ref && /<(?:\w+:)?v>[^<]+</.test(match[2])) addresses.add(ref)
  }
  return addresses
}

function inspectSheet(book: Package, name: string, index: number) {
  const sheet: WorkSheet = book.Sheets[name]
  const cells = new Map<string, CellObject>()
  const formulas: string[] = []
  const rows = new Set<number>()
  let left = Infinity, right = -1, top = Infinity, bottom = -1
  let cached: Set<string> | undefined
  for (const address in sheet) {
    if (!/^[A-Z]+[1-9]\d*$/.test(address)) continue
    const cell: CellObject = sheet[address]
    if (!cell.f && (cell.t === 'z' || cell.v == null)) continue
    if (cell.f) {
      formulas.push(address)
      if (cell.v === 0) {
        cached ??= cachedAddresses(book, index)
        if (!cached.has(address)) {
          delete cell.v
          delete cell.w
        }
      }
    }
    const { r, c } = utils.decode_cell(address)
    rows.add(r)
    top = Math.min(top, r)
    bottom = Math.max(bottom, r)
    left = Math.min(left, c)
    right = Math.max(right, c)
    cells.set(address, cell)
  }

  const columns = Array.from({ length: cells.size ? right - left + 1 : 0 }, (_, i) => {
    const letter = utils.encode_col(left + i)
    const heading = cells.get(letter + (top + 1))
    return { letter, heading: heading?.w ?? heading?.v ?? '' }
  })
  return {
    name, cells, formulas, columns, date1904: book.Workbook?.WBProps?.date1904,
    rowCount: cells.size ? bottom - top + 1 : 0,
    columnCount: columns.length,
    previewRows: [...rows].sort((a, b) => a - b).slice(0, 6).map(row => row + 1),
  }
}

export type Worksheet = ReturnType<typeof inspectSheet>

export async function readWorkbook(file: File) {
  if (!/\.xls[mx]$/i.test(file.name)) throw new Error('Choose an .xlsx or .xlsm workbook.')
  if (!file.size) throw new Error('The selected file is empty.')
  try {
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error('Invalid package')
    const book = read(bytes, {
      type: 'array', bookFiles: true, cellFormula: true, cellNF: true, sheetStubs: true,
      cellHTML: false, bookVBA: false, xlfn: true,
    }) as Package
    if (!book.files['xl/workbook.xml'] || !book.SheetNames.length) throw new Error('Missing workbook')
    return book.SheetNames.map((name, index) => inspectSheet(book, name, index))
  } catch {
    throw new Error('Unable to read this workbook. Choose a valid, unencrypted .xlsx or .xlsm file.')
  }
}
