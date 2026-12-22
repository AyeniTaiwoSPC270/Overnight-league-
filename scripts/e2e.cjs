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
const hiddenNow = (p) => p.evaluate(() => {
  const vh = innerHeight
  return [...document.querySelectorAll('main .mo-card')].filter((e) => { const r = e.getBoundingClientRect(); return r.top < vh - 40 && r.bottom > 0 && getComputedStyle(e).opacity === '0' }).length
})
// Cards in view that are still invisible once the page's code has arrived. A card is briefly at 0 as it fades in, so only
// one that stays there counts.
const hiddenCards = async (p) => {
  await p.locator('main [aria-label="Loading"]').waitFor({ state: 'detached' })
  await p.waitForFunction(() => document.querySelector('main')?.innerText.trim())
  let n = await hiddenNow(p)
  for (let i = 0; n && i < 10; i++) { await p.waitForTimeout(150); n = await hiddenNow(p) }
  return n
}
const unlock = async (p) => {
  await p.goto(SITE + '/admin'); await p.waitForSelector('input[type=password]')
  await p.fill('input[type=password]', '1234'); await p.keyboard.press('Enter'); await p.waitForSelector('button:has-text("Approvals")')
}
// Admin tools sit in sections: open the section, then the tool.
const tool = async (p, section, name) => {
  await p.locator('[aria-label="Admin sections"]').getByRole('button', { name: section, exact: true }).click()
  await p.locator(`[aria-label="${section} tools"]`).getByRole('button', { name, exact: true }).click(); await p.waitForTimeout(400)
}
const signIn = async (p, id, pin = '1111') => { await p.locator('main').getByLabel('I am').selectOption(id); await p.locator('main').getByLabel('PIN', { exact: true }).fill(pin) }
// Moves between pages by clicking a link, so what is kept in memory (the PIN) stays.
const goTo = async (p, to) => { await p.evaluate((t) => [...document.querySelectorAll(`a[href="${t}"]`)][0].click(), to); await p.waitForTimeout(900) }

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
  await signIn(p, 'p2', '9999'); await p.waitForTimeout(300)
  const match = p.locator('main').getByLabel('Your match')
  const games = await match.locator('option').allInnerTexts()
  assert.ok(games.length > 1 && games.every((t) => /Player 2\b/.test(t)), 'only the player\'s own games are offered')
  const picked = await match.locator('option:checked').innerText()
  assert.match(picked, /Slot 7/, 'their next game is already picked')
  await p.fill('[aria-label="Home goals"]', '3'); await p.fill('[aria-label="Away goals"]', '1')
  await p.click('main button:has-text("Send for approval")'); await p.waitForTimeout(400)
  assert.match(await p.locator('main').innerText(), /pin|wrong|incorrect/i, 'a wrong PIN must show an error')
  assert.equal(await p.inputValue('[aria-label="Home goals"]'), '3', 'the typed score survives a wrong PIN')
  await p.locator('main').getByLabel('PIN', { exact: true }).fill('1111')
  await p.click('main button:has-text("Send for approval")'); await p.waitForTimeout(700)
  assert.match(await p.locator('main').innerText(), /shows as PENDING/i)
  assert.notEqual(await match.locator('option:checked').innerText(), picked, 'moves on to the next game')
  assert.equal(await p.inputValue('[aria-label="Home goals"]'), '')
  await unlock(p)
  await p.click('button:has-text("Approve")'); await p.waitForTimeout(600)
  await p.goto(SITE + '/table'); await p.waitForTimeout(700)
  assert.match(await p.locator('main').innerText(), /3-1|3 - 1|\b1\b/, 'table shows the played match')
  await ctx.close()
})

