import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { clampDockPosition } from '../utils/videoDock'

function MovableVideoDock({ visible, onClose, children }) {
  const panelRef = useRef(null)
  const dragRef = useRef(null)
  const [position, setPosition] = useState(null)

  function clamp(left, top) {
    const rect = panelRef.current?.getBoundingClientRect()
    return rect ? clampDockPosition(left, top, rect.width, rect.height, window.innerWidth, window.innerHeight) : null
  }

  useEffect(() => {
    const fit = () => {
      const rect = panelRef.current?.getBoundingClientRect()
      if (!rect?.width) return
      setPosition((previous) => previous && clampDockPosition(
        previous.left, previous.top, rect.width, rect.height, window.innerWidth, window.innerHeight,
      ))
    }
    window.addEventListener('resize', fit)
    window.visualViewport?.addEventListener('resize', fit)
    return () => {
      window.removeEventListener('resize', fit)
      window.visualViewport?.removeEventListener('resize', fit)
    }
  }, [])

  function startDrag(event) {
    if (!event.isPrimary || event.button !== 0) return
    const rect = panelRef.current?.getBoundingClientRect()
    if (!rect) return
    dragRef.current = { id: event.pointerId, dx: event.clientX - rect.left, dy: event.clientY - rect.top }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function moveDrag(event) {
    const drag = dragRef.current
    if (!drag || drag.id !== event.pointerId) return
    setPosition(clamp(event.clientX - drag.dx, event.clientY - drag.dy))
  }

  function endDrag(event) {
    if (dragRef.current?.id === event.pointerId) dragRef.current = null
  }

  function handleMoveKey(event) {
    if (event.key === 'Home') {
      event.preventDefault()
      setPosition(null)
      return
    }
    const offset = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] }[event.key]
    const rect = panelRef.current?.getBoundingClientRect()
    if (!offset || !rect) return
    event.preventDefault()
    setPosition(clamp(rect.left + offset[0], rect.top + offset[1]))
  }

  return createPortal(
    <section
      ref={panelRef}
      hidden={!visible}
      aria-label="YouTube video player"
      className="ui-visible-video-panel"
      style={position ? { ...position, right: 'auto', bottom: 'auto' } : undefined}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose()
      }}
    >
      <div className="ui-visible-video-header">
        <button
          type="button"
          className="ui-raw ui-visible-video-grip"
          aria-label="Move YouTube miniplayer. Use arrow keys to move it or Home to reset."
          title="Drag to move, or use the arrow keys"
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onLostPointerCapture={endDrag}
          onKeyDown={handleMoveKey}
          onDoubleClick={() => setPosition(null)}
        ><span aria-hidden="true">⠿</span> YouTube</button>
        <button type="button" className="ui-raw ui-chip-button" aria-label="Close YouTube miniplayer" onClick={onClose}>Close</button>
      </div>
      <div className="ui-visible-video-frame">{children}</div>
    </section>,
    document.body,
  )
}

export default MovableVideoDock
