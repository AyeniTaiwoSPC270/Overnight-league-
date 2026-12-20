// Share cards, drawn on a <canvas> in the browser (no server). Same look as the site:
// dark ground, broadcast-blue band, lime only for the numbers that matter.
// Everything here is drawing; the data is prepared by the Share page.

export const SITE = 'overnight-league.vercel.app'
export const FORMATS = {
  square: { w: 1080, h: 1080, label: 'Square 1080×1080' },
  story: { w: 1080, h: 1920, label: 'Story 1080×1920' },
}
const C = { bg: '#0A0D13', surface: '#121822', raised: '#1B2330', line: '#2A3445', ink: '#F3F6FA', muted: '#95A1B4', brand: '#2A5FF0', brightBlue: '#6B95FF', lime: '#B8F33A', live: '#FF4053', draw: '#C3CBD6', black: '#000000' }
const DISPLAY = '"Barlow Condensed", system-ui, sans-serif'
const BODY = 'Inter, system-ui, sans-serif'

/** Wait for the web fonts, otherwise the canvas silently draws in a fallback font. */
export async function loadFonts() {
  if (typeof document === 'undefined' || !document.fonts) return
  await Promise.all(['800 48px "Barlow Condensed"', '700 48px "Barlow Condensed"', '600 48px "Barlow Condensed"', '500 24px Inter', '600 24px Inter']
    .map((f) => document.fonts.load(f).catch(() => null)))
}

/** Row height for a list: fill the space but never stretch absurdly on the tall format. */
export function rowHeight(available, count, max) {
  return Math.min(max, Math.floor(available / Math.max(1, count)))
}

function text(ctx, str, x, y, { font, color, align = 'left', baseline = 'alphabetic', spacing = 0 }) {
  ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = baseline
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`
  ctx.fillText(str, x, y)
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'
}
// Largest font size (down from `size`) at which the text fits in maxW.
function fit(ctx, str, fontAt, size, maxW, min = 22) {
  let s = size
  ctx.font = fontAt(s)
  while (s > min && ctx.measureText(str).width > maxW) { s -= 2; ctx.font = fontAt(s) }
  return s
}
const disp = (w) => (s) => `${w} ${s}px ${DISPLAY}`
const body = (w) => (s) => `${w} ${s}px ${BODY}`

// Blue band on top, hairline + wordmark + link at the bottom. Returns the free area between them.
function frame(ctx, W, H, season) {
  const tall = H > W
  const band = tall ? 190 : 150
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = C.brand; ctx.fillRect(0, 0, W, band)
  text(ctx, 'OVERNIGHT LEAGUE', 60, band / 2, { font: disp(800)(tall ? 80 : 68), color: C.ink, baseline: 'middle', spacing: 3 })
  if (season) text(ctx, season.toUpperCase(), W - 60, band / 2, { font: disp(700)(tall ? 46 : 40), color: C.ink, align: 'right', baseline: 'middle', spacing: 3 })
  const fy = H - 120
  ctx.fillStyle = C.line; ctx.fillRect(60, fy, W - 120, 2)
  text(ctx, 'OVERNIGHT LEAGUE', 60, fy + 62, { font: disp(700)(34), color: C.muted, baseline: 'middle', spacing: 3 })
  text(ctx, SITE, W - 60, fy + 62, { font: body(600)(30), color: C.brightBlue, align: 'right', baseline: 'middle' })
  return { top: band, bottom: fy, tall }
}

function label(ctx, str, x, y, align = 'left', size = 34) {
  text(ctx, str.toUpperCase(), x, y, { font: disp(700)(size), color: C.muted, align, baseline: 'middle', spacing: 4 })
}

// ---------------------------------------------------------------- result
// d: { season, label, home, away, hg, ag, homeClub, awayClub }
function drawResult(ctx, W, H, d) {
  const { top, bottom, tall } = frame(ctx, W, H, d.season)
  const cx = W / 2
  const nameSize = tall ? 130 : 108
  const boxH = tall ? 340 : 270, boxW = tall ? 780 : 660
  const clubH = (d.homeClub || d.awayClub) ? 52 : 0
  const gap = tall ? 80 : 34
  const total = nameSize + clubH + gap + boxH + gap + nameSize + clubH
  let y = (top + bottom) / 2 - total / 2 + 30
  label(ctx, d.label, cx, y - (tall ? 70 : 52), 'center', tall ? 38 : 34)

  const drawName = (name, club) => {
    const s = fit(ctx, name.toUpperCase(), disp(800), nameSize, W - 140)
    text(ctx, name.toUpperCase(), cx, y + nameSize / 2, { font: disp(800)(s), color: C.ink, align: 'center', baseline: 'middle', spacing: 1 })
    y += nameSize
    if (clubH) { text(ctx, club || '', cx, y + clubH / 2, { font: disp(600)(40), color: C.muted, align: 'center', baseline: 'middle', spacing: 2 }); y += clubH }
  }
  drawName(d.home, d.homeClub)
  y += gap
  ctx.fillStyle = C.black; ctx.fillRect(cx - boxW / 2, y, boxW, boxH)
  const score = `${d.hg} – ${d.ag}`
  const ss = fit(ctx, score, disp(800), boxH * 0.86, boxW - 60)
  text(ctx, score, cx, y + boxH / 2 + 6, { font: disp(800)(ss), color: C.lime, align: 'center', baseline: 'middle' })
  y += boxH + gap
  drawName(d.away, d.awayClub)
}

// ---------------------------------------------------------------- table
// d: { season, title, sub, rows: [{pos, name, mp, gd, pts, form: ['W','D','L']}] }
const PILL = { W: [C.lime, C.bg], D: [C.draw, C.bg], L: [C.live, C.bg] }
function drawTable(ctx, W, H, d) {
  const { top, bottom, tall } = frame(ctx, W, H, d.season)
  text(ctx, d.title.toUpperCase(), 60, top + (tall ? 95 : 70), { font: disp(800)(tall ? 84 : 66), color: C.ink, baseline: 'middle', spacing: 2 })
  label(ctx, d.sub, 60, top + (tall ? 165 : 128), 'left', tall ? 32 : 28)
  const headY = top + (tall ? 225 : 180)
  const cols = { p: 800, gd: 915, pts: 1020 }
  for (const [k, t] of [['p', 'P'], ['gd', 'GD'], ['pts', 'PTS']]) label(ctx, t, cols[k], headY, 'right', 28)
  label(ctx, 'FORM', 480, headY, 'left', 28)
  const listTop = headY + 28
  const rh = rowHeight(bottom - 30 - listTop, d.rows.length, tall ? 156 : 96)
  const start = listTop
  d.rows.forEach((r, i) => {
    const y = start + i * rh, cy = y + rh / 2
    ctx.fillStyle = C.line; ctx.fillRect(60, y, W - 120, 2)
    const chip = Math.min(56, rh - 20)
    ctx.fillStyle = r.pos === 1 && r.mp > 0 ? C.lime : C.raised; ctx.fillRect(60, cy - chip / 2, chip, chip)
    text(ctx, String(r.pos), 60 + chip / 2, cy + 2, { font: disp(800)(Math.round(chip * 0.72)), color: r.pos === 1 && r.mp > 0 ? C.bg : C.muted, align: 'center', baseline: 'middle' })
    const ns = fit(ctx, r.name.toUpperCase(), disp(700), 46, 300)
    text(ctx, r.name.toUpperCase(), 140, cy + 2, { font: disp(700)(ns), color: C.ink, baseline: 'middle', spacing: 1 })
    const pill = Math.min(44, rh - 26)
    r.form.slice(-5).forEach((res, k) => {
      const px = 480 + k * (pill + 8)
      ctx.fillStyle = PILL[res][0]; ctx.fillRect(px, cy - pill / 2, pill, pill)
      text(ctx, res, px + pill / 2, cy + 2, { font: disp(800)(Math.round(pill * 0.62)), color: PILL[res][1], align: 'center', baseline: 'middle' })
    })
    text(ctx, String(r.mp), cols.p, cy + 2, { font: body(600)(34), color: C.ink, align: 'right', baseline: 'middle' })
    text(ctx, r.gd > 0 ? `+${r.gd}` : String(r.gd), cols.gd, cy + 2, { font: body(600)(34), color: C.ink, align: 'right', baseline: 'middle' })
    text(ctx, String(r.pts), cols.pts, cy + 2, { font: disp(800)(50), color: C.ink, align: 'right', baseline: 'middle' })
  })
  const endY = start + rh * d.rows.length
  ctx.fillStyle = C.line; ctx.fillRect(60, endY, W - 120, 2)
}

// ---------------------------------------------------------------- preview
// d: { season, title, sub, matches: [{no, home, away}] }
function drawPreview(ctx, W, H, d) {
  const { top, bottom, tall } = frame(ctx, W, H, d.season)
  text(ctx, d.title.toUpperCase(), 60, top + (tall ? 95 : 70), { font: disp(800)(tall ? 90 : 70), color: C.ink, baseline: 'middle', spacing: 2 })
  label(ctx, d.sub, 60, top + (tall ? 170 : 130), 'left', tall ? 34 : 30)
  const listTop = top + (tall ? 230 : 180)
  const gap = 18
  const rh = rowHeight(bottom - 30 - listTop + gap, d.matches.length, tall ? 290 : 170) 
  const start = listTop
  d.matches.forEach((m, i) => {
    const y = start + i * rh, h = rh - gap, cy = y + h / 2
    ctx.fillStyle = C.surface; ctx.fillRect(60, y, W - 120, h)
    ctx.strokeStyle = C.line; ctx.lineWidth = 2; ctx.strokeRect(61, y + 1, W - 122, h - 2)
    label(ctx, `#${m.no}`, 90, cy, 'left', 28)
    const maxName = 330
    const a = fit(ctx, m.home.toUpperCase(), disp(800), tall ? 72 : 54, maxName), b = fit(ctx, m.away.toUpperCase(), disp(800), tall ? 72 : 54, maxName)
    text(ctx, m.home.toUpperCase(), W / 2 - 52, cy + 2, { font: disp(800)(a), color: C.ink, align: 'right', baseline: 'middle', spacing: 1 })
    text(ctx, 'V', W / 2 + 4, cy + 2, { font: disp(700)(40), color: C.muted, align: 'center', baseline: 'middle' })
    text(ctx, m.away.toUpperCase(), W / 2 + 60, cy + 2, { font: disp(800)(b), color: C.ink, align: 'left', baseline: 'middle', spacing: 1 })
  })
}

