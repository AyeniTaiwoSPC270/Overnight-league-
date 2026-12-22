import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useLeague } from '../lib/League.jsx'
import { statsMatchScore } from '../lib/highlights.js'
import { gamesToSubmit, nextToSubmit } from '../lib/submitGames.js'
import FriendlyForm from '../components/FriendlyForm.jsx'
import WhoPin, { useWho } from '../components/WhoPin.jsx'
import HighlightsUpload from '../components/HighlightsUpload.jsx'
import { Field, Loading, PageTitle, btnPrimary, inputCls, scoreInputCls, Notice } from '../components/ui.jsx'
import { celebrate } from '../lib/celebrate.js'
import { pushSupported, needsInstall } from '../lib/push.js'

// Shown once a score has gone through: a nudge to turn on notifications, unless they already are on, or it was dismissed.
function PushNudge() {
  const get = (k) => { try { return localStorage.getItem(k) } catch { return null } }
  const [hidden, setHidden] = useState(() => get('overnight-push-on') === '1' || get('overnight-push-nudge') === 'no')
  if (hidden || !(pushSupported() || needsInstall())) return null
  const dismiss = () => { try { localStorage.setItem('overnight-push-nudge', 'no') } catch { /* private mode */ } setHidden(true) }
  return (
    <div className="rounded-[6px] border border-line bg-raised p-3 flex flex-wrap items-center gap-x-4 gap-y-2">
      <p className="flex-1 basis-56 text-[14px]">Want a buzz when your next slot starts, or a deadline is close?</p>
      <Link to="/notifications" className="text-brand-bright font-semibold">Turn on notifications</Link>
      <button type="button" onClick={dismiss} className="text-ink-muted text-[13px]">No thanks</button>
    </div>
  )
}

