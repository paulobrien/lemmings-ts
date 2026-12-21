import { readdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { REQUIRED_LEMMINGS_FILES } from '../../src/game/resources/file/game-file-store'
import { syntheticDosData } from '../helpers/synthetic-dos'
import { gamePanelPosition, pauseFromGamePanel, pressGamePanel } from './fullscreen-helpers'

test('uses the browser fullscreen API and tracks exit', async ({ page }) => {
  await page.goto('/game/0')
  const enter = page.getByRole('button', { name: 'Fullscreen', exact: true })
  await enter.click()
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.classList.contains('game-screen'))).toBe(true)
  const exit = page.getByRole('button', { name: 'Exit fullscreen', exact: true })
  await expect(exit).toHaveAttribute('aria-pressed', 'true')
  await page.evaluate(() => document.exitFullscreen())
  await expect(enter).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('.game-screen')).not.toHaveClass(/is-fullscreen/)
})

test('fullscreen shows only the game while playing and opens controls on the panel pause button', async ({ page }, testInfo) => {
  test.skip(process.env.RUN_PRIVATE_GAME_TESTS !== '1', 'Requires local, untracked original game files')
  const directory = resolve('dos/lemmings')
  const files = (await readdir(directory)).filter(name => name.toLowerCase().endsWith('.dat'))
    .map(name => resolve(directory, name))
  await page.goto('/')
  await page.locator('input[type=file]').first().setInputFiles(files)
  await page.getByRole('link', { name: 'Play Lemmings' }).click()
  await page.getByRole('button', { name: 'Fullscreen', exact: true }).click()
  const screen = page.locator('.game-screen')
  const canvas = page.getByLabel('Lemmings level. Use the Move view buttons, keyboard arrows, or drag to move the view.')
  await expect(screen.getByRole('button', { name: 'Start level' })).toBeVisible()
  await screen.getByRole('button', { name: 'Start level' }).click()
  // No floating pause/exit/controls buttons may obscure the active game.
  await expect(screen.locator('button:visible:not(.fullscreen-a11y-pause)')).toHaveCount(0)
  const touch = testInfo.project.name.startsWith('android-')
  // Other original panel buttons must still work without opening the pause menu.
  await pressGamePanel(canvas, touch, 9)
  await expect(screen.locator('.skill-button').filter({ hasText: 'Dig' })).toHaveAttribute('aria-pressed', 'true')
  await expect(screen.locator('button:visible:not(.fullscreen-a11y-pause)')).toHaveCount(0)
  // The original nuke button must still show the shared safety confirmation.
  await pressGamePanel(canvas, touch, 11)
  await expect(screen.getByRole('button', { name: 'Confirm nuke' })).toBeVisible()
  await screen.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(screen.locator('button:visible:not(.fullscreen-a11y-pause)')).toHaveCount(0)
  await pauseFromGamePanel(canvas, touch)
  await expect(screen.getByRole('region', { name: 'Paused' })).toBeVisible()
  await expect(screen.getByRole('button', { name: 'Music off' })).toBeVisible()
  await expect(screen.getByRole('button', { name: 'Sound off' })).toBeVisible()
  await screen.getByRole('button', { name: 'Resume', exact: true }).click()
  await expect(screen.locator('button:visible:not(.fullscreen-a11y-pause)')).toHaveCount(0)
  // Keyboard pause and the original panel both reopen the same menu.
  await canvas.focus()
  await page.keyboard.press('Space')
  await expect(screen.getByRole('region', { name: 'Paused' })).toBeVisible()
  await screen.getByRole('button', { name: 'Restart level', exact: true }).click()
  await expect(screen.locator('button:visible:not(.fullscreen-a11y-pause)')).toHaveCount(0)
  await pauseFromGamePanel(canvas, touch)
  await screen.getByRole('button', { name: 'Exit fullscreen', exact: true }).click()
  await expect(screen).not.toHaveClass(/is-fullscreen/)
})

