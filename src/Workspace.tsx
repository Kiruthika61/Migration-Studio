import { useEffect, useState } from 'react'
import { Download, FileSpreadsheet, LoaderCircle, PanelsTopLeft, Sheet } from 'lucide-react'
import type { Migration } from './migrations'
import type { Worksheet } from './excelReader'
import { getProcessed } from './excelStorage'
import { verifyExcel } from './excelWorkflow'
import { loadOriginal, sheetSummary, type ProcessingResult } from './excelProcessor'
import { matchingRules, rules, ruleSummary } from './processingRules'

const rowHeight = 30
const columnWidth = 156
const gutter = 76

function WorksheetTable({ sheet, label }: { sheet: Worksheet; label: string }) {
  const [offset, setOffset] = useState({ row: 0, column: 0 })
  const [address, setAddress] = useState('')
  const { columns, cells, rowCount, columnCount } = sheet
  const first = sheet.previewRows[0]
  const selected = cells.get(address)

  // Spacer cells preserve the full scroll range without expanding sparse sheets.
  const visible = columns.slice(offset.column, offset.column + 16)
  const rows = Array.from({ length: Math.min(40, rowCount - offset.row) }, (_, i) => first + offset.row + i)
  const right = columnCount - offset.column - visible.length
  const below = rowCount - offset.row - rows.length

  return <section className="min-w-0">
    <div className="row flex-wrap p-5">
      <h2 className="break-all">{label} · {sheet.name}</h2>
      <p className="font-normal">
        {rowCount > 0 && <span>{columns[0].letter}{first}:{columns[columnCount - 1].letter}{first + rowCount - 1} · </span>}
        {rowCount.toLocaleString()} rows · {columnCount.toLocaleString()} columns
      </p>
    </div>
    {!rowCount ? <div className="empty py-16">This worksheet is empty.</div> : <>
      <div className="border-y border-slate-200 bg-slate-50 px-5 py-3 text-sm break-all" aria-live="polite">
        {address ? <>
          <strong className="mr-3">{address}</strong>
          {selected?.f && <code className="mr-3 text-blue-600">={selected.f}</code>}
          {selected?.f && 'Saved result · '}
          <span className="whitespace-pre-wrap">{selected?.v == null ? (selected?.f ? 'Unavailable' : 'Blank') : selected.w ?? String(selected.v)}</span>
        </> : <p>Select a cell to see its full value and any saved formula.</p>}
      </div>
      <div className="max-h-[min(56vh,720px)] overflow-auto" tabIndex={0} role="region" aria-label="Worksheet data"
        onScroll={({ currentTarget }) => {
          const row = Math.max(0, Math.floor(currentTarget.scrollTop / rowHeight) - 4)
          const column = Math.max(0, Math.floor(currentTarget.scrollLeft / columnWidth) - 2)
          if (row !== offset.row || column !== offset.column) setOffset({ row, column })
        }}>
        <table className="worksheet" aria-label={label + ' ' + sheet.name} style={{ width: gutter + columnCount * columnWidth }}>
          <thead><tr>
            <th style={{ width: gutter }}>Row</th>
            {offset.column > 0 && <th aria-hidden style={{ width: offset.column * columnWidth }}/>}
            {visible.map(col => <th scope="col" key={col.letter} style={{ width: columnWidth }}>{col.letter}</th>)}
            {right > 0 && <th aria-hidden style={{ width: right * columnWidth }}/>}
          </tr></thead>
          <tbody>
            {offset.row > 0 && <tr aria-hidden style={{ height: offset.row * rowHeight }}/>}
            {rows.map(row => <tr key={row}>
              <th scope="row">{row}</th>
              {offset.column > 0 && <td aria-hidden/>}
              {visible.map(({ letter }) => {
                const ref = letter + row
                const cell = cells.get(ref)
                const value = cell?.v != null ? cell.w ?? String(cell.v) : cell?.f ? '=' + cell.f : ''
                return <td key={ref}>
                  <button className="block w-full truncate px-3 text-left hover:bg-blue-50 aria-pressed:bg-blue-100"
                    style={{ height: rowHeight - 1 }} aria-pressed={ref === address}
                    title={ref + ' · ' + value} onClick={() => setAddress(ref)}><span className="whitespace-pre">{value}</span></button>
                </td>
              })}
              {right > 0 && <td aria-hidden/>}
            </tr>)}
            {below > 0 && <tr aria-hidden style={{ height: below * rowHeight }}/>}
          </tbody>
        </table>
      </div>
    </>}
  </section>
}

