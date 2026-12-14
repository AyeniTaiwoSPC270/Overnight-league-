import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import './index.css'
import { LeagueProvider } from './lib/League.jsx'
import { Layout } from './components/ui.jsx'
import Home from './pages/Home.jsx'
import Table from './pages/Table.jsx'
import Fixtures from './pages/Fixtures.jsx'
import Submit from './pages/Submit.jsx'
import Players from './pages/Players.jsx'
import H2H from './pages/H2H.jsx'
import Awards from './pages/Awards.jsx'
import Admin from './pages/Admin.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <LeagueProvider>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Home />} />
            <Route path="table" element={<Table />} />
            <Route path="fixtures" element={<Fixtures />} />
            <Route path="submit" element={<Submit />} />
            <Route path="players" element={<Players />} />
            <Route path="players/:id" element={<Players />} />
            <Route path="h2h" element={<H2H />} />
            <Route path="awards" element={<Awards />} />
            <Route path="admin" element={<Admin />} />
          </Route>
        </Routes>
      </LeagueProvider>
    </BrowserRouter>
  </StrictMode>,
)