// ---------------------------------------------------------------- award
// d: { season, kicker, title, name, detail, what }
function drawAward(ctx, W, H, d) {
  const { top, bottom, tall } = frame(ctx, W, H, d.season)
  const cx = W / 2
  const cy = (top + bottom) / 2
  label(ctx, d.kicker, cx, cy - (tall ? 345 : 250), 'center', tall ? 40 : 34)
  const ts = fit(ctx, d.title.toUpperCase(), disp(800), tall ? 130 : 112, W - 140)
  text(ctx, d.title.toUpperCase(), cx, cy - (tall ? 230 : 170), { font: disp(800)(ts), color: C.ink, align: 'center', baseline: 'middle', spacing: 2 })
  ctx.fillStyle = C.line; ctx.fillRect(cx - 120, cy - (tall ? 140 : 100), 240, 4)
  const ns = fit(ctx, d.name.toUpperCase(), disp(800), tall ? 220 : 190, W - 120)
  text(ctx, d.name.toUpperCase(), cx, cy + (tall ? 20 : 20), { font: disp(800)(ns), color: C.lime, align: 'center', baseline: 'middle', spacing: 2 })
  const ds = fit(ctx, d.detail, body(600), tall ? 58 : 50, W - 140)
  text(ctx, d.detail, cx, cy + (tall ? 190 : 150), { font: body(600)(ds), color: C.ink, align: 'center', baseline: 'middle' })
  const ws = fit(ctx, d.what, body(500), 34, W - 160)
  text(ctx, d.what, cx, cy + (tall ? 260 : 215), { font: body(500)(ws), color: C.muted, align: 'center', baseline: 'middle' })
}

// ---------------------------------------------------------------- recap slide
// d: { season, tone: blue|lime|dark|red, kicker, big, sub }
// Spotify-style: one flat colour, one huge word. Lime and red are the loud ones, so text flips to dark on lime.
const TONES = { blue: [C.brand, C.ink, '#C9D8FF'], lime: [C.lime, C.bg, '#2B3A08'], dark: [C.raised, C.ink, C.muted], red: [C.live, C.ink, '#FFD0D5'] }
function drawSlide(ctx, W, H, d) {
  const tall = H > W
  const [bg, fg, soft] = TONES[d.tone] || TONES.blue
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H)
  text(ctx, 'OVERNIGHT LEAGUE', 60, tall ? 110 : 80, { font: disp(800)(tall ? 64 : 50), color: fg, baseline: 'middle', spacing: 3 })
  text(ctx, d.kicker.toUpperCase(), W / 2, H / 2 - (tall ? 250 : 190), { font: disp(700)(tall ? 52 : 44), color: soft, align: 'center', baseline: 'middle', spacing: 6 })
  const bs = fit(ctx, d.big.toUpperCase(), disp(800), tall ? 300 : 240, W - 120, 60)
  text(ctx, d.big.toUpperCase(), W / 2, H / 2, { font: disp(800)(bs), color: fg, align: 'center', baseline: 'middle', spacing: 2 })
  const ss = fit(ctx, d.sub, body(600), tall ? 50 : 42, W - 140)
  text(ctx, d.sub, W / 2, H / 2 + (tall ? 230 : 180), { font: body(600)(ss), color: soft, align: 'center', baseline: 'middle' })
  text(ctx, SITE, W / 2, H - (tall ? 90 : 60), { font: body(600)(30), color: soft, align: 'center', baseline: 'middle' })
}

// ---------------------------------------------------------------- profile
// d: { season, name, clubs, pos, played, stats: [{label, value}], form: ['W'..], badges: [str], quip }
function drawProfile(ctx, W, H, d) {
  const { top, bottom, tall } = frame(ctx, W, H, d.season)
  let y = top + (tall ? 70 : 40)
  const chip = tall ? 130 : 100
  ctx.fillStyle = d.pos === 1 && d.played ? C.lime : C.raised; ctx.fillRect(60, y, chip, chip)
  text(ctx, d.played ? String(d.pos) : '-', 60 + chip / 2, y + chip / 2 + 4, { font: disp(800)(Math.round(chip * 0.7)), color: d.pos === 1 && d.played ? C.bg : C.muted, align: 'center', baseline: 'middle' })
  const ns = fit(ctx, d.name.toUpperCase(), disp(800), tall ? 120 : 96, W - 120 - chip - 30)
  text(ctx, d.name.toUpperCase(), 60 + chip + 30, y + chip / 2 - (d.clubs ? 12 : 0), { font: disp(800)(ns), color: C.ink, baseline: 'middle', spacing: 1 })
  if (d.clubs) text(ctx, d.clubs.toUpperCase(), 60 + chip + 30, y + chip - 8, { font: disp(600)(tall ? 40 : 32), color: C.muted, baseline: 'middle', spacing: 2 })
  y += chip + (tall ? 50 : 30)
  // 2x2 tiles of numbers
  const gap = 20, tw = (W - 120 - gap) / 2, th = tall ? 200 : 150
  d.stats.slice(0, 4).forEach((st, i) => {
    const x = 60 + (i % 2) * (tw + gap), ty = y + Math.floor(i / 2) * (th + gap)
    ctx.fillStyle = C.surface; ctx.fillRect(x, ty, tw, th)
    ctx.strokeStyle = C.line; ctx.lineWidth = 2; ctx.strokeRect(x + 1, ty + 1, tw - 2, th - 2)
    label(ctx, st.label, x + 28, ty + (tall ? 48 : 36), 'left', tall ? 30 : 26)
    text(ctx, st.value, x + 28, ty + th - (tall ? 62 : 44), { font: disp(800)(tall ? 112 : 84), color: C.ink, baseline: 'middle' })
  })
  y += 2 * th + gap + (tall ? 50 : 34)
  label(ctx, 'FORM', 60, y, 'left', tall ? 30 : 26)
  const pill = tall ? 64 : 52
  d.form.forEach((res, k) => {
    const px = 190 + k * (pill + 10)
    ctx.fillStyle = PILL[res][0]; ctx.fillRect(px, y - pill / 2, pill, pill)
    text(ctx, res, px + pill / 2, y + 2, { font: disp(800)(Math.round(pill * 0.62)), color: PILL[res][1], align: 'center', baseline: 'middle' })
  })
  y += pill / 2 + (tall ? 50 : 36)
  d.badges.slice(0, tall ? 5 : 3).forEach((b, i) => {
    text(ctx, b.toUpperCase(), 60, y + i * (tall ? 54 : 42), { font: disp(700)(tall ? 40 : 32), color: C.lime, baseline: 'middle', spacing: 2 })
  })
  const qs = fit(ctx, `“${d.quip}”`, body(500), tall ? 38 : 30, W - 120, 20)
  text(ctx, `“${d.quip}”`, W / 2, bottom - (tall ? 50 : 32), { font: body(500)(qs), color: C.muted, align: 'center', baseline: 'middle' })
}

