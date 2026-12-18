// Friendlies: casual games any two league players can log whenever they like. One player enters the score,
// the OTHER confirms it with their own PIN. They have their own table and head-to-head and never touch the league.
import { useMemo, useState } from 'react'
import { useLeague } from '../lib/League.jsx'
import { friendlyGames, friendlyPlayers } from '../lib/friendlies.js'
import { computeTable } from '../lib/stats.js'
import { AdminGate, Card, Field, Loading, btnPrimary, inputCls } from '../components/ui.jsx'
import LeagueTable from '../components/LeagueTable.jsx'
import Matchup from '../components/Matchup.jsx'
import HighlightsUpload from '../components/HighlightsUpload.jsx'
import { statsMatchScore } from '../lib/highlights.js'
import FriendlyList from '../components/FriendlyList.jsx'

/** One waiting friendly with its own PIN box: the opponent confirms or rejects, the sender cancels. */
function Waiting({ f, nameOf, actions, setMsg, adminPin, onDelete }) {
  const [pin, setPin] = useState('')
  const [who, setWho] = useState('')
  const run = async (fn, ok) => {
    try { await fn(); setMsg({ ok: true, text: ok }); setPin('') } catch (e) { setMsg({ ok: false, text: e.message }) }
  }
  return (
    <div className="py-2 border-t border-line first:border-t-0">
      <p className="mb-2">{nameOf(f.home)} <span className="display text-[18px] text-lime px-1">{f.hg} – {f.ag}</span> {nameOf(f.away)}
        <span className="text-ink-muted text-[13px]"> · logged by {nameOf(f.home)}, waiting for {nameOf(f.away)}</span></p>
      <div className="flex flex-wrap gap-2 items-center">
        <select className={`${inputCls} !w-auto`} value={who} onChange={(e) => setWho(e.target.value)} aria-label="Who are you">
          <option value="">I am…</option>
          <option value={f.away}>{nameOf(f.away)}</option>
          <option value={f.home}>{nameOf(f.home)}</option>
        </select>
        <input className={`${inputCls} !w-28`} inputMode="numeric" type="password" placeholder="PIN" value={pin} onChange={(e) => setPin(e.target.value)} />
        <button disabled={!who || !pin || who !== f.away} className={btnPrimary} onClick={() => run(() => actions.friendlyConfirm(f.id, who, pin), 'Confirmed. It now counts in the friendly table.')}>Confirm</button>
        {adminPin && <button className="px-3 h-11 bg-raised text-red-400" onClick={() => onDelete(f.id)}>Delete (admin)</button>}
        <button disabled={!who || !pin} className="px-3 h-11 bg-raised" onClick={() => run(() => actions.friendlyDrop(f.id, who, pin), who === f.home ? 'Cancelled.' : 'Rejected.')}>{who === f.home ? 'Cancel' : 'Reject'}</button>
      </div>
    </div>
  )
}

