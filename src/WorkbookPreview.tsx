import { useState } from 'react'
import type { Worksheet } from './excelReader'

export default function WorkbookPreview({ sheets }: { sheets: Worksheet[] }) {
  const [selected, setSelected] = useState(0)
  const sheet = sheets[selected]
  return <section className="mt-6 min-w-0">
    <div className="row flex-wrap">
      <h2>Workbook inspection</h2>
      <select className="max-w-full appearance-auto! px-3!" aria-label="Preview worksheet"
        value={selected} onChange={e => setSelected(Number(e.target.value))}>
        {sheets.map((s, i) => <option key={s.name} value={i}>{s.name} ({s.rowCount} × {s.columnCount})</option>)}
      </select>
    </div>
    <div className="my-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
      {Object.entries({ Worksheets: sheets.length, Rows: sheet.rowCount, Columns: sheet.columnCount, Formulas: sheet.formulas.length }).map(([label, value]) =>
        <div key={label} className="rounded-lg bg-slate-50 p-3"><p>{label}</p><strong className="text-xl">{value}</strong></div>)}
    </div>
    {!sheet.rowCount ? <p>This worksheet is empty.</p> : <>
      <p className="mb-3 text-sm">Counts cover the used range. The first populated row is shown as headings. Previewing up to six populated rows and eight columns.</p>
      <div className="overflow-x-auto">
        <table className="table-auto! text-sm">
          <thead><tr><th className="w-12!">Row</th>
            {sheet.columns.slice(0, 8).map(col => <th key={col.letter} className="min-w-32">{col.letter}</th>)}
          </tr></thead>
          <tbody>{sheet.previewRows.map((row, i) => <tr key={row} className={i === 0 ? 'font-semibold' : ''}>
            <td>{row}</td>
            {sheet.columns.slice(0, 8).map(({ letter }) => {
              const cell = sheet.cells.get(letter + row)
              return <td key={letter}>
                <div className="max-w-64 truncate">{cell?.v == null ? (cell?.f ? 'No cached result' : '') : cell.w ?? String(cell.v)}</div>
                {cell?.f && <div className="max-w-64 truncate font-mono text-blue-600" title={cell.f}>={cell.f}</div>}
              </td>
            })}
          </tr>)}</tbody>
        </table>
      </div>
      {!!sheet.formulas.length && <details className="mt-4">
        <summary className="cursor-pointer font-medium">Formulas and saved results (first 10)</summary>
        <p>Saved results may be outdated. Formulas are not recalculated.</p>
        {sheet.formulas.slice(0, 10).map(address => {
          const cell = sheet.cells.get(address)!
          return <div className="mt-2 break-all font-mono text-sm" key={address}>{address} · ={cell.f} → {cell.v == null ? 'No cached result' : cell.w ?? String(cell.v)}</div>
        })}
      </details>}
    </>}
  </section>
}
