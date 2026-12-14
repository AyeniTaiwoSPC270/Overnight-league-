import { useLeague } from '../lib/League.jsx'
import { Card, Loading, PageTitle } from '../components/ui.jsx'
import { awardRows, f2 } from '../lib/awardList.js'

export function AwardItem({ r }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2 border-t border-line first:border-t-0">
      <div className="min-w-0">
        <p className="display text-[18px] leading-6">{r.title}</p>
        <p className="text-[13px] text-ink-muted">{r.what}</p>
      </div>
      <div className="text-right shrink-0">
        {r.name ? (<><p className="font-semibold">{r.name}</p><p className="text-[13px] text-lime">{r.detail}</p></>) : <p className="text-ink-muted">Not awarded yet</p>}
      </div>
    </div>
  )
}

export default function Awards() {
  const { awards, error } = useLeague()
  if (!awards) return <Loading error={error} />
  const rows = awardRows(awards)
  return (
    <>
      <PageTitle title="Awards" sub="Updated as results are approved" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Core awards">{rows.filter((r) => r.group === 'Core').map((r) => <AwardItem key={r.title} r={r} />)}</Card>
        <Card title="Banter">{rows.filter((r) => r.group === 'Banter').map((r) => <AwardItem key={r.title} r={r} />)}</Card>
        <Card title="Player of the Round">
          {awards.playerOfRound.length === 0 ? <p className="text-ink-muted">No slot played yet.</p> :
            awards.playerOfRound.map((r) => (
              <div key={r.slot} className="flex justify-between py-2 border-t border-line first:border-t-0">
                <span className="label self-center">Slot {r.slot}</span><span className="font-semibold">{r.name}</span><span className="text-lime">{f2(r.value)}</span>
              </div>))}
        </Card>
        <Card title="Player of the Cycle">
          {awards.playerOfCycle.length === 0 ? <p className="text-ink-muted">No cycle started yet.</p> :
            awards.playerOfCycle.map((r) => (
              <div key={r.cycle} className="flex justify-between py-2 border-t border-line first:border-t-0">
                <span className="label self-center">Cycle {r.cycle}</span><span className="font-semibold">{r.name}</span><span className="text-lime">{f2(r.value)}</span>
              </div>))}
        </Card>
      </div>
    </>
  )
}
