import { utils, write, type WorkSheet } from 'xlsx'
import type { ProcessingResult } from './excelProcessor'

export function generateWorkbook(result: ProcessingResult): Blob {
  if (result.errors.length || !result.sheets.length || !result.stats.some(stat => stat.matched)) {
    throw new Error('A successfully processed workbook is required for download.')
  }

  const output = utils.book_new()
  if (result.sheets[0].date1904) output.Workbook = { WBProps: { date1904: true } }
  for (const sheet of result.sheets) {
    const target: WorkSheet = {}
    for (const [address, cell] of sheet.cells) {
      // Copy cell data only. Never reuse the source workbook or its VBA project.
      const { t, v, f, F, z } = cell
      target[address] = { t, v, f, F, z }
    }
    if (sheet.cells.size) {
      const first = sheet.previewRows[0]
      const last = first + sheet.rowCount - 1
      target['!ref'] = sheet.columns[0].letter + first + ':' + sheet.columns[sheet.columnCount - 1].letter + last
    }
    utils.book_append_sheet(output, target, sheet.name)
  }

  const bytes = write(output, { bookType: 'xlsx', type: 'array', compression: true })
  return new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}
