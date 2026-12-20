import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Printer } from 'lucide-react'
import { useHistory } from '../lib/League.jsx'
import { computeAwards, computeTable } from '../lib/stats.js'
import { awardRows } from '../lib/awardList.js'
import { Loading, PageTitle, btnPrimary, inputCls } from '../components/ui.jsx'

// A one-page poster of a season: champion, final table and the awards. "Print" opens the browser's print dialog,
// which can also save a PDF. The print styles (index.css) hide the site around it.
export default function Poster() {
  const { history, error } = useHistory()
  const [params, setParams] = useSearchParams()
  const season = useMemo(() => {
    if (!history?.length) return null
    return history.find((h) => h.season.id === params.get('season')) || [...history].reverse().find((h) => h.matches.length) || history.at(-1)
  }, [history, params])
  const view = useMemo(() => {
    if (!season) return null
    const table = computeTable(season.players, season.matches)
    return { table, awards: awardRows(computeAwards(season.players, season.matches)).filter((r) => r.name), played: season.matches.length }
  }, [season])
  if (!history) return <Loading error={error} />
  if (!season || !view?.played) return <><PageTitle title="Season poster" sub="Nothing to put on a poster yet" /><p className="text-ink-muted">Play some games first.</p></>
  const champ = view.table[0]
  const done = season.season.status === 'finished'
  return (
    <>
      <div className="no-print">
        <PageTitle title="Season poster" sub="A one-page poster to print or save as a PDF" />
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <select className={`${inputCls} max-w-[16rem]`} aria-label="Season" value={season.season.id} onChange={(e) => setParams({ season: e.target.value })}>
            {[...history].reverse().filter((h) => h.matches.length).map((h) => <option key={h.season.id} value={h.season.id}>{h.season.name}</option>)}
          </select>
          <button className={`${btnPrimary} gap-2`} onClick={() => window.print()}><Printer size={18} aria-hidden /> Print or save as PDF</button>
          <Link to="/hall-of-fame" className="text-brand-bright">Hall of fame</Link>
        </div>
      </div>
      <article className="poster mx-auto max-w-[760px] bg-surface border border-line rounded-[6px] overflow-hidden" aria-label={`${season.season.name} poster`}>
        <header className="bg-brand px-6 py-5 flex items-end justify-between gap-4">
          <p className="display text-[34px] leading-none tracking-wide">Overnight League</p>
          <p className="display text-[26px] leading-none">{season.season.name}</p>
        </header>
        <div className="p-6">
          <p className="label">{done ? 'Champion' : 'Leading'}</p>
          <p className="display text-[64px] leading-[64px] text-lime">{champ.name}</p>
          <p className="text-ink-muted mb-5">{champ.pts} points · {champ.w} won, {champ.d} drawn, {champ.l} lost · goal difference {champ.gd > 0 ? '+' : ''}{champ.gd}</p>
          <table className="w-full mb-6">
            <thead><tr className="label border-b border-line"><th className="text-left py-1">#</th><th className="text-left">Player</th><th className="text-right">P</th><th className="text-right">W</th><th className="text-right">D</th><th className="text-right">L</th><th className="text-right">GD</th><th className="text-right">Pts</th></tr></thead>
            <tbody>{view.table.map((r) => (
              <tr key={r.id} className="border-b border-line"><td className="py-1.5 display">{r.pos}</td><td className="font-semibold">{r.name}</td><td className="text-right">{r.mp}</td><td className="text-right">{r.w}</td><td className="text-right">{r.d}</td><td className="text-right">{r.l}</td><td className="text-right">{r.gd > 0 ? '+' : ''}{r.gd}</td><td className="text-right display text-[18px]">{r.pts}</td></tr>))}
            </tbody>
          </table>
          {view.awards.length > 0 && (
            <>
              <p className="label mb-1">Awards</p>
              <div className="grid grid-cols-2 gap-x-6">
                {view.awards.map((r) => <p key={r.title} className="flex justify-between gap-3 py-1 border-b border-line text-[14px]"><span className="label self-center">{r.title}</span><span className="text-right"><span className="font-semibold">{r.name}</span> <span className="text-ink-muted text-[12px]">{r.detail}</span></span></p>)}
              </div>
            </>
          )}
          <p className="text-ink-muted text-[12px] mt-6 text-center">overnight-league.vercel.app</p>
        </div>
      </article>
    </>
  )
}
