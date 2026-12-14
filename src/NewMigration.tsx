import { useRef, useState } from 'react'
import { ArrowRight, CloudUpload, FileSpreadsheet, FolderOpen, Trash2 } from 'lucide-react'
import WorkbookPreview from './WorkbookPreview'
import type { Worksheet } from './excelReader'
import type { Preferences } from './SettingsPage'
import { startMigration } from './migrations'
import { matchingRules, suggestedRule, ruleSummary } from './processingRules'

function fileSize(bytes: number) {
  if (bytes < 1024) return bytes + ' bytes'
  if (bytes < 1024 ** 2) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / 1024 ** 2).toFixed(2) + ' MB'
}

export default function NewMigration({ confirmStart, speed }: Pick<Preferences, 'confirmStart' | 'speed'>) {
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const starting = useRef(false)

  const [sheets, setSheets] = useState<Worksheet[]>([])
  const [matches, setMatches] = useState<ReturnType<typeof matchingRules>>([])
  const [choice, setChoice] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const selectedRule = matches.find(rule => rule.id === choice)
  const request = useRef(0)

  function reset() {
    request.current++
    setFile(null)
    setSheets([])
    setMatches([])
    setChoice('')
    setConfirmed(false)
    setError('')
  }

  async function select(files: FileList | null) {
    if (starting.current || !files?.length) return
    reset()
    const current = request.current
    const selected = files[0]
    if (files.length !== 1 || !/\.xls[mx]$/i.test(selected.name)) {
      setError('Choose one Excel workbook (.xlsx or .xlsm).')
      return
    }
    setFile(selected)
    try {
      const { readWorkbook } = await import('./excelReader')
      const inspection = await readWorkbook(selected)
      if (current !== request.current) return
      const options = matchingRules(inspection)
      setSheets(inspection)
      setMatches(options)
      setChoice(options.length ? suggestedRule(options)?.id ?? 'choose' : '')
    } catch (err) {
      if (current === request.current) setError(err instanceof Error ? err.message : 'Unable to inspect this file.')
    }
  }

  async function start() {
    if (starting.current || !file || !sheets.length || (choice && !confirmed)) return
    const action = selectedRule ? 'Apply ' + selectedRule.name + ' to a copy of ' : 'Run the simulation only for '
    if (confirmStart && !window.confirm(action + file.name + '?')) return
    starting.current = true
    setSaving(true)
    setError('')
    try {
      const id = await startMigration(file, speed, confirmed ? selectedRule?.id : undefined)
      if (input.current) location.hash = '#execution/' + id
    } catch (err) {
      setError(err instanceof Error && !(err instanceof DOMException) ? err.message :
        'Could not save the workbook and migration. Check browser storage permissions and available space.')
      starting.current = false
      setSaving(false)
    }
  }

  return <div className="dashboard max-w-5xl">
    <div className="intro">
      <h2>Upload workbook</h2>
      <p>Inspect a workbook and choose a processing rule. Agent activity is simulated. VBA macros are not run or converted.</p>
    </div>
    <section className="panel p-5 sm:p-8">
      <input hidden type="file" accept=".xlsm,.xlsx" ref={input} onChange={event => {
        select(event.currentTarget.files)
        event.currentTarget.value = ''
      }}/>
      <div className="rounded-xl border-2 border-dashed border-blue-200 bg-blue-50/40 p-6 sm:p-10"
        onDragOver={event => event.preventDefault()}
        onDrop={event => {
          event.preventDefault()
          select(event.dataTransfer.files)
        }}>
        {file ? <div className="flex flex-wrap items-center gap-5">
          <FileSpreadsheet size={36} className="text-emerald-600"/>
          <div className="min-w-0 flex-auto [overflow-wrap:anywhere]" aria-live="polite">
            <h2>{file.name}</h2>
            <p>{/\.xlsm$/i.test(file.name) ? 'Excel macro-enabled workbook' : 'Excel workbook'} · {fileSize(file.size)}</p>
            <p className="text-sm">Last modified {new Date(file.lastModified).toLocaleString()}</p>
          </div>
          <div className="flex gap-5 font-semibold">
            <button disabled={saving} className="text-blue-600" onClick={() => input.current?.click()}>Replace</button>
            <button disabled={saving} className="flex items-center gap-2 text-red-600" onClick={reset}><Trash2 size={16}/>Remove</button>
          </div>
        </div> : <div className="grid justify-items-center gap-2 text-center">
          <CloudUpload size={46} className="mb-3 text-blue-600"/>
          <h2>Drop your workbook here</h2>
          <p>One .xlsx or .xlsm file at a time</p>
          <button className="mt-4 flex items-center gap-2 rounded-lg border border-blue-200 bg-white px-5 py-3 font-semibold text-blue-600 hover:border-blue-500"
            onClick={() => input.current?.click()}><FolderOpen size={18}/>Browse files</button>
        </div>}
      </div>
      {file && !error && !sheets.length && <p className="mt-4" role="status">Reading workbook…</p>}
      {!!sheets.length && <WorkbookPreview sheets={sheets}/>}
      {!!sheets.length && <fieldset disabled={saving} className="mt-6 min-w-0 rounded-xl bg-slate-50 p-5">
        <h2>Processing rule</h2>
        {matches.length ? <>
          <p className="my-2">{ruleSummary(matches)}{choice === 'choose' && '. Choose one rule for this migration.'}</p>
          <select className="max-w-full appearance-auto! px-3!" aria-label="Processing rule" value={choice}
            onChange={event => { setChoice(event.target.value); setConfirmed(false) }}>
            {!suggestedRule(matches) && <option disabled value="choose">Choose a rule</option>}
            {matches.map(rule => <option key={rule.id} value={rule.id}>{rule.name}</option>)}
            <option value="">Simulation only</option>
          </select>
          {selectedRule ? <>
            <p className="mt-3">{selectedRule.description}</p>
            {selectedRule.calculation && <p>Rows with missing products or invalid inputs keep their original output values.</p>}
            <p className="my-2 break-words">Applies to {selectedRule.targets.join(', ')}. Other sheets stay unchanged.</p>
            <label className="gap-2 text-sm!">
              <input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)}/>
              Confirm {selectedRule.name} on a copy when I start the migration
            </label>
          </> : choice === 'choose' ? matches.filter(rule => !rule.generic).map(rule =>
            <p className="mt-2 break-words" key={rule.id}>{rule.name} · {rule.targets.join(', ')}</p>
          ) : <p className="mt-2">No data processing will run.</p>}
        </> : <p>No matching rule is available. You can still run the simulation and inspect the original workbook.</p>}
      </fieldset>}
      {error && <div role="alert" className="mt-3 text-red-700">{error}</div>}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm">Starting a migration saves the original workbook in this browser.</p>
        <button className="primary font-semibold disabled:cursor-not-allowed disabled:opacity-50"
          disabled={saving || !sheets.length || (!!choice && !confirmed)} onClick={start}>{saving ? 'Preparing migration…' : 'Start Migration'} <ArrowRight size={17}/></button>
      </div>
    </section>
  </div>
}



