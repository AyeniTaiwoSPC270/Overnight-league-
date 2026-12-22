import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useLeague } from '../lib/League.jsx'
import { ago } from '../lib/ago.js'
import { canAct, sides, sortChallenges } from '../lib/challenges.js'
import { Badge, Card, Empty, Field, Loading, Notice, PageTitle, btnPrimary, btnSecondary, inputCls, scoreInputCls } from '../components/ui.jsx'
import WhoPin, { useWho } from '../components/WhoPin.jsx'

// Row and Section live outside the page on purpose: defined inside it they would be new components on every keystroke,
// and the score boxes would lose the cursor after one digit.
function Row({ c, nameOf, onDelete, children }) {
  return (
    <li className="py-3 flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="min-w-0 flex-1 basis-56">
        <p className="font-semibold">{nameOf(c.from)} <span className="text-ink-muted font-normal">challenges</span> {c.to ? nameOf(c.to) : 'anyone'}</p>
        {c.message && <p className="italic text-ink-muted">“{c.message}”</p>}
        <p className="text-[12px] text-ink-muted">{ago(c.createdAt)}</p>
      </div>
      <div className="flex flex-wrap gap-2 items-center">{children}</div>
      {onDelete && <button className="label text-live" onClick={() => onDelete(c)}>Delete</button>}
    </li>
  )
}

function Section({ title, items, empty, render, row }) {
  return (
    <Card title={title} right={items.length ? `${items.length}` : ''}>
      {items.length ? <ul className="divide-y divide-line">{items.map((c) => <Row key={c.id} c={c} {...row}>{render(c)}</Row>)}</ul> : <p className="text-ink-muted">{empty}</p>}
    </Card>
  )
}

