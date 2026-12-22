import { lazy } from 'react'

const RELOADED = 'overnight-chunk-reload'
const get = () => { try { return sessionStorage.getItem(RELOADED) } catch { return '1' } } // no storage: never risk a reload loop
const put = (v) => { try { if (v) sessionStorage.setItem(RELOADED, v); else sessionStorage.removeItem(RELOADED) } catch { /* private mode */ } }

/**
 * A page whose code is fetched when it is first opened. A tab left open across a new deploy asks for files that no
 * longer exist, so a failed fetch reloads the site once to pick up the new version. If that does not help either (a
 * dead connection), the error goes to the PageError screen.
 */
export function lazyPage(load) {
  const page = lazy(() => load().then((m) => { put(null); return m }, (e) => {
    if (navigator.onLine === false || get()) { put(null); throw e }
    put('1'); window.location.reload()
    return new Promise(() => {}) // the page is going away: keep showing the placeholder until it does
  }))
  page.preload = () => load().catch(() => {})
  return page
}