test('fullscreen waits for panel gestures to finish and recovers from cancellation', async ({ page }, testInfo) => {
  test.skip(process.env.RUN_PRIVATE_GAME_TESTS !== '1', 'Requires local, untracked original game files')
  test.setTimeout(60_000)
  const files = (await readdir(resolve('dos/lemmings'))).filter(name => name.toLowerCase().endsWith('.dat'))
    .map(name => resolve('dos/lemmings', name))
  await page.goto('/')
  await page.locator('input[type=file]').first().setInputFiles(files)
  await page.getByRole('link', { name: 'Play Lemmings' }).click()
  await page.getByRole('button', { name: 'Start level' }).click()
  await page.getByRole('button', { name: 'Fullscreen', exact: true }).click()
  const canvas = page.getByLabel('Lemmings level. Use the Move view buttons, keyboard arrows, or drag to move the view.')
  const screen = page.locator('.game-screen')
  const paused = screen.getByRole('region', { name: 'Paused' })

  const pausePosition = await gamePanelPosition(canvas, 10)
  await page.mouse.move(pausePosition.x, pausePosition.y)
  await page.mouse.down()
  await expect(paused).toBeHidden()
  await page.mouse.up()
  await expect(paused).toBeVisible()
  await paused.getByRole('button', { name: 'Resume' }).click()

  const nukePosition = await gamePanelPosition(canvas, 11)
  await page.mouse.move(nukePosition.x, nukePosition.y)
  await page.mouse.down()
  await expect(screen.getByRole('button', { name: 'Confirm nuke' })).toBeHidden()
  await page.mouse.up()
  await expect(screen.getByRole('button', { name: 'Confirm nuke' })).toBeVisible()
  await screen.getByRole('button', { name: 'Cancel', exact: true }).click()

  if (testInfo.project.name.startsWith('android-')) {
    const session = await page.context().newCDPSession(page)
    const position = await gamePanelPosition(canvas, 10)
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [position] })
    await expect(paused).toBeHidden()
    await session.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
    // A cancelled pointer still leaves the paused game recoverable.
    await expect(paused).toBeVisible()
    await paused.getByRole('button', { name: 'Resume' }).tap()
    await session.detach()
  }

  // Finishing a level must bring controls back without floating buttons during play.
  await pressGamePanel(canvas, testInfo.project.name.startsWith('android-'), 11)
  await screen.getByRole('button', { name: 'Confirm nuke' }).click()
  await expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible({ timeout: 20_000 })
  await screen.getByRole('button', { name: 'Try again' }).click()
  await expect(screen.getByRole('button', { name: 'Start level' })).toBeVisible()
  await screen.getByRole('button', { name: 'Exit fullscreen', exact: true }).click()
  await expect(screen).not.toHaveClass(/is-fullscreen/)
})

