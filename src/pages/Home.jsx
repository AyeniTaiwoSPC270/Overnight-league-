import { Link } from 'react-router-dom'
import { useLeague } from '../lib/League.jsx'
import { Badge, Card, Empty, Loading, PageTitle, ScoreStrip } from '../components/ui.jsx'
import LeagueTable from '../components/LeagueTable.jsx'
import { MatchRow } from './Fixtures.jsx'
import { awardRows } from '../lib/awardList.js'

export default function Home() {
  const { data, table, finals, awards, nameOf, pendingByMatch, error } = useLeague()
  if (!data || !table) return <Loading error={error} />

  // Latest result = the most recently approved match.
  const latest = [...finals].sort((a, b) => (b.approvedAt || '').localeCompare(a.approvedAt || '') || b.no - a.no)[0]
  const nextSlot = data.matches.find((m) => m.status !== 'final')?.slot
  const next = data.matches.filter((m) => m.slot === nextSlot)
  const lastFullSlot = Math.max(0, ...data.matches.filter((m) => finals.some((f) => f.slot === m.slot)).map((m) => m.slot))
  const pending = data.submissions
  const picked = awardRows(awards).filter((r) => ['Golden Boot', 'Clean Sheet King', 'Giant Killer', 'Wooden Spoon'].includes(r.title))

  return (
    <>
      <PageTitle title={`${data.season.name} · Matchday`} sub={`After slot ${lastFullSlot} of ${data.slots.length} · ${finals.length} of ${data.matches.length} played`} />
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
          {next.length && nextSlot ? next.map((m) => <MatchRow key={m.id} m={m} nameOf={nameOf} pending={pendingByMatch.has(m.id)} />) : <Empty>All matches played.</Empty>}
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
            {picked.map((r) => (
              <div key={r.title} className="flex justify-between gap-3 py-1.5 border-t border-line first:border-t-0">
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
