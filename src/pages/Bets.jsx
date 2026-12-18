import { useMemo, useState } from 'react'
import { useLeague } from '../lib/League.jsx'
import { Badge, Card, Empty, Field, Loading, PageTitle, btnPrimary, btnSecondary, inputCls, Notice } from '../components/ui.jsx'
import { Chip } from '../components/OddsChips.jsx'
import { Count } from '../components/Motion.jsx'
import { MAX_LEGS, MIN_STAKE, PICK_LABEL, START_COINS, checkSlip, combinedOdds, payout, slipState, wallet } from '../lib/bets.js'
import { celebrate } from '../lib/celebrate.js'

const key = (l) => `${l.matchId}:${l.market}`

function Board() {
  const { betBoard } = useLeague()
  const th = 'label !text-ink px-2 py-2 text-right whitespace-nowrap'
  return (
    <Card title="Coin leaderboard" right={`start ${START_COINS}`} pad={false}>
      <table className="w-full"><thead className="bg-raised"><tr>
        <th className={`${th} !text-center w-12`}>Pos</th><th className={`${th} !text-left`}>Player</th>
        <th className={th}>Coins</th><th className={`${th} hidden sm:table-cell`}>W</th><th className={`${th} hidden sm:table-cell`}>L</th><th className={th}>Best win</th>
      </tr></thead><tbody>{betBoard.map((r) => (
        <tr key={r.id} className="border-t border-line">
          <td className="px-2 py-2 text-center"><span className={`display inline-flex items-center justify-center w-7 h-7 rounded-[2px] ${r.pos === 1 && r.bets > 0 ? 'bg-lime text-bg' : 'text-ink-muted'}`}>{r.pos}</span></td>
          <td className="px-2 py-2 font-semibold">{r.name}</td>
          <td className="px-2 py-2 text-right font-semibold"><Count value={r.coins} />{r.open > 0 && <span className="text-ink-muted text-[12px]"> (+{r.open} in play)</span>}</td>
          <td className="px-2 py-2 text-right hidden sm:table-cell">{r.won}</td><td className="px-2 py-2 text-right hidden sm:table-cell">{r.lost}</td>
          <td className="px-2 py-2 text-right">{r.bestWin ? `+${r.bestWin}` : '-'}</td>
        </tr>))}</tbody></table>
    </Card>
  )
}

function Slips() {
  const { data, nameOf, matchById } = useLeague()
  const slips = [...(data.slips || [])].reverse().slice(0, 20)
  if (!slips.length) return null
  const chip = { won: ['approved', 'Won'], lost: ['rejected', 'Lost'], pending: ['pending', 'Open'] }
  const text = (l) => {
    const m = matchById.get(l.matchId)
    const pick = l.market === 'result' ? (l.pick === 'H' ? `${nameOf(m.home)} win` : l.pick === 'A' ? `${nameOf(m.away)} win` : 'Draw') : `${PICK_LABEL[l.pick]} ${l.line}`
    return `${nameOf(m.home)} v ${nameOf(m.away)}: ${pick} @ ${l.odds.toFixed(2)}`
  }
  return (
    <Card title="Recent bets" pad={false}>
      {slips.map((s) => {
        const st = slipState(s, matchById)
        return (
          <div key={s.id} className="px-4 py-3 border-t border-line first:border-t-0">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">{nameOf(s.playerId)} <span className="text-ink-muted font-normal">· {s.legs.length > 1 ? `${s.legs.length}-fold multi` : 'single'} · {s.stake} @ {s.totalOdds.toFixed(2)}</span></span>
              <Badge kind={chip[st][0]}>{st === 'won' ? `Won ${payout(s.stake, s.totalOdds)}` : chip[st][1]}</Badge>
            </div>
            <ul className="text-[13px] text-ink-muted mt-1">{s.legs.map((l) => <li key={key(l)}>{text(l)}</li>)}</ul>
          </div>
        )
      })}
    </Card>
  )
}

