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

const DRAWERS = { result: drawResult, table: drawTable, preview: drawPreview, award: drawAward, slide: drawSlide, profile: drawProfile, titlerace: drawTitleRace, slotresults: drawSlotResults, champion: drawChampion, titlepick: drawTitlePick }

/** Draw a card onto `canvas`. kind: result | table | preview | award | slide. */
export function renderCard(canvas, kind, data, format = 'square') {
  const { w, h } = FORMATS[format]
  canvas.width = w; canvas.height = h
  DRAWERS[kind](canvas.getContext('2d'), w, h, data)
}