function ProcessedDownload({ id, workbook, confirmedRule }: Pick<Migration, 'id' | 'workbook' | 'confirmedRule'>) {
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const filename = workbook.replace(/\.xls[mx]$/i, '') + '_Processed.xlsx'

  useEffect(() => {
    let current = true
    let link = ''
    async function prepare() {
      const blob = await verifyExcel({ id, confirmedRule })
      if (!blob) throw new Error('No processing rule was confirmed.')
      if (!current) return
      link = URL.createObjectURL(blob)
      setUrl(link)
    }
    prepare().catch(err => {
      if (!current) return
      setError(err instanceof DOMException && err.name === 'QuotaExceededError'
        ? 'Not enough browser storage. Free up space and retry.'
        : 'Cannot prepare the processed workbook. ' + (err instanceof Error ? err.message : 'Check browser storage and retry.'))
    })
    return () => {
      current = false
      if (link) URL.revokeObjectURL(link)
    }
  }, [id, confirmedRule, attempt])

  return <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
    {error ? <div role="alert" className="text-red-600">{error}{' '}
      <button className="underline" onClick={() => { setError(''); setAttempt(n => n + 1) }}>Retry</button>
    </div> : <p role="status" className="min-w-0 break-all">
      {url ? filename + ' is ready. VBA macros are excluded.' : 'Preparing processed Excel file…'}
    </p>}
    {url ? <a className="primary" href={url} download={filename}><Download size={17}/>Download Processed Excel</a> :
      <button disabled className="primary opacity-50"><Download size={17}/>Download Processed Excel</button>}
  </div>
}

