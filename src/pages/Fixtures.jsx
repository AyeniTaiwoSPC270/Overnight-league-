import { useLeague } from '../lib/League.jsx'
import { Badge, Card, Countdown, Loading, PageTitle } from '../components/ui.jsx'
import { Link } from 'react-router-dom'
import OddsChips from '../components/OddsChips.jsx'
import Recap from '../components/Recap.jsx'
import { slotSlides } from '../lib/fun.js'
import { useState } from 'react'
import { Play } from 'lucide-react'

/** One match row. Used here and for "Next up" on Home. */
export function MatchRow({ m, nameOf, pending, odds }) {
  const final = m.status === 'final'
  return (
    <div className="border-t border-line first:border-t-0">
    <div className="grid grid-cols-[2rem_1fr_auto_1fr_auto] items-center gap-2 py-2">
      <span className="label">#{m.no}</span>
      <span className="text-right truncate font-semibold">{nameOf(m.home)}</span>
      <span className={`display text-[20px] px-2 min-w-[3.5rem] text-center ${final ? 'text-lime' : 'text-ink-muted'}`}>
        {final ? `${m.hg} – ${m.ag}` : 'v'}
      </span>
      <span className="truncate font-semibold">{nameOf(m.away)}</span>
      <span className="text-right flex flex-col items-end gap-1">{final ? <Badge kind="ft">{m.forfeit ? 'FF' : 'FT'}</Badge> : pending ? <Badge kind="pending">Pending</Badge> : null}<Link to={`/match/${m.id}`} className="label !text-brand-bright" aria-label={`Stats for match ${m.no}`}>Stats</Link></span>
    </div>
    <OddsChips m={m} o={odds} />
    </div>
  )
}

export default function Fixtures() {
  const { data, nameOf, pendingByMatch, oddsFor, finals, error } = useLeague()
  const [recapSlot, setRecapSlot] = useState(null)
  if (!data || !nameOf) return <Loading error={error} />
  const slots = [...new Set(data.matches.map((m) => m.slot))]
  return (
    <>
      <PageTitle title="Fixtures & results" sub={`${data.matches.length} matches · ${slots.length} slots`} />
      <div className="grid gap-4 md:grid-cols-2">
        {slots.map((slot) => {
          const ms = data.matches.filter((m) => m.slot === slot)
          const deadline = ms.some((m) => m.status !== 'final') && data.slots.find((x) => x.slot === slot)?.deadline
          return (
            <Card key={slot} title={`Slot ${slot}`} right={deadline ? <Countdown deadline={deadline} tone={false} /> : `Round ${ms[0].round} · Cycle ${ms[0].cycle}`}>
              {ms.map((m) => <MatchRow key={m.id} m={m} nameOf={nameOf} pending={pendingByMatch.has(m.id)} odds={oddsFor.get(m.id)} />)}
              {ms.every((m) => m.status === 'final') && <button onClick={() => setRecapSlot(slot)} className="label !text-brand-bright inline-flex items-center gap-1 mt-2 h-9"><Play size={14} strokeWidth={2} /> Play the slot recap</button>}
            </Card>
          )
        })}
      </div>
      {recapSlot && <Recap slides={slotSlides(data.players, finals, recapSlot, data.season.name, data.predictions)} title={`Slot ${recapSlot}`} seasonName={data.season.name} onClose={() => setRecapSlot(null)} />}
    </>
  )
}