export default function Friendlies() {
  const { data, nameOf, actions, adminPin, error } = useLeague()
  const [me, setMe] = useState('')
  const [opp, setOpp] = useState('')
  const [mine, setMine] = useState('')
  const [theirs, setTheirs] = useState('')
  const [pin, setPin] = useState('')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const [shot, setShot] = useState(null)
  const [shotKey, setShotKey] = useState(0)
  const [a, setA] = useState('')
  const [b, setB] = useState('')

  const friendlies = data?.friendlies
  const games = useMemo(() => friendlyGames(friendlies), [friendlies])
  const players = useMemo(() => friendlyPlayers(games, data?.allPlayers), [games, data])
  const table = useMemo(() => computeTable(players, games), [players, games])
  if (!data || !nameOf) return <Loading error={error} />

  const everyone = data.allPlayers || []
  const waiting = (friendlies || []).filter((f) => f.status === 'pending')
  const confirmed = (friendlies || []).filter((f) => f.status === 'confirmed')
  const ready = me && opp && me !== opp && mine !== '' && theirs !== '' && pin
  const pa = a || players[0]?.id || '', pb = b || players.find((p) => p.id !== pa)?.id || ''

  // Admin removal of any friendly, waiting or confirmed. Asks first, because it cannot be undone.
  const removeFriendly = async (id) => {
    if (!window.confirm('Delete this friendly for good?')) return
    try { await actions.friendlyDelete(id, adminPin); setMsg({ ok: true, text: 'Friendly deleted.' }) } catch (err) { setMsg({ ok: false, text: err.message }) }
  }

  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setMsg(null)
    try {
      const imagePath = shot?.blob ? await actions.uploadHighlight(shot.blob) : null
      // Stats are stored with the submitter as "home", so they only stay if the typed score still agrees with them.
      const keep = shot?.stats && statsMatchScore(shot.stats, Number(mine), Number(theirs))
      await actions.friendlySubmit({ playerId: me, pin, opponentId: opp, myGoals: Number(mine), theirGoals: Number(theirs), stats: keep ? shot.stats : null, imagePath: keep ? imagePath : null })
      setMsg({ ok: true, text: `Logged. ${nameOf(opp)} now needs to confirm it with their PIN.` })
      setMine(''); setTheirs(''); setPin(''); setShot(null); setShotKey((k) => k + 1)
    } catch (err) { setMsg({ ok: false, text: err.message }) } finally { setBusy(false) }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="display text-[40px] leading-none">Friendlies</h1>
        <p className="text-ink-muted mt-1">Play each other any time. One of you logs the score, the other confirms it. Friendlies never count towards the league, odds or awards.</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Log a friendly">
          <form onSubmit={submit} className="space-y-3">
            <Field label="I am"><select className={inputCls} value={me} onChange={(e) => setMe(e.target.value)}><option value="">Choose…</option>{everyone.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
            <Field label="I played"><select className={inputCls} value={opp} onChange={(e) => setOpp(e.target.value)}><option value="">Choose…</option>{everyone.filter((p) => p.id !== me).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="My goals"><input className={inputCls} type="number" min="0" max="30" inputMode="numeric" value={mine} onChange={(e) => setMine(e.target.value)} /></Field>
              <Field label="Their goals"><input className={inputCls} type="number" min="0" max="30" inputMode="numeric" value={theirs} onChange={(e) => setTheirs(e.target.value)} /></Field>
            </div>
            <Field label="My PIN"><input className={inputCls} type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} /></Field>
            <HighlightsUpload key={shotKey} playerId={me} pin={pin} uploaderIsHome
              onResult={(r) => { setShot(r); if (r.hg != null && r.ag != null) { setMine(String(r.hg)); setTheirs(String(r.ag)) } }} onClear={() => setShot(null)} />
            <button className={btnPrimary} disabled={!ready || busy}>{busy ? 'Logging…' : 'Log friendly'}</button>
          </form>
          {msg && <p role="status" className={`mt-3 ${msg.ok ? 'text-lime' : 'text-red-400'}`}>{msg.text}</p>}
        </Card>
        <Card title="Waiting for confirmation" right={`${waiting.length}`}>
          {waiting.length === 0 ? <p className="text-ink-muted">Nothing waiting.</p> : waiting.map((f) => <Waiting key={f.id} f={f} nameOf={nameOf} actions={actions} setMsg={setMsg} adminPin={adminPin} onDelete={removeFriendly} />)}
        </Card>
      </div>
      <Card title="Friendly table" pad={false}>
        {table.length === 0 || table[0].mp === 0 ? <p className="p-4 text-ink-muted">No confirmed friendlies yet.</p> : <LeagueTable rows={table} full />}
      </Card>
      <Card title="Results" right={`${confirmed.length}`}>
        <FriendlyList items={confirmed} adminPin={adminPin} onDelete={removeFriendly} />
        {!adminPin && (
          <details className="mt-3"><summary className="label cursor-pointer">Admin: delete friendlies</summary>
            <div className="mt-2"><AdminGate>{null}</AdminGate></div>
          </details>
        )}
      </Card>
      {players.length >= 2 && (
        <div className="space-y-3">
          <h2 className="display text-[28px]">Friendly head-to-head</h2>
          <div className="grid grid-cols-2 gap-3 max-w-md">
            <select className={inputCls} value={pa} onChange={(e) => setA(e.target.value)}>{players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            <select className={inputCls} value={pb} onChange={(e) => setB(e.target.value)}>{players.filter((p) => p.id !== pa).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          </div>
          {pa && pb && <Matchup aId={pa} bId={pb} games={games} />}
        </div>
      )}
    </div>
  )
}
