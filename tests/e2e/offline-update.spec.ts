import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { expect, test } from '@playwright/test'
import { REQUIRED_LEMMINGS_FILES } from '../../src/game/resources/file/dos-file-names'
import { syntheticDosData } from '../helpers/synthetic-dos'

test('reports when the app shell is ready offline', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('status').filter({ hasText: 'The app shell is ready offline. Add your game files to play.' })).toBeVisible()
})

test('starts a level offline without visiting the game route first and avoids eager lazy chunk downloads on home', async ({ page, context }) => {
  const initialScripts: string[] = []
  const pageErrors: string[] = []
  page.on('pageerror', err => pageErrors.push(err.message))
  page.on('request', req => {
    if (req.resourceType() === 'script') initialScripts.push(new URL(req.url()).pathname)
  })
  await page.goto('/')
  await expect(page.getByRole('status').filter({ hasText: 'The app shell is ready offline.' })).toBeVisible()
  // Only the entry script should be requested by the document on cold visit to /
  expect(initialScripts.some(path => /game-view|windows-midi-player|tested-solutions|audio-player|browser-/.test(path))).toBe(false)

  // Import synthetic DOS files on the home screen without ever visiting /game/* online.
  await page.locator('input[type=file]').first().setInputFiles(
    REQUIRED_LEMMINGS_FILES.map(name => ({
      name: name.toLowerCase(),
      mimeType: 'application/octet-stream',
      buffer: Buffer.from(syntheticDosData(name, 0)),
    })),
  )
  await expect(page.getByRole('link', { name: 'Play Lemmings' })).toBeVisible()

  await context.setOffline(true)
  try {
    await page.getByRole('link', { name: 'Play Lemmings' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Start level' })).toBeEnabled()
    await page.getByRole('button', { name: 'Start level' }).click()
    await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
    expect(pageErrors).toEqual([])
  } finally {
    await context.setOffline(false)
  }
})

test('reports when offline preparation fails', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.serviceWorker, 'register', { value: () => Promise.reject(new Error('unavailable')) })
  })
  await page.goto('/')
  await expect(page.getByRole('status').filter({ hasText: 'Offline play may be unavailable.' })).toBeVisible()
})

test('keeps the previous offline shell when a new build is incomplete', async ({ page, context }) => {
  const worker = await readFile('public/sw.js')
  let version = 'old'
  let missingAsset = false
  let missingLazyChunk = false
  let manifestMode: 'valid' | 'missing' | 'html' | 'mismatched' = 'valid'
  let oldAssetsRemoved = false
  const server = createServer((request, response) => {
    response.setHeader('Cache-Control', 'no-store')
    const path = new URL(request.url || '/', 'http://localhost').pathname
    if (path === '/sw.js') { response.setHeader('Content-Type', 'text/javascript'); response.end(worker); return }
    if (path === '/') {
      response.setHeader('Content-Type', 'text/html')
      response.end(`<meta name="app-shell-build" content="${version}"><h1>${version} shell</h1><script type="module" src="/assets/${version}.js"></script><link rel="stylesheet" href="/assets/${version}.css">`)
      return
    }
    if (path === '/asset-manifest.json') {
      if (manifestMode === 'missing') { response.statusCode = 404; response.end(); return }
      if (manifestMode === 'html') { response.setHeader('Content-Type', 'text/html'); response.end('<h1>SPA fallback</h1>'); return }
      const manifestVersion = manifestMode === 'mismatched' ? 'old' : version
      response.setHeader('Content-Type', 'application/json')
      response.end(JSON.stringify({
        build: manifestVersion,
        assets: [`assets/${manifestVersion}.js`, `assets/${manifestVersion}.css`, `assets/${manifestVersion}-game.js`],
      }))
      return
    }
    if (path === '/assets/new.css' && missingAsset) {
      response.setHeader('Content-Type', 'text/html'); response.end('<h1>SPA fallback</h1>'); return
    }
    if (path === '/assets/new-game.js' && missingLazyChunk) {
      response.setHeader('Content-Type', 'text/html'); response.end('<h1>SPA fallback</h1>'); return
    }
    if (oldAssetsRemoved && ['/assets/old.js', '/assets/old.css', '/assets/old-game.js'].includes(path)) {
      response.setHeader('Content-Type', 'text/html'); response.end('<h1>SPA fallback</h1>'); return
    }
    if (path.startsWith('/assets/')) { response.setHeader('Content-Type', path.endsWith('.js') ? 'text/javascript' : 'text/css'); response.end(path.endsWith('.js') ? `export const chunk = '${path}'` : 'body{}'); return }
    if (['/data/config.json', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'].includes(path)) { response.end('synthetic'); return }
    response.statusCode = 404
    response.end()
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
  try {
    await page.goto(url)
    await page.evaluate(async () => { await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready })
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    version = 'new'

    // A 200 HTML fallback, 404, or mismatched manifest must not replace the working offline shell.
    for (const mode of ['html', 'missing', 'mismatched'] as const) {
      manifestMode = mode
      await page.reload()
      await expect(page.getByRole('heading', { name: 'old shell' })).toBeVisible()
      await context.setOffline(true)
      await page.reload()
      await expect(page.getByRole('heading', { name: 'old shell' })).toBeVisible()
      await context.setOffline(false)
    }

    manifestMode = 'valid'
    missingLazyChunk = true
    await page.reload()
    await expect(page.getByRole('heading', { name: 'old shell' })).toBeVisible()
    await context.setOffline(true)
    await page.reload()
    await expect(page.getByRole('heading', { name: 'old shell' })).toBeVisible()
    await context.setOffline(false)

    missingLazyChunk = false
    missingAsset = true
    await page.reload()
    await expect(page.getByRole('heading', { name: 'old shell' })).toBeVisible()
    await context.setOffline(true)
    await page.reload()
    await expect(page.getByRole('heading', { name: 'old shell' })).toBeVisible()
    await context.setOffline(false)

    missingAsset = false
    await page.reload()
    await expect(page.getByRole('heading', { name: 'new shell' })).toBeVisible()
    oldAssetsRemoved = true
    // Already-open versions may request their old hashed assets after deployment.
    // A host's HTTP 200 HTML fallback must not overwrite those cached resources.
    expect(await page.evaluate(async () => (await fetch('/assets/old.js')).text())).toBe("export const chunk = '/assets/old.js'")
    expect(await page.evaluate(async () => (await fetch('/assets/old.css')).text())).toBe('body{}')
    await context.setOffline(true)
    await page.reload()
    await expect(page.getByRole('heading', { name: 'new shell' })).toBeVisible()
    expect(await page.evaluate(async () => (await fetch('/assets/new-game.js')).text())).toBe("export const chunk = '/assets/new-game.js'")
    expect(await page.evaluate(async () => (await fetch('/assets/old.js')).text())).toBe("export const chunk = '/assets/old.js'")
  } finally {
    await context.setOffline(false)
    await new Promise<void>(resolve => server.close(() => resolve()))
  }
})
