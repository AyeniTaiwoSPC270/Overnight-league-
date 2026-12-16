import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Image as ImageIcon, Play } from 'lucide-react'
import { useLeague, useHistory } from '../lib/League.jsx'
import { computeTable } from '../lib/stats.js'
import { computeProgress, computeRecap, leagueSlides, recapSlides } from '../lib/fun.js'
import Recap from '../components/Recap.jsx'
import { Badge, Card, Loading, PageTitle } from '../components/ui.jsx'

export default function Seasons() {
  const { data, error: e1 } = useLeague()
  const { history, error: e2 } = useHistory()
  const [open, setOpen] = useState(null) // { rec, seasonName }
  if (!data || !history) return <Loading error={e1 || e2} />
  const seasons = [...history].reverse() // newest first
  return (
    <>
      <PageTitle title="Seasons" sub={`${history.length} season${history.length === 1 ? '' : 's'}`} />
      <div className="grid gap-4 lg:grid-cols-2">
        {seasons.map(({ season, players, matches, predictions }) => {
          const table = computeTable(players, matches)
          // Recaps unlock when the admin finishes the season, so every number in them is final.
          const progress = season.status === 'finished' && matches.length ? computeProgress(players, matches) : null
          const recaps = season.status === 'finished' && matches.length ? computeRecap(players, matches, predictions || []) : null
          return (
            <Card key={season.id} title={season.name} right={<Badge kind={season.status === 'finished' ? 'ft' : 'approved'}>{season.status === 'finished' ? 'Finished' : season.status === 'live' ? 'Live' : 'Upcoming'}</Badge>} pad={false}>
              {matches.length === 0 ? <p className="p-4 text-ink-muted">No results yet.</p> : (
                <table className="w-full">
                  <thead className="bg-raised"><tr><th className="label !text-ink px-3 py-2 text-left">Pos</th><th className="label !text-ink px-3 py-2 text-left">Player</th><th className="label !text-ink px-3 py-2 text-right">P</th><th className="label !text-ink px-3 py-2 text-right">GD</th><th className="label !text-ink px-3 py-2 text-right">Pts</th></tr></thead>
                  <tbody>{table.map((r) => (
                    <tr key={r.id} className="border-t border-line">
                      <td className="px-3 py-2"><span className={r.pos === 1 && season.status === 'finished' ? 'display bg-lime text-bg px-2 rounded-[2px]' : ''}>{r.pos}</span></td>
                      <td className="px-3 py-2 font-semibold">{r.name}</td><td className="px-3 py-2 text-right">{r.mp}</td>
                      <td className="px-3 py-2 text-right">{r.gd > 0 ? `+${r.gd}` : r.gd}</td><td className="px-3 py-2 text-right font-semibold">{r.pts}</td>
                    </tr>))}</tbody>
                </table>
              )}
              {recaps && (
                <div className="p-4 border-t border-line">
                  <div className="mb-3"><button onClick={() => setOpen({ slides: leagueSlides(players, matches, season.name, progress), title: 'League', seasonName: season.name })} className="display bg-brand text-ink rounded-[6px] h-11 px-4 tracking-[0.08em] inline-flex items-center gap-1.5"><Play size={14} strokeWidth={1.75} /> League recap</button>
                    <button onClick={() => setOpen({ slides: leagueSlides(players, matches, season.name, progress), title: 'League', seasonName: season.name, startAt: 'final' })} className="display bg-raised border border-line rounded-[6px] h-11 px-4 ml-2 tracking-[0.08em] inline-flex items-center gap-1.5 hover:bg-line"><ImageIcon size={14} strokeWidth={1.75} /> Final card</button></div>
                  <p className="label mb-2">Player recaps{season.id === data.season.id && <> · <Link to="/share?card=champion" className="text-brand-bright normal-case tracking-normal font-sans">Champion card</Link></>}</p>
                  <div className="flex flex-wrap gap-2">
                    {recaps.map((rec) => (
                      <span key={rec.id} className="inline-flex">
                        <button onClick={() => setOpen({ slides: recapSlides(rec, season.name, progress), title: rec.name, seasonName: season.name })} className="display bg-raised border border-line rounded-l-[6px] h-10 px-3 tracking-[0.06em] inline-flex items-center gap-1.5 hover:bg-line">
                          <Play size={14} strokeWidth={1.75} /> {rec.name}
                        </button>
                        <button onClick={() => setOpen({ slides: recapSlides(rec, season.name, progress), title: rec.name, seasonName: season.name, startAt: 'final' })} aria-label={`${rec.name} final card`} className="bg-raised border border-l-0 border-line rounded-r-[6px] h-10 px-2.5 inline-flex items-center hover:bg-line"><ImageIcon size={14} strokeWidth={1.75} /></button>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </Card>
          )
        })}
      </div>
      {open && <Recap slides={open.slides} title={open.title} seasonName={open.seasonName} startAt={open.startAt} onClose={() => setOpen(null)} />}
      <p className="text-ink-muted text-[13px] mt-3">The admin finishes a season and starts the next one from Admin, then Seasons. Once a season is finished, tap a player under Season recap to play their story. A finished season stays here for good and counts toward All-time and the Hall of fame.</p>
    </>
  )
}
