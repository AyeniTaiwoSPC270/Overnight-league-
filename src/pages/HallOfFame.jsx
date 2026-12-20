import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useHistory, useLeague } from '../lib/League.jsx'
import { computeHallOfFame } from '../lib/stats.js'
import { awardRows } from '../lib/awardList.js'
import { computeRecords } from '../lib/records.js'
import { Badge, Card, Loading, PageTitle } from '../components/ui.jsx'

export default function HallOfFame() {
  const { history, error } = useHistory()
  const { data } = useLeague()
  const hof = useMemo(() => (history ? computeHallOfFame(history).reverse() : null), [history])
  const records = useMemo(() => {
    if (!history) return []
    const names = new Map(history.flatMap((h) => h.players.map((p) => [p.id, p.name])))
    return computeRecords(history, (id) => names.get(id) ?? data?.allPlayers?.find((p) => p.id === id)?.name ?? '?')
  }, [history, data])
  if (!hof) return <Loading error={error} />
  return (
    <>
      <PageTitle title="Hall of fame" sub="Champions and award winners, season by season" />
      {records.length > 0 && (
        <Card title="All-time records" right="every season, league games only" className="mb-4" pad={false}>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3">
            {records.map((r) => (
              <div key={r.key} className="p-4 border-t border-line first:border-t-0 sm:[&:nth-child(-n+2)]:border-t-0 lg:[&:nth-child(-n+3)]:border-t-0">
                <p className="label">{r.title}</p>
                <p className="display text-[34px] leading-9 text-lime">{r.value}</p>
                {r.holders.map((h, i) => <p key={i} className="text-[14px]"><span className="font-semibold">{h.name}</span> <span className="text-ink-muted">{h.detail}</span></p>)}
              </div>
            ))}
          </div>
        </Card>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        {hof.map(({ season, champion, awards, played }) => {
          const finished = season.status === 'finished'
          const won = awardRows(awards).filter((r) => r.name)
          return (
            <Card key={season.id} title={season.name} right={<Badge kind={finished ? 'ft' : 'approved'}>{finished ? 'Finished' : 'In progress'}</Badge>}>
              <p className="label flex justify-between"><span>{finished ? 'Champion' : 'Leader'}</span>{played > 0 && <Link to={`/poster?season=${season.id}`} className="text-brand-bright normal-case tracking-normal font-sans text-[13px]">Poster</Link>}</p>
              <p className="display text-[32px] leading-9 text-lime mb-3">{champion ? champion.name : 'Not decided'}{champion && <span className="text-ink-muted text-[16px]"> · {champion.pts} pts</span>}</p>
              {played === 0 ? <p className="text-ink-muted">No results yet.</p> : won.map((r) => (
                <div key={r.title} className="flex justify-between gap-3 py-1.5 border-t border-line">
                  <span className="label self-center">{r.title}</span>
                  <span className="text-right"><span className="font-semibold">{r.name}</span> <span className="text-[13px] text-ink-muted">{r.detail}</span></span>
                </div>))}
            </Card>
          )
        })}
      </div>
    </>
  )
}
