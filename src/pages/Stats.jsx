// Stats built from match-highlight screenshots: goal-time awards (quickest goal, bottlers, comeback kings) and
// per-player match stats. League games only. Games without a screenshot are simply not counted.
import { Link } from 'react-router-dom'
import { useMemo } from 'react'
import { useLeague } from '../lib/League.jsx'
import { allGames } from '../lib/matchStats.js'
import { quickestGoals, statAwards, statBoard, storyBoard, withStats } from '../lib/gameStats.js'
import { STAT_LABELS } from '../lib/highlights.js'
import { Card, Loading, PageTitle } from '../components/ui.jsx'

export default function Stats() {
  const { data, history, nameOf, error } = useLeague()
  const games = useMemo(() => (history ? withStats(allGames(history)) : []), [history])
  const awards = useMemo(() => statAwards(games), [games])
  const story = useMemo(() => storyBoard(games).sort((a, b) => b.bottled - a.bottled || b.wonFromBehind - a.wonFromBehind), [games])
  const board = useMemo(() => statBoard(games), [games])
  const fast = useMemo(() => quickestGoals(games, 5), [games])
  if (!data || !nameOf || !history) return <Loading error={error} />

  const statKeys = Object.keys(STAT_LABELS).filter((k) => board.some((r) => r.counts[k] >= 1))
  return (
    <>
      <PageTitle title="Match stats" sub={`${games.length} game${games.length === 1 ? '' : 's'} with a highlights screenshot`} />
      {games.length === 0 ? (
        <Card><p className="text-ink-muted">No stats yet. When you submit a score, snap the match highlights screen and upload it: goal times and stats appear here once the admin approves the result.</p><p className="mt-2"><Link to="/submit" className="text-brand-bright">Submit a score</Link></p></Card>
      ) : (
        <div className="space-y-4">
          <Card title="Awards">
            {awards.map((a) => (
              <p key={a.title} className="flex justify-between gap-3 py-1.5 border-t border-line first:border-t-0">
                <span className="label self-center">{a.title}</span>
                <span className="font-semibold text-right">{nameOf(a.id)} <span className="text-ink-muted font-normal text-[13px]">{a.value}</span></span>
              </p>
            ))}
          </Card>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Quickest goals">
              {fast.map((g, i) => (
                <p key={i} className="flex items-center gap-2 py-1.5 border-t border-line first:border-t-0">
                  <span className="display text-[22px] text-lime w-14">{g.minute}'</span>
                  <span className="flex-1 truncate">{nameOf(g.scorer)} <span className="text-ink-muted">v {nameOf(g.against)}</span></span>
                  <Link to={`/match/${g.game.id}`} className="text-brand-bright text-[13px]">Match</Link>
                </p>
              ))}
            </Card>
            <Card title="Bottlers and comebacks">
              <div className="grid grid-cols-[1fr_auto_auto_auto] gap-x-4 gap-y-1 text-[14px]">
                <span className="label">Player</span><span className="label text-right">Led, then lost/drew</span><span className="label text-right">Won from behind</span><span className="label text-right">Games</span>
                {story.map((r) => (<><span key={r.id} className="font-semibold">{nameOf(r.id)}</span><span className="text-right display">{r.bottled}</span><span className="text-right display text-lime">{r.wonFromBehind}</span><span className="text-right text-ink-muted">{r.games}</span></>))}
              </div>
            </Card>
          </div>
          <Card title="Match stats per game" pad={false}>
            <div className="overflow-x-auto"><table className="w-full text-[14px]">
              <thead><tr className="text-left label"><th className="px-3 py-2">Player</th>{statKeys.map((k) => <th key={k} className="px-2 py-2 text-right">{STAT_LABELS[k]}</th>)}</tr></thead>
              <tbody>{board.map((r) => (
                <tr key={r.id} className="border-t border-line"><td className="px-3 py-2 font-semibold">{nameOf(r.id)}</td>
                  {statKeys.map((k) => <td key={k} className="px-2 py-2 text-right display">{r.avg[k] == null ? '–' : r.avg[k].toFixed(['possession', 'passes'].includes(k) ? 0 : 1)}</td>)}</tr>
              ))}</tbody>
            </table></div>
          </Card>
        </div>
      )}
    </>
  )
}
