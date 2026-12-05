import { Link } from 'react-router-dom'
import { clearAllLocalData } from '../utils/storage'

export const YOUTUBE_TERMS_URL = 'https://www.youtube.com/t/terms'
export const GOOGLE_PRIVACY_URL = 'http://www.google.com/policies/privacy'
const GOOGLE_SECURITY_SETTINGS_URL = 'https://security.google.com/settings/security/permissions'
const CONTACT_URL = 'https://github.com/danielkolp/crates/issues'
const LAST_UPDATED = 'December 4, 2026'

function ExternalLink({ href, children }) {
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  )
}

function LegalShell({ title, children }) {
  return (
    <article className="panel ui-legal">
      <header className="ui-legal-header">
        <p className="ui-eyebrow">Last updated {LAST_UPDATED}</p>
        <h2>{title}</h2>
      </header>
      {children}
      <footer className="ui-legal-footer">
        <Link to="/terms/">Terms of Use</Link>
        <span aria-hidden="true">·</span>
        <Link to="/privacy/">Privacy Policy</Link>
        <span aria-hidden="true">·</span>
        <ExternalLink href={CONTACT_URL}>Contact</ExternalLink>
      </footer>
    </article>
  )
}

export function TermsOfUse() {
  return (
    <LegalShell title="Terms of Use">
      <p className="ui-legal-callout">
        Crates uses YouTube API Services. <strong>By using Crates, you agree to be bound by the{' '}
        <ExternalLink href={YOUTUBE_TERMS_URL}>YouTube Terms of Service</ExternalLink>.</strong> Your use of
        YouTube content through Crates is also subject to the{' '}
        <ExternalLink href={GOOGLE_PRIVACY_URL}>Google Privacy Policy</ExternalLink>.
      </p>

      <section>
        <h3>1. About Crates</h3>
        <p>
          Crates is a free web app for discovering music. It searches public YouTube videos through the
          YouTube API Services and plays them with the YouTube player. Crates has no accounts and does not
          ask you to sign in to Google or YouTube.
        </p>
      </section>

      <section>
        <h3>2. Accepting these terms</h3>
        <p>
          By using Crates you agree to these Terms of Use and to the{' '}
          <ExternalLink href={YOUTUBE_TERMS_URL}>YouTube Terms of Service</ExternalLink>. If you do not agree,
          please do not use Crates.
        </p>
      </section>

      <section>
        <h3>3. YouTube content</h3>
        <p>
          Videos, thumbnails, titles, channel names and statistics shown in Crates are provided by YouTube
          and belong to their respective owners. Crates is not affiliated with, endorsed or sponsored by
          YouTube, Google, or the artists, labels and channels whose content appears in the app.
        </p>
      </section>

      <section>
        <h3>4. Acceptable use</h3>
        <ul>
          <li>Use Crates for personal, non-commercial music discovery.</li>
          <li>Do not try to download, copy or redistribute content shown in Crates.</li>
          <li>Do not interfere with Crates, work around its search limits, or use it to scrape YouTube.</li>
          <li>Follow the YouTube Terms of Service and the law where you live.</li>
        </ul>
      </section>

      <section>
        <h3>5. No warranty</h3>
        <p>
          Crates is provided &ldquo;as is&rdquo;, without warranties of any kind. Search results depend on
          YouTube and may be unavailable, incomplete or change at any time. To the extent allowed by law,
          the operator of Crates is not liable for any loss arising from your use of the app.
        </p>
      </section>

      <section>
        <h3>6. Changes</h3>
        <p>
          These terms may be updated from time to time. The date at the top shows the latest version.
          Continuing to use Crates after a change means you accept the updated terms.
        </p>
      </section>

      <section>
        <h3>7. Contact</h3>
        <p>
          Questions about these terms can be raised on the{' '}
          <ExternalLink href={CONTACT_URL}>Crates issue tracker</ExternalLink>. See also our{' '}
          <Link to="/privacy/">Privacy Policy</Link>.
        </p>
      </section>
    </LegalShell>
  )
}

