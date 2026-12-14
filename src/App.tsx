import { useEffect, useState } from 'react'
import { Bell, Bot, ClipboardCheck, History, Layers, LayoutDashboard, Menu, PanelsTopLeft, Plus, Settings, X } from 'lucide-react'
import Overview from './Overview'
import AgentExecution, { useExecutionTimers } from './AgentExecution'
import NewMigration from './NewMigration'
import Workspace from './Workspace'
import SettingsPage, { defaults, preferencesKey, readPreferences, type Preferences } from './SettingsPage'
import Reports from './Reports'
import MigrationHistory from './MigrationHistory'
import { useMigrations } from './migrations'
import { hasWorkbook } from './excelStorage'

function WorkbookNotice({ id }: { id: string }) {
  const [message, setMessage] = useState('')
  useEffect(() => {
    let current = true
    hasWorkbook(id).then(found => {
      if (current && !found) setMessage('The original workbook is unavailable in this browser. Upload it again to start a new migration.')
    }).catch(() => {
      if (current) setMessage('Cannot access the original workbook. Check browser storage permissions and reload.')
    })
    return () => { current = false }
  }, [id])
  return message ? <div role="alert" className="mb-5 rounded-lg bg-amber-50 p-4 text-amber-800">{message}</div> : null
}

const pages = [
  ['overview', 'Overview', LayoutDashboard],
  ['new', 'New Migration', Plus],
  ['execution', 'Agent Execution', Bot],
  ['workspace', 'Migration Workspace', PanelsTopLeft],
  ['reports', 'Validation & Reports', ClipboardCheck],
  ['history', 'Migration History', History],
  ['settings', 'Settings', Settings],
] as const

export default function App() {
  const [hash, setHash] = useState(location.hash)
  const [menu, setMenu] = useState(false)
  const [alerts, setAlerts] = useState(false)
  const [preferences, setPreferences] = useState(readPreferences)
  const [preferenceError, setPreferenceError] = useState('')
  const name = preferences.name.trim() || defaults.name
  function update(changes: Partial<Preferences>) {
    const next = { ...preferences, ...changes }
    try {
      localStorage.setItem(preferencesKey, JSON.stringify(next))
      setPreferences(next)
      setPreferenceError('')
    } catch {
      setPreferenceError('Could not save preferences. Check browser storage permissions and free space.')
    }
  }
  useEffect(() => {
    document.documentElement.dataset.theme = preferences.theme
    document.title = name
  }, [preferences.theme, name])
  const { items, error } = useMigrations()
  const timerError = useExecutionTimers(items)
  const warning = error || timerError || (hash === '#settings' && preferenceError)
  const [route, runId] = hash.split('/')
  const selected = runId ? items.find(item => item.id === runId) : items[0]
  const [id, title] = pages.find(([key]) => route === '#' + key) ?? pages[0]

  useEffect(() => {
    const navigate = () => { setHash(location.hash); setMenu(false); setAlerts(false) }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setMenu(false); setAlerts(false) }
    }
    window.addEventListener('hashchange', navigate)
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('hashchange', navigate)
      window.removeEventListener('keydown', escape)
    }
  }, [])

  return <>
    {menu && <button className="shade" aria-label="Close navigation" onClick={() => setMenu(false)} />}
    <aside className={menu ? 'open' : ''}>
      <div className="brand"><span><Layers size={24}/></span><div className="truncate" title={name}>{name}</div>
        <button className="mobile ml-auto" aria-label="Close navigation" onClick={() => setMenu(false)}><X/></button>
      </div>
      <nav aria-label="Main">
        {pages.map(([key, label, Symbol]) =>
          <a key={key} href={'#' + key + (runId && ['workspace', 'execution', 'reports'].includes(key) ? '/' + runId : '')} aria-current={key === id ? 'page' : undefined} onClick={() => setMenu(false)}>
            <Symbol size={19}/>{label}
          </a>)}
      </nav>
    </aside>
    <div className="shell">
      <header>
        <button className="mobile" aria-label="Open navigation" onClick={() => setMenu(true)}><Menu/></button>
        <h1>{title}</h1>
        <button className="bell" aria-label="Notifications" aria-expanded={alerts} onClick={() => setAlerts(!alerts)}><Bell size={21}/></button>
        {alerts && <div className="panel alerts"><strong>Notifications</strong>
          {items.length ? items.slice(0,3).map(item => <p key={item.id}>{item.workbook} · {item.status}</p>) : <p>No notifications yet</p>}
        </div>}
        <div className="profile"><span>AM</span><div>Alex Morgan<small>Administrator</small></div></div>
      </header>
      <main>
        {warning && <div role="alert" className="mb-5 rounded-lg bg-amber-50 p-4 text-amber-800">{warning}</div>}
        {selected && ['execution', 'reports'].includes(id) &&
          <WorkbookNotice key={selected.id} id={selected.id}/>}
        {id === 'overview' ? <Overview items={items}/> :
          id === 'new' ? <NewMigration confirmStart={preferences.confirmStart} speed={preferences.speed}/> :
          id === 'execution' ? <AgentExecution item={selected}/> :
          id === 'workspace' ? <Workspace items={items} item={selected}/> :
          id === 'reports' ? <Reports items={items} item={selected}/> :
          id === 'history' ? <MigrationHistory items={items}/> :
          <SettingsPage preferences={preferences} update={update} count={items.length}/>}
      </main>
    </div>
  </>
}




