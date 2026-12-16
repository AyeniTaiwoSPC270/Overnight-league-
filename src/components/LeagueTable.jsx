import { Link } from 'react-router-dom'
import { FormPills, Streak } from './ui.jsx'

// On a phone the extra columns are hidden (sm:table-cell) so Pts stays on screen without sideways scrolling.
const th = 'label !text-ink px-1.5 sm:px-2 py-2 text-right whitespace-nowrap'
const td = 'px-1.5 sm:px-2 py-2 text-right'
const wide = 'hidden sm:table-cell'

/** The league table. `full` adds GF/GA/PPG/streak columns; the mini version is for Home. */
export default function LeagueTable({ rows, full = false }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full sm:min-w-[480px]">
        <thead className="bg-raised">
          <tr>
            <th className={`${th} text-center w-12`}>Pos</th>
            <th className={`${th} !text-left`}>Player</th>
            <th className={th}>P</th><th className={th}>W</th><th className={th}>D</th><th className={th}>L</th>
            {full && <><th className={`${th} ${wide}`}>GF</th><th className={`${th} ${wide}`}>GA</th></>}
            <th className={th}>GD</th><th className={th}>Pts</th>
            {full && <><th className={`${th} ${wide}`}>PPG</th><th className={`${th} ${wide}`}>Streak</th></>}
            <th className={`${th} !text-left ${wide}`}>Form</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t border-line hover:bg-raised">
              <td className="px-1.5 sm:px-2 py-2 text-center">
                <span className={`display inline-flex items-center justify-center w-7 h-7 rounded-[2px] ${r.pos === 1 && r.mp > 0 ? 'bg-lime text-bg' : 'text-ink-muted'}`}>{r.pos}</span>
              </td>
              <td className="px-1.5 sm:px-2 py-2 font-semibold"><Link to={`/players/${r.id}`} className="text-ink hover:text-brand-bright">{r.name}</Link></td>
              <td className={td}>{r.mp}</td><td className={td}>{r.w}</td><td className={td}>{r.d}</td><td className={td}>{r.l}</td>
              {full && <><td className={`${td} ${wide}`}>{r.gf}</td><td className={`${td} ${wide}`}>{r.ga}</td></>}
              <td className={td}>{r.gd > 0 ? `+${r.gd}` : r.gd}</td>
              <td className={`${td} font-semibold`}>{r.pts}</td>
              {full && <><td className={`${td} ${wide}`}>{r.ppg.toFixed(2)}</td><td className={`${td} ${wide}`}><Streak streak={r.streak} /></td></>}
              <td className={`px-2 py-2 ${wide}`}><FormPills form={r.form} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
