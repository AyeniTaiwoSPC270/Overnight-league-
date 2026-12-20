import { Link, useParams } from 'react-router-dom'
import { useLeague } from '../lib/League.jsx'
import { Badge, Card, FormPills, Loading, PageTitle, Streak } from '../components/ui.jsx'
import { awardRows, f2 } from '../lib/awardList.js'
import { useState } from 'react'
import { computeBadges, trashTalk } from '../lib/fun.js'
import { gamesInYear, playerYearSlides } from '../lib/yearRecap.js'
import Recap from '../components/Recap.jsx'
import { topRival, verdict } from '../lib/rivals.js'
import LineChart from '../components/Charts.jsx'
import { computeProgress } from '../lib/fun.js'
import PlayerStats from '../components/PlayerStats.jsx'
import PlayerCard from '../components/PlayerCard.jsx'
import { allGames, careerOf, formOf, goalTrends, playerGames, recordVsAll } from '../lib/matchStats.js'

function Stat({ label, value }) {
  return <div className="bg-raised border border-line rounded-[6px] p-3"><p className="label">{label}</p><p className="display text-[28px] leading-8">{value}</p></div>
}

// Everything below is across every season, not just the live one.
function CareerCards({ history, id, name }) {
  const games = allGames(history)
  const c = careerOf(history, id)
  const log = playerGames(games, id)
  const t = goalTrends(log)
  const vs = recordVsAll(games, id)
  const row = 'flex items-center gap-2 py-1 border-t border-line first:border-t-0 text-[14px]'
  return (
    <>
      <Card title="Career" className="lg:col-span-2">
        <p className="mb-2">{c.titles} title{c.titles === 1 ? '' : 's'} · {c.seasons.length} season{c.seasons.length === 1 ? '' : 's'} · {c.w}-{c.d}-{c.l} · {Math.round(c.winPct * 100)}% wins · {c.gf}–{c.ga} goals</p>
        {c.seasons.map((s) => (
          <p key={s.seasonId} className={row}><span className="flex-1">{s.seasonName}</span><span className={s.finished && s.pos === 1 ? 'text-lime font-semibold' : ''}>{s.pos}/{s.of}</span><span className="w-14 text-right">{s.pts} pts</span><span className="w-24 text-right text-ink-muted">{s.w}-{s.d}-{s.l}</span></p>
        ))}
      </Card>
      <Card title="Last 5, all seasons">
        <p className="mb-2"><FormPills form={formOf(games, id, 5).map((g) => g.res)} /></p>
        {formOf(games, id, 5).reverse().map((g) => <p key={`${g.seasonId}${g.id}`} className={row}><span className="flex-1 truncate">{g.venue === 'H' ? 'v' : '@'} {name(g.opp)}</span><span className="display text-[16px]">{g.gf} – {g.ga}</span></p>)}
        <p className="text-ink-muted text-[13px] mt-3">Scores {t.avgFor.toFixed(1)} and concedes {t.avgAgainst.toFixed(1)} a game · {Math.round(t.cleanSheetPct * 100)}% clean sheets · {Math.round(t.failedToScorePct * 100)}% failed to score</p>
      </Card>
      <Card title="Record against each player" className="lg:col-span-3">
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-6">
          {vs.map((r) => (
            <Link key={r.opp} to={`/h2h?a=${id}&b=${r.opp}`} className={`${row} hover:text-brand-bright`}><span className="flex-1 truncate">{name(r.opp)}</span><span>{r.w}-{r.d}-{r.l}</span><span className="w-16 text-right text-ink-muted">{r.gf}–{r.ga}</span></Link>
          ))}
        </div>
        <p className="text-ink-muted text-[12px] mt-2">W-D-L and goals for–against. Tap a name for the full head-to-head.</p>
      </Card>
    </>
  )
}

