# Crates

A music discovery web app that searches editorially selected shelves such as white-label UK garage, Detroit techno B-sides and atmospheric jungle. A seed chooses a lane and YouTube supplies the default result order. Crates filters out Shorts, compilations and other non-track videos; it does not calculate engagement scores for discovery.

## Develop and verify

Use Node 24 and run `npm ci`, then `npm run dev`. The app needs the existing Crates project’s browser-restricted YouTube Data API key as `VITE_YOUTUBE_API_KEY`. Put it in your ignored `.env.local` for local development and production builds. Do not commit or paste the key into a PR. Since Vite embeds it in the browser client, the key must be limited to the Crates origin and the YouTube Data API in Google Cloud.

- `npm run lint`
- `npm run test:quota` verifies the actual discovery module against mocked API responses without using a real key.
- `npm run build` builds `dist/`, including direct privacy and terms URLs.

## Publish to the existing GitHub Pages site

Run `npm run deploy` from an authenticated checkout with the existing project’s key configured. The predeploy check blocks a keyless release. After the Pages deployment completes, confirm a live search, then check `/crates/privacy/` and `/crates/terms/` directly.

## Discovery budget

A cold dig requests at most one `search.list` page (up to 40 videos) and one batched `videos.list` lookup; visits with fresh cached data can reuse it. Swiping does not run another search. Sort and max-views controls operate on loaded results. Public video metadata stays in memory for at most 24 hours in a running tab. Saved collections get fresh video details in batches using videos.list without a search call. Browser bookmarks (IDs explicitly saved by users) stay until the user removes them; unavailable videos do not erase bookmarks. History entries expire after 30 days.
