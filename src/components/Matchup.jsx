// Football-app style comparison of two players across every season: head-to-head, last 5 meetings,
// form guide and scoring habits. Used by the match page and by the Head-to-head page.
import { Link } from 'react-router-dom'
import { useLeague } from '../lib/League.jsx'
import { allGames, formOf, goalTrends, headToHead, playerGames } from '../lib/matchStats.js'
import { drawRateOf, likelyScore, winProbs } from '../lib/forecast.js'
import { Card, FormPills } from './ui.jsx'

const pct = (x) => `${Math.round(x * 100)}%`
const f1 = (x) => x.toFixed(1)

/** A row of the form guide: result pill, opponent, score, season. */
function FormList({ log, name }) {
  if (!log.length) return <p className="text-ink-muted">No games yet.</p>
  return [...log].reverse().map((g) => (
    <p key={`${g.seasonId}${g.id}`} className="flex items-center gap-2 py-1 border-t border-line first:border-t-0 text-[14px]">
      <FormPills form={[g.res]} />
      <span className="flex-1 truncate">{g.venue === 'H' ? 'v' : '@'} {name(g.opp)}</span>
      <span className="display text-[16px]">{g.gf} – {g.ga}</span>
      <span className="label hidden sm:inline">{g.seasonName}</span>
    </p>
  ))
}

/** Side-by-side numbers. `better` says whether the bigger or the smaller number is the good one (null = neither). */
function CompareRow({ label, a, b, fmt = f1, better = 'high' }) {
  const win = better && a !== b ? ((a > b) === (better === 'high') ? 'a' : 'b') : null
  const cls = (side) => `display text-[18px] ${win === side ? 'text-lime' : ''}`
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 py-1.5 border-t border-line first:border-t-0">
      <span className={`${cls('a')} text-right`}>{fmt(a)}</span>
      <span className="label text-center min-w-[7rem]">{label}</span>
      <span className={cls('b')}>{fmt(b)}</span>
    </div>
  )
}