// Rating after every slot across all seasons, and league position slot by slot this season.
function ProgressCards({ id, power, players, finals }) {
  const series = power?.rows.find((r) => r.id === id)?.series ?? []
  const breaks = series.map((x, i) => (i && x.season !== series[i - 1].season ? { at: i, label: x.season } : null)).filter(Boolean)
  const frames = computeProgress(players, finals).frames
  const pos = frames.map((f) => ({ label: `Slot ${f.slot}`, y: f.rows.find((r) => r.id === id)?.pos })).filter((x) => x.y)
  const last = series[series.length - 1], first = series[0]
  return (
    <>
      <Card title="Rating over time" className="lg:col-span-2">
        <LineChart points={series.map((x) => ({ label: `${x.season}, slot ${x.slot}`, y: x.elo }))} breaks={breaks}
          summary={last ? `Rating went from ${first.elo} to ${last.elo} over ${series.length} slots.` : 'No rating yet.'} />
        <p className="text-[13px] text-ink-muted mt-2">Power-ranking rating after each slot, across every season. Everyone starts on 1500.</p>
      </Card>
      <Card title="League position">
        <LineChart narrow points={pos} invert ticks={[1, 4, 8]} format={(v) => `${v}${v === 1 ? 'st' : v === 2 ? 'nd' : v === 3 ? 'rd' : 'th'}`}
          summary={pos.length ? `Position after each slot, now ${pos[pos.length - 1].y}.` : 'No positions yet.'} />
        <p className="text-[13px] text-ink-muted mt-2">Where they sat in the table after each slot this season.</p>
      </Card>
    </>
  )
}

