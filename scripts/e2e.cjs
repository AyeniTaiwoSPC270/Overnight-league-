// Click-through tests of the real flows, in demo mode (no database needed).
//   npm run e2e            starts the site itself, runs every flow, exits non-zero on the first failure
//   SITE=http://... npm run e2e   test an already-running site instead
// These click between pages like a person does (client-side navigation), because loading each page fresh
// hid a bug where cards stayed invisible after clicking a link.
const { chromium } = require('playwright')
const { spawn } = require('node:child_process')
const assert = require('node:assert/strict')

const PORT = process.env.E2E_PORT || '5198'
const SITE = process.env.SITE || `http://localhost:${PORT}`
let server

async function waitUp() {
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(SITE)).ok) return } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error('site did not start')
}

const flows = []
const flow = (name, fn) => flows.push([name, fn])
const hiddenCards = (p) => p.evaluate(() => {
  const vh = innerHeight
  return [...document.querySelectorAll('main .mo-card')].filter((e) => { const r = e.getBoundingClientRect(); return r.top < vh - 40 && r.bottom > 0 && getComputedStyle(e).opacity === '0' }).length
})
const unlock = async (p) => {
  await p.goto(SITE + '/admin'); await p.waitForSelector('input[type=password]')
  await p.fill('input[type=password]', '1234'); await p.keyboard.press('Enter'); await p.waitForSelector('button:has-text("Approvals")')
}

flow('every page loads without errors, on phone and desktop', async (b) => {
  const routes = ['/', '/table', '/fixtures', '/submit', '/players', '/h2h', '/stats', '/friendlies', '/awards', '/predictions', '/bets', '/title-race', '/seasons', '/all-time', '/hall-of-fame', '/share', '/events', '/rivalries', '/challenges', '/admin']
  for (const width of [390, 1280]) {
    const p = await b.newPage({ viewport: { width, height: 800 } }); const errs = []
    p.on('pageerror', (e) => errs.push(e.message))
    for (const r of routes) {
      await p.goto(SITE + r); await p.waitForTimeout(500)
      assert.equal(await hiddenCards(p), 0, `${r} at ${width}px: visible cards stuck at opacity 0`)
    }
    assert.deepEqual(errs, [])
    await p.close()
  }
})

flow('list to profile: clicking a player shows every section', async (b) => {
  const p = await b.newPage({ viewport: { width: 1362, height: 640 } })
  await p.goto(SITE + '/players'); await p.waitForTimeout(500)
  await p.click('a[href^="/players/"]'); await p.waitForTimeout(1200)
  assert.equal(await hiddenCards(p), 0, 'profile cards in view must be revealed after a client-side click')
  await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await p.waitForTimeout(900)
  const hidden = await p.evaluate(() => [...document.querySelectorAll('main .mo-card')].filter((e) => getComputedStyle(e).opacity === '0').length)
  assert.equal(hidden, 0, 'after scrolling, nothing may stay hidden')
  await p.close()
})

flow('navigating through the tabs never leaves a page blank', async (b) => {
  const p = await b.newPage({ viewport: { width: 1280, height: 700 } })
  await p.goto(SITE + '/')
  for (const to of ['/table', '/fixtures', '/players', '/stats', '/awards', '/']) {
    await p.evaluate((t) => { const a = [...document.querySelectorAll(`a[href="${t}"]`)].find((x) => x.offsetParent); a?.click() }, to)
    await p.waitForTimeout(700)
    assert.equal(await hiddenCards(p), 0, `after clicking to ${to}`)
  }
  await p.close()
})

flow('score: wrong PIN refused, right PIN sends it, admin approves, table updates', async (b) => {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage()
  await p.goto(SITE + '/submit'); await p.waitForTimeout(800)
  const sel = p.locator('main select')
  const opts = await sel.nth(0).locator('option').evaluateAll((os) => os.map((o) => o.value).filter(Boolean))
  await sel.nth(0).selectOption(opts[0])
  const inputs = p.locator('main input[inputmode="numeric"]')
  await inputs.nth(0).fill('3'); await inputs.nth(1).fill('1')
  const who = await sel.nth(3).locator('option').evaluateAll((os) => os.map((o) => o.value).filter(Boolean))
  await sel.nth(3).selectOption(who[0])
  await p.locator('main input[type="password"]').fill('9999')
  await p.click('main button:has-text("Send for approval")'); await p.waitForTimeout(400)
  assert.match(await p.locator('main').innerText(), /pin|wrong|incorrect/i, 'a wrong PIN must show an error')
  await p.locator('main input[type="password"]').fill('1111')
  await p.click('main button:has-text("Send for approval")'); await p.waitForTimeout(700)
  await unlock(p)
  await p.click('button:has-text("Approve")'); await p.waitForTimeout(600)
  await p.goto(SITE + '/table'); await p.waitForTimeout(700)
  assert.match(await p.locator('main').innerText(), /3-1|3 - 1|\b1\b/, 'table shows the played match')
  await ctx.close()
})