flow('admin: forfeit gives a 3-0 result and undo clears it', async (b) => {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage()
  await unlock(p)
  await tool(p, 'Matchday', 'Results')
  const sel = p.locator('main select').first()
  await sel.selectOption('m30') // not played yet
  await p.locator('button:has-text("didn\'t show")').first().click(); await p.waitForTimeout(300)
  assert.equal(await p.locator('button:has-text("Undo result")').count(), 0, 'nothing happens before the admin confirms')
  await p.click('button:has-text("Yes, forfeit")'); await p.waitForTimeout(600)
  assert.equal(await p.locator('button:has-text("Undo result")').count(), 1, 'a forfeit is a finished result')
  await p.click('button:has-text("Undo result")'); await p.waitForTimeout(300)
  await p.click('button:has-text("Cancel")'); await p.waitForTimeout(300)
  assert.match(await sel.locator('option:checked').innerText(), /\((3-0|0-3)\)/, 'cancel keeps the result')
  await p.click('button:has-text("Undo result")'); await p.click('button:has-text("Yes, undo it")'); await p.waitForTimeout(500)
  assert.ok(!/\(/.test(await sel.locator('option:checked').innerText()), 'the match is unplayed again')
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
  await tool(p, 'Extras', 'Export')
  const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('button:has-text("Download CSV")').first().click()])
  assert.match(dl.suggestedFilename(), /^overnight-results-.*\.csv$/)
  await tool(p, 'Extras', 'Awards night')
  assert.match(await p.locator('main').innerText(), /awards night/i)
  await tool(p, 'Extras', 'Log')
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
  await signIn(p, 'p1')
  await p.locator('main form select').first().selectOption('p2')
  await p.fill('input[maxlength="140"]', 'Loser buys the data.'); await p.click('button:has-text("Send challenge")'); await p.waitForTimeout(500)
  assert.match(await p.locator('main').innerText(), /waiting for/i)
  await p.click('button:has-text("Switch player")'); await signIn(p, 'p2'); await p.waitForTimeout(300)
  await p.click('button:has-text("Accept")'); await p.waitForTimeout(500)
  // Typed key by key, like a person: the box must keep the cursor for a two-digit score.
  await p.click('input[aria-label="Your goals"]'); await p.keyboard.type('12', { delay: 60 })
  assert.equal(await p.inputValue('input[aria-label="Your goals"]'), '12')
  await p.click('input[aria-label="Their goals"]'); await p.keyboard.type('10', { delay: 60 })
  await p.click('button:has-text("Log result")'); await p.waitForTimeout(600)
  await p.goto(SITE + '/friendlies'); await p.waitForTimeout(900)
  assert.match(await p.locator('main').innerText(), /12\s*[–-]\s*10/)
  await ctx.close()
})

