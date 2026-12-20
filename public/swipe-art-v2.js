/* Paint the ambient color from the same image URL already used by the card.
   No canvas readback, live filter loop, third-party request or player changes. */
(() => {
  const selector = '.record-deck__art > img'
  function paint(image) {
    if (!(image instanceof HTMLImageElement) || !image.matches(selector)) return
    const deck = image.closest('.record-deck')
    const raw = image.currentSrc || image.src
    if (!deck || !raw || !image.complete || !image.naturalWidth || raw.endsWith('/record-placeholder.svg')) return
    const url = new URL(raw, document.baseURI)
    if (url.protocol !== 'https:' && url.origin !== location.origin) return
    deck.style.setProperty('--deck-thumbnail', `url(${JSON.stringify(url.href)})`)
  }
  document.addEventListener('load', event => paint(event.target), true)
  document.addEventListener('error', event => {
    const img = event.target
    if (img instanceof HTMLImageElement && img.matches(selector)) img.closest('.record-deck')?.style.removeProperty('--deck-thumbnail')
  }, true)
  document.querySelectorAll(selector).forEach(paint)
})()
