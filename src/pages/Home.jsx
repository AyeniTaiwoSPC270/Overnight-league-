import { Link } from 'react-router-dom'
import { useLeague } from '../lib/League.jsx'
import { Badge, Card, Empty, Loading, PageTitle, ScoreStrip } from '../components/ui.jsx'
import LeagueTable from '../components/LeagueTable.jsx'
import { MatchRow } from './Fixtures.jsx'
import { awardRows } from '../lib/awardList.js'
import { Count, Floaters } from '../components/Motion.jsx'

export default function Home() {
  const { data, table, finals, awards, nameOf, pendingByMatch, error } = useLeague()
  if (!data || !table) return <Loading error={error} />

  // Latest result = the most recently approved match.
  const latest = [...finals].sort((a, b) => (b.approvedAt || '').localeCompare(a.approvedAt || '') || b.no - a.no)[0]
  const nextSlot = data.matches.find((m) => m.status !== 'final')?.slot
  const next = data.matches.filter((m) => m.slot === nextSlot)
  const lastFullSlot = Math.max(0, ...data.matches.filter((m) => finals.some((f) => f.slot === m.slot)).map((m) => m.slot))
  const pending = data.submissions
  // Player of the Round shows once every match of a slot has been approved.
  const doneSlots = [...new Set(data.matches.map((m) => m.slot))].filter((sl) => data.matches.filter((m) => m.slot === sl).every((m) => m.status === 'final'))
  const doneSlot = Math.max(0, ...doneSlots)
  const por = awards.playerOfRound.find((r) => r.slot === doneSlot)
  const picked = awardRows(awards).filter((r) => ['Golden Boot', 'Clean Sheet King', 'Giant Killer', 'Wooden Spoon'].includes(r.title))

  return (
    <>
      <PageTitle title={`${data.season.name} · Matchday`} sub={`After slot ${lastFullSlot} of ${data.slots.length} · ${finals.length} of ${data.matches.length} played`} />
      {por && (
        <div className="mo-banner relative overflow-hidden bg-lime text-bg rounded-[6px] p-4 sm:p-5 mb-4 flex flex-wrap items-center justify-between gap-3">
          <Floaters seed={por.slot} color="#0a0d13" />
          <div aria-hidden className="rc-shine absolute inset-0 pointer-events-none" />
          <div className="relative">
            <p className="rc-kicker label !text-bg">Player of the Round · Slot {por.slot}</p>
            <p className="rc-slam display text-[44px] sm:text-[56px] leading-[1] uppercase" style={{ '--d': '0.3s' }}>{por.name}</p>
            <p className="rc-rise font-semibold" style={{ '--d': '0.9s' }}><Count value={por.value} decimals={1} delay={900} ms={1400} /> rating in match {por.matchNo}</p>
          </div>
          <Link to={`/share?card=award&award=por-${por.slot}`} className="rc-pop relative display bg-bg text-ink rounded-[6px] h-11 px-4 tracking-[0.08em] inline-flex items-center" style={{ '--d': '1.1s' }}>Share card</Link>
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2" pad={false}
          title={latest ? `Latest result · Match ${latest.no} · Slot ${latest.slot}` : 'Latest result'} right="Full time">
          <div className="p-4 sm:p-6">
            {latest ? (<>
              <ScoreStrip home={nameOf(latest.home)} away={nameOf(latest.away)} hg={latest.hg} ag={latest.ag} />
              <p className="text-center mt-4"><Link to={`/share?card=result&match=${latest.id}`} className="text-brand-bright inline-flex items-center">Make a share card</Link></p>
            </>) : <Empty>No results yet.</Empty>}
          </div>
        </Card>
        <Card title={nextSlot ? `Next up · Slot ${nextSlot}` : 'Season complete'}>
          {next.length && nextSlot ? next.map((m, i) => <div key={m.id} className="mo-row" style={{ '--d': `${0.3 + i * 0.1}s` }}><MatchRow m={m} nameOf={nameOf} pending={pendingByMatch.has(m.id)} /></div>) : <Empty>All matches played.</Empty>}
        </Card>

        <Card className="lg:col-span-2" title="League table" right={<Link to="/table">Full table</Link>} pad={false}>
          <LeagueTable rows={table} />
        </Card>
        <div className="space-y-4">
          <Card title="Waiting for approval" right={<Badge kind="pending">{pending.length} pending</Badge>}>
            {pending.length === 0 ? <p className="text-ink-muted">Nothing waiting.</p> : pending.map((s) => {
              const m = data.matches.find((x) => x.id === s.matchId)
              return <p key={s.id} className="py-1 text-[14px]">Match {m.no} · Slot {m.slot} · <span className="text-ink-muted">{nameOf(m.home)} v {nameOf(m.away)}</span></p>
            })}
          </Card>
          <Card title="Awards so far" right={<Link to="/awards">All awards</Link>}>
            {picked.map((r, i) => (
              <div key={r.title} style={{ '--d': `${0.4 + i * 0.1}s` }} className="mo-row flex justify-between gap-3 py-1.5 border-t border-line first:border-t-0">
                <span className="label self-center">{r.title}</span>
                <span className="font-semibold text-right">{r.name ?? <span className="text-ink-muted font-normal">-</span>}</span>
              </div>
            ))}
          </Card>
        </div>
      </div>
    </>
  )
}