flow('admin: forfeit gives a 3-0 result and undo clears it', async (b) => {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage()
  await unlock(p)
  await p.click('button:has-text("Results")'); await p.waitForTimeout(300)
  const sel = p.locator('main select').first()
  const first = await sel.locator('option').evaluateAll((os) => os.map((o) => o.value).filter(Boolean)[0])
  await sel.selectOption(first)
  await p.click('button:has-text("didn\'t show")'); await p.waitForTimeout(600)
  assert.equal(await p.locator('button:has-text("Undo result")').count(), 1, 'a forfeit is a finished result')
  await p.click('button:has-text("Undo result")'); await p.waitForTimeout(500)
  assert.equal(await p.locator('button:has-text("Undo result")').count(), 0)
  await ctx.close()
})

flow('accessibility basics: page titles, skip link, labelled navigation, profile charts', async (b) => {
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } })
  await p.goto(SITE + '/table'); await p.waitForTimeout(400)
  assert.equal(await p.title(), 'Table · Overnight League')
  await p.keyboard.press('Tab')
  assert.equal(await p.evaluate(() => document.activeElement?.textContent), 'Skip to content', 'first Tab stop is the skip link')
  assert.ok(await p.locator('nav[aria-label="Pages"]').count(), 'desktop nav is labelled')
  await p.goto(SITE + '/players/p4'); await p.waitForTimeout(800)
  assert.ok(await p.locator('svg[role="img"]').count() >= 2, 'rating and position charts are drawn, with a text label')
  await p.close()
})

flow('admin: export downloads a spreadsheet and the log tab opens', async (b) => {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true }); const p = await ctx.newPage()
  await unlock(p)
  await p.click('button:has-text("Export")'); await p.waitForTimeout(600)
  const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('button:has-text("Download CSV")').first().click()])
  assert.match(dl.suggestedFilename(), /^overnight-results-.*\.csv$/)
  await p.click('button:has-text("Awards night")'); await p.waitForTimeout(500)
  assert.match(await p.locator('main').innerText(), /awards night/i)
  await p.click('button:has-text("Log")'); await p.waitForTimeout(500)
  assert.match(await p.locator('main').innerText(), /activity log/i)
  await ctx.close()
})

flow('banter: a player posts on a match with their PIN, wrong PIN refused, own comment deleted', async (b) => {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage()
  await p.goto(SITE + '/match/m3'); await p.waitForTimeout(800)
  await p.fill('textarea', 'Easy win, zero chance.')
  const sel = p.locator('main select').last(); await sel.selectOption({ index: 1 })
  await p.fill('input[type=password]', '9999'); await p.click('button:has-text("Post")'); await p.waitForTimeout(400)
  assert.match(await p.locator('main').innerText(), /wrong pin/i)
  await p.fill('input[type=password]', '1111'); await p.click('button:has-text("Post")'); await p.waitForTimeout(500)
  assert.match(await p.locator('main').innerText(), /Easy win, zero chance\./)
  await p.click('button:has-text("Delete")'); await p.waitForTimeout(500)
  assert.ok(!/Easy win, zero chance\./.test(await p.locator('main').innerText()), 'own comment deleted')
  await ctx.close()
})

