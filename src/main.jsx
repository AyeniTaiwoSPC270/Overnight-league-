import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import './index.css'
import { LeagueProvider } from './lib/League.jsx'
import { Layout } from './components/ui.jsx'
import Home from './pages/Home.jsx'
import Table from './pages/Table.jsx'
import Fixtures from './pages/Fixtures.jsx'
import Match from './pages/Match.jsx'
import Submit from './pages/Submit.jsx'
import Players from './pages/Players.jsx'
import H2H from './pages/H2H.jsx'
import Challenges from './pages/Challenges.jsx'
import Notifications from './pages/Notifications.jsx'
import Poster from './pages/Poster.jsx'
import Rivalries from './pages/Rivalries.jsx'
import Events from './pages/Events.jsx'
import Awards from './pages/Awards.jsx'
import Admin from './pages/Admin.jsx'
import Predictions from './pages/Predictions.jsx'
import TitleRace from './pages/TitleRace.jsx'
import Seasons from './pages/Seasons.jsx'
import AllTime from './pages/AllTime.jsx'
import HallOfFame from './pages/HallOfFame.jsx'
import Share from './pages/Share.jsx'
import Stats from './pages/Stats.jsx'
import Friendlies from './pages/Friendlies.jsx'
import Bets from './pages/Bets.jsx'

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

// Installable and tolerant of a bad connection. Production only, so the dev server never serves stale files.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}))
}
