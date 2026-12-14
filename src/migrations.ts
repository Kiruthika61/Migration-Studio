import { useMemo, useSyncExternalStore } from 'react'

import { clearWorkbooks, deleteWorkbook, saveProcessed, saveWorkbook } from './excelStorage'
import { processWorkbook } from './excelProcessor'
import { describeError, verifyExcel } from './excelWorkflow'

export type Status = 'In progress' | 'Successful' | 'Failed' | 'Simulation only'
export type Decision = 'Approved' | 'Rejected'
export type Migration = {
  id: string
  workbook: string
  startedAt: number
  status: Status
  decision?: Decision
  speed?: 'Normal' | 'Fast'
  confirmedRule?: string
  processingError?: string
  validationError?: string
  verifiedAt?: number
}

const key = 'migration-studio.migrations.v1'
const changed = 'migration-studio:changed'

function read() {
  return localStorage.getItem(key) ?? '[]'
}

function records(snapshot = read()): Migration[] {
  const items: Migration[] = JSON.parse(snapshot)
  if (!Array.isArray(items) || items.some(item => !item?.id || typeof item.workbook !== 'string' ||
    !Number.isFinite(item.startedAt) || !['Successful', 'Failed', 'Simulation only', 'In progress'].includes(item.status))) {
    throw new Error('Invalid migration history.')
  }
  // Older simulations were marked successful even when no rule ran.
  for (const item of items) {
    if (item.status === 'Successful' && !item.confirmedRule) item.status = 'Simulation only'
  }
  return items
}

function save(items: Migration[]) {
  localStorage.setItem(key, JSON.stringify(items))
  window.dispatchEvent(new Event(changed))
}

export async function startMigration(file: File, speed: Migration['speed'] = 'Normal', confirmedRule?: string) {
  const id = crypto.randomUUID()
  await saveWorkbook(id, file)
  let processingError: string | undefined
  if (confirmedRule) {
    try {
      const result = await processWorkbook(id, file.name, confirmedRule)
      if (result.errors.length) throw new Error(result.errors.join(' '))
      await saveProcessed(id, result)
    } catch (error) {
      processingError = 'Excel processing failed. ' + describeError(error)
    }
  }
  try {
    save([{ id, speed, confirmedRule, processingError, workbook: file.name, startedAt: Date.now(),
      status: processingError ? 'Failed' : 'In progress' }, ...records()])
  } catch (error) {
    await deleteWorkbook(id)
    throw error
  }
  return id
}

export async function finishMigration(run: Migration) {
  let validationError: string | undefined
  if (!run.processingError && run.confirmedRule) {
    try {
      await verifyExcel(run)
    } catch (error) {
      validationError = 'Excel output verification failed. ' + describeError(error)
    }
  }
  const items = records()
  const item = items.find(record => record.id === run.id)
  if (item?.status !== 'In progress') return
  item.validationError = validationError
  item.status = item.processingError || validationError ? 'Failed' : item.confirmedRule ? 'Successful' : 'Simulation only'
  if (item.confirmedRule && item.status === 'Successful') item.verifiedAt = Date.now()
  save(items)
}

export function saveDecision(id: string, decision: Decision) {
  const items = records()
  const item = items.find(record => record.id === id)
  if (!item || item.status === 'In progress') return false
  item.decision = decision
  save(items)
  return true
}

export async function clearMigrations() {
  await clearWorkbooks()
  localStorage.removeItem(key)
  window.dispatchEvent(new Event(changed))
}

function subscribe(update: () => void) {
  window.addEventListener(changed, update)
  window.addEventListener('storage', update)
  return () => {
    window.removeEventListener(changed, update)
    window.removeEventListener('storage', update)
  }
}

function snapshotForDisplay() {
  try { return read() } catch { return null }
}

export function useMigrations() {
  const snapshot = useSyncExternalStore(subscribe, snapshotForDisplay)
  return useMemo(() => {
    try {
      if (snapshot !== null) return { items: records(snapshot), error: '' }
    } catch {
      return { items: [], error: 'Saved migration history is unreadable. Existing data has not been overwritten.' }
    }
    return { items: [], error: 'Browser storage is unavailable. Allow site storage and reload to access your migrations.' }
  }, [snapshot])
}

export function summarize(items: Migration[]) {
  const counts = { Successful: 0, Failed: 0, 'In progress': 0, 'Simulation only': 0 }
  for (const item of items) counts[item.status]++
  const completed = counts.Successful + counts.Failed
  return { ...counts, total: items.length, rate: completed ? Math.round(counts.Successful * 100 / completed) : 0 }
}