// ---------------------------------------------------------------- title race
// d: { season, title, sub, rows: [{name, pts, max, status, alive}] }
function drawTitleRace(ctx, W, H, d) {
  const { top, bottom, tall } = frame(ctx, W, H, d.season)
  text(ctx, d.title.toUpperCase(), 60, top + (tall ? 95 : 70), { font: disp(800)(tall ? 84 : 66), color: C.ink, baseline: 'middle', spacing: 2 })
  label(ctx, d.sub, 60, top + (tall ? 165 : 128), 'left', tall ? 32 : 28)
  const headY = top + (tall ? 225 : 180)
  label(ctx, 'PTS', 700, headY, 'right', 28); label(ctx, 'MAX', 830, headY, 'right', 28); label(ctx, 'STATUS', 870, headY, 'left', 28)
  const listTop = headY + 28
  const rh = rowHeight(bottom - 30 - listTop, d.rows.length, tall ? 156 : 96)
  d.rows.forEach((r, i) => {
    const y = listTop + i * rh, cy = y + rh / 2
    ctx.fillStyle = C.line; ctx.fillRect(60, y, W - 120, 2)
    const ns = fit(ctx, r.name.toUpperCase(), disp(700), 46, 420)
    text(ctx, r.name.toUpperCase(), 60, cy + 2, { font: disp(700)(ns), color: r.alive ? C.ink : C.muted, baseline: 'middle', spacing: 1 })
    text(ctx, String(r.pts), 700, cy + 2, { font: disp(800)(50), color: r.alive ? C.ink : C.muted, align: 'right', baseline: 'middle' })
    text(ctx, String(r.max), 830, cy + 2, { font: body(600)(34), color: C.muted, align: 'right', baseline: 'middle' })
    const tag = r.status.startsWith('Champion') ? 'CHAMP' : r.alive ? 'IN' : 'OUT'
    ctx.fillStyle = tag === 'OUT' ? C.live : tag === 'IN' ? C.raised : C.lime
    const bw = 110, bh = Math.min(48, rh - 24)
    ctx.fillRect(870, cy - bh / 2, bw, bh)
    text(ctx, tag, 870 + bw / 2, cy + 2, { font: disp(800)(30), color: tag === 'IN' ? C.ink : tag === 'OUT' ? C.ink : C.bg, align: 'center', baseline: 'middle', spacing: 2 })
  })
  ctx.fillStyle = C.line; ctx.fillRect(60, listTop + rh * d.rows.length, W - 120, 2)
}

// ---------------------------------------------------------------- title odds
// d: { season, title, sub, rows: [{ name, pct (0-1) }] } best first
function drawOdds(ctx, W, H, d) {
  const { top, bottom, tall } = frame(ctx, W, H, d.season)
  text(ctx, d.title.toUpperCase(), 60, top + (tall ? 95 : 70), { font: disp(800)(tall ? 90 : 70), color: C.ink, baseline: 'middle', spacing: 2 })
  label(ctx, d.sub, 60, top + (tall ? 170 : 130), 'left', tall ? 32 : 26)
  const listTop = top + (tall ? 230 : 180), rh = rowHeight(bottom - 70 - listTop, d.rows.length, tall ? 150 : 92)
  const barX = 330, barW = W - barX - 230, max = Math.max(0.01, d.rows[0]?.pct || 0.01)
  d.rows.forEach((r, i) => {
    const y = listTop + i * rh, cy = y + rh / 2
    ctx.fillStyle = C.line; ctx.fillRect(60, y, W - 120, 2)
    const ns = fit(ctx, r.name.toUpperCase(), disp(700), 46, 250)
    text(ctx, r.name.toUpperCase(), 60, cy + 2, { font: disp(700)(ns), color: C.ink, baseline: 'middle', spacing: 1 })
    const bh = Math.min(36, rh - 30)
    ctx.fillStyle = C.raised; ctx.fillRect(barX, cy - bh / 2, barW, bh)
    ctx.fillStyle = i === 0 ? C.lime : C.brand; ctx.fillRect(barX, cy - bh / 2, Math.max(r.pct > 0 ? 6 : 0, (r.pct / max) * barW), bh)
    const pctText = r.pct >= 0.995 ? '100%' : r.pct > 0 && r.pct < 0.005 ? '<1%' : `${Math.round(r.pct * 100)}%`
    text(ctx, pctText, W - 60, cy + 2, { font: disp(800)(52), color: i === 0 ? C.lime : C.ink, align: 'right', baseline: 'middle' })
  })
  ctx.fillStyle = C.line; ctx.fillRect(60, listTop + rh * d.rows.length, W - 120, 2)
  label(ctx, 'An estimate, not a promise', W / 2, bottom - 20, 'center', tall ? 28 : 24)
}

// ---------------------------------------------------------------- matchup
// d: { season, a, b, pa, pd, pb, eloA, eloB, score, meet }
function drawMatchup(ctx, W, H, d) {
  const { top, bottom, tall } = frame(ctx, W, H, d.season)
  const ah = bottom - top, at = (f) => top + ah * f
  label(ctx, 'Who is favoured?', W / 2, at(0.05), 'center', tall ? 38 : 32)
  const half = (W - 160) / 2 - 30
  for (const [name, x, align] of [[d.a, 60, 'left'], [d.b, W - 60, 'right']]) {
    const s = fit(ctx, name.toUpperCase(), disp(800), tall ? 100 : 84, half)
    text(ctx, name.toUpperCase(), x, at(0.13), { font: disp(800)(s), color: C.ink, align, baseline: 'middle', spacing: 1 })
  }
  text(ctx, 'V', W / 2, at(0.13), { font: disp(800)(tall ? 80 : 64), color: C.muted, align: 'center', baseline: 'middle' })
  const big = tall ? 140 : 104
  for (const [x, v, color, cap] of [[W * 0.2, d.pa, C.lime, `${d.a} win`], [W * 0.5, d.pd, C.ink, 'Draw'], [W * 0.8, d.pb, C.lime, `${d.b} win`]]) {
    text(ctx, `${Math.round(v * 100)}%`, x, at(0.28), { font: disp(800)(big), color, align: 'center', baseline: 'middle' })
    const cs = fit(ctx, cap.toUpperCase(), disp(700), tall ? 38 : 30, W * 0.28, 18)
    text(ctx, cap.toUpperCase(), x, at(0.28) + big * 0.62, { font: disp(700)(cs), color: C.muted, align: 'center', baseline: 'middle', spacing: 3 })
  }
  const bx = 60, bw = W - 120, by = at(0.44), bh = tall ? 26 : 20
  let x = bx
  for (const [v, color] of [[d.pa, C.lime], [d.pd, C.draw], [d.pb, C.brightBlue]]) { const w = v * bw; ctx.fillStyle = color; ctx.fillRect(x, by, w, bh); x += w }
  label(ctx, 'Likely score', W / 2, at(0.55), 'center', tall ? 34 : 28)
  text(ctx, d.score || 'NO GUESS YET', W / 2, at(0.64), { font: disp(800)(tall ? 190 : 130), color: C.ink, align: 'center', baseline: 'middle' })
  const line = `Power ratings ${d.eloA} v ${d.eloB}  ·  ${d.meet}`
  const ls = fit(ctx, line, body(600), tall ? 38 : 32, W - 120, 20)
  text(ctx, line, W / 2, at(0.77), { font: body(600)(ls), color: C.muted, align: 'center', baseline: 'middle' })
  label(ctx, 'An estimate, not a promise', W / 2, bottom - 20, 'center', tall ? 28 : 24)
}

