import type { Migration } from './migrations'

const agents = [
  { name: 'Analysis Agent', message: 'Review workbook structure and rule suggestion' },
  { name: 'Migration Agent', message: 'Review the confirmed processing operation' },
  { name: 'Correction Agent', message: 'Review worksheet changes' },
  { name: 'Validation Agent', message: 'Review processed data and Excel output' },
]

export function duration(item: Migration) {
  return agents.length * (item.speed === 'Fast' ? 2000 : 6000)
}

export function execution(item: Migration, now: number) {
  const total = duration(item)
  const stageTime = total / agents.length
  const finished = item.status !== 'In progress'
  const elapsed = finished ? total : Math.max(0, Math.min(now - item.startedAt, total - 1))
  const current = Math.floor(elapsed / stageTime)
  const stages = agents.map(({ name }, index) => {
    if (item.processingError && index === 1) return { name, status: 'Failed' }
    if (item.processingError && index > 1) return { name, status: 'Skipped' }
    if (item.status === 'Failed' && index === agents.length - 1) return { name, status: 'Failed' }
    const status = index < current ? 'Completed' : index === current ? 'Running' : 'Pending'
    return { name, status }
  })
  const logs = agents.map(({ name, message }, index) => ({
    name, offset: index * stageTime,
    message: !item.confirmedRule && index > 0 ? 'Simulation only. No Excel operation requested.' : message,
  })).filter(entry => entry.offset <= elapsed)
  if (item.processingError) return {
    stages, active: undefined, progress: 0,
    logs: [{ name: 'Migration Agent', offset: 0, message: item.processingError }],
  }
  if (finished) logs.push({
    name: 'Validation Agent', offset: total,
    message: item.validationError ||
      (item.status === 'Failed' ? 'Run failed.' : item.verifiedAt ? 'Excel verification completed.' : 'Simulation ended.'),
  })
  return { stages, logs, active: agents[current]?.name, progress: Math.floor(elapsed * 100 / total) }
}


