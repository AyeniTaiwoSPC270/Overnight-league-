// Makes every picture the README uses (docs/images/*.png) from the real site running in demo mode.
//
//   npm run dev -- --port 5199        (in one terminal: demo mode needs no .env.local)
//   node scripts/readme-images.cjs    (needs Playwright's Chromium; set SITE to use another address)
//
// It takes phone and desktop screenshots, saves the share cards the site draws, then lays them out in the
// site's own look (dark ground, broadcast-blue bands, lime accents, Barlow Condensed) so the README matches it.
// Fonts come from promo/ (SIL Open Font License). Re-run after a big design change and commit the pictures.
const { chromium } = require('playwright')
const fs = require('node:fs')
const path = require('node:path')

const SITE = process.env.SITE || 'http://localhost:5199'
const ROOT = path.join(__dirname, '..')
const OUT = path.join(ROOT, 'docs', 'images')
const RAW = process.env.RAW || fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'ol-raw-'))
fs.mkdirSync(OUT, { recursive: true })

const font = (file) => `data:font/ttf;base64,${fs.readFileSync(path.join(ROOT, 'promo', file)).toString('base64')}`
const logo = `data:image/svg+xml;base64,${fs.readFileSync(path.join(ROOT, 'public', 'logo.svg')).toString('base64')}`
const img = (name) => `data:image/png;base64,${fs.readFileSync(path.join(RAW, name)).toString('base64')}`

const CSS = `
@font-face{font-family:'Barlow Condensed';font-weight:700;src:url(${font('Barlow_Condensed_wght_700_.ttf')})}
@font-face{font-family:'Barlow Condensed';font-weight:800;src:url(${font('Barlow_Condensed_wght_800_.ttf')})}
@font-face{font-family:'Inter';font-weight:400 700;src:url(${font('Inter_wght_600_.ttf')})}
*{box-sizing:border-box}
:root{--bg:#0a0d13;--surface:#121822;--raised:#1b2330;--line:#2a3445;--ink:#f3f6fa;--muted:#95a1b4;--brand:#2a5ff0;--bright:#6b95ff;--lime:#b8f33a}
html,body{margin:0;background:var(--bg);color:var(--ink);font-family:Inter,system-ui,sans-serif}
.d{font-family:'Barlow Condensed',sans-serif;font-weight:800;text-transform:uppercase;letter-spacing:.04em}
.l{font-family:'Barlow Condensed',sans-serif;font-weight:700;text-transform:uppercase;letter-spacing:.12em;color:var(--lime);font-size:20px}
.stage{background:radial-gradient(900px 480px at 8% 0%,rgba(42,95,240,.30),transparent 60%),radial-gradient(700px 420px at 100% 100%,rgba(184,243,58,.10),transparent 60%),var(--bg);position:relative;overflow:hidden}
.phone{border:5px solid #222c3d;border-radius:34px;overflow:hidden;background:#000;box-shadow:0 30px 60px -24px rgba(0,0,0,.9),0 0 0 1px #0a0d13}
.phone img{display:block;width:100%}
.cap{text-align:center;margin-top:16px}
.cap .l{display:block}
.cap small{display:block;color:var(--muted);font-size:14px;margin-top:2px}
.win{border:1px solid var(--line);border-radius:12px;overflow:hidden;background:var(--surface);box-shadow:0 34px 70px -28px rgba(0,0,0,.95)}
.win .bar{height:30px;background:var(--raised);display:flex;align-items:center;gap:7px;padding:0 14px;border-bottom:1px solid var(--line)}
.win .bar i{width:10px;height:10px;border-radius:50%;background:#3a465b;display:block}
.win .bar b{margin-left:12px;font:600 12px Inter;color:var(--muted)}
.win img{display:block;width:100%}
.card{border-radius:8px;overflow:hidden;box-shadow:0 26px 50px -22px rgba(0,0,0,.95);border:1px solid var(--line)}
.card img{display:block;width:100%}
`