// ---------------------------------------------------------------- slot results
// d: { season, title, sub, matches: [{no, home, away, hg, ag}] }  (hg null = not played)
function drawSlotResults(ctx, W, H, d) {
  const { top, bottom, tall } = frame(ctx, W, H, d.season)
  text(ctx, d.title.toUpperCase(), 60, top + (tall ? 95 : 70), { font: disp(800)(tall ? 90 : 70), color: C.ink, baseline: 'middle', spacing: 2 })
  label(ctx, d.sub, 60, top + (tall ? 170 : 130), 'left', tall ? 34 : 30)
  const listTop = top + (tall ? 230 : 180), gap = 18
  const rh = rowHeight(bottom - 30 - listTop + gap, d.matches.length, tall ? 290 : 170)
  d.matches.forEach((m, i) => {
    const y = listTop + i * rh, h = rh - gap, cy = y + h / 2
    ctx.fillStyle = C.surface; ctx.fillRect(60, y, W - 120, h)
    ctx.strokeStyle = C.line; ctx.lineWidth = 2; ctx.strokeRect(61, y + 1, W - 122, h - 2)
    label(ctx, `#${m.no}`, 90, cy, 'left', 26)
    const bw = tall ? 190 : 170, bh = Math.min(h - 30, tall ? 120 : 88), cx = W / 2 + 20
    const a = fit(ctx, m.home.toUpperCase(), disp(800), tall ? 60 : 48, 250), b = fit(ctx, m.away.toUpperCase(), disp(800), tall ? 60 : 48, 250)
    text(ctx, m.home.toUpperCase(), cx - bw / 2 - 22, cy + 2, { font: disp(800)(a), color: C.ink, align: 'right', baseline: 'middle', spacing: 1 })
    text(ctx, m.away.toUpperCase(), cx + bw / 2 + 22, cy + 2, { font: disp(800)(b), color: C.ink, align: 'left', baseline: 'middle', spacing: 1 })
    ctx.fillStyle = C.black; ctx.fillRect(cx - bw / 2, cy - bh / 2, bw, bh)
    text(ctx, m.hg == null ? 'V' : `${m.hg}–${m.ag}`, cx, cy + 4, { font: disp(800)(Math.round(bh * 0.7)), color: m.hg == null ? C.muted : C.lime, align: 'center', baseline: 'middle' })
  })
}

// ---------------------------------------------------------------- slot digest
// d: { season, slot, results: [{home, away, hg, ag, forfeit}], table: [{pos, name, pts, gd, move}], potr: {name, rating}|null, next: {slot, games, deadline}|null }
function drawDigest(ctx, W, H, d) {
  const { top, bottom, tall } = frame(ctx, W, H, d.season)
  text(ctx, `SLOT ${d.slot} DIGEST`, 60, top + (tall ? 95 : 70), { font: disp(800)(tall ? 90 : 70), color: C.ink, baseline: 'middle', spacing: 2 })
  const y0 = top + (tall ? 170 : 130)
  // Square: results and the footer on the left, the table on the right. Story: everything stacked.
  const colW = tall ? W - 120 : (W - 160) / 2
  const lx = 60, rx = tall ? 60 : 60 + colW + 40
  const heading = (str, x, y) => { label(ctx, str, x, y, 'left', 28); ctx.fillStyle = C.line; ctx.fillRect(x, y + 22, colW, 2) }

  const resultsH = tall ? 560 : 0 // 0 = use what is left of the column
  const footH = 150
  const rTop = y0 + 20
  heading('Results', lx, rTop + 10)
  const rAvail = tall ? resultsH - 50 : bottom - 30 - (rTop + 44) - footH
  const rh = rowHeight(rAvail, d.results.length, tall ? 92 : 66)
  d.results.forEach((r, i) => {
    const cy = rTop + 44 + i * rh + rh / 2
    const bw = tall ? 150 : 110, bh = Math.min(rh - 12, tall ? 70 : 50), cx = lx + colW / 2
    const nameMax = colW / 2 - bw / 2 - 16
    const a = fit(ctx, r.home.toUpperCase(), disp(800), tall ? 44 : 34, nameMax, 20), b = fit(ctx, r.away.toUpperCase(), disp(800), tall ? 44 : 34, nameMax, 20)
    text(ctx, r.home.toUpperCase(), cx - bw / 2 - 12, cy + 2, { font: disp(800)(a), color: C.ink, align: 'right', baseline: 'middle', spacing: 1 })
    text(ctx, r.away.toUpperCase(), cx + bw / 2 + 12, cy + 2, { font: disp(800)(b), color: C.ink, align: 'left', baseline: 'middle', spacing: 1 })
    ctx.fillStyle = C.black; ctx.fillRect(cx - bw / 2, cy - bh / 2, bw, bh)
    text(ctx, `${r.hg}–${r.ag}`, cx, cy + 3, { font: disp(800)(Math.round(bh * 0.72)), color: r.forfeit ? C.live : C.lime, align: 'center', baseline: 'middle' })
  })

  // Table, with movement arrows.
  const tTop = tall ? rTop + resultsH + 10 : rTop
  heading('Table', rx, tTop + 10)
  const tAvail = tall ? bottom - 30 - (tTop + 44) - footH - 30 : bottom - 30 - (tTop + 44)
  const th = rowHeight(tAvail, d.table.length, tall ? 100 : 76)
  d.table.forEach((r, i) => {
    const cy = tTop + 44 + i * th + th / 2, chip = Math.min(44, th - 12)
    ctx.fillStyle = r.pos === 1 ? C.lime : C.raised; ctx.fillRect(rx, cy - chip / 2, chip, chip)
    text(ctx, String(r.pos), rx + chip / 2, cy + 2, { font: disp(800)(Math.round(chip * 0.7)), color: r.pos === 1 ? C.bg : C.muted, align: 'center', baseline: 'middle' })
    const ns = fit(ctx, r.name.toUpperCase(), disp(700), tall ? 46 : 36, colW - chip - 200, 20)
    text(ctx, r.name.toUpperCase(), rx + chip + 16, cy + 2, { font: disp(700)(ns), color: C.ink, baseline: 'middle', spacing: 1 })
    if (r.move) text(ctx, `${r.move > 0 ? '▲' : '▼'}${Math.abs(r.move)}`, rx + colW - 110, cy + 2, { font: disp(800)(tall ? 36 : 28), color: r.move > 0 ? C.lime : C.live, align: 'right', baseline: 'middle' })
    text(ctx, String(r.pts), rx + colW, cy + 2, { font: disp(800)(tall ? 52 : 40), color: C.ink, align: 'right', baseline: 'middle' })
  })

  // Footer: Player of the Round and what is next.
  const fy = tall ? bottom - 30 - footH : bottom - 30 - footH + 24
  ctx.fillStyle = C.line; ctx.fillRect(lx, fy, tall ? W - 120 : colW, 2)
  if (d.potr) {
    label(ctx, 'Player of the Round', lx, fy + 34, 'left', 24)
    text(ctx, d.potr.name.toUpperCase(), lx, fy + 80, { font: disp(800)(fit(ctx, d.potr.name.toUpperCase(), disp(800), tall ? 64 : 52, (tall ? W - 360 : colW - 120), 24)), color: C.lime, baseline: 'middle', spacing: 1 })
    text(ctx, d.potr.rating.toFixed(1), lx + (tall ? W - 120 : colW), fy + 70, { font: disp(800)(tall ? 72 : 56), color: C.ink, align: 'right', baseline: 'middle' })
  }
  if (d.next) {
    const when = d.next.deadline ? new Date(d.next.deadline).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lagos' }) : `${d.next.games.length} games`
    text(ctx, `NEXT: SLOT ${d.next.slot} · ${when}`.toUpperCase(), lx, fy + 136, { font: disp(700)(tall ? 34 : 28), color: C.muted, baseline: 'middle', spacing: 2 })
  } else text(ctx, 'THAT WAS THE LAST SLOT OF THE SEASON', lx, fy + 136, { font: disp(700)(tall ? 34 : 28), color: C.muted, baseline: 'middle', spacing: 2 })
}

