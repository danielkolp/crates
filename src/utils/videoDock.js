export function clampDockPosition(left, top, width, height, viewportWidth, viewportHeight) {
  const margin = 8
  return {
    left: Math.round(Math.max(margin, Math.min(left, viewportWidth - width - margin))),
    top: Math.round(Math.max(margin, Math.min(top, viewportHeight - height - margin))),
  }
}
