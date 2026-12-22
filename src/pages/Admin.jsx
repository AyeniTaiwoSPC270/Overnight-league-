import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLeague } from '../lib/League.jsx'
import { oddsFromResults } from '../lib/odds.js'
import { reminderMessages, waLink } from '../lib/reminders.js'
import { FORMATS, ROUND_NAMES, clearTie, cupChampion, cupTies, newCup, placeholder, reseedCup, scoreTie } from '../lib/cup.js'
import { playerRows, resultsRows, tableRows, toCsv } from '../lib/exportCsv.js'
import { ceremonySlides } from '../lib/fun.js'
import { gamesInYear, yearRecapSlides, yearsWithGames } from '../lib/yearRecap.js'
import LiveDraw from '../components/LiveDraw.jsx'
import { cupDrawSteps, cycleRevealSteps, publicDraw, seasonDrawSteps, shuffle } from '../lib/draw.js'
import Recap from '../components/Recap.jsx'
import CupView from '../components/CupView.jsx'
import GameStatsView from '../components/GameStatsView.jsx'
import { AdminGate, Badge, Card, Empty, Field, Loading, Notice, PageTitle, Switch, btnDanger, btnPrimary, btnSecondary, inputCls } from '../components/ui.jsx'

// The tools by when they are needed: on the night, about players, setting a season up, and the now-and-then ones.
const SECTIONS = {
  Matchday: ['Approvals', 'Results', 'Slots', 'Reminders'],
  Players: ['Players', 'Predictions', 'Bets', 'Friendlies'],
  Season: ['Seasons', 'Fixtures', 'Draw', 'Cup'],
  Extras: ['Awards night', 'Year in review', 'Export', 'Log'],
}

// Runs an admin action and shows its error (wrong PIN, lockout...) instead of failing silently.
function useRun() {
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const run = async (fn) => { setErr(''); setBusy(true); try { await fn() } catch (e) { setErr(e.message) } finally { setBusy(false) } }
  return { err, busy, run }
}
const Err = ({ err }) => <Notice msg={err ? { ok: false, text: err } : null} />
const Done = ({ text, className = '' }) => <Notice msg={text ? { ok: true, text } : null} className={className} />

// Auto mode: scores count the moment a player sends them. Off: they wait here for approval.
function AutoMode() {
  const { data, adminPin, actions } = useLeague()
  const { err, busy, run } = useRun()
  const on = data.config.autoApprove
  return (
    <Card>
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="display text-[18px]">Auto mode {on ? 'on' : 'off'}</p>
          <p className="text-[13px] text-ink-muted">{on ? 'Scores count on the table as soon as a player sends them. Fix a wrong one in the Results tab.' : 'Scores wait here until you approve them.'}</p>
        </div>
        <Switch on={on} label="Auto mode" disabled={busy} onChange={(v) => run(() => actions.setConfig('autoApprove', v, adminPin))} />
      </div>
      <Err err={err} />
    </Card>
  )
}