export function PrivacyPolicy() {
  function handleDeleteData() {
    const confirmed = window.confirm(
      'Delete all Crates data stored in this browser? This removes your liked tracks, gems, playlists, history and settings.',
    )

    if (!confirmed) {
      return
    }

    clearAllLocalData()
    window.location.reload()
  }

  return (
    <LegalShell title="Privacy Policy">
      <p className="ui-legal-callout">
        <strong>Crates uses YouTube API Services.</strong> When you use Crates, YouTube and Google may
        collect and process information as described in the{' '}
        <ExternalLink href={GOOGLE_PRIVACY_URL}>Google Privacy Policy</ExternalLink> (
        <ExternalLink href={GOOGLE_PRIVACY_URL}>http://www.google.com/policies/privacy</ExternalLink>). By
        using Crates you also agree to the{' '}
        <ExternalLink href={YOUTUBE_TERMS_URL}>YouTube Terms of Service</ExternalLink>.
      </p>

      <section>
        <h3>1. Information Crates accesses, collects and stores</h3>
        <p>
          Crates has no accounts, does not ask you to sign in, and never accesses your Google or YouTube
          account. The operator of Crates does not run a server that receives your information. Crates
          handles the following, all inside your own browser:
        </p>
        <ul>
          <li>
            <strong>YouTube API Data.</strong> Public information about videos and channels (titles, channel
            names, thumbnails, tags, publish dates, and view, like and comment counts) fetched from the
            YouTube API Services when you search or browse. Crates does not request any API Data about you.
          </li>
          <li>
            <strong>Your saved lists.</strong> The YouTube video IDs you like, mark as gems or add to
            playlists, and the names you give your playlists.
          </li>
          <li>
            <strong>Listening history.</strong> The video IDs you select, play, save or skip, with the action
            and the time it happened.
          </li>
          <li>
            <strong>Settings and limits.</strong> Your light/dark theme choice, and counters with a random
            session identifier used to enforce search limits. These are not linked to your identity.
          </li>
        </ul>
      </section>

      <section>
        <h3>2. How Crates uses, processes and shares information</h3>
        <p>
          Crates uses this information only to provide its features: showing search results, playing
          tracks, and remembering your likes, gems, playlists, history and settings. Crates does not sell
          your information, does not use it for advertising, and does not share it with any internal or
          external party. There are no analytics or advertising tools in Crates.
        </p>
        <p>
          To work, your browser connects directly to these third parties, which receive standard request
          information such as your IP address and browser details:
        </p>
        <ul>
          <li>
            <strong>YouTube / Google</strong>: the YouTube Data API, the YouTube embedded player and YouTube
            thumbnail images. Governed by the{' '}
            <ExternalLink href={GOOGLE_PRIVACY_URL}>Google Privacy Policy</ExternalLink>.
          </li>
          <li>
            <strong>Google Fonts</strong>: loads the typeface used in the app.
          </li>
          <li>
            <strong>GitHub Pages</strong>: hosts the Crates website and may keep standard server logs.
          </li>
        </ul>
        <p>
          When you use a share button, Crates creates a link that contains only video IDs or YouTube URLs.
          It is sent only where you choose to send it.
        </p>
      </section>

      <section>
        <h3>3. Cookies and similar technologies</h3>
        <p>
          Crates stores the information in section 1 on your device using your browser&rsquo;s{' '}
          <strong>localStorage</strong> and <strong>sessionStorage</strong>, and reads it back when you
          return. Crates does not set cookies itself. However, the{' '}
          <strong>YouTube embedded player</strong> that Crates uses to play tracks is provided by Google
          and may place, read or recognise cookies and similar technologies on your device or browser. Crates checks YouTube’s embeddability and Made for Kids designation before opening an inline player; other videos can be opened directly on YouTube.
          Google Fonts and GitHub Pages may also receive information from your browser as described
          above.
        </p>
      </section>

      <section>
        <h3>4. How long information is kept</h3>
        <ul>
          <li>
            Public video metadata, including titles and statistics, is held in app memory for no more
            than 24 hours or until the tab closes, whichever comes first. On a fresh visit to a saved
            list, Crates looks up the saved video IDs with YouTube, reusing fresh details for up to 12 hours.
          </li>
          <li>Crates removes listening history after 30 days while the app is open or the next time you open it.</li>
          <li>Your bookmarks (video IDs you chose to save), playlist names and settings stay in your browser until you delete them. An unavailable video does not erase your bookmark.</li>
        </ul>
      </section>

      <section>
        <h3>5. Your choices</h3>
        <p>
          You can delete everything Crates has stored in this browser at any time with the button below,
          or by clearing your browser&rsquo;s site data. Deleting Crates data does not delete anything
          from YouTube or your Google account. Crates never requests access to your Google
          account; you can review apps that do have access in your{' '}
          <ExternalLink href={GOOGLE_SECURITY_SETTINGS_URL}>Google security settings</ExternalLink>.
        </p>
        <button type="button" onClick={handleDeleteData} className="ui-raw ui-chip-button ui-legal-delete">
          Delete my Crates data
        </button>
      </section>

      <section>
        <h3>6. Children</h3>
        <p>
          Crates is not directed at children under 13 (or the minimum age in your country), consistent
          with the YouTube Terms of Service.
        </p>
      </section>

      <section>
        <h3>7. Changes and contact</h3>
        <p>
          This policy may be updated from time to time; the date at the top shows the latest version.
          Questions can be raised on the{' '}
          <ExternalLink href={CONTACT_URL}>Crates issue tracker</ExternalLink>.
        </p>
      </section>
    </LegalShell>
  )
}