/** `aHome` is true on a fixture (player A is at home), so the venue rows compare home form with away form. */
export default function Matchup({ aId, bId, fixture = false, games: gamesOverride = null }) {
  const { history, data, power } = useLeague()
  const name = (id) => data.allPlayers?.find((p) => p.id === id)?.name ?? data.players.find((p) => p.id === id)?.name ?? '?'
  if (!history) return <p className="text-ink-muted">Loading history…</p>
  // `games` lets the Friendlies page compare players on friendly games only; the league keeps using history.
  const games = gamesOverride || allGames(history)
  const h = headToHead(games, aId, bId)
  const la = playerGames(games, aId), lb = playerGames(games, bId)
  const ta = goalTrends(la), tb = goalTrends(lb)
  const total = h.mp || 1
  // Who is favoured: the power ratings give the chances, the scoring habits give the likely score. League games only.
  const elo = (id) => power?.rows.find((r) => r.id === id)?.elo
  const showForecast = !gamesOverride && power && elo(aId) != null && elo(bId) != null
  const fp = showForecast ? winProbs(elo(aId), elo(bId), drawRateOf(games)) : null
  const score = showForecast ? likelyScore(ta, tb, fp) : null
  return (
    <div className="space-y-4">
      {fp && (
        <Card title="Who is favoured?" right="from the power ratings">
          <div className="grid grid-cols-3 text-center mb-2">
            <div><p className="display text-[40px] leading-10 text-lime">{pct(fp.a)}</p><p className="label">{name(aId)} win</p></div>
            <div><p className="display text-[40px] leading-10">{pct(fp.draw)}</p><p className="label">Draw</p></div>
            <div><p className="display text-[40px] leading-10 text-lime">{pct(fp.b)}</p><p className="label">{name(bId)} win</p></div>
          </div>
          <div className="flex h-2 rounded-[2px] overflow-hidden bg-raised" role="img" aria-label={`${name(aId)} ${pct(fp.a)}, draw ${pct(fp.draw)}, ${name(bId)} ${pct(fp.b)}`}>
            <span className="bg-lime" style={{ width: `${fp.a * 100}%` }} /><span className="bg-ink-muted" style={{ width: `${fp.draw * 100}%` }} /><span className="bg-brand-bright" style={{ width: `${fp.b * 100}%` }} />
          </div>
          <p className="text-ink-muted text-[13px] mt-3">
            Power ratings {Math.round(elo(aId))} v {Math.round(elo(bId))}.{score ? <> Likely score about <span className="font-semibold text-ink">{score.a}–{score.b}</span>: the goals they usually have, split by the win chances.</> : ' No score guess yet: one of them has not played.'} An estimate, not a promise.{' '}
            <Link to={`/share?card=matchup&a=${aId}&b=${bId}`} className="text-brand-bright">Share this as a card</Link>
          </p>
        </Card>
      )}
      <Card title="Head-to-head" right={`${h.mp} meeting${h.mp === 1 ? '' : 's'}${gamesOverride ? ', friendlies' : ', all seasons'}`}>
        {h.mp === 0 ? <p className="text-ink-muted">They have never played each other. The odds lean on their form against everyone else.</p> : (
          <>
            <div className="grid grid-cols-3 text-center mb-2">
              <div><p className="display text-[40px] leading-10 text-lime">{h.w}</p><p className="label">{name(aId)} wins</p></div>
              <div><p className="display text-[40px] leading-10">{h.d}</p><p className="label">Draws</p></div>
              <div><p className="display text-[40px] leading-10 text-lime">{h.l}</p><p className="label">{name(bId)} wins</p></div>
            </div>
            <div className="flex h-2 rounded-[2px] overflow-hidden bg-raised" role="img" aria-label={`${name(aId)} ${h.w} wins, ${h.d} draws, ${name(bId)} ${h.l} wins`}>
              <span className="bg-lime" style={{ width: `${(h.w / total) * 100}%` }} /><span className="bg-ink-muted" style={{ width: `${(h.d / total) * 100}%` }} /><span className="bg-brand-bright" style={{ width: `${(h.l / total) * 100}%` }} />
            </div>
            {!gamesOverride && <p className="mb-1 mt-3"><Link to={`/share?card=h2h&a=${aId}&b=${bId}`} className="text-brand-bright">Share this as a card</Link></p>}
            <p className="text-ink-muted text-[13px] mt-2">Goals {h.gf}–{h.ga} · {f1(h.avgTotal)} goals a game{h.biggestWin ? ` · ${name(aId)}'s biggest win ${h.biggestWin.gf}–${h.biggestWin.ga}` : ''}{h.biggestLoss ? ` · ${name(bId)}'s biggest win ${h.biggestLoss.ga}–${h.biggestLoss.gf}` : ''}</p>
          </>
        )}
      </Card>
      {h.mp > 0 && (
        <Card title="Last 5 meetings">
          {h.last5.map((g) => (
            <p key={`${g.seasonId}${g.id}`} className="flex items-center gap-2 py-1.5 border-t border-line first:border-t-0">
              <FormPills form={[g.res]} />
              <span className="flex-1 truncate">{name(g.home)} <span className="display text-[18px] text-lime px-1">{g.hg} – {g.ag}</span> {name(g.away)}</span>
              <span className="label">{g.seasonName} · #{g.no}</span>
            </p>
          ))}
        </Card>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <Card title={`${name(aId)} · last 5`}><FormList log={formOf(games, aId, 5)} name={name} /></Card>
        <Card title={`${name(bId)} · last 5`}><FormList log={formOf(games, bId, 5)} name={name} /></Card>
      </div>
      <Card title="Scoring and form, all seasons">
        <div className="grid grid-cols-[1fr_auto_1fr] gap-3 pb-1"><span className="font-semibold text-right">{name(aId)}</span><span className="min-w-[7rem]" /><span className="font-semibold">{name(bId)}</span></div>
        <CompareRow label="Played" a={ta.mp} b={tb.mp} fmt={String} better={null} />
        <CompareRow label="Win rate" a={ta.winPct} b={tb.winPct} fmt={pct} />
        <CompareRow label="Goals scored / game" a={ta.avgFor} b={tb.avgFor} />
        <CompareRow label="Conceded / game" a={ta.avgAgainst} b={tb.avgAgainst} better="low" />
        <CompareRow label="Goals in their games" a={ta.avgTotal} b={tb.avgTotal} better={null} />
        <CompareRow label="Clean sheets" a={ta.cleanSheetPct} b={tb.cleanSheetPct} fmt={pct} />
        <CompareRow label="Failed to score" a={ta.failedToScorePct} b={tb.failedToScorePct} fmt={pct} better="low" />
        <CompareRow label="Both teams scored" a={ta.bttsPct} b={tb.bttsPct} fmt={pct} better={null} />
        {fixture ? (
          <>
            <CompareRow label={`${name(aId)} at home · scored`} a={ta.home.gf} b={tb.away.gf} />
            <CompareRow label={`${name(bId)} away · conceded`} a={ta.home.ga} b={tb.away.ga} better="low" />
          </>
        ) : (
          <>
            <CompareRow label="Home scored / game" a={ta.home.gf} b={tb.home.gf} />
            <CompareRow label="Away scored / game" a={ta.away.gf} b={tb.away.gf} />
          </>
        )}
        <p className="text-ink-muted text-[12px] mt-2">Green is the better number. For a fixture the last two rows are the home player at home against the away player on the road.</p>
      </Card>
    </div>
  )
}

export const matchLink = (id) => <Link to={`/match/${id}`} className="label text-brand-bright">Stats</Link>