function Profile({ id }) {
  const { data, table, ratings, awards, nameOf, history, power, finals, rivalries, yearGames } = useLeague()
  const [story, setStory] = useState(false)
  const releasedYears = (yearGames ? (data.yearsReleased || []).filter((y) => playerYearSlides(gamesInYear(yearGames, y), y, id, nameOf).length > 0) : [])
  const name = (pid) => data.allPlayers?.find((x) => x.id === pid)?.name ?? nameOf(pid)
  const p = data.players.find((x) => x.id === id)
  const row = table.find((r) => r.id === id)
  if (!p) return <p className="text-ink-muted">Player not found. <Link to="/players" className="text-brand-bright">Back to players</Link></p>
  const log = ratings.get(id)
  const won = awardRows(awards).filter((a) => a.name === p.name)
  const h = row.halves
  const badges = computeBadges(row, log)
  return (
    <>
      <PageTitle title={p.name} sub={p.clubs.length ? p.clubs.join(' · ') : 'Clubs not set'} />
      <div className="flex flex-col sm:flex-row gap-4 sm:gap-6 mb-4">
      {power && <div className="self-center sm:self-start flex flex-col items-center gap-2"><PlayerCard name={p.name} clubs={p.clubs} card={power.cards.get(id)} row={power.rows.find((r) => r.id === id)} /><Link to="/share?card=rules&rule=cards" className="text-[13px] text-brand-bright">What do these numbers mean?</Link></div>}
      <div className="flex-1 min-w-0">
      <p className="text-ink-muted italic mb-1">“{trashTalk(row, table.length)}”</p>
      <p className="mb-3 flex flex-wrap gap-x-4"><Link to={`/share?card=profile&player=${p.id}`} className="text-brand-bright">Make a share card</Link><Link to={`/share?card=pcard&player=${p.id}`} className="text-brand-bright">Share player card</Link><Link to="/all-time" className="text-brand-bright">Power ranking</Link>{releasedYears.map((y) => <button key={y} type="button" onClick={() => setStory(y)} className="text-brand-bright">Play {p.name}'s {y}</button>)}</p>
      {badges.length > 0 && <div className="flex flex-wrap gap-2 mb-4">{badges.map((b) => <span key={b.key} title={b.detail} className="label !text-ink bg-raised border border-line rounded-[6px] px-2.5 py-1">{b.label}<span className="text-lime ml-1.5 normal-case tracking-normal font-sans text-[12px]">{b.detail}</span></span>)}</div>}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
        <Stat label="Position" value={row.mp ? row.pos : '-'} /><Stat label="Points" value={row.pts} />
        <Stat label="PPG" value={row.ppg.toFixed(2)} /><Stat label="Win %" value={`${Math.round(row.winPct * 100)}%`} />
      </div>
      </div>
      </div>
      {story && <Recap slides={playerYearSlides(gamesInYear(yearGames, story), story, id, nameOf)} title={`${p.name}'s ${story}`} seasonName={String(story)} onClose={() => setStory(false)} />}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Form">
          <div className="space-y-2">
            <p><FormPills form={row.form} /></p>
            <p>Current streak: <Streak streak={row.streak} /></p>
            <p>Best win streak: {row.bestWinStreak}</p>
            <p>Best unbeaten run: {row.bestUnbeaten}</p>
            <p>Longest losing run: {row.longestLosing}</p>
            <p>Trend: {h.trend}</p>
            <p>Strength (composite): {row.composite.toFixed(2)}</p>
          </div>
        </Card>
        <Card title="Home and away">
          <p>Home PPG: {row.homePpg.toFixed(2)}</p>
          <p>Away PPG: {row.awayPpg.toFixed(2)}</p>
          <p className="mt-2 text-lime">{row.homeAway}</p>
          <p className="mt-4">Goals {row.gf} for · {row.ga} against · GD {row.gd > 0 ? '+' : ''}{row.gd}</p>
          <p>Clean sheets: {row.cleanSheets}</p>
        </Card>
        <Card title="Awards won">
          {won.length ? won.map((a) => <p key={a.title} className="py-1 border-t border-line first:border-t-0">{a.title} <span className="text-lime text-[13px]">{a.detail}</span></p>) : <p className="text-ink-muted">None yet.</p>}
        </Card>
        <ProgressCards id={id} power={power} players={data.players} finals={finals} />
        {rivalries && (() => {
          const r = topRival(rivalries, id)
          return (
            <Card title="Biggest rival">
              {r ? (
                <>
                  <Link to={`/h2h?a=${id}&b=${r.opp}`} className="display text-[26px] leading-8 text-brand-bright">{name(r.opp)}</Link>
                  <p className="mt-1">{r.w}-{r.d}-{r.l} in {r.games} games</p>
                  <p className="text-ink-muted text-[13px]">Goals {r.gf}-{r.ga}. <Link to="/rivalries" className="text-brand-bright">All rivalries</Link></p>
                </>
              ) : <p className="text-ink-muted">No rival yet. A rivalry needs 3 games against the same player.</p>}
            </Card>
          )
        })()}
        {history && <CareerCards history={history} id={id} name={name} />}
        {history && <PlayerStats history={history} friendlies={data.friendlies} id={id} />}
        <Card title="Results" className="lg:col-span-3" pad={false}>
          {log.length === 0 ? <p className="p-4 text-ink-muted">No matches played.</p> : (
            <div className="overflow-x-auto"><table className="w-full min-w-[480px]">
              <thead className="bg-raised"><tr>{['Match', 'Slot', 'Venue', 'Opponent', 'Score', 'Result', 'Rating'].map((h) => <th key={h} className="label !text-ink text-left px-3 py-2">{h}</th>)}</tr></thead>
              <tbody>{[...log].reverse().map((g) => (
                <tr key={g.matchId} className="border-t border-line">
                  <td className="px-3 py-2">#{g.no}</td><td className="px-3 py-2">{g.slot}</td><td className="px-3 py-2">{g.venue === 'H' ? 'Home' : 'Away'}</td>
                  <td className="px-3 py-2">{nameOf(g.opp)}</td><td className="px-3 py-2">{g.gf} – {g.ga}</td>
                  <td className="px-3 py-2"><FormPills form={[g.res]} /></td><td className="px-3 py-2">{f2(g.adj)}</td>
                </tr>))}</tbody>
            </table></div>
          )}
        </Card>
      </div>
    </>
  )
}

export default function Players() {
  const { id } = useParams()
  const { data, table, power, error } = useLeague()
  if (!data || !table) return <Loading error={error} />
  if (id) return <Profile id={id} />
  return (
    <>
      <PageTitle title="Players" sub={`${data.players.length} in the league`} />
      <div data-mo-list className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {table.map((r) => (
          <Link key={r.id} to={`/players/${r.id}`} className="block bg-surface border border-line rounded-[6px] p-4 hover:bg-raised">
            <div className="flex justify-between items-start gap-2"><p className="display text-[22px]">{r.name}</p><span className="flex items-center gap-1.5">{power?.cards.get(r.id)?.ovr != null && <span title="Overall (all-time Elo)" className="display text-[18px] leading-6 px-1.5 rounded-[3px] bg-lime text-bg">{power.cards.get(r.id).ovr}</span>}<Badge kind="ft">#{r.pos}</Badge></span></div>
            <p className="text-ink-muted text-[13px] mb-2">{data.players.find((p) => p.id === r.id).clubs.join(' · ') || 'Clubs not set'}</p>
            <FormPills form={r.form} />
            <p className="mt-2 text-[13px]">{r.pts} pts · {r.mp} played</p>
          </Link>
        ))}
      </div>
    </>
  )
}
