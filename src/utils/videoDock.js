export function clampDockPosition(left, top, width, height, viewportWidth, viewportHeight) {
  const margin = 8
  return {
    left: Math.round(Math.max(margin, Math.min(left, viewportWidth - width - margin))),
    top: Math.round(Math.max(margin, Math.min(top, viewportHeight - height - margin))),
  }
}

export const DEFAULT_DOCK_CORNER = 'bottom-right'

export function getDockCornerPosition(corner, width, height, viewportWidth, viewportHeight, bottomInset = 124) {
  const margin = 12
  return clampDockPosition(
    corner.endsWith('right') ? viewportWidth - width - margin : margin,
    corner.startsWith('bottom') ? Math.max(margin, viewportHeight - bottomInset - height) : margin,
    width, height, viewportWidth, viewportHeight,
  )
}

export function closestDockCorner(left, top, width, height, viewportWidth, viewportHeight, bottomInset) {
  const corners = ['top-left', 'top-right', 'bottom-left', 'bottom-right']
  return corners.reduce((best, corner) => {
    const position = getDockCornerPosition(corner, width, height, viewportWidth, viewportHeight, bottomInset)
    const distance = (position.left - left) ** 2 + (position.top - top) ** 2
    return distance < best.distance ? { corner, distance } : best
  }, { corner: DEFAULT_DOCK_CORNER, distance: Infinity }).corner
}
