import { readdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { expect, test } from '@playwright/test'

test('exposes route titles, top-level landmarks, and toolbar group semantics', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveTitle('Level selection - Lemmings TS')

  await expect(page.getByRole('banner')).toHaveCount(1)
  await expect(page.getByRole('main')).toHaveCount(1)
  await expect(page.getByRole('contentinfo')).toHaveCount(1)
  await expect(page.locator('main header')).toHaveCount(0)
  await expect(page.locator('main footer')).toHaveCount(0)
  await expect(page.locator('main .hero')).toHaveCount(1)

  await page.goto('/game/1?group=0&level=0')
  await expect(page.getByRole('banner')).toHaveCount(1)
  await expect(page.getByRole('main')).toHaveCount(1)
  await expect(page.getByRole('navigation', { name: 'Level navigation' })).toHaveCount(1)
  await expect(page.locator('main header')).toHaveCount(0)
  await expect(page.locator('main nav')).toHaveCount(0)
  await expect(page.locator('main .game-screen')).toHaveCount(1)

  const toolbar = page.getByRole('group', { name: 'Level controls' })
  await expect(toolbar).toBeVisible()
  await expect(toolbar).toHaveClass(/game-toolbar/)

  await page.getByRole('link', { name: 'Level selection' }).click()
  await expect(page).toHaveTitle('Level selection - Lemmings TS')
})

test('updates document.title with active level name and difficulty group across level changes', async ({ page }) => {
  test.skip(process.env.RUN_PRIVATE_GAME_TESTS !== '1', 'Requires local, untracked original game files')
  const files = (await readdir(resolve('dos/lemmings')))
    .filter(name => name.toLowerCase().endsWith('.dat'))
    .map(name => resolve('dos/lemmings', name))

  await page.goto('/')
  await expect(page).toHaveTitle('Level selection - Lemmings TS')
  await page.locator('input[type=file]').first().setInputFiles(files)
  await page.getByRole('link', { name: 'Play Lemmings' }).click()

  await expect(page.getByRole('heading', { name: 'Just dig!' })).toBeVisible()
  await expect(page).toHaveTitle('Just dig! - Fun Level 1 - Lemmings TS')

  await page.getByRole('button', { name: 'Next level' }).click()
  await expect(page).toHaveTitle(/Fun Level 2 - Lemmings TS$/)
  await expect(page).not.toHaveTitle('Just dig! - Fun Level 1 - Lemmings TS')

  await page.getByRole('link', { name: 'Level selection' }).click()
  await expect(page).toHaveTitle('Level selection - Lemmings TS')
})