function Slip({ legs, setLegs, free, playerId, pin }) {
  const { data, actions, nameOf, matchById } = useLeague()
  const [stake, setStake] = useState('100')
  const [mode, setMode] = useState('multi')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const multi = mode === 'multi' && legs.length > 1
  const n = Number(stake) || 0
  const total = multi ? n : n * legs.length
  // Singles can put two markets of one game on separate slips, a multi cannot.
  const err = multi || legs.length <= 1 ? checkSlip({ legs, stake: n, free }) : checkSlip({ legs: legs.map((l, i) => ({ ...l, matchId: `${l.matchId}${i}` })), stake: n, free: free - (legs.length - 1) * n })
  const odds = multi ? combinedOdds(legs) : legs[0]?.odds
  const ret = multi ? payout(n, odds || 1) : legs.reduce((t, l) => t + payout(n, l.odds), 0)

  const place = async () => {
    setBusy(true); setMsg(null)
    try {
      const wire = (l) => ({ match: l.matchId, market: l.market, pick: l.pick })
      if (multi) await actions.placeBet({ seasonId: data.season.id, playerId, pin, stake: n, legs: legs.map(wire) })
      else for (const l of legs) await actions.placeBet({ seasonId: data.season.id, playerId, pin, stake: n, legs: [wire(l)] })
      setLegs([]); setMsg({ ok: true, text: 'Bet placed. Good luck.' }); celebrate()
    } catch (x) { setMsg({ ok: false, text: x.message }) } finally { setBusy(false) }
  }
  const label = (l) => {
    const m = matchById.get(l.matchId)
    return `${nameOf(m.home)} v ${nameOf(m.away)}: ${l.market === 'result' ? (l.pick === 'H' ? `${nameOf(m.home)} win` : l.pick === 'A' ? `${nameOf(m.away)} win` : 'Draw') : `${PICK_LABEL[l.pick]} ${l.line}`}`
  }
  return (
    <Card title="Bet slip" right={legs.length ? `${legs.length} pick${legs.length > 1 ? 's' : ''}` : ''}>
      {!legs.length ? <p className="text-ink-muted">Tap a price to add it. Pick several games for a multi: the odds multiply, but every pick has to win.</p> : (
        <div className="space-y-3">
          <ul className="space-y-1">{legs.map((l) => (
            <li key={key(l)} className="flex items-center justify-between gap-2 text-[14px]">
              <span className="truncate">{label(l)}</span>
              <span className="flex items-center gap-2 shrink-0"><span className="display">{l.odds.toFixed(2)}</span>
                <button aria-label="Remove pick" className="text-ink-muted px-2 h-8" onClick={() => setLegs(legs.filter((x) => key(x) !== key(l)))}>✕</button></span>
            </li>))}</ul>
          {legs.length > 1 && (
            <div className="flex gap-1">{[['multi', `Multi (one bet)`], ['singles', 'Singles (a bet each)']].map(([v, t]) => (
              <button key={v} onClick={() => setMode(v)} className={`display px-3 h-10 rounded-[2px] text-[14px] tracking-[0.06em] ${mode === v ? 'bg-brand text-ink' : 'bg-raised text-ink-muted'}`}>{t}</button>))}</div>
          )}
          <div className="grid gap-3 sm:grid-cols-[1fr_auto] items-end">
            <Field label={multi || legs.length === 1 ? 'Stake (coins)' : 'Stake on each (coins)'}>
              <input className={inputCls} inputMode="numeric" value={stake} onChange={(e) => setStake(e.target.value.replace(/\D/g, '').slice(0, 6))} />
            </Field>
            <div className="flex gap-1">{[MIN_STAKE * 5, 100, 250].map((v) => <button key={v} className={btnSecondary} onClick={() => setStake(String(v))}>{v}</button>)}</div>
          </div>
          <p className="text-[14px]">Total stake <b>{total}</b> · {multi ? `combined odds ${odds?.toFixed(2)}` : 'singles'} · returns <b className="text-lime">{ret}</b> if {multi ? 'every pick wins' : 'they all win'}</p>
          {err && <p className="text-ink-muted text-[13px]">{err}</p>}
          <button className={btnPrimary} aria-busy={busy} disabled={Boolean(err) || busy} onClick={place}>Place bet</button>
        </div>
      )}
      <Notice msg={msg} className="mt-3" />
    </Card>
  )
}

