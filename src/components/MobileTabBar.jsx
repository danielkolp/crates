import { NAV_ITEMS } from './navItems'

// Bottom tab bar for small screens; rendered inside the player footer so the
// footer's measured height reserves space for both.
function MobileTabBar({ activeScreen, onScreenChange }) {
  return (
    <nav className="ui-tabbar lg:hidden" aria-label="Main">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon
        const isActive = activeScreen === item.id

        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onScreenChange(item.id)}
            className={['ui-raw ui-tab', isActive ? 'is-active' : '', item.isGem ? 'is-gem' : ''].join(' ')}
            aria-current={isActive ? 'page' : undefined}
          >
            <Icon className="ui-tab-icon" aria-hidden="true" />
            <span className="ui-tab-label">{item.shortLabel}</span>
          </button>
        )
      })}
    </nav>
  )
}

export default MobileTabBar
