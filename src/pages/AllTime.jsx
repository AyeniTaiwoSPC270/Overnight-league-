import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useHistory, useLeague } from '../lib/League.jsx'
import { computeAllTime } from '../lib/stats.js'
import { Card, Loading, PageTitle } from '../components/ui.jsx'
import { Grid, gdStyle } from './H2H.jsx'

// Elo across every season: beat a stronger player, or win big, and you climb more.
function PowerRanking({ power }) {
  const th = 'label !text-ink px-2 py-2 text-right whitespace-nowrap'
  return (
    <Card title="Power ranking" right="All-time Elo" pad={false}>
      <div className="overflow-x-auto"><table className="w-full min-w-[340px]">
        <thead className="bg-raised"><tr>
          <th className={`${th} !text-left w-10`}>#</th><th className={`${th} !text-left`}>Player</th><th className={th}>OVR</th><th className={th}>Elo</th><th className={th}>Last slot</th><th className={`${th} hidden sm:table-cell`}>Peak</th><th className={th}>P</th>
        </tr></thead>
        <tbody data-mo-list>{power.rows.map((r) => {
          const c = power.cards.get(r.id)
          return (
            <tr key={r.id} className="border-t border-line">
              <td className="px-2 py-2 display text-[18px]">{r.rank}</td>
              <td className="px-2 py-2 font-semibold"><Link to={`/players/${r.id}`} className="hover:text-brand-bright">{r.name}</Link></td>
              <td className="px-2 py-2 text-right"><span className={`display text-[18px] px-1.5 rounded-[3px] ${c.tier === 'gold' ? 'bg-lime text-bg' : 'bg-raised'}`}>{c.ovr ?? '-'}</span></td>
              <td className="px-2 py-2 text-right font-semibold tabular-nums">{r.elo}</td>
              <td className={`px-2 py-2 text-right tabular-nums ${r.change > 0 ? 'text-lime' : r.change < 0 ? 'text-live' : 'text-ink-muted'}`}>{r.change > 0 ? `▲ ${r.change}` : r.change < 0 ? `▼ ${-r.change}` : '–'}</td>
              <td className="px-2 py-2 text-right tabular-nums text-ink-muted hidden sm:table-cell">{r.peak}</td>
              <td className="px-2 py-2 text-right tabular-nums">{r.games}</td>
            </tr>
          )
        })}</tbody>
      </table></div>
      <p className="text-[12px] text-ink-muted px-3 py-2 border-t border-line">Everyone starts at 1500. Beating a higher-rated player, or winning by more, earns more. OVR on the player cards comes from this. <Link to="/share?card=rules&rule=elo" className="text-brand-bright">How it works</Link></p>
    </Card>
  )
}

export default function AllTime() {
  const { history, error } = useHistory()
  const { power } = useLeague()
  const at = useMemo(() => (history ? computeAllTime(history) : null), [history])
  if (!at) return <Loading error={error} />
  const th = 'label !text-ink px-2 py-2 text-right whitespace-nowrap'
  const max = Math.max(1, ...at.players.flatMap((a) => at.players.filter((b) => b.id !== a.id).map((b) => Math.abs(at.h2h[a.id][b.id].gd))))
  const a = at.awards
  return (
    <>
      <PageTitle title="All-time" sub={`${history.length} season${history.length === 1 ? '' : 's'}`} />
      <div className="space-y-4">
        {power && <PowerRanking power={power} />}
        <Card title="All-time table" pad={false}>
          <div className="overflow-x-auto"><table className="w-full min-w-[700px]">
            <thead className="bg-raised"><tr>
              <th className={`${th} !text-left`}>Player</th><th className={th}>Titles</th><th className={th}>Seasons</th><th className={th}>P</th><th className={th}>W</th><th className={th}>D</th><th className={th}>L</th>
              <th className={th}>GF</th><th className={th}>GA</th><th className={th}>GD</th><th className={th}>Pts</th><th className={th}>Win %</th><th className={th}>PPG</th><th className={th}>Best</th>
            </tr></thead>
            <tbody>{at.rows.map((r) => (
              <tr key={r.id} className="border-t border-line">
                <td className="px-2 py-2 font-semibold">{r.name}</td>
                <td className={`px-2 py-2 text-right ${r.titles ? 'text-lime font-semibold' : ''}`}>{r.titles}</td>
                <td className="px-2 py-2 text-right">{r.seasons}</td><td className="px-2 py-2 text-right">{r.mp}</td><td className="px-2 py-2 text-right">{r.w}</td><td className="px-2 py-2 text-right">{r.d}</td><td className="px-2 py-2 text-right">{r.l}</td>
                <td className="px-2 py-2 text-right">{r.gf}</td><td className="px-2 py-2 text-right">{r.ga}</td><td className="px-2 py-2 text-right">{r.gd > 0 ? `+${r.gd}` : r.gd}</td>
                <td className="px-2 py-2 text-right font-semibold">{r.pts}</td><td className="px-2 py-2 text-right">{r.mp ? Math.round((r.w / r.mp) * 100) : 0}%</td><td className="px-2 py-2 text-right">{r.ppg.toFixed(2)}</td><td className="px-2 py-2 text-right">{r.bestFinish ?? '-'}</td>
              </tr>))}</tbody>
          </table></div>
        </Card>
        <Card title="Records">
          <p className="py-1"><span className="label">Most goals</span> <span className="font-semibold">{a.goldenBoot ? `${a.goldenBoot.name} · ${a.goldenBoot.value}` : '-'}</span></p>
          <p className="py-1"><span className="label">Biggest win</span> <span className="font-semibold">{a.biggestBlowout ? `${a.biggestBlowout.name} · ${a.biggestBlowout.hg}-${a.biggestBlowout.ag}` : '-'}</span></p>
          <p className="py-1"><span className="label">Biggest bully</span> <span className="font-semibold">{a.biggestBully ? `${a.biggestBully.name} · +${a.biggestBully.gd} v ${a.biggestBully.victim}` : '-'}</span></p>
        </Card>
        <Card title="All-time head-to-head (goal difference)" pad={false}>
          <Grid players={at.players} cell={(x, y) => { const c = at.h2h[x.id][y.id]; return c.mp ? (c.gd > 0 ? `+${c.gd}` : c.gd) : '-' }} style={(x, y) => gdStyle(at.h2h[x.id][y.id].gd, max)} />
        </Card>
      </div>
    </>
  )
}
