// A short confetti burst for the big moments (score sent, bet placed, predictions saved). Plain DOM, no React,
// so any handler can call it after its action succeeds. It cleans itself up.
const COLORS = ['#b8f33a', '#2a5ff0', '#6b95ff', '#f3f6fa', '#b8f33a']

export function celebrate({ pieces = 70 } = {}) {
  if (typeof document === 'undefined') return
  const box = document.createElement('div')
  box.setAttribute('aria-hidden', 'true')
  box.className = 'mo-confetti'
  for (let i = 0; i < pieces; i++) {
    const p = document.createElement('i')
    const angle = -90 + (Math.random() - 0.5) * 130 // mostly upwards, fanned out
    const power = 260 + Math.random() * 420
    p.style.setProperty('--x', `${Math.cos((angle * Math.PI) / 180) * power}px`)
    p.style.setProperty('--y', `${Math.sin((angle * Math.PI) / 180) * power}px`)
    p.style.setProperty('--r', `${(Math.random() - 0.5) * 1080}deg`)
    p.style.setProperty('--t', `${0.9 + Math.random() * 0.7}s`)
    p.style.background = COLORS[i % COLORS.length]
    if (i % 3 === 0) p.style.borderRadius = '9999px'
    box.appendChild(p)
  }
  document.body.appendChild(box)
  setTimeout(() => box.remove(), 1900)
}
