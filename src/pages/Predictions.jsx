import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLeague } from '../lib/League.jsx'
import { Badge, Card, Empty, Field, Loading, PageTitle, btnPrimary, inputCls, Notice, scoreInputCls } from '../components/ui.jsx'
import { SignIn, useWho } from '../components/WhoPin.jsx'
import { celebrate } from '../lib/celebrate.js'

function Board() {
  const { predictionBoard } = useLeague()
  const th = 'label !text-ink px-2 py-2 text-right'
  return (
    <Card title="Prediction leaderboard" right="3 exact · 1 result" pad={false}>
      <div className="overflow-x-auto"><table className="w-full min-w-[360px]">
        <thead className="bg-raised"><tr><th className={`${th} !text-center w-12`}>Pos</th><th className={`${th} !text-left`}>Player</th><th className={th}>Scored</th><th className={th}>Exact</th><th className={th}>Result</th><th className={th}>Pts</th></tr></thead>
        <tbody>{predictionBoard.map((r) => (
          <tr key={r.id} className="border-t border-line">
            <td className="px-2 py-2 text-center"><span className={`display inline-flex items-center justify-center w-7 h-7 rounded-[2px] ${r.pos === 1 && r.points > 0 ? 'bg-lime text-bg' : 'text-ink-muted'}`}>{r.pos}</span></td>
            <td className="px-2 py-2 font-semibold">{r.name}</td>
            <td className="px-2 py-2 text-right">{r.played}</td><td className="px-2 py-2 text-right">{r.exact}</td><td className="px-2 py-2 text-right">{r.correct}</td>
            <td className="px-2 py-2 text-right font-semibold">{r.points}</td>
          </tr>))}</tbody>
      </table></div>
    </Card>
  )
}

// The scores of every open slot. Your own picks are hidden from everyone, so they are fetched with your PIN once you are signed in.
function Entry() {
  const { data, nameOf, actions } = useLeague()
  const { me: playerId, pin, signedIn } = useWho(data.players)
  const [mine, setMine] = useState(null) // { matchId: {hg, ag} } once loaded
  const [draft, setDraft] = useState({})
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setMine(null); setDraft({}); setMsg(null)
    if (!signedIn) return undefined
    let on = true
    actions.myPredictions(playerId, pin).then((rows) => {
      if (!on) return
      const map = Object.fromEntries(rows.map((r) => [r.matchId, { hg: String(r.hg), ag: String(r.ag) }]))
      setMine(map); setDraft(map)
    }).catch((x) => { if (on) setMsg({ ok: false, text: x.message }) })
    return () => { on = false }
  }, [signedIn, playerId]) // eslint-disable-line react-hooks/exhaustive-deps
  const lockedSlot = (slot) => Boolean(data.slots.find((s) => s.slot === slot)?.startedAt)
  const slots = [...new Set(data.matches.filter((m) => m.status !== 'final' && !lockedSlot(m.slot)).map((m) => m.slot))]

  const saveSlot = async (slot) => {
    setBusy(true); setMsg(null)
    const isNew = (m) => { const d = draft[m.id], was = mine[m.id]; return d && d.hg && d.ag && !(was && was.hg === d.hg && was.ag === d.ag) }
    const todo = data.matches.filter((m) => m.slot === slot && isNew(m))
    let saved = 0
    const picks = () => `${saved} prediction${saved > 1 ? 's' : ''} saved`
    try {
      await actions.submitPredictions(todo.map((m) => ({ matchId: m.id, playerId, pin, hg: Number(draft[m.id].hg), ag: Number(draft[m.id].ag) })),
        (x) => { saved++; setMine((cur) => ({ ...cur, [x.matchId]: draft[x.matchId] })) })
      if (saved) celebrate({ pieces: 45 })
      setMsg({ ok: true, text: saved ? `Slot ${slot}: ${picks()}.` : `Slot ${slot}: nothing new to save.` })
    } catch (x) { setMsg({ ok: false, text: saved ? `${picks()}, then: ${x.message}` : x.message }) } finally { setBusy(false) }
  }
  const set = (id, k, v) => setDraft((d) => ({ ...d, [id]: { hg: '', ag: '', ...d[id], [k]: v.replace(/\D/g, '').slice(0, 2) } }))

  if (!signedIn) return null
  if (!mine) return msg ? <Notice msg={msg} /> : <Card title="Your predictions"><p className="text-ink-muted">Loading your picks…</p></Card>
  return (
    <div className="space-y-4">
      <Notice msg={msg} />
      {slots.length === 0 && <Card><Empty>No open slots. Predictions lock when the admin starts a slot.</Empty></Card>}
      {slots.map((slot) => (
        <Card key={slot} title={`Slot ${slot}`} right="Open">
          {data.matches.filter((m) => m.slot === slot).map((m) => {
            const own = [m.home, m.away].includes(playerId) && !data.config.predictOwnMatch
            const d = draft[m.id] || { hg: '', ag: '' }
            return (
              <div key={m.id} className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 py-2 border-t border-line first:border-t-0">
                <span className="text-right truncate font-semibold">{nameOf(m.home)}</span>
                {own ? <span className="text-ink-muted text-[13px] px-2">Your match</span> : (
                  <span className="flex items-center gap-1">
                    <input className={`w-14 h-11 text-[22px] ${scoreInputCls}`} inputMode="numeric" aria-label={`${nameOf(m.home)} goals`} value={d.hg} onChange={(e) => set(m.id, 'hg', e.target.value)} />
                    <span className="text-ink-muted">–</span>
                    <input className={`w-14 h-11 text-[22px] ${scoreInputCls}`} inputMode="numeric" aria-label={`${nameOf(m.away)} goals`} value={d.ag} onChange={(e) => set(m.id, 'ag', e.target.value)} />
                  </span>
                )}
                <span className="truncate font-semibold">{nameOf(m.away)}</span>
              </div>
            )
          })}
          <div className="pt-3"><button className={btnPrimary} aria-busy={busy} disabled={busy} onClick={() => saveSlot(slot)}>Save slot {slot}</button></div>
        </Card>
      ))}
    </div>
  )
}

