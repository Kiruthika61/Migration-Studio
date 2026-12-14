import type { Worksheet } from './excelReader'
import { getWorkbook } from './excelStorage'
import { matchingRules, type ChangeCounts } from './processingRules'

export async function loadOriginal(id: string, workbook: string) {
  const blob = await getWorkbook(id)
  if (!blob) throw new Error('The original workbook is unavailable in this browser. Upload it again to start a new migration.')
  const { readWorkbook } = await import('./excelReader')
  return readWorkbook(new File([blob], workbook, { type: blob.type }))
}

export type ProcessingResult = {
  sheets: Worksheet[]
  stats: ({ name: string; matched: boolean } & ChangeCounts)[]
  errors: string[]
}

export async function processWorkbook(id: string, workbook: string, confirmedRule: string): Promise<ProcessingResult> {
  const result: ProcessingResult = { sheets: [], stats: [], errors: [] }
  try {
    const sheets = await loadOriginal(id, workbook)
    const rule = matchingRules(sheets).find(candidate => candidate.id === confirmedRule)
    if (!rule) throw new Error('Choose and confirm a compatible processing rule.')
    for (const sheet of sheets) {
      const matched = rule.targets.includes(sheet.name)
      const { sheet: processed, ...counts } = matched ? rule.process(sheet) : { sheet, trimmed: 0, removed: 0 }
      result.sheets.push(processed)
      result.stats.push({ name: sheet.name, matched, ...counts })
    }
  } catch (error) {
    result.errors.push(error instanceof Error ? error.message : 'Unable to process this workbook.')
  }
  return result
}

export function changeSummary(stats: ChangeCounts[]) {
  if (stats.some(s => s.calculated !== undefined)) {
    const calculated = stats.reduce((n, s) => n + (s.calculated ?? 0), 0)
    const skipped = stats.reduce((n, s) => n + (s.skipped ?? 0), 0)
    return calculated + (calculated === 1 ? ' row' : ' rows') + ' calculated · ' +
      skipped + (skipped === 1 ? ' row' : ' rows') + ' skipped'
  }
  return stats.reduce((n, s) => n + s.trimmed, 0) + ' cells trimmed · ' +
    stats.reduce((n, s) => n + s.removed, 0) + ' empty rows removed'
}

export function sheetSummary(stat: ProcessingResult['stats'][number]) {
  if (!stat.matched) return stat.name + ' · Unchanged (rule did not match)'
  const skipped = stat.skippedRows ?? []
  return stat.name + ' · ' + changeSummary([stat]) + (skipped.length ?
    '. Unchanged rows: ' + skipped.slice(0, 20).join(', ') + (skipped.length > 20 ? '…' : '') : '')
}
