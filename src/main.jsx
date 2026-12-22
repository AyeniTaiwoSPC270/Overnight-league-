import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import './index.css'
import { LeagueProvider } from './lib/League.jsx'
import { Layout } from './components/ui.jsx'
import Home from './pages/Home.jsx'
import { lazyPage } from './lib/lazyPage.js'

// Home comes with the site. Every other page is fetched when it is first opened, so a phone on mobile data does not
// download the admin tools and the share cards just to see the table.
const Table = lazyPage(() => import('./pages/Table.jsx'))
const Fixtures = lazyPage(() => import('./pages/Fixtures.jsx'))
const Match = lazyPage(() => import('./pages/Match.jsx'))
const Submit = lazyPage(() => import('./pages/Submit.jsx'))
const Players = lazyPage(() => import('./pages/Players.jsx'))
const H2H = lazyPage(() => import('./pages/H2H.jsx'))
const Challenges = lazyPage(() => import('./pages/Challenges.jsx'))
const Notifications = lazyPage(() => import('./pages/Notifications.jsx'))
const Poster = lazyPage(() => import('./pages/Poster.jsx'))
const Rivalries = lazyPage(() => import('./pages/Rivalries.jsx'))
const Events = lazyPage(() => import('./pages/Events.jsx'))
const Awards = lazyPage(() => import('./pages/Awards.jsx'))
const Admin = lazyPage(() => import('./pages/Admin.jsx'))
const Predictions = lazyPage(() => import('./pages/Predictions.jsx'))
const TitleRace = lazyPage(() => import('./pages/TitleRace.jsx'))
const Seasons = lazyPage(() => import('./pages/Seasons.jsx'))
const AllTime = lazyPage(() => import('./pages/AllTime.jsx'))
const HallOfFame = lazyPage(() => import('./pages/HallOfFame.jsx'))
const Share = lazyPage(() => import('./pages/Share.jsx'))
const Stats = lazyPage(() => import('./pages/Stats.jsx'))
const Friendlies = lazyPage(() => import('./pages/Friendlies.jsx'))
const Bets = lazyPage(() => import('./pages/Bets.jsx'))

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <LeagueProvider>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Home />} />
            <Route path="table" element={<Table />} />
            <Route path="fixtures" element={<Fixtures />} />
            <Route path="match/:id" element={<Match />} />
            <Route path="submit" element={<Submit />} />
            <Route path="players" element={<Players />} />
            <Route path="players/:id" element={<Players />} />
            <Route path="h2h" element={<H2H />} />
            <Route path="stats" element={<Stats />} />
            <Route path="friendlies" element={<Friendlies />} />
            <Route path="challenges" element={<Challenges />} />
            <Route path="notifications" element={<Notifications />} />
            <Route path="poster" element={<Poster />} />
            <Route path="rivalries" element={<Rivalries />} />
            <Route path="events" element={<Events />} />
            <Route path="awards" element={<Awards />} />
            <Route path="predictions" element={<Predictions />} />
            <Route path="bets" element={<Bets />} />
            <Route path="title-race" element={<TitleRace />} />
            <Route path="seasons" element={<Seasons />} />
            <Route path="all-time" element={<AllTime />} />
            <Route path="hall-of-fame" element={<HallOfFame />} />
            <Route path="share" element={<Share />} />
            <Route path="admin" element={<Admin />} />
          </Route>
        </Routes>
      </LeagueProvider>
    </BrowserRouter>
  </StrictMode>,
)

// The pages one tap away on a phone are fetched quietly once Home is up, so opening them is still instant.
window.addEventListener('load', () => setTimeout(() => [Table, Fixtures, Submit, Predictions].forEach((p) => p.preload()), 2000))

// Installable and tolerant of a bad connection. Production only, so the dev server never serves stale files.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}))
}
