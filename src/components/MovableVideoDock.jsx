import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  clampDockPosition, closestDockCorner, DEFAULT_DOCK_CORNER, getDockCornerPosition,
} from '../utils/videoDock'

function MovableVideoDock({ visible, onClose, bottomInset = 124, children }) {
  const panelRef = useRef(null)
  const dragRef = useRef(null)
  const cornerRef = useRef(DEFAULT_DOCK_CORNER)
  const [position, setPosition] = useState(null)
  const [dragging, setDragging] = useState(false)

  function snapTo(corner, rect = panelRef.current?.getBoundingClientRect()) {
    cornerRef.current = corner
    if (!rect?.width) return
    setPosition(getDockCornerPosition(
      corner, rect.width, rect.height, window.innerWidth, window.innerHeight, bottomInset,
    ))
  }

  useEffect(() => {
    if (!visible) return undefined
    const fit = () => {
      const rect = panelRef.current?.getBoundingClientRect()
      if (!rect?.width || dragRef.current) return
      setPosition(getDockCornerPosition(
        cornerRef.current, rect.width, rect.height, window.innerWidth, window.innerHeight, bottomInset,
      ))
    }
    const firstFit = window.requestAnimationFrame(fit)
    window.addEventListener('resize', fit)
    window.visualViewport?.addEventListener('resize', fit)
    return () => {
      window.cancelAnimationFrame(firstFit)
      window.removeEventListener('resize', fit)
      window.visualViewport?.removeEventListener('resize', fit)
    }
  }, [visible, bottomInset])

  function startDrag(event) {
    if (!event.isPrimary || event.button !== 0) return
    const rect = panelRef.current?.getBoundingClientRect()
    if (!rect) return
    dragRef.current = { id: event.pointerId, dx: event.clientX - rect.left, dy: event.clientY - rect.top }
    setPosition({ left: rect.left, top: rect.top })
    setDragging(true)
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function moveDrag(event) {
    const drag = dragRef.current
    const rect = panelRef.current?.getBoundingClientRect()
    if (!drag || drag.id !== event.pointerId || !rect) return
    setPosition(clampDockPosition(
      event.clientX - drag.dx, event.clientY - drag.dy, rect.width, rect.height, window.innerWidth, window.innerHeight,
    ))
  }

  function endDrag(event) {
    const drag = dragRef.current
    if (!drag || drag.id !== event.pointerId) return
    dragRef.current = null
    setDragging(false)
    const rect = panelRef.current?.getBoundingClientRect()
    if (!rect) return
    const corner = closestDockCorner(
      rect.left, rect.top, rect.width, rect.height, window.innerWidth, window.innerHeight, bottomInset,
    )
    snapTo(corner, rect)
  }

  function handleMoveKey(event) {
    const [v, h] = cornerRef.current.split('-')
    const destination = {
      Home: DEFAULT_DOCK_CORNER,
      ArrowLeft: `${v}-left`,
      ArrowRight: `${v}-right`,
      ArrowUp: `top-${h}`,
      ArrowDown: `bottom-${h}`,
    }[event.key]
    if (!destination) return
    event.preventDefault()
    snapTo(destination)
  }

  return createPortal(
    <section
      ref={panelRef}
      hidden={!visible}
      aria-label="YouTube video player"
      className={`ui-visible-video-panel${dragging ? ' is-dragging' : ''}`}
      style={position ? { ...position, right: 'auto', bottom: 'auto' } : { bottom: bottomInset }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose()
      }}
    >
      <div className="ui-visible-video-header">
        <button
          type="button"
          className="ui-raw ui-visible-video-grip"
          aria-label="Move YouTube miniplayer. Use arrow keys to change corners or Home to reset."
          title="Drag to snap to a corner, or use the arrow keys"
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onLostPointerCapture={endDrag}
          onKeyDown={handleMoveKey}
          onDoubleClick={() => snapTo(DEFAULT_DOCK_CORNER)}
        ><span aria-hidden="true">⠿</span> YouTube</button>
        <button type="button" className="ui-raw ui-chip-button" aria-label="Close YouTube miniplayer" onClick={onClose}>Close</button>
      </div>
      <div className="ui-visible-video-frame">{children}</div>
    </section>,
    document.body,
  )
}

export default MovableVideoDock
