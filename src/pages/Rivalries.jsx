import { Link } from 'react-router-dom'
import { useLeague } from '../lib/League.jsx'
import { MIN_GAMES, verdict } from '../lib/rivals.js'
import { Card, Empty, Loading, PageTitle } from '../components/ui.jsx'

export default function Rivalries() {
  const { data, error, rivalries } = useLeague()
  if (!data || !rivalries) return <Loading error={error} />
  const name = (id) => data.allPlayers?.find((x) => x.id === id)?.name ?? '?'
  const hottest = rivalries.slice(0, 10)
  const bloodbaths = [...rivalries].sort((x, y) => y.goals / y.games - x.goals / x.games).slice(0, 5)
  const oneSided = [...rivalries].filter((p) => p.winsA !== p.winsB).sort((x, y) => Math.abs(y.winsA - y.winsB) - Math.abs(x.winsA - x.winsB)).slice(0, 5)
  const Row = ({ p, extra }) => (
    <Link to={`/h2h?a=${p.a}&b=${p.b}`} className="flex items-center gap-3 py-2 border-t border-line first:border-t-0 hover:text-brand-bright">
      <span className="flex-1 min-w-0"><span className="font-semibold">{name(p.a)} v {name(p.b)}</span><span className="block text-[13px] text-ink-muted truncate">{verdict(p, name)}</span></span>
      <span className="text-right shrink-0"><span className="display text-[20px] leading-5">{extra ?? `${p.games} games`}</span></span>
    </Link>
  )
  return (
    <>
      <PageTitle title="Rivalries" sub={`${rivalries.length} pairs, every season`} />
      {rivalries.length === 0 ? (
        <Card><Empty title="No rivalries yet">A pair becomes a rivalry once they have played each other {MIN_GAMES} times across the seasons.</Empty></Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card title="Hottest" className="lg:col-span-3">
            <div className="grid md:grid-cols-2 md:gap-x-8">{hottest.map((p) => <Row key={`${p.a}${p.b}`} p={p} />)}</div>
            <p className="text-[13px] text-ink-muted mt-3">Heat is games played minus the gap in wins: many games between evenly matched players runs hottest. Tap a pair for the full head-to-head.</p>
          </Card>
          <Card title="Most goals a game">{bloodbaths.map((p) => <Row key={`${p.a}${p.b}`} p={p} extra={`${(p.goals / p.games).toFixed(1)} a game`} />)}</Card>
          <Card title="Most one-sided">{oneSided.length ? oneSided.map((p) => <Row key={`${p.a}${p.b}`} p={p} extra={`${Math.max(p.winsA, p.winsB)}-${Math.min(p.winsA, p.winsB)}`} />) : <p className="text-ink-muted">Every rivalry is dead level.</p>}</Card>
          <Card title="Biggest win between rivals">
            {[...rivalries].sort((x, y) => y.biggest - x.biggest).slice(0, 5).map((p) => <Row key={`${p.a}${p.b}`} p={p} extra={`by ${p.biggest}`} />)}
          </Card>
        </div>
      )}
    </>
  )
}