function Workbook({ id, workbook, confirmedRule, validationError, processingError, status }: Migration) {
  const [sheets, setSheets] = useState<Worksheet[]>([])
  const [result, setResult] = useState<ProcessingResult>()
  const [suggested, setSuggested] = useState('')
  const confirmed = rules.find(rule => rule.id === confirmedRule)
  const [active, setActive] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    async function load() {
      const original = await loadOriginal(id, workbook)
      if (!current) return
      const processed = confirmedRule ? await getProcessed(id).catch(() => undefined) : undefined
      if (!current) return
      setSuggested(ruleSummary(matchingRules(original)))
      setResult(processed && !processed.errors.length && processed.sheets.length === original.length &&
        processed.stats.some(stat => stat.matched) ? processed : undefined)
      setSheets(original)
    }
    load().catch(err => {
      if (current) setError(err instanceof Error && !(err instanceof DOMException) ? err.message :
        'Unable to read the saved workbook. Check browser storage permissions or upload a readable copy.')
    })
    return () => { current = false }
  }, [id, workbook, confirmedRule])

  if (error) return <section role="alert" className="panel empty p-10 text-center">
    <h2>Workbook unavailable</h2><p>{error}</p>
    <a href="#new" className="primary mt-3">New Migration</a>
  </section>
  if (!sheets.length) return <div role="status" className="panel empty py-20">
    <LoaderCircle className="motion-safe:animate-spin text-blue-600"/>Loading workbook…
  </div>

  const stats = result?.stats[active]
  return <>
    <section className="panel p-5">
      <div className="row flex-wrap">
        <h2>{suggested}</h2>
        <span className="badge">{confirmedRule ? 'Confirmed · ' + (confirmed?.name ?? confirmedRule) : 'No rule confirmed'}</span>
      </div>
      {confirmedRule ? <>
        <p className="mt-2">{confirmed?.description}</p>
        {(processingError || validationError) && <div className="mt-2 text-red-600" role="alert">{processingError || validationError}</div>}
        {!result && !processingError && <p role="alert">The processed copy is unavailable. Only the original is shown.</p>}
        {stats && <p className="mt-2" role="status">{sheetSummary(stats)}</p>}
        {!!sheets.some(sheet => sheet.formulas.length) && <p>Formula results are saved values and have not been recalculated.</p>}
      </> : <p className="mt-2">No data processing was applied. Start a new migration to confirm a compatible rule.</p>}
      {result && status === 'In progress' && <p className="mt-3" role="status">Download will be available after Excel verification.</p>}
      {result && status === 'Successful' && !processingError && !validationError ? <ProcessedDownload id={id} workbook={workbook} confirmedRule={confirmedRule}/> :
        <button disabled className="primary mt-4 opacity-50"><Download size={17}/>Download Processed Excel</button>}
    </section>
    <div className="panel grid overflow-hidden lg:grid-cols-[15rem_minmax(0,1fr)]">
    <section className="min-w-0 border-b border-slate-200 bg-slate-50/70 p-4 lg:border-r lg:border-b-0">
      <h2 className="mb-4 px-2">Worksheets ({sheets.length})</h2>
      <div className="flex gap-1 overflow-auto lg:max-h-[60vh] lg:flex-col">
        {sheets.map((sheet, i) => <button key={sheet.name} title={sheet.name} aria-pressed={active === i}
          onClick={() => setActive(i)}
          className="flex shrink-0 items-center gap-2 rounded-lg px-3 py-3 hover:bg-blue-50 aria-pressed:bg-blue-100 aria-pressed:text-blue-700">
          <Sheet size={17} className="shrink-0"/><span className="truncate">{sheet.name}</span>
        </button>)}
      </div>
    </section>
    <div key={active} className={'grid min-w-0 grid-cols-1 ' + (result ? 'md:grid-cols-2 md:divide-x divide-slate-200' : '')}>
      <WorksheetTable label={result ? 'Before' : 'Original'} sheet={sheets[active]}/>
      {result && <WorksheetTable label="After" sheet={result.sheets[active]}/>}
    </div>
  </div>
  </>
}

export default function Workspace({ items, item }: { items: Migration[]; item?: Migration }) {

  if (!item) return <section className="panel empty px-5 py-24 text-center">
    <PanelsTopLeft size={36} className="text-blue-600"/>
    <h2>{items.length ? 'Migration unavailable' : 'No migrations yet'}</h2>
    <p>{items.length ? 'Open the latest migration to inspect its workbook.' : 'Start a migration to browse the original worksheets here.'}</p>
    <a className="primary mt-4" href={items.length ? '#workspace' : '#new'}>{items.length ? 'Open latest migration' : 'New Migration'}</a>
  </section>

  return <div className="dashboard">
    <section className="panel flex flex-wrap items-center gap-4 p-6">
      <span className="rounded-xl bg-blue-50 p-3 text-blue-600"><FileSpreadsheet/></span>
      <div className="min-w-0 flex-auto">
        <h2 className="[overflow-wrap:anywhere]">{item.workbook}</h2>
        <p>Original workbook · Read-only</p>
      </div>
      <span className="badge" data-status={item.status}>{item.status}</span>
      {items.length > 1 && <select aria-label="Choose migration" className="max-w-full truncate" value={item.id}
        onChange={event => { location.hash = '#workspace/' + event.target.value }}>
        {items.map(run => <option key={run.id} value={run.id}>{run.workbook} · {new Date(run.startedAt).toLocaleString()}</option>)}
      </select>}
    </section>
    <Workbook key={item.id} {...item}/>
  </div>
}
