import { loadEnv } from 'vite'

// Refuse to replace the running site with a build that cannot search.
const { VITE_YOUTUBE_API_KEY: key } = loadEnv('production', process.cwd(), 'VITE_')
if (!/^AIza[0-9A-Za-z_-]{35}$/.test(String(key ?? '').trim())) {
  console.error('Deployment stopped: configure the existing Crates YouTube API key in .env.local (or VITE_YOUTUBE_API_KEY).')
  process.exitCode = 1
}