flow('challenges: dare, accept, play and it lands in friendlies', async (b) => {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage()
  p.on('pageerror', (e) => { throw e })
  await p.goto(SITE + '/challenges'); await p.waitForTimeout(800)
  const who = p.locator('main select').first(), opts = await who.locator('option').evaluateAll((os) => os.map((o) => o.value).filter(Boolean))
  await who.selectOption(opts[0]); await p.fill('input[type=password]', '1111')
  await p.locator('main select').nth(1).selectOption(opts[1])
  await p.fill('input[maxlength="140"]', 'Loser buys the data.'); await p.click('button:has-text("Send challenge")'); await p.waitForTimeout(500)
  assert.match(await p.locator('main').innerText(), /waiting for/i)
  await who.selectOption(opts[1]); await p.waitForTimeout(300)
  await p.click('button:has-text("Accept")'); await p.waitForTimeout(500)
  await p.locator('input[aria-label="Your goals"]').fill('3'); await p.locator('input[aria-label="Their goals"]').fill('1')
  await p.click('button:has-text("Log result")'); await p.waitForTimeout(600)
  await p.goto(SITE + '/friendlies'); await p.waitForTimeout(900)
  assert.match(await p.locator('main').innerText(), /3\s*[–-]\s*1/)
  await ctx.close()
})

flow('events page: admin sets up a cup and it appears', async (b) => {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage()
  await unlock(p)
  await p.click('button:has-text("Cup")'); await p.waitForTimeout(300)
  await p.click('button:has-text("Knockout")'); await p.click('button:has-text("Start cup")'); await p.waitForTimeout(700)
  await p.goto(SITE + '/events'); await p.waitForTimeout(800)
  assert.match(await p.locator('main').innerText(), /Quarter/i)
  await ctx.close()
})

flow('notifications: page loads, the options show and the button waits for a name and PIN', async (b) => {
  const ctx = await b.newContext({ viewport: { width: 390, height: 800 } }); const p = await ctx.newPage()
  await p.goto(SITE + '/notifications'); await p.waitForTimeout(900)
  const t = await p.locator('main').innerText()
  assert.match(t, /Deadline reminders/); assert.match(t, /Challenges/)
  assert.equal(await p.locator('button:has-text("Turn on notifications")').isDisabled(), true)
  await ctx.close()
})

flow('forecasts: title odds, all-time records and a matchup prediction show up', async (b) => {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage()
  p.on('pageerror', (e) => { throw e })
  await p.goto(SITE + '/title-race'); await p.waitForTimeout(2200)
  assert.match(await p.locator('main').innerText(), /title odds/i); assert.match(await p.locator('main').innerText(), /\d+%/)
  await p.goto(SITE + '/hall-of-fame'); await p.waitForTimeout(2200)
  assert.match(await p.locator('main').innerText(), /all-time records/i); assert.match(await p.locator('main').innerText(), /Biggest win/i)
  await p.goto(SITE + '/h2h?a=p4&b=p6'); await p.waitForTimeout(2200)
  assert.match(await p.locator('main').innerText(), /who is favoured/i)
  await ctx.close()
})

flow('live draw: cycle reveal on phones, season draw redone then confirmed', async (b) => {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const a = await ctx.newPage()
  a.on('pageerror', (e) => { throw e })
  await unlock(a)
  await a.click('button:has-text("Draw")'); await a.waitForTimeout(500)
  const dlg = a.locator('[role=dialog]')
  const drawNext = async () => { await dlg.locator('button:has-text("Start the draw"), button:has-text("Draw next")').click(); await a.waitForTimeout(1900) }
  // Cycle reveal, shown on phones: a second page must see the banner and only what has been revealed.
  await a.locator('main').getByRole('button', { name: "Show on everyone's phones" }).last().click()
  await a.locator('button:has-text("Start the reveal")').click(); await a.waitForTimeout(600)
  await drawNext()
  const v = await ctx.newPage(); await v.goto(SITE + '/'); await v.waitForTimeout(5500)
  assert.match(await v.locator('body').innerText(), /LIVE DRAW/i)
  await v.click('button:has-text("Tap to watch")'); await v.waitForTimeout(600)
  assert.match(await v.locator('body').innerText(), /1 of \d+ drawn/)
  assert.ok(!/Slot 2\b/i.test(await v.locator('body').innerText()), 'later slots not revealed yet')
  await v.close()
  await a.click('button[aria-label="Close the draw"]'); await a.waitForTimeout(500)
  // Season draw: draw all 8, draw again, then confirm.
  await a.locator('main button:has-text("Start the draw")').first().click(); await a.waitForTimeout(500)
  for (let i = 0; i < 8; i++) await drawNext()
  assert.match(await a.locator('body').innerText(), /8 of 8 drawn/)
  await dlg.locator('button:has-text("Draw again")').click(); await a.waitForTimeout(500)
  assert.match(await a.locator('body').innerText(), /0 of 8 drawn/)
  for (let i = 0; i < 8; i++) await drawNext()
  await dlg.locator('button:has-text("with this order")').click(); await a.waitForTimeout(1200)
  assert.match(await a.locator('main').innerText(), /started with the drawn order/i)
  await ctx.close()
})

