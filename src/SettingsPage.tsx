import { Database, SlidersHorizontal, Trash2, Workflow } from 'lucide-react'
import { clearMigrations } from './migrations'
import { useState } from 'react'

export const preferencesKey = 'migration-studio.preferences.v1'
export const defaults = {
  name: 'Migration Studio',
  theme: 'Light',
  confirmStart: false,
  speed: 'Normal' as 'Normal' | 'Fast',
}
export type Preferences = typeof defaults

export function readPreferences(): Preferences {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(preferencesKey) ?? '{}') }
  } catch {
    return defaults
  }
}

type Props = {
  preferences: Preferences
  update: (changes: Partial<Preferences>) => void
  count: number
}

export default function SettingsPage({ preferences, update, count }: Props) {
  const [clearing, setClearing] = useState(false)
  const [clearError, setClearError] = useState(false)
  async function clear() {
    if (!window.confirm('Clear all migration data? This permanently removes original and processed workbooks, generated Excel files stored by this site, migration records and review decisions. Your preferences will be kept.')) return
    setClearing(true)
    setClearError(false)
    try {
      await clearMigrations()
    } catch {
      setClearError(true)
    } finally {
      setClearing(false)
    }
  }

  return <div className="dashboard preferences max-w-5xl">
    <section className="panel">
      <h2><SlidersHorizontal size={20}/>General Preferences</h2>
      <label>Application name
        <input maxLength={40} value={preferences.name} placeholder={defaults.name}
          onChange={e => update({ name: e.target.value })}
          onBlur={() => update({ name: preferences.name.trim() || defaults.name })}/>
      </label>
      <label>Theme
        <select value={preferences.theme} onChange={e => update({ theme: e.target.value })}>
          <option>Light</option><option>Dark</option>
        </select>
      </label>
    </section>
    <section className="panel">
      <h2><Workflow size={20}/>Migration Preferences</h2>
      <label>Default migration behavior
        <select value={preferences.confirmStart ? 'confirm' : 'direct'} onChange={e => update({ confirmStart: e.target.value === 'confirm' })}>
          <option value="direct">Start on button click</option>
          <option value="confirm">Confirm before starting</option>
        </select>
      </label>
      <label>Execution simulation speed
        <select value={preferences.speed} onChange={e => update({ speed: e.target.value === 'Fast' ? 'Fast' : 'Normal' })}>
          <option value="Normal">Normal (24 seconds)</option>
          <option value="Fast">Fast (8 seconds)</option>
        </select>
      </label>
      <p className="pt-3">Changes apply to new migrations. Preferences are saved automatically on this device.</p>
    </section>
    <section className="panel">
      <h2><Database size={20}/>Demo Data Management</h2>
      <p role="status" className="my-4">{count ? 'Clearing data permanently removes original workbooks, migrations and review decisions from this browser.' : 'No migration data to clear.'}</p>
      {clearError && <div role="alert">Could not clear migration data. Check browser storage permissions and try again.</div>}
      <button disabled={!count || clearing} onClick={clear} className="flex items-center gap-2 rounded-lg border border-red-300 px-4 py-3 font-semibold text-red-600 disabled:cursor-not-allowed disabled:opacity-50">
        <Trash2 size={17}/>Clear All Migration Data
      </button>
    </section>
  </div>
}
