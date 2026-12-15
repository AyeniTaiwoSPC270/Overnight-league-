import { useState } from 'react'
import { useLeague } from '../lib/League.jsx'
import { AdminGate, Badge, Card, Empty, Field, Loading, PageTitle, btnPrimary, btnSecondary, inputCls } from '../components/ui.jsx'

const TABS = ['Approvals', 'Results', 'Players', 'Slots']

// Runs an admin action and shows its error (wrong PIN, lockout...) instead of failing silently.
function useRun() {
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const run = async (fn) => { setErr(''); setBusy(true); try { await fn() } catch (e) { setErr(e.message) } finally { setBusy(false) } }
  return { err, busy, run }
}
const Err = ({ err }) => (err ? <p className="text-live" role="alert">{err}</p> : null)

function Approvals() {
  const { data, nameOf, adminPin, actions } = useLeague()
  const { err, busy, run } = useRun()
  const [editing, setEditing] = useState(null) // { id, hg, ag }
  if (!data.submissions.length) return <Card><Empty>Nothing waiting for approval.</Empty></Card>
  return (
    <div className="space-y-3">
      <Err err={err} />
      {data.submissions.map((s) => {
        const m = data.matches.find((x) => x.id === s.matchId)
        const ed = editing?.id === s.id ? editing : null
        return (
          <Card key={s.id} title={`Match ${m.no} · Slot ${m.slot}`} right={<Badge kind="pending">Pending</Badge>}>
            <p className="mb-2">{nameOf(m.home)} <span className="display text-[28px] text-lime px-2">{ed ? `${ed.hg} – ${ed.ag}` : `${s.hg} – ${s.ag}`}</span> {nameOf(m.away)}</p>
            <p className="text-[13px] text-ink-muted mb-3">Sent by {nameOf(s.by)}{s.homeClub || s.awayClub ? ` · ${s.homeClub ?? '?'} v ${s.awayClub ?? '?'}` : ''}</p>
            {ed && (
              <div className="flex gap-2 mb-3">
                {['hg', 'ag'].map((k) => <input key={k} className={`${inputCls} !w-20 text-center`} inputMode="numeric" value={ed[k]} aria-label={k === 'hg' ? 'Home goals' : 'Away goals'} onChange={(e) => setEditing({ ...ed, [k]: e.target.value.replace(/\D/g, '') })} />)}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {ed ? (<>
                <button className={btnPrimary} disabled={busy || ed.hg === '' || ed.ag === ''} onClick={() => run(async () => { await actions.editApprove(s.id, adminPin, { hg: +ed.hg, ag: +ed.ag, homeClub: s.homeClub, awayClub: s.awayClub }); setEditing(null) })}>Save and approve</button>
                <button className={btnSecondary} onClick={() => setEditing(null)}>Cancel</button>
              </>) : (<>
                <button className={btnPrimary} disabled={busy} onClick={() => run(() => actions.approve(s.id, adminPin))}>Approve</button>
                <button className={btnSecondary} onClick={() => setEditing({ id: s.id, hg: String(s.hg), ag: String(s.ag) })}>Edit</button>
                <button className={btnSecondary} disabled={busy} onClick={() => run(() => actions.reject(s.id, adminPin))}>Reject</button>
              </>)}
            </div>
          </Card>
        )
      })}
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
  const m = data.matches.find((x) => x.id === matchId)
  return (
    <Card title="Enter or correct a result">
      <div className="space-y-4 max-w-md">
        <Field label="Match">
          <select className={inputCls} value={matchId} onChange={(e) => { const x = data.matches.find((y) => y.id === e.target.value); setMatchId(e.target.value); setHg(x?.hg ?? ''); setAg(x?.ag ?? '') }}>
            <option value="">Pick a match</option>
            {data.matches.map((x) => <option key={x.id} value={x.id}>#{x.no} · Slot {x.slot} · {nameOf(x.home)} v {nameOf(x.away)}{x.status === 'final' ? ` (${x.hg}-${x.ag})` : ''}</option>)}
          </select>
        </Field>
        <div className="flex gap-3">
          <Field label="Home"><input className={inputCls} inputMode="numeric" value={hg} onChange={(e) => setHg(e.target.value.replace(/\D/g, ''))} /></Field>
          <Field label="Away"><input className={inputCls} inputMode="numeric" value={ag} onChange={(e) => setAg(e.target.value.replace(/\D/g, ''))} /></Field>
        </div>
        <p className="text-[13px] text-ink-muted">Forfeit or no-show: enter 0–3 against the player who missed the slot. A freeze or disconnect: just don't approve the abandoned score and replay.</p>
        <Err err={err} />
        <div className="flex gap-2">
          <button className={btnPrimary} disabled={!m || hg === '' || ag === '' || busy} onClick={() => run(() => actions.setResult(m.id, adminPin, { hg: +hg, ag: +ag, homeClub: m.homeClub, awayClub: m.awayClub }))}>Save result</button>
          {m?.status === 'final' && <button className={btnSecondary} disabled={busy} onClick={() => run(() => actions.clearResult(m.id, adminPin))}>Undo result</button>}
        </div>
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
        <Field label="Name"><div className="flex gap-2"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} /><button className={btnSecondary} disabled={busy || name === p.name} onClick={() => ok('Renamed', () => actions.renamePlayer(p.id, name, adminPin))}>Save</button></div></Field>
        <Field label="New PIN (4 to 6 digits)"><div className="flex gap-2"><input className={inputCls} inputMode="numeric" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} /><button className={btnSecondary} disabled={busy || pin.length < 4} onClick={() => ok('PIN set', async () => { await actions.resetPin(p.id, pin, adminPin); setPin('') })}>Set</button></div></Field>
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
            <button className={btnPrimary} disabled={busy} onClick={() => ok('Clubs saved', () => actions.setClubs(p.entryId, clubs, adminPin))}>Save clubs</button>
          </div>
        </div>
      </div>
      <div className="mt-2"><Err err={err} /></div>
    </Card>
  )
}

function Slots() {
  const { data, adminPin, actions } = useLeague()
  const { err, busy, run } = useRun()
  return (
    <Card title="Slots">
      <p className="text-[13px] text-ink-muted mb-3">Marking a slot as started locks its predictions.</p>
      <Err err={err} />
      <div className="grid gap-2 sm:grid-cols-2">
        {data.slots.map((s) => (
          <div key={s.slot} className="flex items-center justify-between border border-line rounded-[6px] px-3 py-1">
            <span className="display text-[18px]">Slot {s.slot} {s.startedAt && <Badge kind="approved">Started</Badge>}</span>
            <button className={btnSecondary} disabled={busy} onClick={() => run(() => actions.setSlotStarted(data.season.id, s.slot, !s.startedAt, adminPin))}>{s.startedAt ? 'Undo' : 'Start'}</button>
          </div>
        ))}
      </div>
    </Card>
  )
}

export default function Admin() {
  const { data, error } = useLeague()
  const [tab, setTab] = useState('Approvals')
  if (!data) return <Loading error={error} />
  return (
    <>
      <PageTitle title="Admin" sub={`${data.submissions.length} pending`} />
      <AdminGate>
        <div className="flex gap-1 mb-4 overflow-x-auto">
          {TABS.map((t) => <button key={t} onClick={() => setTab(t)} className={`display px-4 h-11 rounded-[2px] tracking-[0.08em] ${tab === t ? 'bg-brand text-ink' : 'bg-raised text-ink-muted'}`}>{t}</button>)}
        </div>
        {tab === 'Approvals' && <Approvals />}
        {tab === 'Results' && <Results />}
        {tab === 'Players' && <div className="grid gap-4 lg:grid-cols-2">{data.players.map((p) => <PlayerRow key={p.id + p.name} p={p} />)}</div>}
        {tab === 'Slots' && <Slots />}
      </AdminGate>
    </>
  )
}
