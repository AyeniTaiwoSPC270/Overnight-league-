import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useLeague } from '../lib/League.jsx'
import { buildTitleOdds } from '../lib/forecast.js'
import { Card, Loading, PageTitle } from '../components/ui.jsx'
import { Count, useFlip } from '../components/Motion.jsx'

export default function TitleRace() {
  const { data, titleRace, finals, power, history, error } = useLeague()
  const finished = data?.season?.status === 'finished'
  // Odds: play the rest of the season (or, once it is finished, a whole new one) thousands of times from the power ratings.
  const odds = useMemo(() => (data && power && history && titleRace ? buildTitleOdds({ players: data.players, matches: data.matches, table: titleRace, eloRows: power.rows, history, finished }) : null), [data, power, history, titleRace, finished])
  const flip = useFlip((titleRace || []).map((r) => r.id))
  if (!data || !titleRace) return <Loading error={error} />
  const left = data.matches.length - finals.length
  const alive = titleRace.filter((r) => r.canWin).length
  const th = 'label !text-ink px-2 py-2 text-right whitespace-nowrap'
  const top = Math.max(1, ...titleRace.map((r) => r.maxPts))
  const leader = titleRace[0]?.pts ?? 0
  return (
    <>
      <PageTitle title="Title race" sub={`${left} matches left · ${alive} of ${titleRace.length} can still win`} />
      <p className="mb-3"><Link to="/share?card=titlerace" className="text-brand-bright">Make a share card</Link></p>
      {/* The race in bars: solid = points now, ghost = the most a player can still reach, line = the leader. */}
      <Card title="The race" right={`leader on ${leader}`} className="mb-4">
        <div className="relative space-y-2">
          <div aria-hidden className="absolute top-0 bottom-0 w-0.5 bg-lime/70 mo-bar" style={{ left: `calc(6.5rem + (100% - 6.5rem) * ${leader / top})`, '--d': '1.2s', transformOrigin: 'top' }} />
          {titleRace.map((r, i) => (
            <div key={r.id} className="mo-row grid grid-cols-[6rem_1fr] items-center gap-2" style={{ '--d': `${0.1 + i * 0.07}s` }}>
              <span className="font-semibold truncate">{r.name}</span>
              <div className="relative h-6 rounded-[2px] bg-raised overflow-hidden">
                <div className="mo-bar absolute inset-y-0 left-0 bg-white/10" style={{ width: `${(r.maxPts / top) * 100}%`, '--d': `${0.3 + i * 0.07}s` }} />
                <div className={`mo-bar absolute inset-y-0 left-0 ${i === 0 ? 'bg-lime' : r.canWin ? 'bg-brand' : 'bg-live/70'}`} style={{ width: `${(r.pts / top) * 100}%`, '--d': `${0.5 + i * 0.07}s` }} />
                <span className={`absolute inset-y-0 left-2 flex items-center display text-[14px] ${i === 0 ? 'text-[#0a0d13]' : 'text-ink'}`}><Count value={r.pts} delay={500 + i * 70} /></span>
              </div>
            </div>
          ))}
        </div>
      </Card>
      <Card title={finished ? 'Next season: who is favoured' : 'Title odds'} right="from the power ratings" className="mb-4">
        {!odds ? <p className="text-ink-muted">{power && history ? 'Nothing left to play.' : 'Working it out…'}</p> : (
          <>
            <div className="space-y-2">
              {odds.map((r, i) => (
                <div key={r.id} className="mo-row grid grid-cols-[6rem_1fr_3.2rem] items-center gap-2" style={{ '--d': `${0.1 + i * 0.06}s` }}>
                  <span className="font-semibold truncate">{r.name}</span>
                  <div className="h-4 rounded-[2px] bg-raised overflow-hidden" role="img" aria-label={`${r.name} ${Math.round(r.title * 100)} percent`}><div className={`mo-bar h-full ${i === 0 ? 'bg-lime' : 'bg-brand'}`} style={{ width: `${Math.max(r.title * 100, r.title > 0 ? 1.5 : 0)}%`, '--d': `${0.3 + i * 0.06}s` }} /></div>
                  <span className="display text-[16px] text-right">{r.title >= 0.995 ? '100%' : r.title < 0.005 && r.title > 0 ? '<1%' : `${Math.round(r.title * 100)}%`}</span>
                </div>
              ))}
            </div>
            <p className="text-ink-muted text-[13px] mt-3">{finished ? 'A fresh season, everyone home and away, using the current power ratings.' : 'The rest of this season played 10,000 times, using each player\'s points now and their power rating.'} It is an estimate, not a promise: form, no-shows and forfeits are not in it. <Link to="/share?card=odds" className="text-brand-bright">Make a share card</Link></p>
          </>
        )}
      </Card>
      <Card title="Who can still win" pad={false}>
        <div className="overflow-x-auto">
          <table className="w-full sm:min-w-[520px]">
            <thead className="bg-raised"><tr>
              <th className={`${th} !text-left`}>Player</th><th className={th}>Pts</th><th className={`${th} hidden sm:table-cell`}>Left</th><th className={th}>Max pts</th><th className={th}>Behind</th><th className={`${th} !text-left`}>Status</th>
            </tr></thead>
            <tbody>
              {titleRace.map((r, i) => (
                <tr key={r.id} ref={flip(r.id)} className="mo-row border-t border-line" style={{ '--d': `${0.3 + i * 0.06}s` }}>
                  <td className="px-2 py-2 font-semibold whitespace-nowrap">{r.name}</td>
                  <td className="px-2 py-2 text-right font-semibold"><Count value={r.pts} /></td>
                  <td className="px-2 py-2 text-right hidden sm:table-cell">{r.remaining}</td>
                  <td className="px-2 py-2 text-right"><Count value={r.maxPts} /></td>
                  <td className="px-2 py-2 text-right">{r.gapToLeader === 0 ? '-' : `-${r.gapToLeader}`}</td>
                  <td className="px-2 py-2">
                    <span className={`mo-pop inline-block display text-[13px] tracking-[0.08em] ${r.status.startsWith('Champion') ? 'text-lime' : r.canWin ? 'text-ink' : 'text-live'}`} style={{ '--d': `${0.8 + i * 0.06}s` }}>{r.status}</span>
                    {r.pointsToClinch ? <span className="text-ink-muted text-[13px]"> · {r.pointsToClinch} pts to clinch</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <p className="text-ink-muted text-[13px] mt-3">Max pts is points now plus 3 for every match left. A player is out when even winning everything cannot reach the leader's current points. Level on points is still alive: goal difference, goals scored and head-to-head decide.</p>
    </>
  )
}
