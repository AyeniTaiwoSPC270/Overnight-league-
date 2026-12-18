import { Link, useParams } from 'react-router-dom'
import { useLeague } from '../lib/League.jsx'
import { Badge, Card, Loading, PageTitle } from '../components/ui.jsx'
import OddsChips from '../components/OddsChips.jsx'
import GameStatsView from '../components/GameStatsView.jsx'
import Banter from '../components/Banter.jsx'
import Matchup from '../components/Matchup.jsx'

const ord = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' })[n % 10] || 'th'}`

// The match centre: everything a football app shows before kick-off, for one fixture.
export default function Match() {
  const { id } = useParams()
  const { data, table, nameOf, oddsFor, error } = useLeague()
  if (!data || !table) return <Loading error={error} />
  const m = data.matches.find((x) => x.id === id)
  if (!m) return <p className="text-ink-muted">Match not found. <Link to="/fixtures" className="text-brand-bright">Back to fixtures</Link></p>
  const final = m.status === 'final'
  const pos = (pid) => table.find((r) => r.id === pid)
  return (
    <>
      <PageTitle title={`${nameOf(m.home)} v ${nameOf(m.away)}`} sub={`Match ${m.no} · Slot ${m.slot} · Round ${m.round} · Cycle ${m.cycle}`} />
      <div className="space-y-4">
        <Card title={final ? 'Full time' : 'Preview'} right={final ? <Badge kind="ft">{m.forfeit ? 'Forfeit' : 'FT'}</Badge> : null}>
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-center">
            <div><p className="display text-[26px] leading-7">{nameOf(m.home)}</p><p className="label">{pos(m.home)?.mp ? `${ord(pos(m.home).pos)} in the table · ${pos(m.home).pts} pts` : 'Home'}</p></div>
            <p className={`display text-[40px] ${final ? 'text-lime' : 'text-ink-muted'}`}>{final ? `${m.hg} – ${m.ag}` : 'v'}</p>
            <div><p className="display text-[26px] leading-7">{nameOf(m.away)}</p><p className="label">{pos(m.away)?.mp ? `${ord(pos(m.away).pos)} in the table · ${pos(m.away).pts} pts` : 'Away'}</p></div>
          </div>
          {m.forfeit && <p className="text-center text-[13px] text-ink-muted mt-2">{nameOf(m[m.forfeit])} didn't show, so the game went 3–0 to {nameOf(m[m.forfeit === 'home' ? 'away' : 'home'])}.</p>}
          <div className="mt-3"><OddsChips m={m} o={oddsFor.get(m.id)} /></div>
        </Card>
        {final && <GameStatsView stats={m.stats} imagePath={m.imagePath} hg={m.hg} ag={m.ag} homeName={nameOf(m.home)} awayName={nameOf(m.away)} />}
        <Matchup aId={m.home} bId={m.away} fixture />
        <Banter matchId={m.id} />
      </div>
    </>
  )
}
