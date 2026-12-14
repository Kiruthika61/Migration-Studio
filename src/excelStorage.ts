const storeName = 'workbooks'

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('migration-studio', 1)
    request.onupgradeneeded = () => request.result.createObjectStore(storeName)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function run<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await openDatabase()
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(storeName, mode)
      const request = operation(transaction.objectStore(storeName))
      // A successful request can still be rolled back before commit.
      transaction.oncomplete = () => resolve(request.result)
      transaction.onabort = () => reject(transaction.error)
    })
  } finally {
    db.close()
  }
}

export function saveWorkbook(id: string, file: Blob) {
  return run('readwrite', store => store.put(file, id))
}

export function getWorkbook(id: string): Promise<Blob | undefined> {
  return run('readonly', store => store.get(id))
}

export async function hasWorkbook(id: string) {
  return (await run('readonly', store => store.count(id))) > 0
}

// Composite keys keep processed snapshots separate from original Blob keys.
export function saveProcessed(id: string, result: import('./excelProcessor').ProcessingResult) {
  return run('readwrite', store => {
    store.delete([id, 'output'])
    return store.put(result, [id, 'processed'])
  })
}

export function getProcessed(id: string): Promise<import('./excelProcessor').ProcessingResult | undefined> {
  return run('readonly', store => store.get([id, 'processed']))
}

export function getOutput(id: string): Promise<Blob | undefined> {
  return run('readonly', store => store.get([id, 'output']))
}

// One transaction serializes competing downloads, including across browser tabs.
export async function getOrCreateOutput(id: string, generate: (result: import('./excelProcessor').ProcessingResult) => Blob) {
  let output: Blob | undefined
  let failure: unknown
  await run('readwrite', store => {
    const lookup = store.get([id, 'output'])
    lookup.onsuccess = () => {
      output = lookup.result
      if (output) return
      const snapshot = store.get([id, 'processed'])
      snapshot.onsuccess = () => {
        try {
          if (!snapshot.result) throw new Error('The processed workbook is unavailable.')
          output = generate(snapshot.result)
          store.put(output, [id, 'output'])
        } catch (error) {
          failure = error
        }
      }
    }
    return lookup
  })
  if (failure) throw failure
  if (!output) throw new Error('Could not prepare the processed workbook.')
  return output
}

export function deleteWorkbook(id: string) {
  return run('readwrite', store => {
    store.delete([id, 'output'])
    store.delete([id, 'processed'])
    return store.delete(id)
  })
}

export function clearWorkbooks() {
  return run('readwrite', store => store.clear())
}