export default function Challenges() {
  const { data, nameOf, adminPin, actions, error } = useLeague()
  const { me, pin, ready } = useWho(data?.players)
  const [to, setTo] = useState('')
  const [text, setText] = useState('')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState('')
  const [scores, setScores] = useState({}) // challenge id -> { mine, theirs }
  if (!data || !nameOf) return <Loading error={error} />
  const s = sortChallenges(data.challenges || [], me)
  const run = async (key, fn, ok) => { setMsg(null); setBusy(key); try { await fn(); if (ok) setMsg({ ok: true, text: ok }) } catch (e) { setMsg({ ok: false, text: e.message }) } finally { setBusy('') } }
  const base = { playerId: me, pin }

  const row = { nameOf, onDelete: adminPin ? (c) => run(`d${c.id}`, () => actions.adminDeleteChallenge(c.id, adminPin)) : null }

  return (
    <>
      <PageTitle title="Challenges" sub="Dare someone, or open it to everyone" />
      <div className="space-y-4">
        <Card title="Who are you?">
          <WhoPin players={data.players} />
          <p className="text-[12px] text-ink-muted mt-2">Pick your name and enter your PIN once; every page uses it until you switch player or close the site. The PIN is never saved.</p>
          <Notice msg={msg} className="mt-3" />
        </Card>

        <Card title="Throw down a challenge">
          <form className="space-y-3 max-w-xl" onSubmit={(e) => { e.preventDefault(); run('new', async () => { await actions.challengeCreate({ ...base, toId: to, message: text }); setText(''); setTo('') }, to ? 'Challenge sent.' : 'Posted to the open board.') }}>
            <Field label="Who">
              <select className={inputCls} value={to} onChange={(e) => setTo(e.target.value)}>
                <option value="">Anyone: post it to the open board</option>
                {data.players.filter((p) => p.id !== me).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
            <Field label="Message (optional)"><input className={inputCls} maxLength={140} value={text} onChange={(e) => setText(e.target.value)} placeholder="Loser buys the data." /></Field>
            <button className={btnPrimary} aria-busy={busy === 'new'} disabled={!ready || busy === 'new'}>{to ? 'Send challenge' : 'Post to the board'}</button>
            <p className="text-[12px] text-ink-muted">You can have 4 challenges going at once. Once it is accepted and played, the result goes into <Link to="/friendlies" className="text-brand-bright">Friendlies</Link>. It never counts towards the league.</p>
          </form>
        </Card>

        {me && s.forMe.length > 0 && (
          <Section row={row} title="Waiting for your answer" items={s.forMe} empty="" render={(c) => (
            <>
              <button className={btnPrimary} aria-busy={busy === `a${c.id}`} disabled={!ready || !!busy} onClick={() => run(`a${c.id}`, () => actions.challengeRespond({ ...base, id: c.id, accept: true }), 'Accepted. Now go and play it.')}>Accept</button>
              <button className={btnSecondary} aria-busy={busy === `n${c.id}`} disabled={!ready || !!busy} onClick={() => run(`n${c.id}`, () => actions.challengeRespond({ ...base, id: c.id, accept: false }), 'Declined.')}>Decline</button>
            </>)} />
        )}

        <Section row={row} title="Open board" items={s.board} empty="Nobody is looking for a game right now. Post one above." render={(c) => {
          const a = canAct(c, me)
          return (
            <>
              <Badge kind="pending">Open</Badge>
              {a.take && <button className={btnPrimary} aria-busy={busy === `t${c.id}`} disabled={!ready || !!busy} onClick={() => run(`t${c.id}`, () => actions.challengeRespond({ ...base, id: c.id, accept: true }), 'You took it. Now go and play it.')}>I'll take it</button>}
              {a.cancel && <button className={btnSecondary} disabled={!ready || !!busy} onClick={() => run(`c${c.id}`, () => actions.challengeCancel({ ...base, id: c.id }), 'Cancelled.')}>Cancel</button>}
            </>)
        }} />

        {s.waiting.length > 0 && (
          <Section row={row} title="Waiting for an answer" items={s.waiting} empty="" render={(c) => (
            <>
              <Badge kind="pending">Waiting for {nameOf(c.to)}</Badge>
              {canAct(c, me).cancel && <button className={btnSecondary} disabled={!ready || !!busy} onClick={() => run(`c${c.id}`, () => actions.challengeCancel({ ...base, id: c.id }), 'Cancelled.')}>Cancel</button>}
            </>)} />
        )}

        <Section row={row} title="Accepted: play it, then log the score" items={s.accepted} empty="No accepted challenges right now." render={(c) => {
          const [x, y] = sides(c)
          const a = canAct(c, me)
          const sc = scores[c.id] || { mine: '', theirs: '' }
          const set = (k, v) => setScores((cur) => ({ ...cur, [c.id]: { ...sc, [k]: v.replace(/\D/g, '').slice(0, 2) } }))
          return (
            <>
              <Badge kind="approved">{nameOf(x)} v {nameOf(y)}</Badge>
              {a.log && (
                <>
                  <input aria-label="Your goals" className={`${scoreInputCls} !w-14 h-11`} inputMode="numeric" value={sc.mine} onChange={(e) => set('mine', e.target.value)} placeholder="You" />
                  <input aria-label="Their goals" className={`${scoreInputCls} !w-14 h-11`} inputMode="numeric" value={sc.theirs} onChange={(e) => set('theirs', e.target.value)} placeholder="Them" />
                  <button className={btnPrimary} aria-busy={busy === `l${c.id}`} disabled={!ready || !!busy || sc.mine === '' || sc.theirs === ''}
                    onClick={() => run(`l${c.id}`, () => actions.challengeComplete({ ...base, id: c.id, myGoals: +sc.mine, theirGoals: +sc.theirs }), 'Logged as a friendly.')}>Log result</button>
                </>)}
              {a.cancel && <button className={btnSecondary} disabled={!ready || !!busy} onClick={() => run(`c${c.id}`, () => actions.challengeCancel({ ...base, id: c.id }), 'Cancelled.')}>Cancel</button>}
            </>)
        }} />

        <Card title="Played" right={s.played.length ? `${s.played.length}` : ''}>
          {s.played.length === 0 ? <Empty title="Nothing played yet">Played challenges land here and in Friendlies.</Empty> : (
            <ul className="divide-y divide-line">
              {s.played.map((c) => {
                const f = (data.friendlies || []).find((z) => z.id === c.friendlyId)
                return (
                  <li key={c.id} className="py-2 flex items-center gap-3">
                    <span className="flex-1 min-w-0 truncate">{f ? `${nameOf(f.home)} ${f.hg}–${f.ag} ${nameOf(f.away)}` : `${nameOf(c.from)} v ${nameOf(c.acceptedBy)}`}</span>
                    <span className="text-[12px] text-ink-muted shrink-0">{ago(c.createdAt)}</span>
                    {adminPin && <button className="label text-live" onClick={() => run(`d${c.id}`, () => actions.adminDeleteChallenge(c.id, adminPin))}>Delete</button>}
                  </li>)
              })}
            </ul>)}
        </Card>
      </div>
    </>
  )
}