// ---------------------------------------------------------------- champion
// d: { season, name, line, sub }
function drawChampion(ctx, W, H, d) {
  const tall = H > W
  ctx.fillStyle = C.lime; ctx.fillRect(0, 0, W, H)
  text(ctx, 'OVERNIGHT LEAGUE', 60, tall ? 110 : 80, { font: disp(800)(tall ? 64 : 50), color: C.bg, baseline: 'middle', spacing: 3 })
  text(ctx, d.season.toUpperCase(), W - 60, tall ? 110 : 80, { font: disp(700)(tall ? 44 : 36), color: '#2B3A08', align: 'right', baseline: 'middle', spacing: 3 })
  text(ctx, 'CHAMPION', W / 2, H / 2 - (tall ? 260 : 190), { font: disp(700)(tall ? 70 : 56), color: '#2B3A08', align: 'center', baseline: 'middle', spacing: 14 })
  const ns = fit(ctx, d.name.toUpperCase(), disp(800), tall ? 260 : 210, W - 100, 60)
  text(ctx, d.name.toUpperCase(), W / 2, H / 2 - 10, { font: disp(800)(ns), color: C.bg, align: 'center', baseline: 'middle', spacing: 2 })
  ctx.fillStyle = C.bg; ctx.fillRect(W / 2 - 120, H / 2 + (tall ? 130 : 100), 240, 6)
  const ls = fit(ctx, d.line, disp(700), tall ? 80 : 64, W - 120)
  text(ctx, d.line, W / 2, H / 2 + (tall ? 230 : 180), { font: disp(700)(ls), color: C.bg, align: 'center', baseline: 'middle', spacing: 2 })
  const ss = fit(ctx, d.sub, body(600), tall ? 44 : 36, W - 140)
  text(ctx, d.sub, W / 2, H / 2 + (tall ? 310 : 245), { font: body(600)(ss), color: '#2B3A08', align: 'center', baseline: 'middle' })
  text(ctx, SITE, W / 2, H - (tall ? 90 : 60), { font: body(600)(30), color: '#2B3A08', align: 'center', baseline: 'middle' })
}

// ---------------------------------------------------------------- title pick
// d: { season, title, sub, rows: [{name, n}] }  bars scaled to the most-backed player
function drawTitlePick(ctx, W, H, d) {
  const { top, bottom, tall } = frame(ctx, W, H, d.season)
  text(ctx, d.title.toUpperCase(), 60, top + (tall ? 95 : 70), { font: disp(800)(tall ? 84 : 66), color: C.ink, baseline: 'middle', spacing: 2 })
  label(ctx, d.sub, 60, top + (tall ? 165 : 128), 'left', tall ? 32 : 28)
  const listTop = top + (tall ? 225 : 180)
  const rh = rowHeight(bottom - 30 - listTop, d.rows.length, tall ? 150 : 90)
  const max = Math.max(1, ...d.rows.map((r) => r.n))
  const barX = 360, barW = W - 60 - barX - 90
  d.rows.forEach((r, i) => {
    const cy = listTop + i * rh + rh / 2, bh = Math.min(54, rh - 28)
    const ns = fit(ctx, r.name.toUpperCase(), disp(700), 46, 280)
    text(ctx, r.name.toUpperCase(), 60, cy + 2, { font: disp(700)(ns), color: C.ink, baseline: 'middle', spacing: 1 })
    ctx.fillStyle = C.raised; ctx.fillRect(barX, cy - bh / 2, barW, bh)
    ctx.fillStyle = r.n === max && r.n > 0 ? C.lime : C.brand; ctx.fillRect(barX, cy - bh / 2, Math.round(barW * (r.n / max)), bh)
    text(ctx, String(r.n), W - 60, cy + 2, { font: disp(800)(50), color: C.ink, align: 'right', baseline: 'middle' })
  })
}


