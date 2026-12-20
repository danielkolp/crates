(() => {
  const selector = '.record-deck__art > img'
  const hintSeen = new WeakSet()
  const palettes = new Map()
  let activeDrag = null

  function extract(image) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 24
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return null
    ctx.drawImage(image, 0, 0, 24, 24)
    const pixels = ctx.getImageData(0, 0, 24, 24).data
    const bins = new Map()
    for (let i = 0; i < pixels.length; i += 4) {
      const [r, g, b, a] = pixels.subarray(i, i + 4)
      if (a < 128) continue
      const hi = Math.max(r, g, b), lo = Math.min(r, g, b)
      const key = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5)
      const bin = bins.get(key) || { weight: 0, count: 0, rgb: [0, 0, 0] }
      // Favour sizeable regions; slightly discount black bars and pale padding.
      bin.weight += (.5 + .5 * (hi - lo) / Math.max(hi, 1)) * (hi < 26 || lo > 237 ? .3 : 1)
      bin.count++
      bin.rgb[0] += r; bin.rgb[1] += g; bin.rgb[2] += b
      bins.set(key, bin)
    }
    const ranked = [...bins.values()].sort((x,y) => y.weight-x.weight)
      .map(x => x.rgb.map(n => Math.round(n/x.count)))
    if (!ranked.length) return null
    const palette = []
    for (const rgb of ranked) {
      if (palette.every(p => Math.hypot(...p.map((v,i) => v-rgb[i])) > 62)) palette.push(rgb)
      if (palette.length === 3) break
    }
    return [palette[0], palette[1] || palette[0], palette[2] || palette[1] || palette[0]]
  }

  function sample(url, alreadyLoaded) {
    const cached = palettes.get(url.href)
    if (cached) return cached
    const run = url.origin === location.origin
      ? Promise.resolve().then(() => extract(alreadyLoaded))
      : new Promise(resolve => {
        const probe = new Image()
        probe.crossOrigin = 'anonymous'
        probe.onload = () => { try { resolve(extract(probe)) } catch { resolve(null) } }
        probe.onerror = () => resolve(null)
        probe.src = url.href
      })
    const task = run.catch(() => null)
    if (palettes.size >= 32) palettes.delete(palettes.keys().next().value)
    palettes.set(url.href, task)
    return task
  }

  function stopHint(deck) {
    hintSeen.add(deck)
    deck.querySelector('[data-swipe-nudge]')?.removeAttribute('data-swipe-nudge')
  }
  function paint(image) {
    if (!(image instanceof HTMLImageElement) || !image.matches(selector)) return
    const deck = image.closest('.record-deck')
    const stage = deck?.closest('.ui-main')
    if (!stage || !image.complete || !image.naturalWidth) return
    if (!hintSeen.has(deck)) {
      hintSeen.add(deck)
      image.closest('.record-deck__card')?.setAttribute('data-swipe-nudge', '')
    }
    const url = new URL(image.currentSrc || image.src, document.baseURI)
    if ((url.protocol !== 'https:' && url.origin !== location.origin) || url.pathname.endsWith('/record-placeholder.svg')) return
    stage.style.setProperty('--deck-thumbnail', `url(${JSON.stringify(url.href)})`)
    stage.dataset.artSource = url.href
    // Yield to the input/render cycle. Do not even sample while the card is held.
    const work = () => {
      if (!image.isConnected || stage.dataset.artSource !== url.href || activeDrag?.stage === stage) return
      sample(url, image).then(palette => {
        if (!image.isConnected || stage.dataset.artSource !== url.href) return
        if (!palette) { delete stage.dataset.artPalette; return }
        const apply = () => {
          if (!image.isConnected || stage.dataset.artSource !== url.href || activeDrag?.stage === stage) return
          palette.forEach((rgb,i) => stage.style.setProperty(`--deck-color-${i+1}`, `rgb(${rgb.join(' ')})`))
          if (!stage.querySelector(':scope > .crates-lava')) {
            const field = document.createElement('div')
            field.className = 'crates-lava'
            field.setAttribute('aria-hidden', 'true')
            field.append(...[0, 1, 2].map(() => document.createElement('i')))
            stage.prepend(field)
          }
          stage.dataset.artPalette = 'ready'
        }
        if (activeDrag?.stage !== stage) apply()
      })
    }
    if ('requestIdleCallback' in window) requestIdleCallback(work, {timeout:180})
    else setTimeout(work, 48)
  }

  document.addEventListener('load', event => paint(event.target), true)
  document.addEventListener('error', event => {
    const img = event.target
    if (!(img instanceof HTMLImageElement) || !img.matches(selector)) return
    const stage = img.closest('.ui-main')
    if (!stage) return
    delete stage.dataset.artSource
    delete stage.dataset.artPalette
    stage.style.removeProperty('--deck-thumbnail')
  }, true)
  document.addEventListener('pointerdown', event => {
    const card = event.target.closest?.('.record-deck__card')
    if (!card || !event.isPrimary || event.button !== 0) return
    stopHint(card.closest('.record-deck'))
    const stage = card.closest('.ui-main')
    if (!stage) return
    activeDrag = { stage, id: event.pointerId }
    stage.dataset.swipeActive = ''
  }, true)
  const release = event => {
    if (!activeDrag || (event.pointerId != null && event.pointerId !== activeDrag.id)) return
    const { stage } = activeDrag
    activeDrag = null
    delete stage.dataset.swipeActive
    paint(stage.querySelector(selector))
  }
  for (const name of ['pointerup','pointercancel','lostpointercapture']) document.addEventListener(name, release, true)
  window.addEventListener('blur', release)
  document.addEventListener('click', event => {
    if (event.target.closest?.('.record-deck__actions')) stopHint(event.target.closest('.record-deck'))
  }, true)
  document.querySelectorAll(selector).forEach(paint)
})()