test('offers an escapable expanded view when native fullscreen is unavailable', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Element.prototype, 'requestFullscreen', { configurable: true, value: undefined })
  })
  await page.goto('/game/0')
  await page.getByRole('button', { name: 'Fullscreen', exact: true }).click()
  const game = page.locator('.game-screen')
  await expect(game).toHaveClass(/is-fullscreen/)
  // Expanded fullscreen must also remove the obscured page controls from
  // keyboard navigation and the accessibility tree.
  await expect(page.locator('.game-header')).toHaveAttribute('inert', '')
  await expect(page.locator('.level-navigation')).toHaveAttribute('inert', '')
  await page.locator('.level-navigation a').evaluate((link: HTMLAnchorElement) => link.focus())
  await expect(page.locator('.level-navigation a')).not.toBeFocused()
  await expect(page.getByRole('status').filter({ hasText: 'Expanded view (browser fullscreen unavailable)' })).toBeVisible()
  const rect = await game.boundingBox()
  const viewport = page.viewportSize()!
  expect(rect!.x).toBe(0)
  expect(rect!.y).toBe(0)
  expect(rect!.width).toBe(viewport.width)
  expect(rect!.height).toBe(viewport.height)
  await page.keyboard.press('Escape')
  await expect(game).not.toHaveClass(/is-fullscreen/)
  await expect(page.locator('.game-header')).not.toHaveAttribute('inert', '')
  await expect(page.getByRole('link', { name: 'Level selection' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Fullscreen', exact: true })).toHaveAttribute('aria-pressed', 'false')
  expect(await page.evaluate(() => document.body.style.overflow)).not.toBe('hidden')
  await page.getByRole('button', { name: 'Fullscreen', exact: true }).click()
  await page.getByRole('button', { name: 'Exit fullscreen', exact: true }).click()
  await page.getByRole('link', { name: 'Level selection' }).click()
  await expect(page.getByRole('heading', { name: "Let's get them home." })).toBeVisible()
  expect(await page.evaluate(() => document.body.style.overflow)).not.toBe('hidden')
})

test('keeps pause and skill controls usable in expanded view in portrait and landscape', async ({ page }, testInfo) => {
  test.skip(process.env.RUN_PRIVATE_GAME_TESTS !== '1', 'Requires local, untracked original game files')
  test.setTimeout(60_000)
  await page.addInitScript(() => {
    Object.defineProperty(Element.prototype, 'requestFullscreen', { configurable: true, value: undefined })
  })
  const directory = resolve('dos/lemmings')
  const files = (await readdir(directory)).filter(name => name.toLowerCase().endsWith('.dat'))
    .map(name => resolve(directory, name))
  await page.goto('/')
  await page.locator('input[type=file]').first().setInputFiles(files)
  await page.getByRole('link', { name: 'Play Lemmings' }).click()
  await page.getByRole('button', { name: 'Start level' }).click()
  await page.getByRole('button', { name: 'Fullscreen', exact: true }).click()
  const canvas = page.getByLabel('Lemmings level. Use the Move view buttons, keyboard arrows, or drag to move the view.')
  const screen = page.locator('.game-screen')
  for (const size of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
    await page.setViewportSize(size)
    await expect(screen.locator('button:visible:not(.fullscreen-a11y-pause)')).toHaveCount(0)
    await pauseFromGamePanel(canvas, testInfo.project.name.startsWith('android-'))
    await expect(page.getByRole('region', { name: 'Paused' })).toBeVisible()
    await page.getByRole('button', { name: /^Dig\b/ }).click()
    await expect(page.locator('.skill-button').filter({ hasText: 'Dig' })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('region', { name: 'Paused' })).toBeVisible()
    await page.getByRole('button', { name: 'Resume', exact: true }).click()
    await expect(screen.locator('button:visible:not(.fullscreen-a11y-pause)')).toHaveCount(0)
    const box = await canvas.boundingBox()
    expect(box!.y + box!.height).toBeLessThanOrEqual(size.height)
  }
  await pauseFromGamePanel(canvas, testInfo.project.name.startsWith('android-'))
  await page.getByRole('button', { name: 'Show a hint', exact: true }).click()
  await expect(page.locator('.hints li')).toHaveCount(1)
  await page.getByRole('button', { name: 'Another hint', exact: true }).click()
  await expect(page.locator('.hints li')).toHaveCount(2)
  await page.getByRole('button', { name: 'Exit fullscreen', exact: true }).click()
  await expect(screen).not.toHaveClass(/is-fullscreen/)
})

test('fullscreen playing state has valid pause button ARIA attributes and no axe aria-valid-attr-value violations', async ({ page }) => {
  const syntheticFiles = REQUIRED_LEMMINGS_FILES.map(name => ({
    name,
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(syntheticDosData(name, 0)),
  }))
  await page.goto('/')
  await page.locator('input[type=file]').first().setInputFiles(syntheticFiles)
  await expect(page.getByRole('link', { name: 'Play Lemmings' })).toBeVisible()
  await page.goto('/game/1?group=0&level=0')

  const start = page.getByRole('button', { name: 'Start level' })
  await expect(start).toBeEnabled()
  await start.click()

  const toolbarPause = page.getByRole('button', { name: 'Pause', exact: true })
  await expect(toolbarPause).toHaveAttribute('aria-expanded', 'false')
  await expect(toolbarPause).not.toHaveAttribute('aria-controls')

  await page.getByRole('button', { name: 'Fullscreen', exact: true }).click()
  await expect(page.locator('.game-screen')).toHaveClass(/is-fullscreen/)

  const fullscreenPause = page.locator('button.fullscreen-a11y-pause')
  await expect(fullscreenPause).toHaveCount(1)
  await expect(fullscreenPause).toHaveAttribute('aria-expanded', 'false')
  await expect(fullscreenPause).not.toHaveAttribute('aria-controls')
  await expect(page.locator('#pause-menu')).toHaveCount(0)

  const axeResults = await new AxeBuilder({ page })
    .withRules(['aria-valid-attr-value'])
    .analyze()
  expect(axeResults.violations).toEqual([])
})