// ---------------------------------------------------------------- the whole season on one card
// d (league):  { kind:'league', season, champion:{name,pts,record}, rows:[{pos,name,pts,gd}], stats:[{label,value}], moments:[str], awards:[{title,name}] }
// d (player):  { kind:'player', season, name, pos, champion, pts, played, record, stats, moments, awards:[{title}], persona, path:[pos...], size, form }
// Built by fun.js leagueWrapped / playerWrapped, from the same numbers as the recap slides.
const ordinalOf = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`

function statStrip(ctx, x, y, w, h, stats) {
  const cw = w / stats.length
  stats.forEach((st, i) => {
    ctx.fillStyle = C.raised; ctx.fillRect(x + i * cw + (i ? 6 : 0), y, cw - (i ? 6 : 0) - (i < stats.length - 1 ? 6 : 0), h)
    const cx = x + i * cw + cw / 2
    text(ctx, st.value, cx, y + h * 0.46, { font: disp(800)(Math.round(h * 0.5)), color: C.lime, align: 'center', baseline: 'middle' })
    text(ctx, st.label.toUpperCase(), cx, y + h * 0.84, { font: disp(700)(Math.round(h * 0.2)), color: C.muted, align: 'center', baseline: 'middle', spacing: 3 })
  })
}

function sparkline(ctx, x, y, w, h, path, size) {
  ctx.fillStyle = C.raised; ctx.fillRect(x, y, w, h)
  if (path.length < 2) return
  const px = (i) => x + 30 + (i / (path.length - 1)) * (w - 60)
  const py = (pos) => y + 34 + ((pos - 1) / Math.max(1, size - 1)) * (h - 68)
  ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 2
  for (let k = 1; k <= size; k++) { ctx.beginPath(); ctx.moveTo(x + 30, py(k)); ctx.lineTo(x + w - 30, py(k)); ctx.stroke() }
  ctx.strokeStyle = C.lime; ctx.lineWidth = 8; ctx.lineJoin = 'round'; ctx.lineCap = 'round'
  ctx.beginPath(); path.forEach((p, i) => (i ? ctx.lineTo(px(i), py(p)) : ctx.moveTo(px(i), py(p)))); ctx.stroke()
  const best = Math.min(...path), worst = Math.max(...path)
  for (const [v, t] of [[best, 'PEAK'], [worst, 'LOW']]) {
    const i = path.indexOf(v)
    ctx.fillStyle = C.lime; ctx.beginPath(); ctx.arc(px(i), py(v), 12, 0, Math.PI * 2); ctx.fill()
    const right = px(i) < x + w / 2 // label goes to the side with room, so the two labels never collide
    text(ctx, `${t} ${ordinalOf(v)}`.toUpperCase(), px(i) + (right ? 24 : -24), py(v) + (t === 'PEAK' ? 30 : -30), { font: disp(700)(28), color: C.ink, align: right ? 'left' : 'right', baseline: 'middle', spacing: 2 })
  }
  label(ctx, 'League position, slot by slot', x + 20, y + h - 18, 'left', 24)
}

function drawWrapped(ctx, W, H, d) {
  const { top, bottom, tall } = frame(ctx, W, H, d.season)
  const gap = 26
  let y = top + (tall ? 34 : 24)
  const left = 60, inner = W - 120

  if (d.kind === 'league') {
    const bh = tall ? 250 : 190
    ctx.fillStyle = C.lime; ctx.fillRect(left, y, inner, bh)
    if (d.champion) {
      text(ctx, 'CHAMPIONS', W / 2, y + bh * 0.2, { font: disp(700)(tall ? 40 : 32), color: '#2B3A08', align: 'center', baseline: 'middle', spacing: 10 })
      const ns = fit(ctx, d.champion.name.toUpperCase(), disp(800), tall ? 150 : 110, inner - 60, 50)
      text(ctx, d.champion.name.toUpperCase(), W / 2, y + bh * 0.54, { font: disp(800)(ns), color: C.bg, align: 'center', baseline: 'middle', spacing: 2 })
      text(ctx, `${d.champion.pts} POINTS · ${d.champion.record}`, W / 2, y + bh * 0.86, { font: disp(700)(tall ? 44 : 34), color: C.bg, align: 'center', baseline: 'middle', spacing: 4 })
    }
    y += bh + gap
    const stripH = tall ? 120 : 100
    const awardsRows = d.awards.slice(0, tall ? 6 : 6)
    if (tall) {
      const rh = rowHeight(Math.min(500, bottom - y - stripH - 560), d.rows.length, 58)
      d.rows.forEach((r, i) => {
        const cy = y + i * rh + rh / 2
        if (i % 2 === 0) { ctx.fillStyle = C.surface; ctx.fillRect(left, y + i * rh, inner, rh) }
        text(ctx, String(r.pos), left + 40, cy + 2, { font: disp(800)(38), color: r.pos === 1 ? C.lime : C.muted, align: 'center', baseline: 'middle' })
        text(ctx, r.name.toUpperCase(), left + 100, cy + 2, { font: disp(700)(42), color: C.ink, baseline: 'middle', spacing: 1 })
        text(ctx, `${r.gd > 0 ? '+' : ''}${r.gd}`, left + inner - 170, cy + 2, { font: disp(700)(36), color: C.muted, align: 'right', baseline: 'middle' })
        text(ctx, String(r.pts), left + inner - 30, cy + 2, { font: disp(800)(46), color: C.ink, align: 'right', baseline: 'middle' })
      })
      y += rh * d.rows.length + gap
      statStrip(ctx, left, y, inner, stripH, d.stats); y += stripH + gap
      d.moments.slice(0, 2).forEach((m) => { text(ctx, m, left, y + 20, { font: body(600)(32), color: C.brightBlue, baseline: 'middle' }); y += 52 })
      y += 6
      label(ctx, 'Awards', left, y + 18, 'left', 30); y += 46
      const arh = rowHeight(bottom - 20 - y, awardsRows.length, 56)
      awardsRows.forEach((a, i) => {
        const cy = y + i * arh + arh / 2
        text(ctx, a.title.toUpperCase(), left, cy, { font: disp(700)(32), color: C.muted, baseline: 'middle', spacing: 2 })
        text(ctx, a.name.toUpperCase(), left + inner, cy, { font: disp(800)(38), color: C.ink, align: 'right', baseline: 'middle', spacing: 1 })
      })
    } else {
      const colW = (inner - gap) / 2
      const rh = rowHeight(bottom - y - stripH - gap - 20, d.rows.length, 54)
      d.rows.forEach((r, i) => {
        const cy = y + i * rh + rh / 2
        if (i % 2 === 0) { ctx.fillStyle = C.surface; ctx.fillRect(left, y + i * rh, colW, rh) }
        text(ctx, String(r.pos), left + 28, cy + 2, { font: disp(800)(30), color: r.pos === 1 ? C.lime : C.muted, align: 'center', baseline: 'middle' })
        text(ctx, r.name.toUpperCase(), left + 64, cy + 2, { font: disp(700)(32), color: C.ink, baseline: 'middle', spacing: 1 })
        text(ctx, String(r.pts), left + colW - 16, cy + 2, { font: disp(800)(34), color: C.ink, align: 'right', baseline: 'middle' })
      })
      const ax = left + colW + gap
      const arh = rowHeight(rh * d.rows.length, awardsRows.length, 64)
      awardsRows.forEach((a, i) => {
        const cy = y + i * arh + arh / 2
        text(ctx, a.title.toUpperCase(), ax, cy - 12, { font: disp(700)(22), color: C.muted, baseline: 'middle', spacing: 2 })
        text(ctx, a.name.toUpperCase(), ax, cy + 14, { font: disp(800)(32), color: C.ink, baseline: 'middle', spacing: 1 })
      })
      statStrip(ctx, left, bottom - stripH - 16, inner, stripH, d.stats)
    }
    return
  }

  // player
  const chip = tall ? 150 : 110
  ctx.fillStyle = d.champion ? C.lime : C.raised; ctx.fillRect(left, y, chip, chip)
  text(ctx, d.champion ? '1' : String(d.pos), left + chip / 2, y + chip / 2 + 4, { font: disp(800)(chip * 0.72), color: d.champion ? C.bg : C.ink, align: 'center', baseline: 'middle' })
  const ns = fit(ctx, d.name.toUpperCase(), disp(800), tall ? 96 : 72, inner - chip - 30, 40)
  text(ctx, d.name.toUpperCase(), left + chip + 30, y + chip * 0.34, { font: disp(800)(ns), color: C.ink, baseline: 'middle', spacing: 2 })
  text(ctx, (d.champion ? 'CHAMPION' : `FINISHED ${ordinalOf(d.pos)}`) + ` · ${d.pts} PTS`, left + chip + 30, y + chip * 0.8, { font: disp(700)(tall ? 38 : 30), color: d.champion ? C.lime : C.muted, baseline: 'middle', spacing: 4 })
  y += chip + gap
  text(ctx, d.record, W / 2, y + (tall ? 70 : 50), { font: disp(800)(tall ? 150 : 100), color: C.lime, align: 'center', baseline: 'middle', spacing: 4 })
  label(ctx, `Won-drawn-lost · ${d.played} games`, W / 2, y + (tall ? 160 : 112), 'center', tall ? 30 : 24)
  y += (tall ? 196 : 138)
  const stripH = tall ? 120 : 92
  statStrip(ctx, left, y, inner, stripH, d.stats); y += stripH + gap
  if (tall && d.path.length > 1) { sparkline(ctx, left, y, inner, 300, d.path, d.size); y += 300 + gap }
  d.moments.slice(0, tall ? 4 : 2).forEach((m) => { text(ctx, m, left, y + 20, { font: body(600)(tall ? 32 : 28), color: C.brightBlue, baseline: 'middle' }); y += tall ? 50 : 42 })
  y += 8
  if (d.awards.length) {
    label(ctx, `Trophy cabinet · ${d.awards.length}`, left, y + 16, 'left', tall ? 30 : 24); y += tall ? 44 : 36
    const room = bottom - (tall ? 190 : 100) - y
    const arh = rowHeight(room, Math.min(d.awards.length, tall ? 5 : 3), tall ? 52 : 40)
    d.awards.slice(0, tall ? 5 : 3).forEach((a, i) => text(ctx, a.title.toUpperCase(), left, y + i * arh + arh / 2, { font: disp(700)(tall ? 36 : 28), color: C.ink, baseline: 'middle', spacing: 2 }))
  }
  const ph = tall ? 130 : 84
  ctx.fillStyle = C.brand; ctx.fillRect(left, bottom - ph - 16, inner, ph)
  label(ctx, 'You were', left + 24, bottom - ph - 16 + ph * 0.3, 'left', tall ? 26 : 20)
  const ps = fit(ctx, d.persona.toUpperCase(), disp(800), tall ? 72 : 48, inner - 48, 30)
  text(ctx, d.persona.toUpperCase(), left + 24, bottom - 16 - ph * 0.36, { font: disp(800)(ps), color: C.ink, baseline: 'middle', spacing: 2 })
}


// ---------------------------------------------------------------- head to head
// d: { season, a, b, w, dr, l, gf, ga, mp, avg, last5: [{home, away, hg, ag, res, where}] }  (res is from a's side)
function drawH2H(ctx, W, H, d) {
  const { top, bottom, tall } = frame(ctx, W, H, d.season)
  const ah = bottom - top
  const at = (f) => top + ah * f
  label(ctx, 'Head-to-head', W / 2, at(0.05), 'center', tall ? 38 : 32)
  const half = (W - 160) / 2 - 30
  for (const [name, x, align] of [[d.a, 60, 'left'], [d.b, W - 60, 'right']]) {
    const s = fit(ctx, name.toUpperCase(), disp(800), tall ? 100 : 84, half)
    text(ctx, name.toUpperCase(), x, at(0.13), { font: disp(800)(s), color: C.ink, align, baseline: 'middle', spacing: 1 })
  }
  text(ctx, 'V', W / 2, at(0.13), { font: disp(800)(tall ? 80 : 64), color: C.muted, align: 'center', baseline: 'middle' })
  const big = tall ? 230 : 160
  const cols = [[W * 0.2, d.w, C.lime, `${d.a} wins`], [W * 0.5, d.dr, C.ink, 'Draws'], [W * 0.8, d.l, C.lime, `${d.b} wins`]]
  for (const [x, v, color, cap] of cols) {
    text(ctx, String(v), x, at(0.27), { font: disp(800)(big), color, align: 'center', baseline: 'middle' })
    const cs = fit(ctx, cap.toUpperCase(), disp(700), tall ? 38 : 30, W * 0.28, 18)
    text(ctx, cap.toUpperCase(), x, at(0.27) + big * 0.62, { font: disp(700)(cs), color: C.muted, align: 'center', baseline: 'middle', spacing: 3 })
  }
  // One bar split in three, the same split as the numbers above.
  const bx = 60, bw = W - 120, by = at(0.42), bh = tall ? 26 : 20, tot = Math.max(1, d.mp)
  let x = bx
  for (const [v, color] of [[d.w, C.lime], [d.dr, C.draw], [d.l, C.brightBlue]]) { const w = (v / tot) * bw; ctx.fillStyle = color; ctx.fillRect(x, by, w, bh); x += w }
  const line = `Goals ${d.gf}–${d.ga}  ·  ${d.mp} meeting${d.mp === 1 ? '' : 's'}  ·  ${d.avg} goals a game`
  const ls = fit(ctx, line, body(600), tall ? 38 : 32, W - 120, 20)
  text(ctx, line, W / 2, at(0.47), { font: body(600)(ls), color: C.ink, align: 'center', baseline: 'middle' })
  label(ctx, 'Last meetings', 60, at(0.54), 'left', tall ? 32 : 28)
  const listTop = at(0.57), rows = d.last5.slice(0, 5)
  const rh = rowHeight(bottom - 30 - listTop, 5, tall ? 130 : 78)
  rows.forEach((g, i) => {
    const y = listTop + i * rh, cy = y + rh / 2, pill = Math.min(52, rh - 16)
    ctx.fillStyle = C.line; ctx.fillRect(60, y, W - 120, 2)
    ctx.fillStyle = PILL[g.res][0]; ctx.fillRect(60, cy - pill / 2, pill, pill)
    text(ctx, g.res, 60 + pill / 2, cy + 2, { font: disp(800)(Math.round(pill * 0.62)), color: PILL[g.res][1], align: 'center', baseline: 'middle' })
    const t = `${g.home}  ${g.hg} – ${g.ag}  ${g.away}`
    const ts = fit(ctx, t.toUpperCase(), disp(700), tall ? 54 : 44, W - 120 - pill - 300, 20)
    text(ctx, t.toUpperCase(), 60 + pill + 24, cy + 2, { font: disp(700)(ts), color: C.ink, baseline: 'middle', spacing: 1 })
    text(ctx, g.where.toUpperCase(), W - 60, cy + 2, { font: disp(700)(tall ? 30 : 26), color: C.muted, align: 'right', baseline: 'middle', spacing: 2 })
  })
}

// ---------------------------------------------------------------- highlights: goal timeline and match stats
// d: { season, label, home, away, hg, ag, goals: [{side, minute, player, own, h, a}], statRows: [{label, h, a, suffix}] }
function scoreHeader(ctx, W, top, tall, d) {
  label(ctx, d.label, W / 2, top + (tall ? 70 : 50), 'center', tall ? 36 : 30)
  const half = (W - 120) / 2 - 150, y = top + (tall ? 190 : 140)
  for (const [name, x, align] of [[d.home, 60, 'left'], [d.away, W - 60, 'right']]) {
    const sz = fit(ctx, name.toUpperCase(), disp(800), tall ? 76 : 62, half)
    text(ctx, name.toUpperCase(), x, y, { font: disp(800)(sz), color: C.ink, align, baseline: 'middle', spacing: 1 })
  }
  text(ctx, `${d.hg} – ${d.ag}`, W / 2, y, { font: disp(800)(tall ? 150 : 120), color: C.lime, align: 'center', baseline: 'middle' })
  return y + (tall ? 130 : 100)
}

function drawTimeline(ctx, W, H, d) {
  const { top, bottom, tall } = frame(ctx, W, H, d.season)
  const start = scoreHeader(ctx, W, top, tall, d)
  const rows = d.goals.slice(0, 10)
  const rh = rowHeight(bottom - 30 - start, Math.max(rows.length, 1), tall ? 120 : 72)
  rows.forEach((g, i) => {
    const y = start + i * rh, cy = y + rh / 2
    ctx.fillStyle = C.line; ctx.fillRect(60, y, W - 120, 2)
    text(ctx, `${g.minute}'`, 60, cy, { font: disp(800)(Math.min(60, rh - 14)), color: C.lime, baseline: 'middle' })
    const who = `${g.side === 'home' ? d.home : d.away}${g.player ? ` · ${g.player}` : ''}${g.own ? ' (OG)' : ''}`
    const ws = fit(ctx, who.toUpperCase(), disp(700), Math.min(46, rh - 18), W - 120 - 440, 18)
    text(ctx, who.toUpperCase(), 200, cy, { font: disp(700)(ws), color: C.ink, baseline: 'middle', spacing: 1 })
    text(ctx, `${g.h} – ${g.a}`, W - 60, cy, { font: disp(800)(Math.min(54, rh - 14)), color: C.ink, align: 'right', baseline: 'middle' })
  })
}