export default function Bets() {
  const { data, nameOf, oddsFor, matchById, error } = useLeague()
  const [playerId, setPlayerId] = useState('')
  const [pin, setPin] = useState('')
  const [who, setWho] = useState(null)
  const [legs, setLegs] = useState([])
  const live = data?.season.status === 'live'

  const published = useMemo(() => new Set((data?.odds || []).map((o) => o.matchId)), [data])
  if (!data || !nameOf) return <Loading error={error} />
  const lockedSlot = (slot) => Boolean(data.slots.find((s) => s.slot === slot)?.startedAt)
  const open = data.matches.filter((m) => m.status !== 'final' && !lockedSlot(m.slot) && published.has(m.id))
  const slots = [...new Set(open.map((m) => m.slot))].slice(0, 3)
  const me = who && wallet(data.slips || [], who, matchById)

  const toggle = (m, market, pick) => {
    const o = oddsFor.get(m.id)
    const leg = { matchId: m.id, market, pick, line: market === 'total' ? o.line : null, odds: market === 'result' ? { H: o.home, D: o.draw, A: o.away }[pick] : { O: o.over, U: o.under }[pick] }
    setLegs((cur) => {
      if (cur.some((l) => key(l) === key(leg) && l.pick === pick)) return cur.filter((l) => key(l) !== key(leg))
      return [...cur.filter((l) => key(l) !== key(leg)), leg].slice(-MAX_LEGS)
    })
  }
  const on = (m, market, pick) => legs.some((l) => l.matchId === m.id && l.market === market && l.pick === pick)

  return (
    <>
      <PageTitle title="Odds & bets" sub="fake coins · no real money" />
      <div className="grid gap-4 lg:grid-cols-[1fr_22rem] items-start">
        <div className="space-y-4">
          {!who ? (
            <Card title="Place a bet">
              <form onSubmit={(e) => { e.preventDefault(); setWho(playerId) }} className="grid gap-3 sm:grid-cols-3 items-end max-w-2xl">
                <Field label="I am"><select className={inputCls} value={playerId} onChange={(e) => setPlayerId(e.target.value)}><option value="">Pick your name</option>{data.players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
                <Field label="PIN"><input className={inputCls} type="password" inputMode="numeric" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} /></Field>
                <button className={btnPrimary} disabled={!playerId || pin.length < 4 || !live}>Start betting</button>
              </form>
              <p className="text-ink-muted text-[13px] mt-3">Everyone starts with {START_COINS} coins. Back a result (1 X 2) or over/under goals, alone or in a multi. Betting closes when the admin starts the slot. The richest player at the end of the season wins bragging rights.</p>
            </Card>
          ) : (
            <div className="flex items-center justify-between gap-3 bg-surface border border-line rounded-[6px] px-4 py-3">
              <p>Betting as <b>{nameOf(who)}</b> · <b className="text-lime"><Count value={me.free} /></b> free coins{me.open > 0 && <span className="text-ink-muted"> ({me.open} in play)</span>}</p>
              <button className={btnSecondary} onClick={() => { setWho(null); setPin(''); setLegs([]) }}>Switch</button>
            </div>
          )}

          {!live && <Card><Empty>This season is finished, so betting is closed. Below are the final standings and what the odds were.</Empty></Card>}
          {live && !slots.length && <Card><Empty title="No games open">The admin publishes the odds, and a slot closes when it starts. Check back before the next slot.</Empty></Card>}
          {live && slots.map((slot) => (
            <Card key={slot} title={`Slot ${slot}`} right="Betting open">
              {open.filter((m) => m.slot === slot).map((m) => {
                const o = oddsFor.get(m.id)
                return (
                  <div key={m.id} className="py-3 border-t border-line first:border-t-0">
                    <p className="font-semibold mb-2"><span className="label mr-2">#{m.no}</span>{nameOf(m.home)} v {nameOf(m.away)}</p>
                    <div className="grid grid-cols-3 gap-1">
                      <Chip label={nameOf(m.home)} odds={o.home} on={on(m, 'result', 'H')} onClick={who ? () => toggle(m, 'result', 'H') : undefined} />
                      <Chip label="Draw" odds={o.draw} on={on(m, 'result', 'D')} onClick={who ? () => toggle(m, 'result', 'D') : undefined} />
                      <Chip label={nameOf(m.away)} odds={o.away} on={on(m, 'result', 'A')} onClick={who ? () => toggle(m, 'result', 'A') : undefined} />
                      <Chip label={`Over ${o.line}`} odds={o.over} on={on(m, 'total', 'O')} onClick={who ? () => toggle(m, 'total', 'O') : undefined} />
                      <span />
                      <Chip label={`Under ${o.line}`} odds={o.under} on={on(m, 'total', 'U')} onClick={who ? () => toggle(m, 'total', 'U') : undefined} />
                    </div>
                  </div>
                )
              })}
            </Card>
          ))}
          <Slips />
        </div>
        <div id="slip" className="space-y-4 lg:sticky lg:top-4 scroll-mt-4">
          {who && live && <Slip legs={legs} setLegs={setLegs} free={me.free} playerId={who} pin={pin} />}
          <Board />
          <p className="text-ink-muted text-[13px]">Odds come from each player's goals scored and conceded so far, plus a small bookmaker margin. The same odds show on Fixtures for every game, and played games light up what would have won.</p>
        </div>
      </div>
      {/* On a phone the slip is below the games, so a bar follows the player down the page and jumps to it. */}
      {who && live && legs.length > 0 && (
        <a href="#slip" className="lg:hidden fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] sm:bottom-3 left-3 right-3 z-20 display bg-lime text-bg rounded-[6px] h-12 px-4 flex items-center justify-between tracking-[0.06em]">
          <span>{legs.length} pick{legs.length > 1 ? 's' : ''} · odds {combinedOdds(legs).toFixed(2)}</span><span>View slip ↓</span>
        </a>
      )}
    </>
  )
}
