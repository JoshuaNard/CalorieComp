const RETRY_MS = 30 * 1000

/** True while a reload would lose something: an open dialog (such as a check-in), or a form being filled in. */
function midTask() {
  const dialogOpen = Array.from(document.querySelectorAll('[role="dialog"]'))
    .some(dialog => !dialog.closest('[style*="display: none"]'))

  const formStarted = Array.from(document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
    'form input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]), form textarea',
  )).some(field => field.value !== '')

  return dialogOpen || formStarted || document.querySelector('input:focus, textarea:focus') !== null
}

/**
 * Keeps an installed app on the latest version. Coming back to the app checks for a new version, and
 * once one has taken over the page reloads to use it, waiting until nothing would be lost.
 * Returns a function that stops watching.
 */
export function keepAppUpdated(reload = () => window.location.reload()) {
  if (!('serviceWorker' in navigator)) return () => {}
  const workers = navigator.serviceWorker
  // On a first visit the service worker takes over a page that is already current.
  let hadWorker = Boolean(workers.controller)
  let updateReady = false

  const reloadWhenFree = () => {
    if (!updateReady || midTask()) return
    updateReady = false
    reload()
  }

  const onNewWorker = () => {
    updateReady = hadWorker
    hadWorker = true
    reloadWhenFree()
  }

  const onVisible = () => {
    if (document.visibilityState !== 'visible') return
    if (updateReady) reloadWhenFree()
    else void workers.getRegistration().then(registration => registration?.update()).catch(() => {})
  }

  workers.addEventListener('controllerchange', onNewWorker)
  document.addEventListener('visibilitychange', onVisible)
  const timer = setInterval(reloadWhenFree, RETRY_MS)

  return () => {
    workers.removeEventListener('controllerchange', onNewWorker)
    document.removeEventListener('visibilitychange', onVisible)
    clearInterval(timer)
  }
}
