import { useEffect, useState } from 'react'
import { getOrCreateOutput, getProcessed, getOutput } from './excelStorage'
import { changeSummary, loadOriginal, type ProcessingResult } from './excelProcessor'
import { matchingRules, rules, ruleSummary } from './processingRules'
import type { Migration } from './migrations'

export function describeError(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

function checkSnapshot(result: ProcessingResult | undefined) {
  if (!result) throw new Error('Processed worksheet data is missing from browser storage.')
  if (result.errors.length) throw new Error(result.errors.join(' '))
  if (!result.sheets.length || !result.stats.some(stat => stat.matched) ||
    result.sheets.length !== result.stats.length ||
    result.sheets.some((sheet, i) => sheet.name !== result.stats[i].name ||
      !(sheet.cells instanceof Map) || (sheet.rowCount > 0 && !sheet.cells.size))) {
    throw new Error('Processed worksheet data is incomplete or unreadable.')
  }
  return result
}

// The clock only controls presentation. Read back the committed output before success.
export async function verifyExcel(item: Pick<Migration, 'id' | 'confirmedRule'>) {
  if (!item.confirmedRule) return
  const processed = checkSnapshot(await getProcessed(item.id))
  const { generateWorkbook } = await import('./excelExporter')
  await getOrCreateOutput(item.id, generateWorkbook)
  const blob = await getOutput(item.id)
  if (!blob?.size) throw new Error('The generated Excel file is missing or empty.')
  const { readWorkbook } = await import('./excelReader')
  const output = await readWorkbook(new File([blob], 'output.xlsx'))
  if (output.length !== processed.sheets.length || processed.sheets.some((sheet, index) =>
    sheet.name !== output[index].name || sheet.cells.size !== output[index].cells.size)) {
    throw new Error('The generated workbook has different worksheets or cell counts than the processed data.')
  }
  for (const [index, sheet] of processed.sheets.entries()) {
    for (const [address, cell] of sheet.cells) {
      const actual = output[index].cells.get(address)
      if (actual?.f !== cell.f || actual?.v !== cell.v) {
        throw new Error('Output differs from processed data at ' + sheet.name + '!' + address + '.')
      }
    }
  }
  return blob
}

type Details = {
  loading: boolean
  analysis: string
  operation: string
  corrections: string
  validation: string
  stats?: ProcessingResult['stats']
  error?: string
}

export function useExcelDetails(item: Migration): Details {
  const { id, workbook, confirmedRule, processingError, validationError, verifiedAt } = item
  const [analysis, setAnalysis] = useState('')
  const [stats, setStats] = useState<ProcessingResult['stats']>()
  const [readError, setReadError] = useState('')
  useEffect(() => {
    let current = true
    async function inspect() {
      const sheets = await loadOriginal(id, workbook)
      if (!current) return
      const suggested = ruleSummary(matchingRules(sheets))
      const dimensions = sheets.map(s => s.name + ' (' + s.rowCount + ' × ' + s.columnCount + ')')
      setAnalysis(workbook + ' · ' + sheets.length + ' sheets · ' + dimensions.join(', ') + ' · ' + suggested)
    }
    inspect().catch(err => { if (current) setAnalysis(workbook + ' · ' + describeError(err)) })
    if (confirmedRule && !processingError) {
      getProcessed(id).then(checkSnapshot).then(result => {
        if (current) setStats(result.stats)
      }).catch(err => { if (current) setReadError(describeError(err)) })
    }
    return () => { current = false }
  }, [id, workbook, confirmedRule, processingError])

  const rule = rules.find(r => r.id === confirmedRule)
  const operation = confirmedRule ? 'Confirmed: ' + (rule?.name ?? confirmedRule) + '. ' + (rule?.description ?? '') :
    'Simulation only. No processing rule confirmed.'
  const totals = stats?.filter(s => s.matched)
  const corrections = totals ?
    totals.length + ' sheets processed · ' + changeSummary(totals) :
    !confirmedRule ? 'No changes applied.' : processingError || readError ? 'Statistics unavailable.' : 'Reading statistics…'
  const error = processingError || validationError || readError
  const validation = error || (!confirmedRule ? 'Skipped. No processed output requested.' :
    verifiedAt ? 'Processed data and saved .xlsx reopened successfully at ' + new Date(verifiedAt).toLocaleString() :
    item.status === 'In progress' ? 'Waiting for workbook verification.' : 'No recorded workbook verification.')
  const loading = !analysis || Boolean(confirmedRule && !processingError && !stats && !readError)
  return { analysis: analysis || 'Reading workbook…', operation, corrections, validation, stats, error, loading }
}