async function main() {
  const browser = await chromium.launch()
  const settle = (p, ms = 1700) => p.waitForTimeout(ms)

  // ------------------------------------------------------------------ 1. raw screenshots of the demo site
  const demoCtx = async (viewport, scale) => {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: scale })
    const p = await ctx.newPage()
    await p.goto(SITE + '/')
    await p.evaluate(() => {
      localStorage.clear()
    })
    await p.reload()
    await settle(p, 800)
    // A deadline on the next slot (set through Admin, like a real admin would), so the countdown shows up.
    await p.goto(SITE + '/admin'); await settle(p, 500)
    await p.fill('input[type=password]', '1234'); await p.keyboard.press('Enter'); await settle(p, 700)
    await tool(p, 'Matchday', 'Slots'); await settle(p, 600)
    const d = new Date(Date.now() + 2.4 * 864e5), pad = (n) => String(n).padStart(2, '0')
    const input = p.locator('input[type=datetime-local]').nth(6)
    await input.fill(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`)
    await input.blur(); await settle(p, 900)
    await p.evaluate(() => sessionStorage.clear())
    return { ctx, p }
  }
  const unlock = async (p) => {
    await p.goto(SITE + '/admin'); await settle(p, 500)
    await p.fill('input[type=password]', '1234'); await p.keyboard.press('Enter'); await settle(p, 700)
  }
  // Admin tools sit in sections: open the section, then the tool.
  const tool = async (p, section, name) => {
    await p.locator('[aria-label="Admin sections"]').getByRole('button', { name: section, exact: true }).click()
    await p.locator(`[aria-label="${section} tools"]`).getByRole('button', { name, exact: true }).click()
  }
  const signIn = async (p, id) => {
    const again = p.locator('button:has-text("Switch player")')
    if (await again.count()) await again.click()
    await p.locator('main').getByLabel('I am').selectOption(id); await p.fill('input[type=password]', '1111')
  }
  const shot = async (p, route, name, { wait = 2000, scrollTo = 0, clip } = {}) => {
    if (route) { await p.goto(SITE + route); await settle(p, wait) }
    if (scrollTo) { await p.evaluate((y) => window.scrollTo(0, y), scrollTo); await settle(p, 900) }
    await p.screenshot({ path: path.join(RAW, name), clip })
  }

  // Each section has its own browser context (its own demo data), so they run side by side.
  const jobs = []
  // phone
  jobs.push((async () => {
    const { ctx, p } = await demoCtx({ width: 390, height: 844 }, 2)
    await shot(p, '/', 'p-home.png')
    await shot(p, '/table', 'p-table.png')
    await p.goto(SITE + '/fixtures'); await settle(p, 1500)
    await p.locator('h2:text-is("Slot 7")').evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 70)); await settle(p, 1200)
    await p.screenshot({ path: path.join(RAW, 'p-fixtures.png') })
    await shot(p, '/players/p4', 'p-player.png', { wait: 2600 })
    await shot(p, '/all-time', 'p-alltime.png', { wait: 2200 })
    await shot(p, '/predictions', 'p-predict.png')
    await shot(p, '/awards', 'p-awards.png', { wait: 2400 })
    await shot(p, '/submit', 'p-submit.png')
    await unlock(p)
    await p.click('[role=switch]'); await settle(p, 800)
    await p.screenshot({ path: path.join(RAW, 'p-admin-auto.png') })
    await tool(p, 'Matchday', 'Reminders'); await settle(p, 1400)
    await p.evaluate((from) => { document.querySelectorAll('pre').forEach((el) => { el.textContent = el.textContent.split(from).join('https://overnight-league.vercel.app') }) }, SITE)
    await p.screenshot({ path: path.join(RAW, 'p-admin-reminders.png') })
    await tool(p, 'Matchday', 'Slots'); await settle(p, 1200)
    await p.locator('span:has-text("Slot 6")').first().evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 28)); await settle(p, 900)
    await p.screenshot({ path: path.join(RAW, 'p-admin-slots.png') })
    // slot recap: play through to the Player of the Round and the table
    await p.goto(SITE + '/'); await settle(p, 1500)
    await p.click('button:has-text("recap")'); await settle(p, 2500)
    await p.screenshot({ path: path.join(RAW, 'p-recap-intro.png') })
    for (let i = 0; i < 3; i++) { await p.mouse.click(350, 420); await settle(p, 2300) }
    await p.screenshot({ path: path.join(RAW, 'p-recap-por.png') })
    for (let i = 0; i < 2; i++) { await p.mouse.click(350, 420); await settle(p, 2300) }
    await p.screenshot({ path: path.join(RAW, 'p-recap-table.png') })
    await ctx.close()
  })())

  // phone: the newer pages (cup, rivalries, challenges, banter, notifications, charts, admin extras)
  jobs.push((async () => {
    const { ctx, p } = await demoCtx({ width: 390, height: 844 }, 2)
    const scrollTo = async (loc, off = 70) => { await loc.first().evaluate((el, o) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - o), off); await settle(p, 900) }
    await unlock(p)
    await tool(p, 'Season', 'Cup'); await settle(p, 500)
    await p.click('button:has-text("Knockout")'); await p.click('button:has-text("Start cup")'); await settle(p, 900)
    await p.screenshot({ path: path.join(RAW, 'p-admin-cup.png') })
    await tool(p, 'Extras', 'Awards night'); await settle(p, 800)
    await p.screenshot({ path: path.join(RAW, 'p-admin-awards.png') })
    await tool(p, 'Extras', 'Export'); await settle(p, 800)
    await p.screenshot({ path: path.join(RAW, 'p-admin-export.png') })
    await shot(p, '/events', 'p-events.png', { wait: 2200 })
    await shot(p, '/rivalries', 'p-rivals.png', { wait: 2200 })
    // a challenge, so the board is not empty
    await p.goto(SITE + '/challenges'); await settle(p, 1200)
    await signIn(p, 'p1')
    await p.locator('main form select').first().selectOption('p2')
    await p.fill('input[maxlength="140"]', 'Loser buys the data.'); await p.click('button:has-text("Send challenge")'); await settle(p, 900)
    await p.locator('main form select').first().selectOption(''); await p.fill('input[maxlength="140"]', 'Anyone brave enough? Tonight.')
    await p.click('button:has-text("Post to the board")'); await settle(p, 1200)
    await p.screenshot({ path: path.join(RAW, 'p-challenges.png') })
    // banter on a match
    await p.goto(SITE + '/match/m3'); await settle(p, 1600)
    for (const [id, line] of [['p1', 'Easy win, zero chance.'], ['p2', 'Say that again after the replay.']]) {
      await p.fill('textarea', line); await signIn(p, id)
      await p.click('button:has-text("Post")'); await settle(p, 900)
    }
    await scrollTo(p.locator('h2:text-is("Banter")'), 40)
    await p.screenshot({ path: path.join(RAW, 'p-banter.png') })
    await shot(p, '/notifications', 'p-notify.png', { wait: 1800 })
    await p.goto(SITE + '/players/p4'); await settle(p, 2600)
    await scrollTo(p.locator('h2:text-is("Rating over time")'), 60)
    await p.screenshot({ path: path.join(RAW, 'p-charts.png') })
    await ctx.close()
  })())

  // phone: forecasts, records, season story, light theme, poster
  jobs.push((async () => {
    const { ctx, p } = await demoCtx({ width: 390, height: 844 }, 2)
    const scrollTo = async (loc, off = 70) => { await loc.first().evaluate((el, o) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - o), off); await settle(p, 900) }
    await p.goto(SITE + '/title-race'); await settle(p, 2600)
    await scrollTo(p.locator('h2:text-is("Title odds")'), 60); await p.screenshot({ path: path.join(RAW, 'p-odds.png') })
    await shot(p, '/hall-of-fame', 'p-records.png', { wait: 2600 })
    await p.goto(SITE + '/h2h?a=p4&b=p6'); await settle(p, 2600)
    await scrollTo(p.locator('h2:text-is("Who is favoured?")'), 60); await p.screenshot({ path: path.join(RAW, 'p-favoured.png') })
    // a player's year: the admin releases it first
    await unlock(p); await tool(p, 'Extras', 'Year in review'); await settle(p, 800)
    await p.click('button:has-text("Release 20")'); await settle(p, 800)
    await p.goto(SITE + '/players/p4'); await settle(p, 2200)
    await p.click("button:has-text(\"'s 20\")"); await settle(p, 1800)
    await p.mouse.click(300, 420); await settle(p, 2600)
    await p.screenshot({ path: path.join(RAW, 'p-story.png') })
    await p.keyboard.press('Escape'); await settle(p, 500)
    await shot(p, '/poster', 'p-poster.png', { wait: 2200 })
    await p.evaluate(() => { document.documentElement.dataset.theme = 'light' })
    await shot(p, null, 'p-poster-light.png', { wait: 500 })
    await p.goto(SITE + '/table'); await settle(p, 1800)
    await p.evaluate(() => { document.documentElement.dataset.theme = 'light' }); await settle(p, 600)
    await p.screenshot({ path: path.join(RAW, 'p-light.png') })
    await ctx.close()
  })())
  // desktop
  jobs.push((async () => {
    const { ctx, p } = await demoCtx({ width: 1280, height: 800 }, 1.5)
    await shot(p, '/', 'd-home.png', { wait: 2600 })
    await shot(p, '/all-time', 'd-alltime.png', { wait: 2400 })
    await shot(p, '/players/p4', 'd-player.png', { wait: 2600 })
    await shot(p, '/fixtures', 'd-fixtures.png', { wait: 2200 })
    await ctx.close()
  })())

  // ------------------------------------------------------------------ 2. share cards, as the site draws them
  jobs.push((async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
    const p = await ctx.newPage()
    await p.goto(SITE + '/'); await p.evaluate(() => localStorage.clear()); await p.reload(); await settle(p, 600)
    const card = async (query, name, format) => {
      await p.goto(`${SITE}/share?${query}`); await settle(p, 1800)
      if (format) { await p.click(`button:text-is("${format}")`); await settle(p, 900) }
      const data = await p.evaluate(() => document.querySelector('canvas').toDataURL('image/png'))
      fs.writeFileSync(path.join(RAW, name), Buffer.from(data.split(',')[1], 'base64'))
    }
    await card('card=result', 'c-result.png', 'Story')
    await card('card=table', 'c-table.png', 'Story')
    await card('card=pcard&player=p4', 'c-pcard.png', 'Story')
    await card('card=profile&player=p4', 'c-profile.png', 'Story')
    await card('card=digest&slot=2', 'c-digest.png', 'Story')
    await card('card=rules&rule=league', 'c-rules-league.png')
    await card('card=rules&rule=scores', 'c-rules-scores.png')
    await card('card=rules&rule=cards', 'c-rules-cards.png')
    await card('card=rules&rule=elo', 'c-rules-elo.png')
    await card('card=rules&rule=awards', 'c-rules-awards.png')
    await ctx.close()
  })())
  await Promise.all(jobs)

  // ------------------------------------------------------------------ 3. layouts in the site's look
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 600 }, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  const make = async (name, w, h, body, { scale = 1 } = {}) => {
    await page.setViewportSize({ width: w, height: h })
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body style="width:${w}px;height:${h}px">${body}</body></html>`)
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(300)
    await page.screenshot({ path: path.join(OUT, name) })
  }

  const phone = (file, w, label, sub = '') => `<div style="width:${w}px"><div class="phone"><img src="${img(file)}"></div>${label ? `<div class="cap"><span class="l">${label}</span>${sub ? `<small>${sub}</small>` : ''}</div>` : ''}</div>`
  const phones = (items, w, gap = 34) => `<div style="display:flex;justify-content:center;gap:${gap}px;align-items:flex-start">${items.map(([f, l, s]) => phone(f, w, l, s)).join('')}</div>`

  // Banner
  await make('banner.png', 1280, 460, `
    <div class="stage" style="width:1280px;height:460px">
      <div style="position:absolute;left:64px;top:62px;display:flex;align-items:center;gap:36px">
        <img src="${logo}" style="width:150px;height:150px;border-radius:34px;box-shadow:0 20px 50px -20px rgba(42,95,240,.8)">
        <div class="d" style="line-height:.86;font-size:122px">Overnight<br><span style="color:var(--lime)">League</span></div>
      </div>
      <div style="position:absolute;left:64px;top:322px;width:560px;height:6px;border-radius:3px;background:var(--brand)"></div>
      <div style="position:absolute;left:64px;top:344px;width:600px;color:var(--muted);font-size:21px;line-height:30px">The 8-player FIFA league in Lagos. Table, awards, predictions, power ranking and a recap after every slot.</div>
      <div class="phone" style="position:absolute;left:822px;top:56px;width:196px;transform:rotate(-5deg)"><img src="${img('p-home.png')}"></div>
      <div class="phone" style="position:absolute;left:1042px;top:88px;width:196px;transform:rotate(4deg)"><img src="${img('p-player.png')}"></div>
    </div>`)

  // Section headers: the site's blue card header with a lime tick.
  const headers = {
    'h-screens': ['The site', 'Screens'],
    'h-quickstart': ['Try it in 2 minutes', 'Demo'],
    'h-setup': ['Set up the real thing', 'Supabase'],
    'h-deploy': ['Deploy', 'Vercel'],
    'h-league': ['How the league runs', 'Rules'],
    'h-cards': ['Ratings and player cards', 'Elo'],
    'h-admin': ['Admin tools', 'PIN only'],
    'h-share': ['Share cards', 'PNG'],
    'h-recaps': ['Recaps, voice and sound', 'Stories'],
    'h-social': ['Cup, rivals and banter', 'Social'],
    'h-notify': ['Notifications', 'Push'],
    'h-forecast': ['Forecasts, records and stories', 'Numbers'],
    'h-more': ['More features', 'Tour'],
    'h-dev': ['Commands and settings', 'Dev'],
    'h-inside': ['Under the hood', 'Tech'],
    'h-db': ['Updating a database', 'SQL'],
  }
  for (const [file, [title, tag]] of Object.entries(headers)) {
    await make(`${file}.png`, 1280, 68, `
      <div style="width:1280px;height:68px;background:var(--brand);display:flex;align-items:center;justify-content:space-between;padding:0 30px;position:relative">
        <span class="d" style="font-size:34px;letter-spacing:.09em">${title}</span>
        <span class="d" style="font-size:19px;letter-spacing:.16em;color:var(--ink);opacity:.8">${tag}</span>
        <i style="position:absolute;left:0;bottom:0;width:150px;height:5px;background:var(--lime)"></i>
      </div>`)
  }

  // Phone gallery
  await make('screens-phone.png', 1280, 650, `
    <div class="stage" style="width:1280px;height:650px;padding-top:46px">
      ${phones([['p-home.png', 'Matchday', 'Latest result, next slot, countdown'], ['p-table.png', 'Table', 'Live standings and form'], ['p-fixtures.png', 'Fixtures', 'Odds, deadlines, slot recaps'], ['p-player.png', 'Player page', 'Card, form, career'], ['p-predict.png', 'Predict', 'Picks stay hidden until kick-off']], 218, 26)}
    </div>`)
  await make('screens-phone2.png', 1280, 650, `
    <div class="stage" style="width:1280px;height:650px;padding-top:46px">
      ${phones([['p-alltime.png', 'Power ranking', 'All-time Elo, every season'], ['p-awards.png', 'Awards', 'Player of the Round, Boot, Glove and more'], ['p-submit.png', 'Submit score', 'PIN, screenshot optional'], ['p-recap-por.png', 'Slot recap', 'A story after every slot'], ['p-recap-table.png', 'The table', 'Shareable as a Story']], 218, 26)}
    </div>`)

  // Desktop pair
  await make('screens-desktop.png', 1280, 600, `
    <div class="stage" style="width:1280px;height:600px;padding:44px 54px 0">
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:34px">
        <div class="win" style="transform:translateY(0)"><div class="bar"><i></i><i></i><i></i><b>overnight-league.vercel.app</b></div><img src="${img('d-home.png')}"></div>
        <div class="win" style="transform:translateY(34px)"><div class="bar"><i></i><i></i><i></i><b>overnight-league.vercel.app/all-time</b></div><img src="${img('d-alltime.png')}"></div>
      </div>
    </div>`)

  // Player card + power ranking
  await make('cards-feature.png', 1280, 640, `
    <div class="stage" style="width:1280px;height:640px">
      <div style="position:absolute;left:64px;top:96px;width:340px">
        <span class="l" style="font-size:26px">Gold, silver or bronze</span>
        <div style="margin-top:14px;color:var(--muted);font-size:19px;line-height:28px">An overall rating from the all-time Elo, plus six ratings that compare every player with the rest of the league.</div>
        <div class="d" style="margin-top:26px;font-size:30px;letter-spacing:.12em;line-height:40px">ATT · DEF<br>WIN · FRM<br>CS · EXP</div>
        <div style="margin-top:14px;color:var(--muted);font-size:15px">Always live: they update after every result.</div>
      </div>
      <div style="position:absolute;left:452px;top:48px;width:240px"><div class="phone"><img src="${img('p-player.png')}"></div></div>
      <div style="position:absolute;left:728px;top:64px;width:270px" class="card"><img src="${img('c-pcard.png')}"></div>
      <div style="position:absolute;left:1034px;top:48px;width:200px"><div class="phone"><img src="${img('p-alltime.png')}"></div></div>
    </div>`)

  // Admin row
  await make('screens-admin.png', 1280, 830, `
    <div class="stage" style="width:1280px;height:830px;padding-top:46px">
      ${phones([['p-admin-auto.png', 'Auto mode', 'Scores count the moment they are sent'], ['p-admin-slots.png', 'Deadlines', 'A countdown on Home and Fixtures'], ['p-admin-reminders.png', 'Reminders', 'Ready for the WhatsApp group']], 300, 44)}
    </div>`)


  await make('screens-social.png', 1280, 760, `
    <div class="stage" style="width:1280px;height:760px;padding-top:46px">
      ${phones([['p-events.png', 'Cup', 'Knockout or groups, set by the admin'], ['p-challenges.png', 'Challenges', 'Dare one player, or the whole league'], ['p-banter.png', 'Banter', 'Comments on every match, PIN to post'], ['p-charts.png', 'Progress', 'Rating and position over time']], 250, 36)}
    </div>`)
  await make('screens-notify.png', 1280, 790, `
    <div class="stage" style="width:1280px;height:790px;padding-top:46px">
      ${phones([['p-notify.png', 'Turn it on', 'Once per phone, with your PIN'], ['p-admin-cup.png', 'Cup setup', 'Admin picks the format'], ['p-admin-awards.png', 'Awards night', 'A season-end ceremony, no spoilers'], ['p-admin-export.png', 'Export', 'Results and tables as a spreadsheet']], 250, 36)}
    </div>`)

  await make('screens-forecast.png', 1280, 760, `
    <div class="stage" style="width:1280px;height:760px;padding-top:46px">
      ${phones([['p-odds.png', 'Title odds', 'The rest of the season, played 10,000 times'], ['p-favoured.png', 'Who is favoured', 'Chances and a likely score for any two'], ['p-records.png', 'All-time records', 'Streaks and big games, on Hall of fame'], ['p-story.png', 'Your year', 'Your own year in review, tap through']], 250, 36)}
    </div>`)
  await make('screens-more.png', 1280, 760, `
    <div class="stage" style="width:1280px;height:760px;padding-top:46px">
      ${phones([['p-light.png', 'Light theme', 'One tap in the header, remembered'], ['p-poster.png', 'Season poster', 'One page, print or save as PDF']], 250, 90)}
    </div>`)

  // Share card gallery
  const cards = (items, w) => `<div style="display:flex;justify-content:center;gap:28px;align-items:flex-start">${items.map(([f, l]) => `<div style="width:${w}px"><div class="card"><img src="${img(f)}"></div><div class="cap"><span class="l" style="font-size:18px">${l}</span></div></div>`).join('')}</div>`
  await make('share-cards.png', 1280, 560, `
    <div class="stage" style="width:1280px;height:560px;padding-top:44px">
      ${cards([['c-result.png', 'Match result'], ['c-table.png', 'League table'], ['c-pcard.png', 'Player card'], ['c-digest.png', 'Slot digest'], ['c-rules-league.png', 'How it works']], 222)}
    </div>`)
  await make('share-rules.png', 1280, 560, `
    <div class="stage" style="width:1280px;height:560px;padding-top:44px">
      ${cards([['c-rules-league.png', 'The league'], ['c-rules-scores.png', 'Scores'], ['c-rules-awards.png', 'Awards'], ['c-rules-cards.png', 'Player cards'], ['c-rules-elo.png', 'Power ranking']], 222)}
    </div>`)

  await browser.close()
  console.log('Pictures written to', OUT)
}

main().catch((e) => { console.error(e); process.exit(1) })