flow('year in review: the admin plays it, releases it, and a player then plays their own year', async (b) => {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage()
  p.on('pageerror', (e) => { throw e })
  await p.goto(SITE + '/players/p4'); await p.waitForTimeout(1800)
  assert.ok(!/Play .*'s 20\d\d/.test(await p.locator('main').innerText()), 'no button before release')
  await unlock(p)
  await p.click('button:has-text("Year in review")'); await p.waitForTimeout(800)
  assert.match(await p.locator('main').innerText(), /not released/i)
  await p.click('button:has-text("Start the")'); await p.waitForTimeout(1500)
  assert.match(await p.locator('body').innerText(), /in review/i)
  await p.mouse.click(900, 450); await p.waitForTimeout(1500)
  assert.match(await p.locator('body').innerText(), /game/i)
  await p.keyboard.press('Escape'); await p.waitForTimeout(500)
  await p.click('button:has-text("Release 20")'); await p.waitForTimeout(800)
  assert.match(await p.locator('main').innerText(), /is released/i)
  await p.goto(SITE + '/players/p4'); await p.waitForTimeout(2000)
  await p.click("button:has-text(\"'s 20\")"); await p.waitForTimeout(1500)
  assert.match(await p.locator('body').innerText(), /Your year, in a minute/i)
  await p.mouse.click(900, 450); await p.waitForTimeout(2200)
  assert.match(await p.locator('body').innerText(), /Your record/i)
  await p.keyboard.press('Escape'); await p.waitForTimeout(500)
  assert.ok(!/Your record/i.test(await p.locator('body').innerText()), 'closed')
  await ctx.close()
})

flow('small things: light theme sticks, poster loads, a running cup can be re-seeded', async (b) => {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage()
  p.on('pageerror', (e) => { throw e })
  await p.goto(SITE + '/'); await p.waitForTimeout(800)
  await p.click('button[aria-label="Switch to the light theme"]'); await p.waitForTimeout(300)
  assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'light')
  await p.reload(); await p.waitForTimeout(800)
  assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'light', 'remembered after a reload')
  await p.click('button[aria-label="Switch to the dark theme"]'); await p.waitForTimeout(300)
  assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), undefined)
  await p.goto(SITE + '/poster'); await p.waitForTimeout(1800)
  assert.match(await p.locator('main').innerText(), /print or save as pdf/i); assert.match(await p.locator('article').innerText(), /Overnight League/i)
  await unlock(p)
  await p.click('button:has-text("Cup")'); await p.waitForTimeout(300)
  await p.click('button:has-text("Knockout")'); await p.click('button:has-text("Start cup")'); await p.waitForTimeout(700)
  await p.click('button:has-text("Change players or seeding")'); await p.waitForTimeout(300)
  const first = p.locator('select').filter({ hasText: 'Player 1' }).first()
  const opts = await first.locator('option').evaluateAll((os) => os.map((o) => o.value)); await first.selectOption(opts[3])
  await p.click('button:has-text("Save changes")'); await p.waitForTimeout(700)
  assert.ok(!(await p.locator('button:has-text("Save changes")').count()), 'the editor closed after saving')
  await ctx.close()
})

;(async () => {
  if (!process.env.SITE) {
    server = spawn('npx', ['vite', '--port', PORT, '--strictPort'], { stdio: 'ignore', detached: true }) // its own process group, so stopping it also stops vite
    server.on('error', (e) => { console.error(e); process.exit(1) })
  }
  let failed = 0
  try {
    await waitUp()
    const b = await chromium.launch()
    for (const [name, fn] of flows) {
      try { await fn(b); console.log('  ok  ', name) } catch (e) { failed++; console.log('  FAIL', name, '\n      ', String(e.message).split('\n').join('\n       ')) }
    }
    await b.close()
  } finally { if (server) try { process.kill(-server.pid) } catch { /* already gone */ } }
  console.log(failed ? `${failed} flow(s) failed` : 'all flows passed')
  process.exit(failed ? 1 : 0)
})()
