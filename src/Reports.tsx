import { useState } from 'react'
import { Check, CircleCheck, CircleX, ClipboardCheck, Download, TriangleAlert, X } from 'lucide-react'
import { useExcelDetails } from './excelWorkflow'
import { sheetSummary } from './excelProcessor'
import { saveDecision, type Decision, type Migration } from './migrations'

const disclaimer = 'Excel results come from browser storage. C# checks are simulated. No code was compiled or executed.'
const compilation = 'Simulated C# compilation passed with no build errors.'

function checksFor(item: Migration) {
  const mismatch = !item.processingError && !item.validationError && item.status === 'Failed'
  return [
    { name: 'Syntax · C# declarations', status: 'Passed', detail: 'Module and method declarations use valid syntax.' },
    { name: 'Syntax · Event handlers', status: 'Passed', detail: 'The reset handler matches the expected signature.' },
    { name: 'Business logic · Order totals', status: 'Passed', detail: 'A zero quantity returns a zero total.' },
    { name: 'Business logic · Shipping', status: mismatch ? 'Failed' : 'Passed',
      detail: mismatch ? 'Shipping.DeliveryFee returned 5 instead of 0 for an order of 100.' : 'Free delivery starts at an order total of 100.' },
    { name: 'Code quality · Naming', status: 'Passed', detail: 'Public methods follow C# naming conventions.' },
    { name: 'Code quality · Constants', status: 'Warning', detail: 'Replace the hardcoded delivery threshold in Shipping.cs with a named constant.' },
  ]
}

const styles = {
  Passed: 'bg-emerald-50 text-emerald-700',
  Failed: 'bg-red-50 text-red-700',
  Warning: 'bg-amber-50 text-amber-800',
}

function Results({ item }: { item: Migration }) {
  const [error, setError] = useState(false)
  const details = useExcelDetails(item)
  const lines = details.stats?.map(sheetSummary) ?? []
  const checks = checksFor(item)
  const issues = checks.filter(check => check.status !== 'Passed')
  const count = (status: string) => checks.filter(check => check.status === status).length
  const summary = { 'Total checks': checks.length, Passed: count('Passed'), Failed: count('Failed'), Warnings: count('Warning') }
  const decision = item.decision ?? 'Awaiting review'
  const report = [
    'Migration Studio | Validation report', disclaimer, '',
    'Workbook: ' + item.workbook, 'Migration ID: ' + item.id,
    'Started: ' + new Date(item.startedAt).toISOString(),
    'Migration status: ' + item.status, 'Review: ' + decision,
    '', 'Excel processing', details.analysis, details.operation, details.corrections, ...lines, details.validation,
    '', 'Simulated C# checks', compilation,
    '', 'Simulated check summary', ...Object.entries(summary).map(([label, value]) => label + ': ' + value),
    '', 'Validation checks', ...checks.map(c => c.status + ' | ' + c.name + ' | ' + c.detail),
    '', 'Errors and warnings', ...issues.map(c => (c.status === 'Failed' ? 'Error' : 'Warning') + ' | ' + c.detail),
  ].join('\r\n')

  function review(value: Decision) {
    try {
      setError(!saveDecision(item.id, value))
    } catch {
      setError(true)
    }
  }

  return <>
    <section className="panel p-5 [overflow-wrap:anywhere]">
      <h2>Excel processing results</h2>
      <p className="mt-2">{details.analysis}</p>
      <p>{details.operation}</p>
      <strong className="my-3 block">{details.corrections}</strong>
      {lines.map(line => <p key={line}>{line}</p>)}
      <div className="mt-3 font-medium" role={details.error ? 'alert' : 'status'}>
        {details.validation}
      </div>
    </section>
    <div className="row flex-wrap">
      <h2>Simulated validation summary</h2>
      {details.loading ? <p role="status">Preparing report…</p> : <a className="primary" download={item.workbook + '-validation.txt'}
        href={'data:text/plain;charset=utf-8,' + encodeURIComponent(report)}>
        <Download size={17}/>Download Report
      </a>}
    </div>
    <div className="metrics">
      {Object.entries(summary).map(([name, value]) =>
        <div key={name} className="panel metric"><div><p>{name}</p><strong>{value}</strong></div></div>)}
    </div>
    <div className="charts">
      <section className="panel min-w-0 divide-y divide-slate-100">
        <div className="p-5">
          <h2>Simulated C# checks</h2>
          <p className="mt-2 flex items-center gap-2"><CircleCheck size={17} className="shrink-0 text-emerald-600"/>{compilation}</p>
        </div>
        {checks.map(check => <div key={check.name} className="row px-5 py-4">
          <span>{check.name}</span>
          <span className={'rounded-full px-3 py-1 text-sm ' + styles[check.status as keyof typeof styles]}>{check.status}</span>
        </div>)}
      </section>
      <div className="dashboard min-w-0 content-start">
        <section className="panel p-5">
          <h2>Simulated issues</h2>
          {issues.map(issue => <div key={issue.name} className="mt-4 flex gap-3">
            {issue.status === 'Failed' ? <CircleX className="shrink-0 text-red-600" size={19}/> : <TriangleAlert className="shrink-0 text-amber-600" size={19}/>}
            <div><strong>{issue.status === 'Failed' ? 'Error' : 'Warning'}</strong><p>{issue.detail}</p></div>
          </div>)}
        </section>
        <section className="panel p-5">
          <h2>Review decision</h2>
          <p role="status" className="mt-2">{decision}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button className="primary disabled:opacity-50" disabled={decision === 'Approved'} onClick={() => review('Approved')}><Check size={17}/>Approve</button>
            <button className="flex items-center gap-2 rounded-lg border border-red-200 px-4 py-2 text-red-700 hover:bg-red-50 disabled:opacity-50" disabled={decision === 'Rejected'} onClick={() => review('Rejected')}><X size={17}/>Reject</button>
          </div>
          {error && <div role="alert" className="mt-3 text-red-700">Unable to save your decision. Please try again.</div>}
        </section>
      </div>
    </div>
  </>
}

export default function Reports({ items, item }: { items: Migration[]; item?: Migration }) {
  if (!item) return <section className="panel empty py-24">
    <ClipboardCheck size={36} className="text-blue-600"/>
    <h2>{items.length ? 'Report unavailable' : 'No migrations yet'}</h2>
    <a className="primary mt-4" href={items.length ? '#reports' : '#new'}>{items.length ? 'Open latest migration' : 'New Migration'}</a>
  </section>

  return <div className="dashboard">
    <section className="panel flex flex-wrap items-center gap-4 p-6">
      <ClipboardCheck className="text-blue-600" size={30}/>
      <div className="min-w-0 flex-auto">
        <h2 className="[overflow-wrap:anywhere]">{item.workbook}</h2>
        <p>{disclaimer}</p>
      </div>
      <span className="badge" data-status={item.status}>{item.status}</span>
      {items.length > 1 && <select className="max-w-full truncate" aria-label="Choose migration" value={item.id}
        onChange={event => { location.hash = '#reports/' + event.target.value }}>
        {items.map(run => <option key={run.id} value={run.id}>{run.workbook} · {new Date(run.startedAt).toLocaleString()}</option>)}
      </select>}
    </section>
    {item.status === 'In progress' ? <section className="panel empty px-5 py-16 text-center">
      <h2>Validation in progress</h2>
      <p>Results and review actions will appear when the simulation finishes.</p>
      <a href={'#execution/' + item.id} className="mt-3 text-blue-600">View agent execution</a>
    </section> : <Results key={item.id} item={item}/>}
  </div>
}