flow('events page: admin sets up a cup and it appears', async (b) => {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage()
  await unlock(p)
  await tool(p, 'Season', 'Cup')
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

flow('live draw: a cycle reveal reaches phones, including ones already open', async (b) => {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const a = await ctx.newPage()
  a.on('pageerror', (e) => { throw e })
  await unlock(a)
  const early = await ctx.newPage(); await early.goto(SITE + '/'); await early.waitForTimeout(1500) // open before the draw starts
  await a.bringToFront()
  await tool(a, 'Season', 'Draw')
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
  // A phone that was already on the page gets the banner too, and follows the next draw without reloading.
  await early.bringToFront(); await early.waitForTimeout(4500)
  await early.click('button:has-text("Tap to watch")'); await early.waitForTimeout(500)
  assert.match(await early.locator('body').innerText(), /1 of \d+ drawn/)
  await a.bringToFront(); await drawNext(); await early.bringToFront(); await early.waitForTimeout(4500)
  assert.match(await early.locator('body').innerText(), /2 of \d+ drawn/)
  await early.close(); await a.bringToFront()
  await a.click('button[aria-label="Close the draw"]'); await a.waitForTimeout(500)
  await ctx.close()
})

flow('season draw: redone, then confirmed', async (b) => {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const a = await ctx.newPage()
  a.on('pageerror', (e) => { throw e })
  await unlock(a); await tool(a, 'Season', 'Draw')
  const dlg = a.locator('[role=dialog]')
  const drawNext = async () => { await dlg.locator('button:has-text("Start the draw"), button:has-text("Draw next")').click(); await a.waitForTimeout(1900) }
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
  await tool(p, 'Extras', 'Year in review')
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
  await tool(p, 'Season', 'Cup')
  await p.click('button:has-text("Knockout")'); await p.click('button:has-text("Start cup")'); await p.waitForTimeout(700)
  await p.click('button:has-text("Change players or seeding")'); await p.waitForTimeout(300)
  const first = p.locator('select').filter({ hasText: 'Player 1' }).first()
  const opts = await first.locator('option').evaluateAll((os) => os.map((o) => o.value)); await first.selectOption(opts[3])
  await p.click('button:has-text("Save changes")'); await p.waitForTimeout(700)
  assert.ok(!(await p.locator('button:has-text("Save changes")').count()), 'the editor closed after saving')
  await ctx.close()
})

flow('one sign-in: a PIN entered on Predictions holds on Submit, Bets and Challenges until the player is switched', async (b) => {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage()
  p.on('pageerror', (e) => { throw e })
  const main = p.locator('main')
  await p.goto(SITE + '/predictions'); await p.waitForTimeout(800)
  await signIn(p, 'p3', '9999'); await p.click('button:has-text("Unlock")'); await p.waitForTimeout(400)
  assert.match(await main.innerText(), /wrong pin/i)
  await main.getByLabel('PIN', { exact: true }).fill('1111'); await p.click('button:has-text("Unlock")'); await p.waitForTimeout(600)
  // Save one slot's predictions, and the title pick without typing the PIN again.
  const boxes = p.locator('main .mo-card', { hasText: /^Slot 7/i }).locator('input')
  await boxes.nth(0).fill('2'); await boxes.nth(1).fill('0'); await boxes.nth(2).fill('1'); await boxes.nth(3).fill('1')
  await p.click('button:has-text("Save slot 7")'); await p.waitForTimeout(500)
  assert.match(await main.innerText(), /Slot 7: 2 predictions saved/)
  await main.getByLabel('Champion').selectOption('p4'); await p.click('button:has-text("Save pick")'); await p.waitForTimeout(400)
  assert.match(await main.innerText(), /You back Player 4/)
  for (const to of ['/bets', '/challenges', '/submit']) {
    await goTo(p, to)
    assert.match(await main.innerText(), /You are Player 3/, `still signed in on ${to}`)
    assert.equal(await p.locator('main input[type=password]').count(), 0)
  }
  await goTo(p, '/predictions')
  assert.equal(await boxes.nth(0).inputValue(), '2', 'saved picks come back')
  await p.click('button:has-text("Switch player")'); await p.waitForTimeout(300)
  assert.equal(await p.locator('main input[type=password]').inputValue(), '', 'the PIN does not carry over to the next player')
  assert.equal(await boxes.count(), 0, 'hidden picks are gone from the screen')
  assert.ok(!(await p.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).includes('1111'), 'the PIN is never stored')
  await ctx.close()
})

flow('bets: when one single is refused, the ones already placed leave the slip', async (b) => {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage()
  p.on('pageerror', (e) => { throw e })
  await p.goto(SITE + '/bets'); await p.waitForTimeout(800)
  // Publish odds, and make the second bet fail the way a slot starting mid-way would.
  await p.evaluate(async () => {
    const { store } = await import('/src/lib/data.js')
    const real = store.placeBet; let n = 0
    store.placeBet = async (a) => { if (++n === 2) throw new Error('Betting is closed for slot 7.'); return real(a) }
    const o = { home: 2, draw: 3, away: 2, line: 2.5, over: 1.9, under: 1.9 }
    await store.publishOdds('demo', ['m25', 'm26', 'm27'].map((match) => ({ match, ...o })), '1234')
  })
  await p.waitForTimeout(700)
  await signIn(p, 'p1'); await p.click('button:has-text("Start betting")'); await p.waitForTimeout(500)
  for (let i = 0; i < 3; i++) await p.locator('main button:has-text("Draw")').nth(i).click()
  await p.click('button:has-text("Singles")'); await p.click('button:has-text("Place bet")'); await p.waitForTimeout(700)
  const main = p.locator('main')
  assert.match(await main.innerText(), /1 bet placed\. The rest stay on the slip: Betting is closed/)
  assert.equal(await p.locator('button[aria-label="Remove pick"]').count(), 2)
  await p.click('button:has-text("Place bet")'); await p.waitForTimeout(700)
  assert.equal(await p.locator('button[aria-label="Remove pick"]').count(), 0)
  assert.equal(await p.evaluate(async () => (await (await import('/src/lib/data.js')).store.load()).slips.length), 3, 'three picks, three bets')
  await ctx.close()
})

flow('fixtures open on the current slot, with finished slots folded away', async (b) => {
  const p = await b.newPage({ viewport: { width: 390, height: 844 } })
  await p.goto(SITE + '/fixtures'); await p.waitForTimeout(900)
  const titles = () => p.locator('main h2').allInnerTexts()
  assert.match((await titles())[0], /^Slot 7$/i)
  await p.click('button:has-text("Show 6 finished slots")'); await p.waitForTimeout(600)
  assert.match((await titles())[0], /^Slot 6$/i, 'the newest results come first')
  assert.equal((await titles()).length, 14)
  await p.close()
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