export default function Submit() {
  const { data, nameOf, actions, pendingByMatch, error } = useLeague()
  const [params] = useSearchParams()
  const { me, pin, ready } = useWho(data?.players)
  const [friendly, setFriendly] = useState(params.get('type') === 'friendly') // league match or friendly game
  const [matchId, setMatchId] = useState(params.get('match') || '')
  const [hg, setHg] = useState('')
  const [ag, setAg] = useState('')
  const [homeClub, setHomeClub] = useState('')
  const [awayClub, setAwayClub] = useState('')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const [shot, setShot] = useState(null) // { stats, blob } from a screenshot
  const [shotKey, setShotKey] = useState(0)

  const mine = useMemo(() => (data && me ? gamesToSubmit(data.matches, me) : []), [data, me])
  const match = mine.find((m) => m.id === matchId)
  const clear = () => { setHg(''); setAg(''); setHomeClub(''); setAwayClub(''); setShot(null); setShotKey((k) => k + 1) }
  // Their next game is picked for them. It stays put once picked: if it drops out (someone else sent the score, or
  // another player took over the phone), whatever was typed goes with it, so a score never lands on the wrong game.
  useEffect(() => {
    if (busy || !data || !me || match) return
    if (matchId && (hg !== '' || ag !== '')) { clear(); setMsg({ ok: false, text: 'The game you had picked is no longer open for you. Check the match below.' }) }
    setMatchId(nextToSubmit(mine, pendingByMatch)?.id ?? '')
  }, [busy, data, me, match]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!data || !nameOf) return <Loading error={error} />

  const home = data.players.find((p) => p.id === match?.home)
  const away = data.players.find((p) => p.id === match?.away)

  const send = async (e) => {
    e.preventDefault(); setMsg(null); setBusy(true)
    try {
      // The picture is uploaded only now, at send time, and its read stats are dropped if the typed score no longer matches.
      const imagePath = shot?.blob ? await actions.uploadHighlight(shot.blob) : null
      const keep = shot?.stats && statsMatchScore(shot.stats, Number(hg), Number(ag))
      const res = await actions.submitScore({ matchId, playerId: me, pin, hg: Number(hg), ag: Number(ag), homeClub, awayClub, stats: keep ? shot.stats : null, imagePath: keep ? imagePath : null })
      celebrate()
      setMsg({ ok: true, text: res?.final ? `Match ${match.no} saved. It counts on the table now.` : `Match ${match.no} sent. It shows as PENDING until the admin approves it.` })
      clear(); setMatchId('')
    } catch (x) { setMsg({ ok: false, text: x.message }) } finally { setBusy(false) }
  }
  const scoreCls = `w-full h-16 text-[48px] ${scoreInputCls}`
  const auto = data.config.autoApprove
  const valid = match && hg !== '' && ag !== '' && ready

  return (
    <div className="max-w-md mx-auto">
      <PageTitle title="Submit score" sub={friendly ? 'Friendly' : 'League match'} />
      <div className="relative grid grid-cols-2 p-1 mb-4 bg-raised border border-line rounded-[8px]">
        <span aria-hidden className="absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] bg-brand rounded-[6px] transition-transform duration-300 ease-[cubic-bezier(0.2,0.9,0.3,1.2)]" style={{ transform: `translateX(${friendly ? '100%' : '0'})` }} />
        {[[false, 'League match'], [true, 'Friendly']].map(([v, t]) => (
          <button key={t} type="button" aria-pressed={friendly === v} onClick={() => setFriendly(v)} className={`relative display h-10 rounded-[6px] tracking-[0.08em] transition-colors duration-200 ${friendly === v ? 'text-white' : 'text-ink-muted'}`}>{t}</button>
        ))}
      </div>
      {friendly ? (
        <>
          <p className="text-ink-muted text-[13px] mb-3">A casual game between any two league players. It counts straight away in the <Link to="/friendlies" className="text-brand-bright">friendly table</Link>, never in the league.</p>
          <FriendlyForm />
        </>
      ) : (
      <form onSubmit={send} className="space-y-4">
        <WhoPin players={data.players} />
        <Field label="Your match">
          <select className={inputCls} value={match ? matchId : ''} disabled={!mine.length} onChange={(e) => { clear(); setMatchId(e.target.value) }}>
            {!match && <option value="">{me ? 'No games left to play' : 'Pick your name first'}</option>}
            {mine.map((m) => <option key={m.id} value={m.id}>Slot {m.slot} · #{m.no} · {nameOf(m.home)} v {nameOf(m.away)}{pendingByMatch.has(m.id) ? ' (sent, waiting)' : ''}</option>)}
          </select>
        </Field>

        <div className="bg-surface border border-line rounded-[6px] p-4">
          <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-3">
            <Field label={home?.name ?? 'Home'}><input className={scoreCls} inputMode="numeric" pattern="[0-9]*" maxLength={2} value={hg} onChange={(e) => setHg(e.target.value.replace(/\D/g, ''))} aria-label="Home goals" /></Field>
            <span className="display text-[28px] pb-3 text-ink-muted">–</span>
            <Field label={away?.name ?? 'Away'}><input className={scoreCls} inputMode="numeric" pattern="[0-9]*" maxLength={2} value={ag} onChange={(e) => setAg(e.target.value.replace(/\D/g, ''))} aria-label="Away goals" /></Field>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Home club">
            <select className={inputCls} value={homeClub} onChange={(e) => setHomeClub(e.target.value)} disabled={!home}>
              <option value="">{home?.clubs.length ? 'Club used' : 'Not set'}</option>
              {home?.clubs.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Away club">
            <select className={inputCls} value={awayClub} onChange={(e) => setAwayClub(e.target.value)} disabled={!away}>
              <option value="">{away?.clubs.length ? 'Club used' : 'Not set'}</option>
              {away?.clubs.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
        </div>

        {/* Always shown, so players can see it exists; its buttons switch on once a name, a PIN and a match are chosen. */}
        <HighlightsUpload key={shotKey} playerId={match ? me : ''} pin={pin} uploaderIsHome={match ? me === match.home : true}
          hint={!me ? 'Pick your name first.' : pin.length < 4 ? 'Enter your PIN first.' : !match ? 'You have no games left to play.' : ''}
          onResult={(r) => { setShot(r); if (r.hg != null && r.ag != null) { setHg(String(r.hg)); setAg(String(r.ag)) } }} onClear={() => setShot(null)} />

        <Notice msg={msg} />
        {msg?.ok && <PushNudge />}
        <button className={`${btnPrimary} w-full`} aria-busy={busy} disabled={!valid || busy}>{busy ? 'Sending…' : auto ? 'Save result' : 'Send for approval'}</button>
        <p className="text-ink-muted text-[13px]">{auto ? 'Counts on the table as soon as you send it, so check the score first. A wrong score? Tell the admin.' : 'Shows as PENDING until the admin approves it. It won\'t count on the table before then.'} Forgot your PIN? Ask the admin to reset it. <Link to="/fixtures" className="text-brand-bright">See fixtures</Link></p>
      </form>
      )}
    </div>
  )
}
