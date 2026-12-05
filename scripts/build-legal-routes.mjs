import { copyFile, mkdir } from 'node:fs/promises'

// GitHub Pages serves directory index files as real HTTP 200 documents.
for (const route of ['privacy', 'terms', 'search', 'swipe', 'crates', 'liked', 'gems', 'history', 'how-it-works']) {
  await mkdir(new URL(`../dist/${route}/`, import.meta.url), { recursive: true })
  await copyFile(new URL('../dist/index.html', import.meta.url), new URL(`../dist/${route}/index.html`, import.meta.url))
}
