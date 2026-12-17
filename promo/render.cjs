// node render.cjs stills  -> a few frames as PNG;  node render.cjs video -> frames.mp4 (silent)
const { chromium } = require('playwright'); const fs = require('fs'); const { spawn } = require('child_process')
const FPS = 30, DUR = 30
;(async () => {
  const b = await chromium.launch({ args: ['--allow-file-access-from-files'] })
  const p = await b.newPage({ viewport: { width: 1080, height: 1920 } })
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()))
  await p.goto('file://' + __dirname + '/scene.html'); await p.evaluate(() => window.ready)
  const frame = async (t, type) => Buffer.from((await p.evaluate(([t, type]) => { window.draw(t); return document.getElementById('c').toDataURL(type, 0.95) }, [t, type])).split(',')[1], 'base64')
  if (process.argv[2] === 'stills') {
    for (const t of (process.argv[3] || '2.6,5.5,8.8,11.5,15,18.5,21.9,24.8,26.5,29').split(',').map(Number)) fs.writeFileSync(`still-${t}.png`, await frame(t, 'image/png'))
  } else {
    const ff = spawn('ffmpeg', ['-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-preset', 'medium', 'frames.mp4'], { stdio: ['pipe', 'ignore', 'inherit'] })
    for (let i = 0; i < FPS * DUR; i++) { const buf = await frame(i / FPS, 'image/jpeg'); if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r)) }
    ff.stdin.end(); await new Promise((r) => ff.on('close', r))
  }
  console.log('errors', errs); await b.close()
})()
