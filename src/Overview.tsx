import { useState } from 'react'
import { ArrowRight, CalendarDays, ChevronDown, CircleCheck, CircleX, Files, FileSpreadsheet, Percent, Plus, type LucideIcon } from 'lucide-react'
import { summarize, type Migration, type Status } from './migrations'

type Data = { items: Migration[] }
const colors: Record<Status, string> = { Successful: '#10b981', Failed: '#f15b65', 'In progress': '#316ff5', 'Simulation only': '#8794aa' }

function Metric({ label, value, icon: Icon, tone }: { label: string; value: number | string; icon: LucideIcon; tone: string }) {
  return <section className="panel metric">
    <div><p>{label}</p><strong>{value}</strong></div>
    <span className={tone}><Icon size={23}/></span>
  </section>
}

function Activity({ items }: Data) {
  const [range, setRange] = useState(7)
  const today = new Date()
  const days = Array.from({ length: range }, (_, i) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - range + 1 + i)
    return { date, count: 0 }
  })
  const buckets = new Map(days.map(day => [day.date.toDateString(), day]))
  for (const item of items) {
    const day = buckets.get(new Date(item.startedAt).toDateString())
    if (day) day.count++
  }
  const step = Math.max(1, Math.ceil(Math.max(...days.map(day => day.count)) / 4))
  const points = days.map(({ date, count }, i) => ({
    x: i * 100 / (range - 1), y: 100 - count * 25 / step, count,
    label: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  }))
  const line = points.map(p => p.x + ',' + p.y).join(' ')
  return <section className="panel chart">
    <div className="row"><h2>Migration activity</h2>
      <label><CalendarDays size={15}/><select aria-label="Activity period" value={range} onChange={e => setRange(Number(e.target.value))}>
        <option value="7">Last 7 days</option><option value="30">Last 30 days</option>
      </select><ChevronDown size={14}/></label>
    </div>
    <div className="plot" aria-label="Migrations started per day">
      {[4,3,2,1,0].map(n => <div className="gridline" key={n} style={{ bottom: n * 25 + '%' }}><span>{n * step}</span></div>)}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="area" x2="0" y2="1"><stop stopColor="#307afa" stopOpacity=".22"/><stop offset="1" stopColor="#307afa" stopOpacity=".01"/></linearGradient></defs>
        <polygon points={'0,100 ' + line + ' 100,100'} fill="url(#area)"/>
        <polyline points={line} stroke="#3478f6" strokeWidth="2.5" vectorEffect="non-scaling-stroke" fill="none"/>
      </svg>
      {points.map(({x,y,label,count}, i) => <div key={label} className="day" style={{left: x + '%'}}>
        <i style={{top: y + '%'}} title={label + ' · ' + count}/><span className="sr-only">{label} · {count}</span>
        {(range === 7 || [0,6,12,18,24,29].includes(i)) && <span className="tick">{label}</span>}
      </div>)}
    </div>
  </section>
}

function Distribution({ stats }: { stats: ReturnType<typeof summarize> }) {
  let end = 0
  const statuses = (Object.keys(colors) as Status[]).filter(status => status !== 'Simulation only' || stats[status])
  const segments = statuses.map(status => {
    const start = end
    end += stats[status] * 100 / (stats.total || 1)
    return colors[status] + ' ' + start + '% ' + end + '%'
  })
  return <section className="panel chart">
    <div className="row"><h2>Migration status</h2></div>
    <div className="distribution">
      <div className="ring" style={{ background: stats.total ? 'conic-gradient(' + segments.join(',') + ')' : '#eaf0f8' }}>
        <div><strong>{stats.total}</strong><p>Total</p></div>
      </div>
      <ul>{statuses.map(status => <li key={status}><i style={{background: colors[status]}}/>{status}<b>{stats[status]}</b></li>)}</ul>
    </div>
  </section>
}

function Recent({items}: Data) {
  return <section className="panel overflow-hidden">
    <div className="row px-6 py-5"><h2>Recent migrations</h2><a href="#history" className="flex items-center gap-2 text-blue-600">View all <ArrowRight size={16}/></a></div>
    <table>
      <thead><tr><th>Workbook name</th><th>Date</th><th>Status</th></tr></thead>
      <tbody>{items.slice(0,5).map(item => <tr key={item.id}>
        <td><FileSpreadsheet size={17} className="inline mr-2 text-blue-600"/>{item.workbook}</td>
        <td>{new Date(item.startedAt).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})}</td>
        <td><span className="badge" data-status={item.status}>{item.status}</span></td>
      </tr>)}</tbody>
    </table>
    {!items.length && <div className="empty py-8">
      <span className="bg-blue-50 text-blue-600 rounded-xl p-3"><FileSpreadsheet size={25}/></span>
      <strong>No migrations yet</strong><p>Your recent migrations will appear here.</p>
    </div>}
  </section>
}

export default function Overview({items}: Data) {
  const stats = summarize(items)
  return <div className="dashboard">
    <div className="row intro">
      <div><h2>Migration dashboard</h2><p>Monitor migration activity, outcomes, and progress.</p></div>
      <a className="primary" href="#new"><Plus size={18}/>New Migration</a>
    </div>
    <div className="metrics">
      <Metric label="Total Migrations" value={stats.total} icon={Files} tone="bg-blue-50 text-blue-600"/>
      <Metric label="Successful Migrations" value={stats.Successful} icon={CircleCheck} tone="bg-emerald-50 text-emerald-600"/>
      <Metric label="Failed Migrations" value={stats.Failed} icon={CircleX} tone="bg-red-50 text-red-500"/>
      <Metric label="Success Rate" value={stats.rate + '%'} icon={Percent} tone="bg-violet-50 text-violet-600"/>
    </div>
    <div className="charts"><Activity items={items}/><Distribution stats={stats}/></div>
    <Recent items={items}/>
  </div>
}