function drawMatchStats(ctx, W, H, d) {
  const { top, bottom, tall } = frame(ctx, W, H, d.season)
  const start = scoreHeader(ctx, W, top, tall, d)
  const rows = d.statRows.slice(0, 8)
  const rh = rowHeight(bottom - 30 - start, Math.max(rows.length, 1), tall ? 150 : 96)
  rows.forEach((r, i) => {
    const y = start + i * rh, cy = y + rh * 0.42
    const fmt = (v) => (v == null ? '–' : `${Number.isInteger(v) ? v : v.toFixed(1)}${r.suffix || ''}`)
    text(ctx, fmt(r.h), 60, cy, { font: disp(800)(Math.min(60, rh * 0.55)), color: r.h > r.a ? C.lime : C.ink, baseline: 'middle' })
    text(ctx, fmt(r.a), W - 60, cy, { font: disp(800)(Math.min(60, rh * 0.55)), color: r.a > r.h ? C.lime : C.ink, align: 'right', baseline: 'middle' })
    label(ctx, r.label, W / 2, cy, 'center', tall ? 34 : 28)
    // Two bars share the width in proportion, so the bigger number visibly owns more of the row.
    const bx = 60, bw = W - 120, by = y + rh * 0.78, bh = Math.max(8, Math.round(rh * 0.1)), tot = (r.h || 0) + (r.a || 0) || 1
    ctx.fillStyle = C.raised; ctx.fillRect(bx, by, bw, bh)
    ctx.fillStyle = C.brightBlue; ctx.fillRect(bx, by, bw * ((r.h || 0) / tot), bh)
  })
}

// ---------------------------------------------------------------- did you know
// d: { season, kicker, big, label, text }
function wrapLines(ctx, str, maxW, font, maxLines) {
  ctx.font = font
  const words = str.split(/\s+/), lines = []
  let cur = ''
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w
    if (ctx.measureText(next).width > maxW && cur) { lines.push(cur); cur = w } else cur = next
  }
  if (cur) lines.push(cur)
  return lines.slice(0, maxLines)
}
function drawFact(ctx, W, H, d) {
  const { top, bottom, tall } = frame(ctx, W, H, d.season)
  const ah = bottom - top
  text(ctx, 'DID YOU KNOW?', W / 2, top + ah * 0.12, { font: disp(800)(tall ? 120 : 92), color: C.lime, align: 'center', baseline: 'middle', spacing: 4 })
  label(ctx, d.kicker, W / 2, top + ah * 0.2, 'center', tall ? 36 : 30)
  const bs = fit(ctx, d.big.toUpperCase(), disp(800), tall ? 330 : 250, W - 120, 80)
  text(ctx, d.big.toUpperCase(), W / 2, top + ah * 0.38, { font: disp(800)(bs), color: C.ink, align: 'center', baseline: 'middle', spacing: 2 })
  const ls = fit(ctx, d.label.toUpperCase(), disp(700), tall ? 64 : 50, W - 140, 24)
  const labelY = top + ah * 0.38 + bs * 0.6
  text(ctx, d.label.toUpperCase(), W / 2, labelY, { font: disp(700)(ls), color: C.lime, align: 'center', baseline: 'middle', spacing: 5 })
  const divY = labelY + ls * 0.9 // below the label, whatever size the number ended up
  ctx.fillStyle = C.line; ctx.fillRect(W / 2 - 120, divY, 240, 4)
  // The sentence: wrap at the largest size that fits in at most 6 lines.
  let size = tall ? 62 : 48, lines
  for (; size >= 28; size -= 2) { lines = wrapLines(ctx, d.text, W - 160, body(600)(size), 99); if (lines.length <= 6) break }
  lines = wrapLines(ctx, d.text, W - 160, body(600)(size), 6)
  const lh = size * 1.32, y0 = divY + 36
  lines.forEach((ln, i) => text(ctx, ln, W / 2, y0 + i * lh, { font: body(600)(size), color: C.ink, align: 'center', baseline: 'top' }))
}

