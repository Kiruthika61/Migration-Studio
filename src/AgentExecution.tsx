import { useEffect, useState } from 'react'
import { Bot, CircleCheck, CircleDashed, CircleX, FileSpreadsheet, LoaderCircle, Terminal } from 'lucide-react'
import { finishMigration, type Migration } from './migrations'
import { duration, execution } from './execution'
import { useExcelDetails } from './excelWorkflow'

// Keep completion independent of which page is open.
export function useExecutionTimers(items: Migration[]) {
  const [error, setError] = useState('')
  useEffect(() => {
    setError('')
    const timers = items.filter(item => item.status === 'In progress').map(item =>
      window.setTimeout(() => finishMigration(item).catch(() =>
        setError('Could not save the final status. Check browser storage and reload to retry.')),
        Math.max(0, item.startedAt + duration(item) - Date.now()))
    )
    return () => timers.forEach(timer => window.clearTimeout(timer))
  }, [items])
  return error
}

function StageIcon({ status }: { status: string }) {
  if (status === 'Completed') return <CircleCheck className="text-emerald-600"/>
  if (status === 'Failed') return <CircleX className="text-red-600"/>
  if (status === 'Running') return <LoaderCircle className="motion-safe:animate-spin text-blue-600"/>
  return <CircleDashed className="text-slate-400"/>
}

export default function AgentExecution({ item }: { item?: Migration }) {
  if (!item) return <section className="panel empty py-24">
    <Bot size={36} className="text-blue-600"/>
    <h2>No migration selected</h2>
    <p>Choose a workbook to start the simulation.</p>
    <a href="#new" className="primary mt-4">New Migration</a>
  </section>
  return <Run key={item.id} item={item}/>
}

function Run({ item }: { item: Migration }) {
  const details = useExcelDetails(item)
  const facts = [details.analysis, details.operation, details.corrections, details.validation]
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (item.status !== 'In progress') return
    const timer = window.setInterval(() => setNow(Date.now()), 200)
    return () => window.clearInterval(timer)
  }, [item.status])

  const { stages, logs, active, progress } = execution(item, now)
  const failed = item.status === 'Failed'
  const bar = active ? 'bg-blue-600' : failed ? 'bg-red-500' : item.verifiedAt ? 'bg-emerald-500' : 'bg-slate-400'

  return <div className="dashboard">
    <section className="panel p-6">
      <div className="flex flex-wrap items-center gap-4">
        <span className="rounded-xl bg-blue-50 p-3 text-blue-600"><FileSpreadsheet/></span>
        <div className="min-w-0 flex-auto">
          <p className="text-sm">Simulated agent timeline · Excel details from saved workbook data</p>
          <h2 className="[overflow-wrap:anywhere]">{item.workbook}</h2>
        </div>
        <span className="badge" data-status={item.status}>{item.status}</span>
      </div>
      <div className="row mt-6 mb-2">
        <span role="status">{active ? 'Running · ' + active : failed ? 'Migration failed' : item.verifiedAt ? 'Workbook verified' : 'Simulation completed'}</span>
        <span>{progress}%</span>
      </div>
      <div role="progressbar" aria-label="Overall progress" aria-valuenow={progress} className="h-2.5 overflow-hidden rounded-full bg-slate-100">
        <div className={'h-full transition-all ' + bar} style={{ width: progress + '%' }}/>
      </div>
    </section>
    {details.error && <div role="alert" className="rounded-lg bg-red-50 p-4 text-red-700">{details.error}</div>}
    <div className="metrics">
      {stages.map(({ name, status }, i) => <section key={name}
        className={'panel p-5 ' + (status === 'Running' ? 'ring-2 ring-blue-500' : '')}>
        <div className="row mb-4"><p className="text-sm">Stage {i + 1}</p><StageIcon status={status}/></div>
        <h2>{name}</h2>
        <p className={status === 'Running' ? 'text-blue-600!' : ''}>{status}</p>
        <p className="mt-3 max-h-44 overflow-auto text-sm [overflow-wrap:anywhere]">{facts[i]}</p>
      </section>)}
    </div>
    <section className="panel overflow-hidden">
      <div className="row px-6 py-5">
        <h2 className="flex items-center gap-3"><Terminal size={19}/>Simulated execution logs</h2>
        <p className="text-sm font-normal">Newest first</p>
      </div>
      <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 border-t border-slate-100">
        {logs.reverse().map(({ offset, name, message }) => <div key={offset}
          className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 px-6 py-3 sm:grid-cols-[7rem_11rem_1fr]">
          <time className="font-mono text-slate-500">{new Date(item.startedAt + offset).toLocaleTimeString('en-GB')}</time>
          <strong className="font-medium text-blue-700">{name}</strong>
          <span className="col-span-2 sm:col-span-1">{message}</span>
        </div>)}
      </div>
    </section>
  </div>
}

