import { useState } from 'react'
import { useLeague } from '../lib/League.jsx'
import { ago } from '../lib/ago.js'
import { Card, Empty, Notice, btnPrimary, btnSecondary, inputCls } from './ui.jsx'
import WhoPin, { useWho } from './WhoPin.jsx'

// The banter wall under a match: short comments from the league's players, PIN-checked so nobody can post as someone else.
export default function Banter({ matchId }) {
  const { data, nameOf, adminPin, actions } = useLeague()
  const { who, setWho, pin, setPin } = useWho()
  const [body, setBody] = useState('')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const comments = (data.comments || []).filter((c) => c.matchId === matchId)
  const run = async (fn, ok) => { setMsg(null); setBusy(true); try { await fn(); if (ok) setMsg({ ok: true, text: ok }) } catch (e) { setMsg({ ok: false, text: e.message }) } finally { setBusy(false) } }
  const ready = who && pin.length >= 4 && body.trim().length > 0
  return (
    <Card title="Banter" right={comments.length ? `${comments.length}` : ''}>
      {comments.length === 0 ? <Empty title="Quiet in here">Say something about this one. Be nice. Or don't.</Empty> : (
        <ul className="divide-y divide-line mb-4">
          {comments.map((c) => (
            <li key={c.id} className="py-2 flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p><span className="font-semibold">{nameOf(c.playerId)}</span> <span className="text-ink-muted text-[13px]">· {ago(c.createdAt)}</span></p>
                <p className="break-words">{c.body}</p>
              </div>
              {adminPin
                ? <button className="label text-live shrink-0" onClick={() => run(() => actions.adminDeleteComment(c.id, adminPin))}>Delete</button>
                : who === c.playerId && pin.length >= 4 && <button className="label text-live shrink-0" onClick={() => run(() => actions.deleteComment({ id: c.id, playerId: who, pin }), 'Comment deleted.')}>Delete</button>}
            </li>))}
        </ul>
      )}
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(async () => { await actions.postComment({ matchId, playerId: who, pin, body }); setBody('') }) }}>
        <label className="block"><span className="label block mb-1">Your comment</span>
          <textarea className={`${inputCls} !h-auto py-2`} rows={2} maxLength={280} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Easy win. Zero chance." />
          <span className="text-[12px] text-ink-muted">{body.length}/280</span></label>
        <WhoPin players={data.players} who={who} setWho={setWho} pin={pin} setPin={setPin} />
        <Notice msg={msg} />
        <div className="flex gap-2"><button className={btnPrimary} aria-busy={busy} disabled={!ready || busy}>Post</button></div>
        <p className="text-[12px] text-ink-muted">Only the league's players can post, with their PIN. To delete yours, enter your PIN and tap Delete on it. The admin can remove anything.</p>
      </form>
    </Card>
  )
}
