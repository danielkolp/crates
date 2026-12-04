import { BsArrowRight, BsDisc, BsShuffle } from 'react-icons/bs'

function DiscoveryHeader({ isDemoMode, isLoading, trackCount, onBrowseDemo, onOpenSwipe, onTryLive }) {
  const hasTracks = trackCount > 0

  return (
    <section className="discovery-intro" aria-labelledby="discovery-title">
      <div className="discovery-intro-copy">
        <p className="discovery-eyebrow mono"><BsDisc aria-hidden="true" /> THE LISTENING ROOM</p>
        <h1 id="discovery-title">Dig past the obvious.</h1>
        <p className="discovery-summary">Explore underground tracks, save what sticks, and mark the rare finds as gems.</p>
        <div className="discovery-intro-actions">
          <button type="button" className="discovery-action discovery-action-primary" onClick={hasTracks ? onOpenSwipe : onBrowseDemo}>
            {hasTracks ? 'Open swipe deck' : 'Try sample tracks'} <BsArrowRight aria-hidden="true" />
          </button>
          <button type="button" className="discovery-action discovery-action-secondary"
            onClick={isDemoMode || !hasTracks ? onTryLive : onBrowseDemo}
            disabled={isLoading && !hasTracks}>
            {isDemoMode || !hasTracks ? <><BsShuffle aria-hidden="true" /> Try live discovery</> : 'Try sample tracks'}
          </button>
        </div>
      </div>
      <div className="discovery-sleeve" aria-hidden="true">
        <span className="discovery-sleeve-press mono">CRATES / VOL. 01</span>
        <div className="discovery-record"><span /></div>
        <span className="discovery-sleeve-press mono">33⅓ / SIDE A</span>
      </div>
    </section>
  )
}

export default DiscoveryHeader
