import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useLeague } from '../lib/League.jsx'
import { Badge, Card, Countdown, Empty, Loading, PageTitle, ScoreStrip, Notice } from '../components/ui.jsx'
import LeagueTable from '../components/LeagueTable.jsx'
import { MatchRow } from './Fixtures.jsx'
import { awardRows } from '../lib/awardList.js'
import { Count, Floaters } from '../components/Motion.jsx'
import { computeHallOfFame } from '../lib/stats.js'
import FriendlyList from '../components/FriendlyList.jsx'
import Recap from '../components/Recap.jsx'
import { slotSlides } from '../lib/fun.js'
import { Play } from 'lucide-react'

/** The last few confirmed friendlies. Hidden until there is one, so a quiet week adds nothing to Home. */
function LatestFriendlies({ data }) {
  const recent = (data.friendlies || []).filter((f) => f.status === 'confirmed').slice(0, 4)
  if (!recent.length) return null
  return <Card title="Latest friendlies" right={<Link to="/friendlies">All friendlies</Link>}><FriendlyList items={recent} /></Card>
}

// The current event flyer, a fixed file in public/. To change it, replace public/flyer.jpg (1080x1920);
// to take it down, set FLYER to null.
const FLYER = { src: '/flyer.jpg', title: 'Who sabi pass?', sub: '10PM till daddy calls · Abiodun Sadiq Shop · to register, call Specstar' }

function EventFlyer({ className = '' }) {
  const [msg, setMsg] = useState('')
  if (!FLYER) return null
  const share = async () => {
    try {
      const blob = await (await fetch(FLYER.src)).blob()
      const file = new File([blob], 'overnight-league-flyer.jpg', { type: 'image/jpeg' })
      // Phones get the share sheet (WhatsApp status, chats); elsewhere the picture just opens.
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: 'Overnight League' })
      else window.open(FLYER.src, '_blank')
    } catch (e) { if (e.name !== 'AbortError') setMsg('Could not share. Long-press the picture to save it.') }
  }
  return (
    <Card title="Next event" className={className}>
      <div className="flex gap-4 items-start">
        <a href={FLYER.src} target="_blank" rel="noreferrer" className="block shrink-0 w-32 sm:w-56">
          <img src={FLYER.src} alt={`Event flyer: ${FLYER.title} ${FLYER.sub}`} className="w-full rounded-[6px] border border-line" loading="lazy" width="1080" height="1920" />
        </a>
        <div className="space-y-3">
          <p className="display text-[30px] sm:text-[40px] leading-[1]">{FLYER.title}</p>
          <p className="text-ink-muted text-[14px] sm:text-[15px]">{FLYER.sub}</p>
          <div className="flex flex-wrap gap-2">
            <button onClick={share} className="display bg-lime text-bg rounded-[6px] h-11 px-4 tracking-[0.08em] inline-flex items-center">Share flyer</button>
            <a href={FLYER.src} download="overnight-league-flyer.jpg" className="display bg-raised text-ink border border-line rounded-[6px] h-11 px-4 tracking-[0.08em] inline-flex items-center">Download</a>
          </div>
          <Notice msg={msg} />
        </div>
      </div>
    </Card>
  )
}