// Picks that are now public (slot started or match played), newest slot first.
function Revealed() {
  const { data, nameOf } = useLeague()
  const bySlot = new Map()
  for (const p of data.predictions) {
    const m = data.matches.find((x) => x.id === p.matchId)
    if (!m) continue
    if (!bySlot.has(m.slot)) bySlot.set(m.slot, new Map())
    const g = bySlot.get(m.slot)
    g.set(m.id, [...(g.get(m.id) || []), p])
  }
  const slots = [...bySlot.keys()].sort((a, b) => b - a).slice(0, 3)
  if (!slots.length) return null
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {slots.map((slot) => (
        <Card key={slot} title={`Slot ${slot} picks`}>
          {[...bySlot.get(slot).entries()].map(([mid, picks]) => {
            const m = data.matches.find((x) => x.id === mid)
            return (
              <div key={mid} className="py-2 border-t border-line first:border-t-0">
                <p className="font-semibold">{nameOf(m.home)} v {nameOf(m.away)} {m.status === 'final' && <span className="text-lime">{m.hg} – {m.ag}</span>}</p>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-ink-muted">
                  {picks.map((p) => <span key={p.id}>{nameOf(p.playerId)} {p.hg}-{p.ag}{p.points !== null && <> <Badge kind={p.points === 3 ? 'approved' : 'ft'}>+{p.points}</Badge></>}</span>)}
                </div>
              </div>
            )
          })}
        </Card>
      ))}
    </div>
  )
}

// Title pick: who does each player back to win the league? Public (it is a guess, not a score) and
// changeable while the season is live, so the crowd's view moves week to week.
function TitlePick() {
  const { data, table, nameOf, actions } = useLeague()
  const { me: playerId, pin, signedIn } = useWho(data.players)
  const [choice, setChoice] = useState('')
  useEffect(() => { setChoice('') }, [playerId]) // the next player starts from their own pick
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const picks = data.titlePicks || []
  const pickId = choice || (signedIn && picks.find((x) => x.playerId === playerId)?.pickId) || '' // starts on the pick you already made
  const live = data.season.status === 'live'
  const counts = data.players.map((p) => ({ ...p, n: picks.filter((x) => x.pickId === p.id).length })).sort((a, b) => b.n - a.n)
  const top = Math.max(1, ...counts.map((c) => c.n))
  const leader = table?.[0]?.mp ? table[0] : null
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setMsg(null)
    try { await actions.setTitlePick({ seasonId: data.season.id, playerId, pin, pickId }); celebrate({ pieces: 45 }); setMsg({ ok: true, text: `Saved. You back ${nameOf(pickId)}.` }) }
    catch (x) { setMsg({ ok: false, text: x.message }) } finally { setBusy(false) }
  }
  return (
    <Card title="Title pick" right={`${picks.length} of ${data.players.length} have picked`}>
      <p className="text-ink-muted mb-3">Who wins the league? Change your pick any week.{leader ? ` Right now ${leader.name} leads the table.` : ''}</p>
      <div className="space-y-2 mb-4">
        {counts.map((c) => (
          <div key={c.id} className="flex items-center gap-3">
            <span className="w-24 shrink-0 font-semibold truncate">{c.name}</span>
            <span className="flex-1 h-5 bg-raised rounded-[2px] overflow-hidden"><span className="block h-full bg-brand" style={{ width: `${(c.n / top) * 100}%` }} /></span>
            <span className="w-6 text-right">{c.n}</span>
          </div>))}
      </div>
      {live ? (
        !signedIn ? <p className="text-ink-muted">Enter your PIN at the top of the page to make your pick.</p> : <form onSubmit={save} className="grid gap-3 sm:grid-cols-2 items-end max-w-md">
          <Field label="Champion"><select className={inputCls} value={pickId} onChange={(e) => setChoice(e.target.value)} required><option value="">Choose</option>{data.players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
          <button className={btnPrimary} aria-busy={busy} disabled={busy || !pickId}>Save pick</button>
        </form>
      ) : <p className="text-ink-muted">The season is finished, so picks are closed.</p>}
      <Notice msg={msg} className="mt-3" />
      {picks.length > 0 && <p className="mt-3"><Link to="/share?card=titlepick" className="text-brand-bright">Make a share card</Link></p>}
    </Card>
  )
}

export default function Predictions() {
  const { data, predictionBoard, error } = useLeague()
  if (!data || !predictionBoard) return <Loading error={error} />
  return (
    <>
      <PageTitle title="Predictions" sub="Locks when the slot starts" />
      <div className="space-y-4">
        <SignIn players={data.players} title="Make your predictions" button="Unlock">
          <p className="text-ink-muted text-[13px] mt-3">Predict the score of every match in a slot before it starts. 3 points for the exact score, 1 for the right result. Picks stay hidden until the slot starts.</p>
        </SignIn>
        <Entry />
        <TitlePick />
        <Board />
        <Revealed />
      </div>
    </>
  )
}
