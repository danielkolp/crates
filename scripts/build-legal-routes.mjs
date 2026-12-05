import { copyFile, mkdir } from 'node:fs/promises'

// GitHub Pages serves directory index files as real HTTP 200 documents.
for (const route of ['privacy', 'terms']) {
  await mkdir(new URL(`../dist/${route}/`, import.meta.url), { recursive: true })
  await copyFile(new URL('../dist/index.html', import.meta.url), new URL(`../dist/${route}/index.html`, import.meta.url))
}