// Home once the admin has finished the season: the champion, the podium, the final table and the highlights.
// The matchday blocks (latest result, next up, waiting for approval) mean nothing any more, so they are gone.
function FinishedHome({ data, table, finals, awards, history }) {
  const champ = table[0]
  const goals = finals.reduce((t, m) => t + m.hg + m.ag, 0)
  const blow = awards.biggestBlowout
  const picked = awardRows(awards).filter((r) => ['Golden Boot', 'Golden Glove', 'Clean Sheet King', 'Giant Killer', 'Player of the Tournament', 'Wooden Spoon'].includes(r.title))
  const past = history ? computeHallOfFame(history).filter((h) => h.season.status === 'finished' && h.champion) : []
  const podium = table.slice(0, 3)
  const order = [podium[1], podium[0], podium[2]].filter(Boolean) // 2nd, 1st, 3rd so the winner stands in the middle
  const height = { 1: 'h-28', 2: 'h-20', 3: 'h-14' }
  return (
    <>
      <PageTitle title={`${data.season.name} · Champions`} sub={`${finals.length} matches · ${goals} goals · final standings`} />
      <div className="mo-banner relative overflow-hidden bg-lime text-bg rounded-[6px] p-4 sm:p-6 mb-4 flex flex-wrap items-center justify-between gap-4">
        <Floaters seed={7} color="#0a0d13" />
        <div aria-hidden className="rc-shine absolute inset-0 pointer-events-none" />
        <div className="relative">
          <p className="rc-kicker label !text-bg">{data.season.name} champion</p>
          <p className="rc-slam display text-[52px] sm:text-[72px] leading-[1]" style={{ '--d': '0.3s' }}>{champ.name}</p>
          <p className="rc-rise font-semibold" style={{ '--d': '0.9s' }}><Count value={champ.pts} delay={900} ms={1400} /> points · {champ.w}W {champ.d}D {champ.l}L · GD {champ.gd > 0 ? '+' : ''}{champ.gd}</p>
        </div>
        <div className="relative flex flex-wrap gap-2">
          <Link to="/share?card=champion" className="display bg-bg text-ink rounded-[6px] h-11 px-4 tracking-[0.08em] inline-flex items-center">Champion card</Link>
          <Link to="/seasons" className="display bg-bg text-ink rounded-[6px] h-11 px-4 tracking-[0.08em] inline-flex items-center">Season recaps</Link>
        </div>
      </div>
      <EventFlyer className="mb-4" />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Podium" className="lg:col-span-1">
          <div className="flex items-end justify-center gap-2 pt-2">
            {order.map((r) => (
              <div key={r.id} className="flex-1 text-center min-w-0">
                <p className="font-semibold truncate">{r.name}</p>
                <p className="label mb-1">{r.pts} pts</p>
                <div className={`${height[r.pos]} ${r.pos === 1 ? 'bg-lime text-bg' : 'bg-raised border border-line'} display text-[32px] flex items-start justify-center pt-1 rounded-t-[6px]`}>{r.pos}</div>
              </div>
            ))}
          </div>
        </Card>
        <Card title="Season highlights" className="lg:col-span-2" right={<Link to="/awards">All awards</Link>}>
          <div className="grid grid-cols-3 gap-3 mb-3 text-center">
            <div><p className="display text-[30px] leading-8">{finals.length}</p><p className="label">Matches</p></div>
            <div><p className="display text-[30px] leading-8">{goals}</p><p className="label">Goals</p></div>
            <div><p className="display text-[30px] leading-8">{finals.length ? (goals / finals.length).toFixed(1) : '0.0'}</p><p className="label">Per game</p></div>
          </div>
          {blow && <p className="py-1.5 border-t border-line text-[14px]"><span className="label mr-2">Biggest win</span><span className="font-semibold">{blow.name} · {blow.hg}-{blow.ag}</span></p>}
          {picked.map((r) => (
            <div key={r.title} className="flex justify-between gap-3 py-1.5 border-t border-line">
              <span className="label self-center">{r.title}</span>
              <span className="font-semibold text-right">{r.name ?? <span className="text-ink-muted font-normal">-</span>}{r.detail ? <span className="text-lime text-[13px] font-normal ml-2">{r.detail}</span> : null}</span>
            </div>
          ))}
        </Card>
        <Card className="lg:col-span-2" title="Final table" right={<Link to="/table">Full table</Link>} pad={false}>
          <LeagueTable rows={table} />
        </Card>
        <Card title="Champions so far" right={<Link to="/hall-of-fame">Hall of fame</Link>}>
          {past.length === 0 ? <p className="text-ink-muted">No finished seasons yet.</p> : [...past].reverse().map((h) => (
            <p key={h.season.id} className="flex justify-between gap-3 py-1.5 border-t border-line first:border-t-0"><span className="label self-center">{h.season.name}</span><span className="font-semibold">{h.champion.name} <span className="text-ink-muted font-normal text-[13px]">{h.champion.pts} pts</span></span></p>
          ))}
          <p className="text-ink-muted text-[13px] mt-3">The next season has not started yet. Check back soon.</p>
          <a href="/overnight-league-trailer.mp4" className="display inline-flex items-center mt-3 h-11 px-4 rounded-[6px] bg-brand text-ink tracking-[0.08em]">Watch the trailer</a>
        </Card>
        <LatestFriendlies data={data} />
      </div>
    </>
  )
}