// ---------------------------------------------------------------- rules
// d: { season, title, sub, items: [{ head, body }] }  (story size; on a square it simply gets smaller)
function drawRules(ctx, W, H, d) {
  const { top, bottom, tall } = frame(ctx, W, H, d.season)
  text(ctx, d.title.toUpperCase(), 60, top + (tall ? 100 : 72), { font: disp(800)(fit(ctx, d.title.toUpperCase(), disp(800), tall ? 92 : 66, W - 170)), color: C.ink, baseline: 'middle', spacing: 2 })
  label(ctx, d.sub, 60, top + (tall ? 172 : 130), 'left', tall ? 32 : 28)
  const listTop = top + (tall ? 232 : 180), avail = bottom - 60 - listTop
  const textX = 60 + (tall ? 28 : 20), maxW = W - 60 - textX
  // Largest body size at which every item fits in the free height.
  let bs = tall ? 40 : 32, layout
  for (; bs >= 22; bs -= 2) {
    const hs = Math.round(bs * 1.25), lh = bs * 1.36, gap = bs * 1.0
    layout = d.items.map((it) => ({ ...it, lines: wrapLines(ctx, it.body, maxW, body(500)(bs), 9), hs, lh }))
    const total = layout.reduce((t, it) => t + hs * 1.3 + it.lines.length * lh + gap, 0) - gap
    if (total <= avail) break
  }
  const hs = Math.round(bs * 1.25), lh = bs * 1.36, gap = bs * 1.0
  const total = layout.reduce((t, it) => t + hs * 1.3 + it.lines.length * lh + gap, 0) - gap
  let y = listTop + Math.max(0, (avail - total) / 2)
  for (const it of layout) {
    const h = hs * 1.3 + it.lines.length * lh
    ctx.fillStyle = C.lime; ctx.fillRect(60, y + 2, 8, h - 4) // lime rule down the side of each item
    text(ctx, it.head.toUpperCase(), textX + 18, y + hs * 0.65, { font: disp(800)(fit(ctx, it.head.toUpperCase(), disp(800), hs, maxW - 18, 24)), color: C.ink, baseline: 'middle', spacing: 1.5 })
    it.lines.forEach((ln, i) => text(ctx, ln, textX + 18, y + hs * 1.3 + i * lh, { font: body(500)(bs), color: C.muted, baseline: 'top' }))
    y += h + gap
  }
}

// ---------------------------------------------------------------- FIFA-style player card
// d: { season, name, clubs, ovr, tier, attrs: [{key,label,value}], rank, of, elo, peak, games }
const TIERS = { gold: ['#f6e27a', '#d4af37', '#8a6d1a', '#1a1405'], silver: ['#f1f4f8', '#b9c2cf', '#6c7787', '#0a0d13'], bronze: ['#f0b98a', '#c27c46', '#6e3f1c', '#1a0d04'], none: ['#2a3445', '#1b2330', '#121822', '#f3f6fa'] }
function drawPlayerCard(ctx, W, H, d) {
  const { top, bottom, tall } = frame(ctx, W, H, d.season)
  const [c1, c2, c3, ink] = TIERS[d.tier] || TIERS.none
  const ch = (bottom - top) - (tall ? 260 : 80), cw = Math.min(W - 240, ch * 0.7)
  const x = (W - cw) / 2, y = top + (tall ? 90 : 40)
  // Card body: a shield with clipped top corners, a metallic gradient and a thin inner frame.
  const cut = cw * 0.14
  const shape = (ix) => {
    ctx.beginPath()
    ctx.moveTo(x + ix + cut, y + ix); ctx.lineTo(x + cw - ix - cut, y + ix); ctx.lineTo(x + cw - ix, y + ix + cut)
    ctx.lineTo(x + cw - ix, y + ch - ix - cut * 1.4); ctx.quadraticCurveTo(x + cw / 2, y + ch - ix + cut * 0.2, x + ix, y + ch - ix - cut * 1.4)
    ctx.lineTo(x + ix, y + ix + cut); ctx.closePath()
  }
  const g = ctx.createLinearGradient(x, y, x + cw, y + ch); g.addColorStop(0, c1); g.addColorStop(0.5, c2); g.addColorStop(1, c3)
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 60; ctx.shadowOffsetY = 24; shape(0); ctx.fillStyle = g; ctx.fill(); ctx.restore()
  shape(16); ctx.strokeStyle = ink; ctx.globalAlpha = 0.35; ctx.lineWidth = 3; ctx.stroke(); ctx.globalAlpha = 1
  const px = x + cw * 0.12
  text(ctx, d.ovr == null ? '–' : String(d.ovr), px, y + ch * 0.17, { font: disp(800)(Math.round(cw * 0.26)), color: ink, baseline: 'middle' })
  text(ctx, (d.tier === 'none' ? 'UNRATED' : d.tier.toUpperCase()), px + 6, y + ch * 0.29, { font: disp(700)(Math.round(cw * 0.055)), color: ink, baseline: 'middle', spacing: 4 })
  text(ctx, `#${d.rank} OF ${d.of}`, x + cw * 0.88, y + ch * 0.14, { font: disp(800)(Math.round(cw * 0.075)), color: ink, align: 'right', baseline: 'middle', spacing: 2 })
  text(ctx, `ELO ${d.elo}`, x + cw * 0.88, y + ch * 0.22, { font: disp(700)(Math.round(cw * 0.055)), color: ink, align: 'right', baseline: 'middle', spacing: 2 })
  const nm = d.name.toUpperCase()
  text(ctx, nm, x + cw / 2, y + ch * 0.44, { font: disp(800)(fit(ctx, nm, disp(800), Math.round(cw * 0.15), cw * 0.8)), color: ink, align: 'center', baseline: 'middle', spacing: 2 })
  if (d.clubs) text(ctx, d.clubs.toUpperCase(), x + cw / 2, y + ch * 0.52, { font: body(600)(fit(ctx, d.clubs.toUpperCase(), body(600), Math.round(cw * 0.045), cw * 0.76, 16)), color: ink, align: 'center', baseline: 'middle' })
  ctx.fillStyle = ink; ctx.globalAlpha = 0.3; ctx.fillRect(x + cw * 0.12, y + ch * 0.575, cw * 0.76, 3); ctx.globalAlpha = 1
  const rowH = ch * 0.085, colW = cw * 0.38
  d.attrs.forEach((a, i) => {
    const ax = x + cw * 0.12 + (i % 2) * (colW + cw * 0.0), ay = y + ch * 0.64 + Math.floor(i / 2) * rowH
    text(ctx, String(a.value), ax, ay, { font: disp(800)(Math.round(rowH * 0.78)), color: ink, baseline: 'middle' })
    text(ctx, a.key, ax + rowH * 1.15, ay + 2, { font: disp(700)(Math.round(rowH * 0.5)), color: ink, baseline: 'middle', spacing: 3 })
  })
  if (tall) {
    const ly = y + ch + 90
    label(ctx, `Peak ${d.peak} · ${d.games} league games · all seasons`, W / 2, ly, 'center', 32)
  }
}

const DRAWERS = { odds: drawOdds, matchup: drawMatchup, digest: drawDigest, pcard: drawPlayerCard, rules: drawRules, timeline: drawTimeline, matchstats: drawMatchStats, h2h: drawH2H, fact: drawFact, wrapped: drawWrapped, result: drawResult, friendly: drawResult, table: drawTable, preview: drawPreview, award: drawAward, slide: drawSlide, profile: drawProfile, titlerace: drawTitleRace, slotresults: drawSlotResults, champion: drawChampion, titlepick: drawTitlePick }

/** Draw a card onto `canvas`. kind: result | table | preview | award | slide. */
export function renderCard(canvas, kind, data, format = 'square') {
  const { w, h } = FORMATS[format]
  canvas.width = w; canvas.height = h
  DRAWERS[kind](canvas.getContext('2d'), w, h, data)
}
