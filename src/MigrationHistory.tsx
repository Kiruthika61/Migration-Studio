import { useEffect, useState } from 'react'
import { FileSpreadsheet, History, Search } from 'lucide-react'
import { execution } from './execution'
import type { Migration } from './migrations'

const statuses = ['In progress', 'Successful', 'Failed', 'Simulation only']
const approvals = ['Awaiting review', 'Approved', 'Rejected']

export function filterHistory(items: Migration[], search: string, status: string, approval: string) {
  const query = search.trim().toLowerCase()
  return items.filter(item =>
    item.workbook.toLowerCase().includes(query) &&
    (!status || item.status === status) &&
    (!approval || (item.decision ?? 'Awaiting review') === approval)
  )
}

function HistoryRow({ item, now }: { item: Migration; now: number }) {
  const date = new Date(item.startedAt)
  const progress = item.processingError ? 0 : item.status === 'In progress' ? execution(item, now).progress : 100
  const approval = item.decision ?? 'Awaiting review'
  const tone = item.decision === 'Approved' ? 'text-emerald-700' : item.decision === 'Rejected' ? 'text-red-700' : 'text-slate-500'

  return <tr className="hover:bg-blue-50/40">
    <td>
      <a href={'#workspace/' + item.id} className="flex items-center gap-2 font-semibold text-blue-700 hover:underline">
        <FileSpreadsheet size={18} className="shrink-0"/>{item.workbook}
      </a>
    </td>
    <td>
      <time dateTime={date.toISOString()}>
        {date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
        <small className="block">{date.toLocaleTimeString()}</small>
      </time>
    </td>
    <td><span className="badge" data-status={item.status}>{item.status}</span></td>
    <td>
      <a href={'#execution/' + item.id} className="flex items-center gap-2 tabular-nums hover:text-blue-600"
        aria-label={'View execution for ' + item.workbook + ', ' + progress + '%'}>
        <span className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100">
          <span className="block h-full rounded-full bg-blue-600 data-[status=Failed]:bg-red-500 data-[status=Successful]:bg-emerald-500"
            data-status={item.status} style={{ width: progress + '%' }}/>
        </span>
        {progress}%
      </a>
    </td>
    <td><a href={'#reports/' + item.id} className={'hover:underline ' + tone}>{approval}</a></td>
  </tr>
}

export default function MigrationHistory({ items }: { items: Migration[] }) {
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [approval, setApproval] = useState('')
  const [now, setNow] = useState(Date.now)
  const running = items.some(item => item.status === 'In progress')

  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(timer)
  }, [running])

  if (!items.length) return <section className="panel empty px-5 py-24 text-center">
    <History size={36} className="text-blue-600"/>
    <h2>No migrations yet</h2>
    <p>Start a migration to track its progress and review results here.</p>
    <a href="#new" className="primary mt-4">New Migration</a>
  </section>

  const matches = filterHistory(items, search, status, approval)

  return <section className="panel overflow-hidden">
    <div className="row flex-wrap px-6 pt-6">
      <h2>Migration records</h2>
      <p aria-live="polite" className="text-sm font-normal">Showing {matches.length} of {items.length}</p>
    </div>
    <div className="flex flex-wrap items-center gap-3 p-6">
      <div className="relative min-w-0 flex-[2_1_18rem]">
        <Search size={17} className="absolute top-3 left-3 text-slate-500"/>
        <input type="search" aria-label="Search workbook names" placeholder="Search by workbook name"
          className="h-11 w-full rounded-lg border border-slate-200 pr-3 pl-10"
          value={search} onChange={event => setSearch(event.target.value)}/>
      </div>
      <select aria-label="Migration status" className="h-11 flex-auto appearance-auto! px-3!" value={status} onChange={event => setStatus(event.target.value)}>
        <option value="">All migration statuses</option>
        {statuses.map(value => <option key={value}>{value}</option>)}
      </select>
      <select aria-label="Approval status" className="h-11 flex-auto appearance-auto! px-3!" value={approval} onChange={event => setApproval(event.target.value)}>
        <option value="">All approval statuses</option>
        {approvals.map(value => <option key={value}>{value}</option>)}
      </select>
      <button className="font-medium text-blue-600 disabled:text-slate-400" disabled={!search && !status && !approval}
        onClick={() => { setSearch(''); setStatus(''); setApproval('') }}>Reset</button>
    </div>
    {matches.length ? <div className="overflow-x-auto">
      <table aria-label="Migration records" className="min-w-[800px] table-auto! [&_td:not(:first-child)]:whitespace-nowrap">
        <thead><tr>
          <th className="w-[30%]!">Workbook name</th><th>Upload date</th><th>Migration status</th><th>Execution progress</th><th>Approval status</th>
        </tr></thead>
        <tbody>{matches.map(item => <HistoryRow key={item.id} item={item} now={now}/>)}</tbody>
      </table>
    </div> : <div className="empty py-16">
      <h2>No matching migrations</h2>
      <p>Try another workbook name or reset the filters.</p>
    </div>}
  </section>
}