export default function Home() {
  const { data, table, finals, awards, nameOf, pendingByMatch, history, error } = useLeague()
  const [recapSlot, setRecapSlot] = useState(null)
  if (!data || !table) return <Loading error={error} />
  if (data.season.status === 'finished' && table[0]?.mp > 0) return <FinishedHome data={data} table={table} finals={finals} awards={awards} history={history} />

  // Latest result = the most recently approved match.
  const latest = [...finals].sort((a, b) => (b.approvedAt || '').localeCompare(a.approvedAt || '') || b.no - a.no)[0]
  const nextSlot = data.matches.find((m) => m.status !== 'final')?.slot
  const nextDeadline = nextSlot && data.slots.find((x) => x.slot === nextSlot)?.deadline
  const next = data.matches.filter((m) => m.slot === nextSlot)
  const lastFullSlot = Math.max(0, ...data.matches.filter((m) => finals.some((f) => f.slot === m.slot)).map((m) => m.slot))
  const pending = data.submissions
  // Player of the Round shows once every match of a slot has been approved.
  const doneSlots = [...new Set(data.matches.map((m) => m.slot))].filter((sl) => data.matches.filter((m) => m.slot === sl).every((m) => m.status === 'final'))
  const doneSlot = Math.max(0, ...doneSlots)
  const por = awards.playerOfRound.find((r) => r.slot === doneSlot)
  const picked = awardRows(awards).filter((r) => ['Golden Boot', 'Clean Sheet King', 'Giant Killer', 'Wooden Spoon'].includes(r.title))

  return (
    <>
      <PageTitle title={`${data.season.name} · Matchday`} sub={`After slot ${lastFullSlot} of ${data.slots.length} · ${finals.length} of ${data.matches.length} played`} />
      {por && (
        <div className="mo-banner relative overflow-hidden bg-lime text-bg rounded-[6px] p-4 sm:p-5 mb-4 flex flex-wrap items-center justify-between gap-3">
          <Floaters seed={por.slot} color="#0a0d13" />
          <div aria-hidden className="rc-shine absolute inset-0 pointer-events-none" />
          <div className="relative">
            <p className="rc-kicker label !text-bg">Player of the Round · Slot {por.slot}</p>
            <p className="rc-slam display text-[44px] sm:text-[56px] leading-[1] uppercase" style={{ '--d': '0.3s' }}>{por.name}</p>
            <p className="rc-rise font-semibold" style={{ '--d': '0.9s' }}><Count value={por.value} decimals={1} delay={900} ms={1400} /> rating in match {por.matchNo}</p>
          </div>
          <div className="relative flex flex-wrap gap-2">
            <button onClick={() => setRecapSlot(por.slot)} className="rc-pop display bg-bg text-ink rounded-[6px] h-11 px-4 tracking-[0.08em] inline-flex items-center gap-2" style={{ '--d': '1.1s' }}><Play size={16} strokeWidth={2} /> Slot {por.slot} recap</button>
            <Link to={`/share?card=award&award=por-${por.slot}`} className="rc-pop display border-2 border-bg text-bg rounded-[6px] h-11 px-4 tracking-[0.08em] inline-flex items-center" style={{ '--d': '1.2s' }}>Share card</Link>
          </div>
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2" pad={false}
          title={latest ? `Latest result · Match ${latest.no} · Slot ${latest.slot}` : 'Latest result'} right="Full time">
          <div className="p-4 sm:p-6">
            {latest ? (<>
              <ScoreStrip home={nameOf(latest.home)} away={nameOf(latest.away)} hg={latest.hg} ag={latest.ag} />
              <p className="text-center mt-4"><Link to={`/share?card=result&match=${latest.id}`} className="text-brand-bright inline-flex items-center">Make a share card</Link></p>
            </>) : <Empty>No results yet.</Empty>}
          </div>
        </Card>
        <Card title={nextSlot ? `Next up · Slot ${nextSlot}` : 'Season complete'} right={nextDeadline ? <Countdown deadline={nextDeadline} tone={false} /> : null}>
          {next.length && nextSlot ? next.map((m, i) => <div key={m.id} className="mo-row" style={{ '--d': `${0.3 + i * 0.1}s` }}><MatchRow m={m} nameOf={nameOf} pending={pendingByMatch.has(m.id)} /></div>) : <Empty>All matches played.</Empty>}
        </Card>

        <EventFlyer className="lg:col-span-3" />
        <Card className="lg:col-span-2" title="League table" right={<Link to="/table">Full table</Link>} pad={false}>
          <LeagueTable rows={table} />
        </Card>
        <div className="space-y-4">
          <Card title="Waiting for approval" right={<Badge kind="pending">{pending.length} pending</Badge>}>
            {pending.length === 0 ? <p className="text-ink-muted">Nothing waiting.</p> : pending.map((s) => {
              const m = data.matches.find((x) => x.id === s.matchId)
              return <p key={s.id} className="py-1 text-[14px]">Match {m.no} · Slot {m.slot} · <span className="text-ink-muted">{nameOf(m.home)} v {nameOf(m.away)}</span></p>
            })}
          </Card>
          <Card title="Awards so far" right={<Link to="/awards">All awards</Link>}>
            {picked.map((r, i) => (
              <div key={r.title} style={{ '--d': `${0.4 + i * 0.1}s` }} className="mo-row flex justify-between gap-3 py-1.5 border-t border-line first:border-t-0">
                <span className="label self-center">{r.title}</span>
                <span className="font-semibold text-right">{r.name ?? <span className="text-ink-muted font-normal">-</span>}</span>
              </div>
            ))}
          </Card>
          <LatestFriendlies data={data} />
        </div>
      </div>
      {recapSlot && <Recap slides={slotSlides(data.players, finals, recapSlot, data.season.name, data.predictions)} title={`Slot ${recapSlot}`} seasonName={data.season.name} onClose={() => setRecapSlot(null)} />}
    </>
  )
}
