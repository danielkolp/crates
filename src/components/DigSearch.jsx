import { useState } from 'react'
import { DIG_GROUPS, normalizeDigQuery } from '../data/digChoices'

export default function DigSearch({ onDig, onSurprise, isBusy, isCoolingDown, isQuotaExhausted, loadedLane, isDemoMode, trackCount }) {
  const [text, setText] = useState('')
  const [choice, setChoice] = useState('')
  const locked = isBusy || isCoolingDown || isQuotaExhausted
  const query = normalizeDigQuery(text) || choice

  return (
    <section className="panel dig-search space-y-3 px-4 py-4" aria-labelledby="dig-heading">
      <div>
        <h2 id="dig-heading" className="text-lg font-semibold tracking-tight">Dig for records</h2>
        <p className="mt-1 text-sm">Find sample ideas and obscure tracks across genres.</p>
      </div>
      <form className="space-y-2" onSubmit={(event) => {
        event.preventDefault()
        if (!locked && query) onDig(query)
      }}>
        <label className="block">
          <span className="sr-only">Search tracks and sample ideas</span>
          <input className="input-select min-h-11 w-full" type="search" value={text} maxLength={100}
            placeholder="Try 70s soul vocals or Japanese jazz"
            onChange={(event) => { setText(event.target.value); setChoice('') }} />
        </label>
        <div className="flex flex-wrap gap-2">
          <label className="min-w-[10rem] flex-1">
            <span className="sr-only">Choose a crate</span>
            <select className="input-select min-h-11 w-full" value={choice}
              onChange={(event) => { setChoice(event.target.value); setText('') }}>
              <option value="">Choose a crate</option>
              {DIG_GROUPS.map(({ label, entries }) => (
                <optgroup label={label} key={label}>
                  {entries.map(([name, search]) => <option key={search} value={search}>{name}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          <button type="submit" className="ui-raw ui-chip-button min-h-11 px-4 font-bold" disabled={locked || !query}>Dig</button>
          <button type="button" className="ui-raw ui-chip-button min-h-11 px-3" disabled={locked}
            onClick={() => { setText(''); setChoice(''); onSurprise() }}>Surprise me</button>
        </div>
      </form>
      <p className="muted-label" role="status">
        {isBusy ? 'Digging…' : isDemoMode ? 'Demo records' : loadedLane ? `${loadedLane.label} · ${trackCount} found` : 'No dig loaded'}
        {isCoolingDown && ' · Browse this batch while new digs cool down'}
      </p>
    </section>
  )
}