function Approvals() {
  const { data, nameOf, adminPin, actions } = useLeague()
  const { err, busy, run } = useRun()
  const [editing, setEditing] = useState(null) // { id, hg, ag }
  if (!data.submissions.length) return <div className="space-y-3"><AutoMode /><Card><Empty title="All clear">Nothing waiting for approval.</Empty></Card></div>
  return (
    <div className="space-y-3">
      <AutoMode />
      <Err err={err} />
      {data.submissions.map((s) => {
        const m = data.matches.find((x) => x.id === s.matchId)
        const ed = editing?.id === s.id ? editing : null
        return (
          <Card key={s.id} title={`Match ${m.no} · Slot ${m.slot}`} right={<Badge kind="pending">Pending</Badge>}>
            <p className="mb-2">{nameOf(m.home)} <span className="display text-[28px] text-lime px-2">{ed ? `${ed.hg} – ${ed.ag}` : `${s.hg} – ${s.ag}`}</span> {nameOf(m.away)}</p>
            {(s.stats || s.imagePath) && <div className="mb-3"><GameStatsView stats={s.stats} imagePath={s.imagePath} hg={s.hg} ag={s.ag} homeName={nameOf(m.home)} awayName={nameOf(m.away)} /><p className="text-[13px] text-ink-muted mt-1">Check the picture against the score before approving. Editing the score drops the goal times.</p></div>}
            <p className="text-[13px] text-ink-muted mb-3">Sent by {nameOf(s.by)}{s.homeClub || s.awayClub ? ` · ${s.homeClub ?? '?'} v ${s.awayClub ?? '?'}` : ''}</p>
            {ed && (
              <div className="flex gap-2 mb-3">
                {['hg', 'ag'].map((k) => <input key={k} className={`${inputCls} !w-20 text-center`} inputMode="numeric" value={ed[k]} aria-label={k === 'hg' ? 'Home goals' : 'Away goals'} onChange={(e) => setEditing({ ...ed, [k]: e.target.value.replace(/\D/g, '') })} />)}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {ed ? (<>
                <button className={btnPrimary} aria-busy={busy} disabled={busy || ed.hg === '' || ed.ag === ''} onClick={() => run(async () => { await actions.editApprove(s.id, adminPin, { hg: +ed.hg, ag: +ed.ag, homeClub: s.homeClub, awayClub: s.awayClub }); setEditing(null) })}>Save and approve</button>
                <button className={btnSecondary} onClick={() => setEditing(null)}>Cancel</button>
              </>) : (<>
                <button className={btnPrimary} aria-busy={busy} disabled={busy} onClick={() => run(() => actions.approve(s.id, adminPin))}>Approve</button>
                <button className={btnSecondary} onClick={() => setEditing({ id: s.id, hg: String(s.hg), ag: String(s.ag) })}>Edit</button>
                <button className={btnSecondary} aria-busy={busy} disabled={busy} onClick={() => run(() => actions.reject(s.id, adminPin))}>Reject</button>
              </>)}
            </div>
          </Card>
        )
      })}
    </div>
  )
}

// Ready-made messages for the WhatsApp group: open WhatsApp with the text filled in, or copy it.
function Reminders() {
  const { data, table, nameOf } = useLeague()
  const [copied, setCopied] = useState('')
  const msgs = reminderMessages({ data, table, nameOf, url: window.location.origin })
  if (!msgs.length) return <Card><Empty title="Nothing to send">No slots to remind anyone about.</Empty></Card>
  const copy = async (m) => { try { await navigator.clipboard.writeText(m.text); setCopied(m.id); setTimeout(() => setCopied(''), 2000) } catch { /* no clipboard */ } }
  return (
    <div className="grid gap-4 lg:grid-cols-2" data-mo-list>
      {msgs.map((m) => (
        <Card key={m.id} title={m.title}>
          <pre className="whitespace-pre-wrap font-sans text-[14px] bg-raised border border-line rounded-[6px] p-3 mb-3">{m.text}</pre>
          <div className="flex flex-wrap gap-2">
            <a className={btnPrimary} href={waLink(m.text)} target="_blank" rel="noreferrer">Open WhatsApp</a>
            <button className={btnSecondary} onClick={() => copy(m)}>{copied === m.id ? 'Copied' : 'Copy'}</button>
            {m.card && <Link className={btnSecondary} to={m.card}>Make the picture</Link>}
          </div>
        </Card>
      ))}
      <p className="text-[13px] text-ink-muted lg:col-span-2">WhatsApp opens with the message filled in; pick the league group and send. Set a slot deadline in the Slots tab and it shows up here.</p>
    </div>
  )
}

// Direct result entry: forfeits (0-3 loss for the player who missed the slot), or fixing a wrong result.
function Results() {
  const { data, nameOf, adminPin, actions } = useLeague()
  const { err, busy, run } = useRun()
  const [matchId, setMatchId] = useState('')
  const [hg, setHg] = useState('')
  const [ag, setAg] = useState('')
  const [ask, setAsk] = useState('') // waiting for a yes: '', 'home' or 'away' (who forfeits), or 'undo'
  const m = data.matches.find((x) => x.id === matchId)
  return (
    <Card title="Enter or correct a result">
      <div className="space-y-4 max-w-md">
        <Field label="Match">
          <select className={inputCls} value={matchId} onChange={(e) => { const x = data.matches.find((y) => y.id === e.target.value); setAsk(''); setMatchId(e.target.value); setHg(x?.hg ?? ''); setAg(x?.ag ?? '') }}>
            <option value="">Pick a match</option>
            {data.matches.map((x) => <option key={x.id} value={x.id}>#{x.no} · Slot {x.slot} · {nameOf(x.home)} v {nameOf(x.away)}{x.status === 'final' ? ` (${x.hg}-${x.ag})` : ''}</option>)}
          </select>
        </Field>
        <div className="flex gap-3">
          <Field label="Home"><input className={inputCls} inputMode="numeric" value={hg} onChange={(e) => setHg(e.target.value.replace(/\D/g, ''))} /></Field>
          <Field label="Away"><input className={inputCls} inputMode="numeric" value={ag} onChange={(e) => setAg(e.target.value.replace(/\D/g, ''))} /></Field>
        </div>
        <p className="text-[13px] text-ink-muted">A freeze or disconnect: don't approve the abandoned score, just replay.</p>
        {m && (
          <div className="border border-line rounded-[6px] p-3">
            <p className="display text-[15px] mb-2">No-show? 3–0 forfeit {m.forfeit && <Badge kind="pending">Forfeit</Badge>}</p>
            {ask === 'home' || ask === 'away' ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="basis-full">{nameOf(m[ask])} loses 0–3 to {nameOf(m[ask === 'home' ? 'away' : 'home'])}{m.status === 'final' ? `, replacing the ${m.hg}–${m.ag} result` : ''}?</span>
                <button className={btnDanger} aria-busy={busy} disabled={busy} onClick={() => run(async () => { await actions.forfeit(m.id, ask, adminPin); setHg(ask === 'home' ? 0 : 3); setAg(ask === 'home' ? 3 : 0); setAsk('') })}>Yes, forfeit</button>
                <button className={btnSecondary} onClick={() => setAsk('')}>Cancel</button>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {['home', 'away'].map((side) => <button key={side} className={btnSecondary} disabled={busy} onClick={() => setAsk(side)}>{nameOf(m[side])} didn't show</button>)}
              </div>
            )}
          </div>
        )}
        <Err err={err} />
        <div className="flex gap-2">
          <button className={btnPrimary} aria-busy={busy} disabled={!m || hg === '' || ag === '' || busy} onClick={() => run(() => actions.setResult(m.id, adminPin, { hg: +hg, ag: +ag, homeClub: m.homeClub, awayClub: m.awayClub }))}>Save result</button>
          {m?.status === 'final' && ask !== 'undo' && <button className={btnSecondary} disabled={busy} onClick={() => setAsk('undo')}>Undo result</button>}
        </div>
        {m?.status === 'final' && ask === 'undo' && (
          <div className="border border-line rounded-[6px] p-3 flex flex-wrap items-center gap-2">
            <span className="basis-full">Remove the {m.hg}–{m.ag} result? The match goes back to unplayed, and its prediction points and settled bets are undone.</span>
            <button className={btnDanger} aria-busy={busy} disabled={busy} onClick={() => run(async () => { await actions.clearResult(m.id, adminPin); setHg(''); setAg(''); setAsk('') })}>Yes, undo it</button>
            <button className={btnSecondary} onClick={() => setAsk('')}>Cancel</button>
          </div>
        )}
      </div>
    </Card>
  )
}

function PlayerRow({ p }) {
  const { adminPin, actions } = useLeague()
  const { err, busy, run } = useRun()
  const [name, setName] = useState(p.name)
  const [clubs, setClubs] = useState(p.clubs)
  const [pin, setPin] = useState('')
  const [done, setDone] = useState('')
  const ok = (t, fn) => run(async () => { await fn(); setDone(t); setTimeout(() => setDone(''), 2500) })
  return (
    <Card title={p.name} right={done}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name"><div className="flex gap-2"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} /><button className={btnSecondary} aria-busy={busy} disabled={busy || name === p.name} onClick={() => ok('Renamed', () => actions.renamePlayer(p.id, name, adminPin))}>Save</button></div></Field>
        <Field label="New PIN (4 to 6 digits)"><div className="flex gap-2"><input className={inputCls} inputMode="numeric" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} /><button className={btnSecondary} aria-busy={busy} disabled={busy || pin.length < 4} onClick={() => ok('PIN set', async () => { await actions.resetPin(p.id, pin, adminPin); setPin('') })}>Set</button></div></Field>
        <div className="sm:col-span-2">
          <span className="label block mb-1">Clubs ({clubs.length}). You decide how many each player gets.</span>
          <div className="space-y-2">
            {clubs.map((c, i) => (
              <div key={i} className="flex gap-2">
                <input className={inputCls} value={c} aria-label={`Club ${i + 1}`} onChange={(e) => setClubs(clubs.map((x, j) => (j === i ? e.target.value : x)))} />
                <button className={btnSecondary} aria-label={`Remove club ${i + 1}`} onClick={() => setClubs(clubs.filter((_, j) => j !== i))}>Remove</button>
              </div>
            ))}
          </div>
          <div className="flex gap-2 mt-2">
            <button className={btnSecondary} onClick={() => setClubs([...clubs, ''])}>Add club</button>
            <button className={btnPrimary} aria-busy={busy} disabled={busy} onClick={() => ok('Clubs saved', () => actions.setClubs(p.entryId, clubs, adminPin))}>Save clubs</button>
          </div>
        </div>
      </div>
      <div className="mt-2"><Err err={err} /></div>
    </Card>
  )
}

// Works the odds out from the results so far and publishes them for every unplayed game whose slot has not started.
// Players bet at the published price. Once a slot starts its odds are frozen, so publishing again never changes them.
function BetsAdmin() {
  const { data, adminPin, actions, pastForOdds, history } = useLeague()
  const { err, busy, run } = useRun()
  const [done, setDone] = useState('')
  const locked = (slot) => Boolean(data.slots.find((s) => s.slot === slot)?.startedAt)
  const todo = data.matches.filter((m) => m.status !== 'final' && !locked(m.slot))
  const publish = () => run(async () => {
    const finals = data.matches.filter((m) => m.status === 'final')
    const odds = todo.map((m) => ({ match: m.id, ...oddsFromResults(data.players, finals, m.home, m.away, pastForOdds) }))
    const r = await actions.publishOdds(data.season.id, odds, adminPin)
    setDone(`Published odds for ${r.published} game${r.published === 1 ? '' : 's'}.`)
  })
  return (
    <Card title="Odds & bets">
      <p className="text-[13px] text-ink-muted mb-3">Coins are fake: everyone starts with 1000 and nothing real is staked. Publish the odds to open betting. Publish again after results come in to refresh them; a slot's odds freeze when you start the slot, and bets close with it. {data.slips?.length || 0} bet{data.slips?.length === 1 ? '' : 's'} placed so far.</p>
      <Err err={err} />
      <Done text={done} className="mb-3" />
      <button className={btnPrimary} aria-busy={busy} disabled={busy || !history || !todo.length || data.season.status !== 'live'} onClick={publish}>Publish odds for {todo.length} open game{todo.length === 1 ? '' : 's'}</button>
    </Card>
  )
}

// ISO time -> the value a datetime-local input wants, in the phone's own time zone.
const toLocalInput = (iso) => { if (!iso) return ''; const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16) }

function Slots() {
  const { data, adminPin, actions } = useLeague()
  const { err, busy, run } = useRun()
  return (
    <Card title="Slots">
      <p className="text-[13px] text-ink-muted mb-3">Starting a slot locks its predictions and bets. A deadline shows a countdown on Home and Fixtures; games not played by then can be forfeited 3–0 in the Results tab.</p>
      <Err err={err} />
      <div className="grid gap-2 sm:grid-cols-2">
        {data.slots.map((s) => (
          <div key={s.slot} className="border border-line rounded-[6px] px-3 py-2 space-y-2">
            <div className="flex items-center justify-between">
              <span className="display text-[18px]">Slot {s.slot} {s.startedAt && <Badge kind="approved">Started</Badge>}</span>
              <button className={btnSecondary} aria-busy={busy} disabled={busy} onClick={() => run(() => actions.setSlotStarted(data.season.id, s.slot, !s.startedAt, adminPin))}>{s.startedAt ? 'Undo' : 'Start'}</button>
            </div>
            <label className="flex items-center gap-2 text-[13px] text-ink-muted">
              Deadline
              <input type="datetime-local" className={`${inputCls} !h-9 flex-1`} defaultValue={toLocalInput(s.deadline)} key={s.deadline || 'none'} disabled={busy}
                onBlur={(e) => { const v = e.target.value ? new Date(e.target.value).toISOString() : null; if (v !== (s.deadline && new Date(s.deadline).toISOString())) run(() => actions.setSlotDeadline(data.season.id, s.slot, v, adminPin)) }} />
            </label>
          </div>
        ))}
      </div>
    </Card>
  )
}

// Every prediction, including ones still hidden from players. Read through a PIN-checked function.
function PredictionsAdmin() {
  const { data, adminPin, actions, nameOf } = useLeague()
  const [preds, setPreds] = useState(null)
  const [err, setErr] = useState('')
  const firstOpen = data.slots.find((s) => !s.startedAt)?.slot ?? data.slots[data.slots.length - 1].slot
  const [slot, setSlot] = useState(firstOpen)
  const load = async () => { setErr(''); try { setPreds(await actions.adminPredictions(data.season.id, adminPin)) } catch (e) { setErr(e.message) } }
  // Reload whenever the season data changes (a result approved, a slot started...).
  useEffect(() => { load() }, [data]) // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <Err err={err} />
  if (!preds) return <Loading />
  const matches = data.matches.filter((m) => m.slot === slot)
  const started = data.slots.find((s) => s.slot === slot)?.startedAt
  const eligible = (m, p) => data.config.predictOwnMatch || ![m.home, m.away].includes(p.id)
  const mine = (matchId, pid) => preds.find((x) => x.matchId === matchId && x.playerId === pid)
  // How many of this slot's matches each player has predicted
  const progress = data.players.map((p) => ({ p, done: matches.filter((m) => eligible(m, p) && mine(m.id, p.id)).length, of: matches.filter((m) => eligible(m, p)).length }))
  return (
    <div className="space-y-4">
      <Card title="Predictions" right={<button className="underline" onClick={load}>Refresh</button>}>
        <div className="flex flex-wrap items-center gap-3">
          <Field label="Slot">
            <select className={`${inputCls} !w-40`} value={slot} onChange={(e) => setSlot(Number(e.target.value))}>
              {data.slots.map((s) => <option key={s.slot} value={s.slot}>Slot {s.slot}{s.startedAt ? ' (started)' : ''}</option>)}
            </select>
          </Field>
          <Badge kind={started ? 'approved' : 'pending'}>{started ? 'Started: picks are public' : 'Open: picks are hidden from players'}</Badge>
          <span className="text-ink-muted text-[13px]">{preds.length} predictions this season</span>
        </div>
        <div className="flex flex-wrap gap-2 mt-4">
          {progress.map(({ p, done, of }) => (
            <span key={p.id} className={`px-2 py-1 rounded-[2px] border text-[13px] ${done === of ? 'border-lime text-lime' : 'border-line text-ink-muted'}`}>{p.name} {done}/{of}</span>
          ))}
        </div>
      </Card>
      {matches.map((m) => (
        <Card key={m.id} title={`#${m.no} · ${nameOf(m.home)} v ${nameOf(m.away)}`} right={m.status === 'final' ? `Result ${m.hg}–${m.ag}` : 'Not played'}>
          <div className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-4">
            {data.players.map((p) => {
              const x = mine(m.id, p.id)
              return (
                <div key={p.id} className="flex items-center justify-between py-1.5 border-t border-line">
                  <span className="truncate">{p.name}</span>
                  {!eligible(m, p) ? <span className="text-ink-muted text-[13px]">own match</span>
                    : x ? <span className="display text-[18px] text-lime">{x.hg}–{x.ag}{x.points !== null && x.points !== undefined && <span className="text-ink-muted text-[13px]"> +{x.points}</span>}</span>
                    : <span className="text-ink-muted text-[13px]">no pick</span>}
                </div>
              )
            })}
          </div>
        </Card>
      ))}
    </div>
  )
}

// Grow the season: another full cycle, one custom slot, or undo the last (empty) slot.
function FixturesAdmin() {
  const { data, adminPin, actions, finals } = useLeague()
  const { err, busy, run } = useRun()
  const [pairs, setPairs] = useState([{ home: '', away: '' }])
  const [ask, setAsk] = useState('')
  const [done, setDone] = useState('')
  const lastSlot = Math.max(...data.slots.map((s) => s.slot))
  const lastPlayed = data.matches.some((m) => m.slot === lastSlot && m.status === 'final')
  const cycle1 = data.matches.filter((m) => m.cycle === 1)
  const cycleSlots = new Set(cycle1.map((m) => m.slot)).size
  const nextCycle = Math.max(...data.matches.map((m) => m.cycle)) + 1
  const used = pairs.flatMap((p) => [p.home, p.away]).filter(Boolean)
  const dup = new Set(used).size !== used.length
  const ready = pairs.length > 0 && pairs.every((p) => p.home && p.away && p.home !== p.away) && !dup
  const setPair = (i, k, v) => setPairs(pairs.map((p, j) => (j === i ? { ...p, [k]: v } : p)))
  const ok = (msg, fn) => run(async () => { await fn(); setDone(msg); setAsk('') })
  const opts = <>{<option value="">Pick player</option>}{data.players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</>
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="This season" className="lg:col-span-2">
        <p>{data.matches.length} matches in {data.slots.length} slots · {finals.length} played</p>
        <Done text={done} className="mt-2" />
        <div className="mt-2"><Err err={err} /></div>
      </Card>

      <Card title="Add another cycle">
        <p className="mb-3">Adds {cycle1.length} matches in {cycleSlots} slots (cycle {nextCycle}): a copy of cycle 1 with home and away {nextCycle % 2 === 0 ? 'swapped' : 'kept as in cycle 1'}. Everyone plays everyone one more time.</p>
        {ask !== 'cycle' ? <button className={btnPrimary} aria-busy={busy} disabled={busy} onClick={() => setAsk('cycle')}>Add cycle {nextCycle}</button> : (
          <div className="flex flex-wrap items-center gap-2">
            <span>Add {cycle1.length} matches and {cycleSlots} slots?</span>
            <button className={btnPrimary} aria-busy={busy} disabled={busy} onClick={() => ok(`Cycle ${nextCycle} added.`, () => actions.addCycle(data.season.id, adminPin))}>Yes, add</button>
            <button className={btnSecondary} onClick={() => setAsk('')}>Cancel</button>
          </div>
        )}
      </Card>

      <Card title={`Add a slot (slot ${lastSlot + 1})`}>
        <p className="text-ink-muted text-[13px] mb-3">Pick who plays who. A player can appear once per slot. Use it for a rematch, a decider or a makeup game.</p>
        <div className="space-y-2">
          {pairs.map((p, i) => (
            <div key={i} className="grid grid-cols-[1fr_auto_1fr_auto] items-center gap-2">
              <select className={inputCls} value={p.home} aria-label={`Match ${i + 1} home`} onChange={(e) => setPair(i, 'home', e.target.value)}>{opts}</select>
              <span className="text-ink-muted">v</span>
              <select className={inputCls} value={p.away} aria-label={`Match ${i + 1} away`} onChange={(e) => setPair(i, 'away', e.target.value)}>{opts}</select>
              <button className={btnSecondary} aria-label={`Remove match ${i + 1}`} disabled={pairs.length === 1} onClick={() => setPairs(pairs.filter((_, j) => j !== i))}>×</button>
            </div>
          ))}
        </div>
        {dup && <p className="text-live mt-2">A player can only play once per slot.</p>}
        <div className="flex flex-wrap gap-2 mt-3">
          <button className={btnSecondary} disabled={pairs.length >= Math.floor(data.players.length / 2)} onClick={() => setPairs([...pairs, { home: '', away: '' }])}>Add match</button>
          <button className={btnPrimary} aria-busy={busy} disabled={!ready || busy} onClick={() => ok(`Slot ${lastSlot + 1} added.`, async () => { await actions.addSlot(data.season.id, pairs, adminPin); setPairs([{ home: '', away: '' }]) })}>Add slot</button>
        </div>
      </Card>

      <Card title={`Remove slot ${lastSlot}`} className="lg:col-span-2">
        <p className="mb-3">{lastPlayed ? 'The last slot has played matches, so it cannot be removed. Undo those results first (Results tab).' : 'Undo for a slot added by mistake. Only the last slot, and only if nothing in it has been played. Pending scores and predictions for it are deleted.'}</p>
        {ask !== 'remove' ? <button className={btnSecondary} aria-busy={busy} disabled={busy || lastPlayed || data.slots.length <= 1} onClick={() => setAsk('remove')}>Remove slot {lastSlot}</button> : (
          <div className="flex flex-wrap items-center gap-2">
            <span>Delete slot {lastSlot} and its matches?</span>
            <button className={btnPrimary} aria-busy={busy} disabled={busy} onClick={() => ok(`Slot ${lastSlot} removed.`, () => actions.removeSlot(data.season.id, lastSlot, adminPin))}>Yes, remove</button>
            <button className={btnSecondary} onClick={() => setAsk('')}>Cancel</button>
          </div>
        )}
      </Card>
    </div>
  )
}

// Finish the current season and start the next one. The fixtures are generated in the browser
// (src/lib/fixtures.js) and the database checks they form a full home-and-away schedule.

function SeasonsAdmin() {
  const { data, adminPin, actions, finals } = useLeague()
  const { err, busy, run } = useRun()
  // Next number = highest "Season N" so far + 1, so deleting a season does not leave a gap or a clash.
  const [name, setName] = useState(`Season ${Math.max(0, ...data.seasons.map((s) => Number(/(\d+)\s*$/.exec(s.name)?.[1]) || 0)) + 1}`)
  const [picked, setPicked] = useState(() => new Set(data.players.map((p) => p.id)))
  const [newName, setNewName] = useState('')
  const [confirm, setConfirm] = useState('')
  const [finishAsk, setFinishAsk] = useState(false)
  const [deleteAsk, setDeleteAsk] = useState(false)
  const [typed, setTyped] = useState('')
  const [done, setDone] = useState('')
  const everyone = data.allPlayers
  const n = picked.size
  const valid = n >= 2 && n % 2 === 0 && name.trim().length > 0
  const toggle = (id) => setPicked((cur) => { const x = new Set(cur); if (x.has(id)) x.delete(id); else x.add(id); return x })
  const left = data.matches.length - finals.length
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title={`Current: ${data.season.name}`} right={data.season.status}>
        <p className="mb-3">{finals.length} of {data.matches.length} played{left ? `, ${left} left` : ''}.</p>
        {data.season.status === 'live' ? (
          <>
            {finishAsk ? (
              <div className="border-2 border-live rounded-[6px] p-4 space-y-3">
                <p className="font-semibold">Finish {data.season.name} for good?</p>
                {left > 0 && <p className="text-live">{left} match{left === 1 ? '' : 'es'} {left === 1 ? 'has' : 'have'} not been played and will stay unplayed.</p>}
                {data.submissions.length > 0 && <p className="text-live">{data.submissions.length} submitted score{data.submissions.length === 1 ? ' is' : 's are'} still waiting for approval. Approve or reject {data.submissions.length === 1 ? 'it' : 'them'} first.</p>}
                <p className="text-ink-muted text-[13px]">The champion is crowned from the table as it stands. Predictions and title picks close, and the Champion card and every player's recap unlock. The site cannot reopen a finished season.</p>
                <div className="flex flex-wrap gap-2">
                  <button className={btnDanger} aria-busy={busy} disabled={busy}
                    onClick={() => run(async () => { await actions.finishSeason(data.season.id, adminPin); setFinishAsk(false); setDone('Season finished. The Champion card and player recaps are ready.') })}>Yes, finish the season</button>
                  <button className={btnSecondary} onClick={() => setFinishAsk(false)}>Cancel</button>
                </div>
              </div>
            ) : (
              <>
                <button className={btnDanger} onClick={() => setFinishAsk(true)}>Finish season</button>
                <p className="text-ink-muted text-[13px] mt-2">The last step. It archives the season, crowns the champion and unlocks recaps. Starting a new season also finishes this one.</p>
              </>
            )}
            <div className="mt-5 pt-4 border-t border-line">
              {deleteAsk ? (
                <div className="border-2 border-live rounded-[6px] p-4 space-y-3">
                  <p className="font-semibold">Delete {data.season.name} for good?</p>
                  <p className="text-live">This erases its {data.matches.length} matches ({finals.length} played), predictions, title picks, odds and bets. It cannot be undone.</p>
                  <p className="text-ink-muted text-[13px]">Type <span className="text-ink font-semibold">{data.season.name}</span> to confirm. Finished seasons can never be deleted.</p>
                  <input className={inputCls} value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Type the season name to confirm" />
                  <div className="flex flex-wrap gap-2">
                    <button className={btnDanger} aria-busy={busy} disabled={busy || typed.trim() !== data.season.name}
                      onClick={() => run(async () => { await actions.deleteSeason(data.season.id, adminPin); setDeleteAsk(false); setTyped(''); setDone('Season deleted.') })}>Yes, delete it</button>
                    <button className={btnSecondary} onClick={() => { setDeleteAsk(false); setTyped('') }}>Cancel</button>
                  </div>
                </div>
              ) : (
                <>
                  <button className={btnSecondary} onClick={() => setDeleteAsk(true)}>Delete season</button>
                  <p className="text-ink-muted text-[13px] mt-2">For a season started by mistake. Only a season that is not finished can be deleted.</p>
                </>
              )}
            </div>
          </>
        ) : (
          <div className="space-y-1">
            <p className="text-ink-muted">This season is finished.</p>
            <p><Link to="/share?card=champion" className="text-brand-bright">Make the Champion card</Link> · <Link to="/seasons" className="text-brand-bright">Open the season recaps</Link></p>
          </div>
        )}
        <Done text={done} className="mt-2" />
        <div className="mt-4"><Err err={err} /></div>
      </Card>

      <Card title="Add a player">
        <div className="flex gap-2">
          <input className={inputCls} placeholder="Player name" value={newName} onChange={(e) => setNewName(e.target.value)} />
          <button className={btnSecondary} aria-busy={busy} disabled={busy || !newName.trim()} onClick={() => run(async () => { await actions.addPlayer(newName, adminPin); setNewName('') })}>Add</button>
        </div>
        <p className="text-ink-muted text-[13px] mt-2">New players have no PIN. Set one under Players once they are in a season.</p>
      </Card>

      <Card title="Start a new season" className="lg:col-span-2">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-3">
            <Field label="Season name"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <p className={valid ? 'text-lime' : 'text-live'}>{n} players selected: {valid ? `${n * (n - 1)} matches, ${(n - 1) * 2} slots` : 'pick an even number, at least 2'}</p>
            <p className="text-ink-muted text-[13px]">Fixtures are generated with the circle method: everyone plays everyone home and away. Clubs carry over from each player's last season, and you can edit them under Players.</p>
          </div>
          <div className="grid grid-cols-2 gap-1 content-start">
            {everyone.map((p) => (
              <label key={p.id} className="flex items-center gap-2 h-11 px-2 border border-line rounded-[6px] bg-raised">
                <input type="checkbox" className="!min-h-0 w-5 h-5" checked={picked.has(p.id)} onChange={() => toggle(p.id)} />
                <span>{p.name}</span>
              </label>
            ))}
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {confirm !== 'ask' ? (
            <button className={btnPrimary} aria-busy={busy} disabled={!valid || busy} onClick={() => setConfirm('ask')}>Start season</button>
          ) : (
            <>
              <span>Finish {data.season.name} and start {name.trim()}?</span>
              <button className={btnPrimary} aria-busy={busy} disabled={busy} onClick={() => run(async () => { await actions.createSeason(name.trim(), everyone.filter((p) => picked.has(p.id)).map((p) => p.id), adminPin); setConfirm(''); setDone(`${name.trim()} started.`) })}>Yes, start it</button>
              <button className={btnSecondary} onClick={() => setConfirm('')}>Cancel</button>
            </>
          )}
        </div>
      </Card>
    </div>
  )
}

// Every friendly, waiting or not: correct a wrong score or delete one. Friendlies never touch the league.
function FriendliesAdmin() {
  const { data, nameOf, adminPin, actions } = useLeague()
  const { err, busy, run } = useRun()
  const [editing, setEditing] = useState(null) // { id, hg, ag }
  const list = data.friendlies || []
  if (!list.length) return <Card><Empty>No friendlies yet.</Empty></Card>
  return (
    <div className="space-y-3">
      <Err err={err} />
      {list.map((f) => {
        const ed = editing?.id === f.id ? editing : null
        return (
          <Card key={f.id} title={`${nameOf(f.home)} v ${nameOf(f.away)}`} right={new Date(f.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}>
            <p className="mb-1"><span className="display text-[28px] text-lime">{f.hg} – {f.ag}</span> <span className="text-ink-muted text-[13px]">logged by {nameOf(f.home)}</span></p>
            {(f.stats || f.imagePath) && <details className="mb-3"><summary className="label cursor-pointer">Highlights</summary><div className="mt-2"><GameStatsView stats={f.stats} imagePath={f.imagePath} hg={f.hg} ag={f.ag} homeName={nameOf(f.home)} awayName={nameOf(f.away)} /></div></details>}
            {ed && (
              <div className="flex gap-2 mb-3">
                {['hg', 'ag'].map((k) => <input key={k} className={`${inputCls} !w-20 text-center`} inputMode="numeric" value={ed[k]} aria-label={k === 'hg' ? `${nameOf(f.home)} goals` : `${nameOf(f.away)} goals`} onChange={(e) => setEditing({ ...ed, [k]: e.target.value.replace(/\D/g, '') })} />)}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {ed ? (<>
                <button className={btnPrimary} aria-busy={busy} disabled={busy || ed.hg === '' || ed.ag === ''} onClick={() => run(async () => { await actions.friendlyEdit(f.id, adminPin, +ed.hg, +ed.ag); setEditing(null) })}>Save score</button>
                <button className={btnSecondary} onClick={() => setEditing(null)}>Cancel</button>
              </>) : (<>
                <button className={btnSecondary} onClick={() => setEditing({ id: f.id, hg: String(f.hg), ag: String(f.ag) })}>Edit score</button>
                <button className={`${btnSecondary} !text-live`} aria-busy={busy} disabled={busy} onClick={() => { if (window.confirm(`Delete ${nameOf(f.home)} ${f.hg}–${f.ag} ${nameOf(f.away)} for good?`)) run(() => actions.friendlyDelete(f.id, adminPin)) }}>Delete</button>
              </>)}
            </div>
          </Card>
        )
      })}
    </div>
  )
}

// One cup game: type the score (and who won on penalties if a knockout game is level).
function TieEditor({ cup, t, save }) {
  const { nameOf } = useLeague()
  const { err, busy, run } = useRun()
  const [ga, setGa] = useState(t.res?.ga ?? '')
  const [gb, setGb] = useState(t.res?.gb ?? '')
  const [pen, setPen] = useState(t.res?.pen ?? '')
  const ready = t.a && t.b
  const level = ga !== '' && ga === gb && t.round !== 'G'
  const name = (id, side) => (id ? nameOf(id) : placeholder(t.from[side]))
  return (
    <div className="border border-line rounded-[6px] p-3 bg-raised">
      <div className="grid grid-cols-[1fr_auto_auto_auto_1fr] items-center gap-2">
        <span className={`text-right truncate ${ready ? 'font-semibold' : 'text-ink-muted italic'}`}>{name(t.a, 0)}</span>
        <input aria-label={`${name(t.a, 0)} goals`} className={`${inputCls} !w-14 text-center`} inputMode="numeric" disabled={!ready} value={ga} onChange={(e) => setGa(e.target.value.replace(/\D/g, ''))} />
        <span className="text-ink-muted">–</span>
        <input aria-label={`${name(t.b, 1)} goals`} className={`${inputCls} !w-14 text-center`} inputMode="numeric" disabled={!ready} value={gb} onChange={(e) => setGb(e.target.value.replace(/\D/g, ''))} />
        <span className={`truncate ${ready ? 'font-semibold' : 'text-ink-muted italic'}`}>{name(t.b, 1)}</span>
      </div>
      {level && (
        <div className="mt-2 flex items-center gap-2 text-[14px]">
          <span className="text-ink-muted">Level. Won on penalties:</span>
          {[['a', t.a], ['b', t.b]].map(([k, id]) => <button key={k} className={`${btnSecondary} !h-9 ${pen === k ? '!bg-brand' : ''}`} onClick={() => setPen(k)}>{nameOf(id)}</button>)}
        </div>
      )}
      <Err err={err} />
      <div className="mt-2 flex gap-2">
        <button className={`${btnPrimary} !h-10`} aria-busy={busy} disabled={!ready || ga === '' || gb === '' || busy} onClick={() => run(() => save(scoreTie(cup, t.id, +ga, +gb, pen)))}>Save</button>
        {t.res && <button className={`${btnSecondary} !h-10`} aria-busy={busy} disabled={busy} onClick={() => run(async () => { await save(clearTie(cup, t.id)); setGa(''); setGb(''); setPen('') })}>Clear</button>}
      </div>
    </div>
  )
}

// The cup: pick a format, confirm the seeding (from the table), then enter scores as the games are played.
// Swap a player in, change the seeding or rename the cup while it is still running. Scores that were played by a
// line-up that no longer exists are dropped, nothing else.
function ReseedCup({ cup, players, save }) {
  const { err, busy, run } = useRun()
  const [open, setOpen] = useState(false)
  const [seeds, setSeeds] = useState(cup.seeds)
  const [name, setName] = useState(cup.name)
  const setSeed = (i, id) => setSeeds((cur) => { const n = [...cur]; const j = n.indexOf(id); if (j >= 0) n[j] = n[i]; n[i] = id; return n })
  const dropped = open ? cupTies(reseedCup(cup, seeds, name)).filter((t) => cup.results?.[t.id] && !reseedCup(cup, seeds, name).results[t.id]).length : 0
  if (!open) return <div className="mt-4 pt-4 border-t border-line"><button className={btnSecondary} onClick={() => setOpen(true)}>Change players or seeding</button></div>
  return (
    <div className="mt-4 pt-4 border-t border-line space-y-3 max-w-xl">
      <Field label="Name"><input className={inputCls} maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <div className="grid gap-2 sm:grid-cols-2">
        {seeds.map((id, i) => (
          <label key={i} className="flex items-center gap-2"><span className="display w-6 text-ink-muted">{i + 1}</span>
            <select className={inputCls} value={id} onChange={(e) => setSeed(i, e.target.value)}>{players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>))}
      </div>
      <p className="text-[13px] text-ink-muted">{dropped ? `${dropped} saved score${dropped === 1 ? '' : 's'} will be removed because those players no longer meet.` : 'No saved scores are affected.'} Picking someone already in the cup swaps the two.</p>
      <Err err={err} />
      <div className="flex gap-3">
        <button className={btnPrimary} aria-busy={busy} disabled={busy} onClick={() => run(async () => { await save(reseedCup(cup, seeds, name)); setOpen(false) })}>Save changes</button>
        <button className={btnSecondary} onClick={() => { setSeeds(cup.seeds); setName(cup.name); setOpen(false) }}>Cancel</button>
      </div>
    </div>
  )
}

function CupAdmin() {
  const { data, table, nameOf, adminPin, actions } = useLeague()
  const { err, busy, run } = useRun()
  const cups = data.cups || []
  const cup = cups[cups.length - 1]
  const live = cup && !cupChampion(cup)
  const [format, setFormat] = useState('knockout')
  const [name, setName] = useState('')
  const [seeds, setSeeds] = useState(() => table.map((r) => r.id))
  const saveCup = (next) => actions.setCups([...cups.slice(0, -1), next], adminPin)
  const setSeed = (i, id) => setSeeds((cur) => { const n = [...cur]; const j = n.indexOf(id); if (j >= 0) n[j] = n[i]; n[i] = id; return n })
  const ties = live || cup ? cupTies(cup) : []
  return (
    <div className="space-y-4">
      {!live && (
        <Card title="Start a cup">
          <div className="space-y-4 max-w-xl">
            {cup && <Notice msg={{ ok: true, text: `${cup.name} is finished. Its champion is saved under Past cups.` }} />}
            <Field label="Name"><input className={inputCls} placeholder="Overnight Cup" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <div>
              <span className="label block mb-1">Format</span>
              <div className="grid gap-2 sm:grid-cols-2">
                {Object.entries(FORMATS).map(([k, f]) => (
                  <button key={k} onClick={() => setFormat(k)} className={`text-left rounded-[6px] border p-3 ${format === k ? 'border-brand-bright bg-brand/15' : 'border-line bg-raised'}`}>
                    <span className="display text-[18px] block">{f.name}</span><span className="text-[14px] text-ink-muted">{f.blurb}</span>
                  </button>))}
              </div>
            </div>
            <div>
              <span className="label block mb-1">Seeding (best first)</span>
              <div className="grid gap-2 sm:grid-cols-2">
                {seeds.slice(0, 8).map((id, i) => (
                  <label key={i} className="flex items-center gap-2"><span className="display w-6 text-ink-muted">{i + 1}</span>
                    <select className={inputCls} value={id} onChange={(e) => setSeed(i, e.target.value)}>{data.players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>))}
              </div>
              <div className="mt-3"><span className="label block mb-1">Or draw the seeding live</span>
                <DrawLauncher title={`${name.trim() || 'Overnight Cup'} draw`} startLabel="Draw the seeding live" disabled={data.players.length < 8} pool={data.players.map((p) => p.name)}
                  make={() => { const order = shuffle(data.players.map((p) => p.id)).slice(0, 8); return { steps: cupDrawSteps(order, format, nameOf), result: order } }}
                  finishLabel="Use this seeding" onFinish={(order) => setSeeds(order)} /></div>
              <p className="text-[13px] text-ink-muted mt-1">Starts as the current table. {format === 'knockout' ? '1 plays 8, 4 plays 5, 2 plays 7, 3 plays 6.' : 'Group A is seeds 1, 4, 5, 8. Group B is seeds 2, 3, 6, 7.'}</p>
            </div>
            <Err err={err} />
            <button className={btnPrimary} aria-busy={busy} disabled={busy || seeds.length < 8} onClick={() => run(() => actions.setCups([...cups, newCup(format, name, seeds.slice(0, 8))], adminPin))}>Start cup</button>
          </div>
        </Card>
      )}
      {cup && (
        <>
          <Card title={`${cup.name}: enter scores`} right={FORMATS[cup.format].name}>
            {['G', 'QF', 'SF', 'F'].filter((r) => ties.some((t) => t.round === r)).map((r) => (
              <div key={r} className="mb-5 last:mb-0">
                <p className="display text-[16px] tracking-[0.08em] mb-2">{ROUND_NAMES[r]}</p>
                <div className="grid gap-3 lg:grid-cols-2">{ties.filter((t) => t.round === r).map((t) => <TieEditor key={t.id + (t.a || '') + (t.b || '') + JSON.stringify(t.res)} cup={cup} t={t} save={saveCup} />)}</div>
              </div>))}
            {live && <ReseedCup cup={cup} players={data.players} save={saveCup} />}
            <div className="mt-4 pt-4 border-t border-line flex items-center gap-3">
              <button className={btnDanger} aria-busy={busy} disabled={busy} onClick={() => { if (confirm(`Delete ${cup.name}? Its bracket and results are lost.`)) run(() => actions.setCups(cups.slice(0, -1), adminPin)) }}>Delete this cup</button>
              {cupChampion(cup) && <span className="text-ink-muted">Champion: {nameOf(cupChampion(cup))}</span>}
            </div>
          </Card>
          <CupView cup={cup} />
        </>
      )}
    </div>
  )
}

function download(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// Spreadsheet downloads (CSV opens in Excel, Google Sheets and Numbers).
function ExportAdmin() {
  const { data, table, history } = useLeague()
  const stamp = new Date().toISOString().slice(0, 10)
  const items = [
    ['All results', 'Every finished game of every season, one row each.', () => download(`overnight-results-${stamp}.csv`, toCsv(resultsRows(history))), !history],
    ['League table', `The ${data.season.name} table as it stands now.`, () => download(`overnight-table-${stamp}.csv`, toCsv(tableRows(table))), false],
    ['Players', `The ${data.season.name} players and their clubs.`, () => download(`overnight-players-${stamp}.csv`, toCsv(playerRows(data.players))), false],
  ]
  return (
    <Card title="Download as a spreadsheet">
      <div className="grid gap-3 md:grid-cols-3">
        {items.map(([title, blurb, go, off]) => (
          <div key={title} className="border border-line rounded-[6px] p-3 bg-raised flex flex-col gap-2">
            <p className="display text-[18px]">{title}</p><p className="text-[14px] text-ink-muted flex-1">{blurb}</p>
            <button className={btnSecondary} disabled={off} onClick={go}>{off ? 'Loading…' : 'Download CSV'}</button>
          </div>))}
      </div>
      <p className="text-[13px] text-ink-muted mt-3">Open the file in Excel or Google Sheets. Nothing leaves your device: the file is built in the browser.</p>
    </Card>
  )
}

const WHEN = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lagos' })
const AUDIT_LABEL = { submitted: 'Score sent', approved: 'Approved', rejected: 'Rejected', result: 'Result', result_changed: 'Result edited', result_cleared: 'Result removed', forfeit: 'Forfeit', pin_reset: 'PIN reset', renamed: 'Renamed', setting: 'Setting', deadline: 'Deadline', slot: 'Slot' }

// Who changed what, and when. Written by the database itself, so it cannot be skipped by any route.
function AuditLog() {
  const { adminPin, actions } = useLeague()
  const [rows, setRows] = useState(null)
  const [err, setErr] = useState('')
  const [only, setOnly] = useState('')
  const load = () => { setErr(''); actions.adminAudit(adminPin).then(setRows).catch((e) => setErr(e.message)) }
  useEffect(load, []) // eslint-disable-line react-hooks/exhaustive-deps
  const shown = (rows || []).filter((r) => !only || r.action === only)
  return (
    <Card title="Activity log" right={rows ? `${shown.length} shown` : ''}>
      <div className="flex flex-wrap gap-2 mb-3">
        <select aria-label="Filter by type" className={`${inputCls} !w-auto`} value={only} onChange={(e) => setOnly(e.target.value)}>
          <option value="">All activity</option>{Object.entries(AUDIT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button className={btnSecondary} onClick={load}>Refresh</button>
      </div>
      <Err err={err} />
      {!rows && !err && <p className="text-ink-muted">Loading…</p>}
      {rows && shown.length === 0 && <Empty title="Nothing logged yet">Approvals, edits, forfeits, PIN resets and setting changes appear here from now on.</Empty>}
      <ul className="divide-y divide-line">
        {shown.map((r) => (
          <li key={r.id} className="py-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="label shrink-0 w-28">{WHEN.format(new Date(r.at))}</span>
            <Badge kind={['result_changed', 'result_cleared', 'forfeit', 'rejected'].includes(r.action) ? 'pending' : 'ft'}>{AUDIT_LABEL[r.action] || r.action}</Badge>
            <span className="min-w-0 flex-1 basis-60">{r.summary}</span>
          </li>))}
      </ul>
      <p className="text-[13px] text-ink-muted mt-3">Only the admin can see this. It records the most recent 300 changes. On the demo site there is no log.</p>
    </Card>
  )
}

// Awards night: the admin starts it on their own screen (cast it or hold the phone up) so nobody sees a winner early.
function AwardsNight() {
  const { history } = useLeague()
  const [pick, setPick] = useState('')
  const [open, setOpen] = useState(null)
  if (!history) return <Card><p className="text-ink-muted">Loading…</p></Card>
  const seasons = [...history].reverse().filter((h) => h.matches.length > 0)
  const chosen = seasons.find((h) => h.season.id === pick) || seasons[0]
  if (!chosen) return <Card><Empty title="No season to celebrate yet">Play some games first. Awards night needs results.</Empty></Card>
  const slides = ceremonySlides(chosen.players, chosen.matches, chosen.season.name)
  return (
    <Card title="Awards night">
      <div className="space-y-4 max-w-xl">
        <p>Each award appears as an envelope first, then the winner is revealed, building up to the champion. Start it on this screen so the winners stay a surprise. Tap or use the arrow keys to move on.</p>
        <Field label="Season">
          <select className={inputCls} value={chosen.season.id} onChange={(e) => setPick(e.target.value)}>
            {seasons.map((h) => <option key={h.season.id} value={h.season.id}>{h.season.name}{h.season.status === 'finished' ? '' : ' (not finished)'}</option>)}
          </select>
        </Field>
        <p className="text-ink-muted text-[13px]">{slides.length} slides. Spoken lines play once they have been recorded (<code>npm run voice</code>); until then it is silent but still has the music.</p>
        <button className={btnPrimary} onClick={() => setOpen(slides)}>Start awards night</button>
      </div>
      {open && <Recap slides={open} title="Awards night" seasonName={chosen.season.name} onClose={() => setOpen(null)} />}
    </Card>
  )
}

// Runs one draw. `make()` returns { steps, result } (random, worked out up front and locked in); the steps are revealed one at a
// time. "Show on everyone's phones" writes only the steps revealed so far to the shared row, so nothing is spoiled.
function DrawLauncher({ title, make, pool, finishLabel, onFinish, disabled, startLabel = 'Start the draw' }) {
  const { setLiveDraw } = useLeague()
  const [mode, setMode] = useState('screen')
  const [style, setStyle] = useState('balls')
  const [run, setRun] = useState(null) // { draw, result, shown }
  const [err, setErr] = useState('')
  const live = useRef(false)
  const publish = (draw, shown) => (mode === 'phones' ? setLiveDraw(publicDraw(draw, shown)).catch((e) => setErr(e.message)) : Promise.resolve())
  const begin = async () => {
    setErr('')
    const { steps, result } = make()
    const draw = { id: `d${Date.now()}`, title, style, steps }
    live.current = mode === 'phones'
    setRun({ draw, result, shown: 0 }); await publish(draw, 0)
  }
  const close = () => { setRun(null); if (live.current) { live.current = false; setLiveDraw(null).catch(() => {}) } }
  useEffect(() => () => { if (live.current) setLiveDraw(null).catch(() => {}) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const seg = (on) => `px-3 h-11 rounded-[6px] border ${on ? 'border-brand-bright bg-brand/15' : 'border-line bg-raised'}`
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Where to show it">
        <button type="button" aria-pressed={mode === 'screen'} className={seg(mode === 'screen')} onClick={() => setMode('screen')}>This screen only</button>
        <button type="button" aria-pressed={mode === 'phones'} className={seg(mode === 'phones')} onClick={() => setMode('phones')}>Show on everyone's phones</button>
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Style">
        <button type="button" aria-pressed={style === 'balls'} className={seg(style === 'balls')} onClick={() => setStyle('balls')}>Lottery ball</button>
        <button type="button" aria-pressed={style === 'cards'} className={seg(style === 'cards')} onClick={() => setStyle('cards')}>Flip cards</button>
      </div>
      <button type="button" className={btnPrimary} disabled={disabled} onClick={begin}>{startLabel}</button>
      <Err err={err} />
      {run && (
        <LiveDraw title={title} steps={run.draw.steps.slice(0, run.shown)} total={run.draw.steps.length} style={style} pool={pool} onClose={close}
          onNext={async () => { const n = run.shown + 1; setRun((r) => ({ ...r, shown: n })); await publish(run.draw, n) }}>
          <button type="button" className={btnSecondary} onClick={begin}>Draw again</button>
          {onFinish && <button type="button" className={btnPrimary} onClick={async () => { try { await onFinish(run.result); close() } catch (e) { setErr(e.message); close() } }}>{finishLabel}</button>}
          <button type="button" className={btnSecondary} onClick={close}>Close</button>
        </LiveDraw>
      )}
    </div>
  )
}

function DrawAdmin() {
  const { data, adminPin, actions, nameOf } = useLeague()
  const { err, busy, run } = useRun()
  const everyone = data.allPlayers
  const [name, setName] = useState(`Season ${Math.max(0, ...data.seasons.map((s) => Number(/(\d+)\s*$/.exec(s.name)?.[1]) || 0)) + 1}`)
  const [picked, setPicked] = useState(() => new Set(data.players.map((p) => p.id)))
  const [cycle, setCycle] = useState(1)
  const [done, setDone] = useState('')
  const cycles = [...new Set(data.matches.map((m) => m.cycle))].sort((a, b) => a - b)
  const n = picked.size
  const valid = n >= 2 && n % 2 === 0 && name.trim().length > 0
  const nameIn = (id) => everyone.find((p) => p.id === id)?.name ?? nameOf(id)
  const toggle = (id) => setPicked((cur) => { const x = new Set(cur); if (x.has(id)) x.delete(id); else x.add(id); return x })
  const chosen = everyone.filter((p) => picked.has(p.id)).map((p) => p.id)
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Draw a new season">
        <div className="space-y-4">
          <p>Draws each player's number. The whole home-and-away schedule follows from the numbers, so this decides every pairing. Redraw as often as you like before you confirm.</p>
          <Field label="Season name"><input className={inputCls} maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-1">
            {everyone.map((p) => (
              <label key={p.id} className="flex items-center gap-2 h-11 px-2 border border-line rounded-[6px] bg-raised">
                <input type="checkbox" className="!min-h-0 w-5 h-5" checked={picked.has(p.id)} onChange={() => toggle(p.id)} /><span>{p.name}</span>
              </label>))}
          </div>
          {!valid && <p className="text-[13px] text-ink-muted">Pick an even number of players (at least 2) and give the season a name.</p>}
          <DrawLauncher title={`${name.trim() || 'New season'} draw`} disabled={!valid} pool={chosen.map(nameIn)}
            make={() => { const order = shuffle(chosen); return { steps: seasonDrawSteps(order, nameIn), result: order } }}
            finishLabel={`Start ${name.trim() || 'the season'} with this order`}
            onFinish={(order) => run(async () => { await actions.createSeason(name.trim(), order, adminPin); setDone(`${name.trim()} started with the drawn order.`) })} />
          <Err err={err} /><Done text={done} />
          {busy && <p className="text-ink-muted">Starting the season…</p>}
        </div>
      </Card>
      <Card title="Reveal a cycle's fixtures">
        <div className="space-y-4">
          <p>Before a cycle starts, unveil who plays whom in each slot. Nothing is re-drawn: this reveals the schedule that is already set for {data.season.name}.</p>
          <Field label="Cycle">
            <select className={inputCls} value={cycle} onChange={(e) => setCycle(Number(e.target.value))}>{cycles.map((c) => <option key={c} value={c}>Cycle {c}</option>)}</select>
          </Field>
          <DrawLauncher title={`${data.season.name}: cycle ${cycle}`} startLabel="Start the reveal" disabled={!cycles.length} pool={data.players.map((p) => p.name)}
            make={() => ({ steps: cycleRevealSteps(data.matches, cycle, nameOf), result: null })} />
        </div>
      </Card>
      <p className="text-[13px] text-ink-muted lg:col-span-2">Cup seeding has its own live draw under the Cup tab. "Show on everyone's phones" puts a banner on every player's screen; they tap it to watch as each result lands.</p>
    </div>
  )
}

// Year in review: every game of a calendar year, league and friendlies together. The admin plays it full-screen; once a
// year is released, players can play their own year from their profile.
function YearInReview() {
  const { data, history, yearGames, nameOf, actions, adminPin } = useLeague()
  const [pick, setPick] = useState('')
  const [open, setOpen] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  if (!history || !yearGames) return <Card><p className="text-ink-muted">Loading…</p></Card>
  const years = yearsWithGames(yearGames)
  if (!years.length) return <Card><Empty title="No year to look back on yet">Play some games first. The year in review needs results.</Empty></Card>
  const year = years.includes(Number(pick)) ? Number(pick) : years[0]
  const released = (data.yearsReleased || []).includes(year)
  const slides = yearRecapSlides(yearGames, year, nameOf, history)
  const setRelease = async (on) => {
    setBusy(true); setMsg(null)
    try {
      const next = on ? [...new Set([...(data.yearsReleased || []), year])] : (data.yearsReleased || []).filter((y) => y !== year)
      await actions.setYearsReleased(next, adminPin)
      setMsg({ ok: true, text: on ? `${year} is released. Players can play their own year from their profile.` : `${year} is hidden from players again.` })
    } catch (e) { setMsg({ ok: false, text: e.message }) } finally { setBusy(false) }
  }
  return (
    <Card title="Year in review">
      <div className="space-y-4 max-w-xl">
        <p>The whole calendar year in one go: the league year first, then one story for every player. It counts every game played that year, league and friendlies together. Start it on this screen so nothing is spoiled. Tap or use the arrow keys to move on.</p>
        <Field label="Year">
          <select className={inputCls} value={year} onChange={(e) => setPick(e.target.value)}>
            {years.map((y) => <option key={y} value={y}>{y} · {gamesInYear(yearGames, y).length} games</option>)}
          </select>
        </Field>
        <p className="text-ink-muted text-[13px]">{slides.length} slides. Spoken lines play once they have been recorded (<code>npm run voice</code>); until then it is silent but still has the music.</p>
        <button className={btnPrimary} onClick={() => setOpen(slides)}>Start the {year} in review</button>
        <div className="border-t border-line pt-4 space-y-2">
          <p><strong>Release {year} to players:</strong> {released ? 'released' : 'not released'}. Once released, each player gets a "Play my {year}" button on their profile.</p>
          <button className={released ? btnSecondary : btnPrimary} aria-busy={busy} disabled={busy} onClick={() => setRelease(!released)}>{released ? `Hide ${year} again` : `Release ${year}`}</button>
          {msg && <Notice msg={msg} />}
        </div>
      </div>
      {open && <Recap slides={open} title={`${year} in review`} seasonName={String(year)} onClose={() => setOpen(null)} />}
    </Card>
  )
}

export default function Admin() {
  const { data, error } = useLeague()
  const [tab, setTab] = useState('Approvals')
  const section = Object.keys(SECTIONS).find((s) => SECTIONS[s].includes(tab))
  if (!data) return <Loading error={error} />
  return (
    <>
      <PageTitle title="Admin" sub={`${data.submissions.length} pending`} />
      <AdminGate>
        <div role="group" aria-label="Admin sections" className="grid grid-cols-4 gap-1 mb-2 sm:max-w-xl">
          {Object.entries(SECTIONS).map(([name, tabs]) => <button key={name} aria-pressed={section === name} onClick={() => setTab(tabs[0])} className={`display h-11 rounded-[2px] tracking-[0.06em] ${section === name ? 'bg-brand text-ink' : 'bg-raised text-ink-muted'}`}>{name}</button>)}
        </div>
        <div role="group" aria-label={`${section} tools`} className="flex flex-wrap gap-1 mb-4">
          {SECTIONS[section].map((t) => <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)} className={`display px-3 h-11 rounded-[2px] border tracking-[0.06em] ${tab === t ? 'border-lime text-lime' : 'border-line text-ink-muted'}`}>{t}</button>)}
        </div>
        {tab === 'Approvals' && <Approvals />}
        {tab === 'Reminders' && <Reminders />}
        {tab === 'Results' && <Results />}
        {tab === 'Cup' && <CupAdmin />}
        {tab === 'Friendlies' && <FriendliesAdmin />}
        {tab === 'Players' && <div className="grid gap-4 lg:grid-cols-2">{data.players.map((p) => <PlayerRow key={p.id + p.name} p={p} />)}</div>}
        {tab === 'Slots' && <Slots />}
        {tab === 'Bets' && <BetsAdmin />}
        {tab === 'Predictions' && <PredictionsAdmin />}
        {tab === 'Fixtures' && <FixturesAdmin />}
        {tab === 'Seasons' && <SeasonsAdmin />}
        {tab === 'Draw' && <DrawAdmin />}
        {tab === 'Awards night' && <AwardsNight />}
        {tab === 'Year in review' && <YearInReview />}
        {tab === 'Export' && <ExportAdmin />}
        {tab === 'Log' && <AuditLog />}
      </AdminGate>
    </>
  )
}
