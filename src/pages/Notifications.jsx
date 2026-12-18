import { useEffect, useState } from 'react'
import { useLeague } from '../lib/League.jsx'
import { Card, Loading, Notice, PageTitle, btnPrimary, btnSecondary } from '../components/ui.jsx'
import WhoPin, { useWho } from '../components/WhoPin.jsx'
import { PUSH_KINDS, currentSubscription, needsInstall, pushSupported, showTest, subscribeDevice, subscriptionFields } from '../lib/push.js'

// Turn on notifications for this phone or browser. Each device registers itself with the player's PIN.
export default function Notifications() {
  const { data, actions, error } = useLeague()
  const { who, setWho, pin, setPin } = useWho()
  const [kinds, setKinds] = useState(PUSH_KINDS.map((k) => k[0]))
  const [on, setOn] = useState(null) // null = unknown, true/false once checked
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const supported = pushSupported()
  const install = needsInstall()
  useEffect(() => { try { localStorage.getItem('overnight-push-on') === '1' ? setOn(true) : setOn(false) } catch { setOn(false) } }, [])
  if (!data) return <Loading error={error} />
  const me = data.players.some((p) => p.id === who) ? who : ''
  const ready = me && pin.length >= 4

  const run = async (fn, ok) => { setMsg(null); setBusy(true); try { await fn(); if (ok) setMsg({ ok: true, text: ok }) } catch (e) { setMsg({ ok: false, text: e.message }) } finally { setBusy(false) } }
  const remember = (v) => { setOn(v); try { localStorage.setItem('overnight-push-on', v ? '1' : '0') } catch { /* private mode */ } }
  const toggleKind = (k) => setKinds((ks) => ks.includes(k) ? ks.filter((x) => x !== k) : [...ks, k])
  const enable = () => run(async () => {
    const sub = await subscribeDevice()
    await actions.pushSubscribe({ playerId: me, pin, ...subscriptionFields(sub), kinds })
    remember(true)
  }, 'Done. This device will get your notifications.')
  const disable = () => run(async () => {
    const sub = await currentSubscription()
    if (sub) { await actions.pushUnsubscribe({ playerId: me, pin, endpoint: sub.endpoint }); await sub.unsubscribe() }
    remember(false)
  }, 'Notifications are off on this device.')
  const test = () => run(showTest, '')

  return (
    <div>
      <PageTitle title="Notifications" sub="Get a buzz on your phone for the things you care about" />
      <div className="grid gap-5 max-w-2xl">
        {install && <Notice msg={{ ok: false, text: 'On an iPhone, first tap Share, then "Add to Home Screen", and open Overnight League from your home screen. Notifications only work from there.' }} />}
        {!supported && !install && <Notice msg={{ ok: false, text: 'This browser cannot do notifications. Try Chrome or Safari on a phone, or the latest desktop browser.' }} />}
        <Card title="This device">
          <WhoPin players={data.players} who={who} setWho={setWho} pin={pin} setPin={setPin} />
          <fieldset className="mt-4 grid gap-2">
            <legend className="text-[12px] font-semibold uppercase tracking-wide text-ink-muted mb-1">Tell me about</legend>
            {PUSH_KINDS.map(([k, label, hint]) => (
              <label key={k} className="flex items-start gap-3">
                <input type="checkbox" className="mt-1 size-4 accent-[var(--color-brand)]" checked={kinds.includes(k)} onChange={() => toggleKind(k)} />
                <span><span className="font-semibold">{label}</span><span className="block text-[13px] text-ink-muted">{hint}</span></span>
              </label>
            ))}
          </fieldset>
          <div className="mt-4 flex flex-wrap gap-3">
            <button className={btnPrimary} aria-busy={busy} disabled={!supported || !ready || busy || !kinds.length} onClick={enable}>{on ? 'Save changes' : 'Turn on notifications'}</button>
            {on && <button className={btnSecondary} disabled={!ready || busy} onClick={disable}>Turn off</button>}
            {on && <button className={btnSecondary} disabled={busy} onClick={test}>Send a test</button>}
          </div>
          <Notice msg={msg} className="mt-3" />
          <p className="mt-3 text-[12px] text-ink-muted">Your PIN is only used to prove it is you. Do this once on each phone or computer you use. Nothing is sent about scores you submit or results being approved.</p>
        </Card>
      </div>
    </div>
  )
}
