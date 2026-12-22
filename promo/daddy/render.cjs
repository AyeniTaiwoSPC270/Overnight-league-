// node render.cjs <trailer|hype> stills 1,5,9   -> a few frames as PNG in out/
// node render.cjs <trailer|hype>                -> out/<cut>-silent.mp4, drawn by several browsers side by side
const { chromium } = require('playwright'), fs = require('fs'), http = require('http'), path = require('path'), { spawn, execFileSync } = require('child_process')
const cut = process.argv[2] || 'trailer', FPS = 30, OUT = path.join(__dirname, 'out'), ROOT = path.join(__dirname, '..'), WORKERS = +(process.env.WORKERS || 4)
const TYPES = { '.html': 'text/html', '.json': 'application/json', '.jpg': 'image/jpeg', '.ttf': 'font/ttf' }
fs.mkdirSync(OUT, { recursive: true })
const server = http.createServer((q, r) => { const f = path.normalize(path.join(ROOT, decodeURIComponent(q.url.split('?')[0]))); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end() } r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r) })
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${server.address().port}/${path.basename(__dirname)}/scene.html?cut=${cut}`, errs = []
  const open = async () => { const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1080, height: 1920 } }); p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && errs.push(m.text())); await p.goto(url); const dur = await p.evaluate(async () => (await window.ready).dur); return { b, dur, grab: async (t, type) => Buffer.from((await p.evaluate(async ([t, type]) => { await window.draw(t); return document.getElementById('c').toDataURL(type, 0.93) }, [t, type])).split(',')[1], 'base64') } }
  if (process.argv[3] === 'time') { // how long each scene takes to draw and to hand over, in ms
    const w = await open(), cutj = JSON.parse(fs.readFileSync(path.join(__dirname, 'cut.json')))[cut], seen = new Set()
    for (const s of cutj.shots) { if (seen.has(s.scene)) continue; seen.add(s.scene); const t0 = Date.now(); for (let i = 0; i < 4; i++) await w.grab(s.a + 0.05 + i / 30, 'image/jpeg'); console.log(s.scene.padEnd(9), Math.round((Date.now() - t0) / 4)) } await w.b.close()
  } else if (process.argv[3] === 'stills') { const w = await open(); for (const t of process.argv[4].split(',').map(Number)) fs.writeFileSync(path.join(OUT, `${cut}-${String(t).padStart(5, '0')}.png`), await w.grab(t, 'image/png')); await w.b.close() } else {
    const first = await open(), N = Math.round(first.dur * FPS), parts = []
    await Promise.all(Array.from({ length: WORKERS }, async (_, k) => {
      const w = k ? await open() : first, from = Math.round((k * N) / WORKERS), to = Math.round(((k + 1) * N) / WORKERS), file = path.join(OUT, `${cut}-part${k}.mp4`); parts[k] = file
      const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-threads', '1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'veryfast', file], { stdio: ['pipe', 'ignore', 'inherit'] })
      for (let i = from; i < to; i++) if (!ff.stdin.write(await w.grab(i / FPS, 'image/jpeg'))) await new Promise((r) => ff.stdin.once('drain', r))
      ff.stdin.end(); await new Promise((r) => ff.on('close', r)); await w.b.close()
    }))
    const list = path.join(OUT, `${cut}-parts.txt`); fs.writeFileSync(list, parts.map((f) => `file '${f}'`).join('\n')); execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', path.join(OUT, `${cut}-silent.mp4`)]); [...parts, list].forEach((f) => fs.unlinkSync(f))
  }
  server.close(); console.log(cut, 'done, page errors:', errs)
})()
