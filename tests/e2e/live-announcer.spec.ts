import { expect, test } from '@playwright/test'

test.describe('shared persistent live-region announcer', () => {
  test('mounts persistent polite and assertive regions on Home and announces file and backup actions without shifting focus', async ({ page }) => {
    await page.goto('/')

    const polite = page.locator('.live-announcer [role="status"][aria-live="polite"][aria-atomic="true"]')
    const assertive = page.locator('.live-announcer [role="alert"][aria-live="assertive"][aria-atomic="true"]')
    await expect(polite).toHaveCount(1)
    await expect(assertive).toHaveCount(1)

    // Trigger invalid DOS import and verify polite live-region update without moving focus.
    const exportButton = page.getByRole('button', { name: 'Export backup' })
    await exportButton.focus()
    await page.locator('input[type=file]').first().setInputFiles({
      name: 'main.dat',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from('synthetic'),
    })
    await expect(polite).toContainText('Missing files:')
    await expect(exportButton).toBeFocused()
    // Visual banner must not carry role="status" or aria-live.
    const visualBanner = page.locator('.status-message').filter({ hasText: 'Missing files:' })
    await expect(visualBanner).toBeVisible()
    await expect(visualBanner).not.toHaveAttribute('role', /.+/)
    await expect(visualBanner).not.toHaveAttribute('aria-live', /.+/)

    // Trigger backup export twice and verify repeated identical message re-announces without shifting focus.
    await exportButton.click()
    await expect(polite).toContainText('Progress backup downloaded. Your game files were not included.')
    await expect(exportButton).toBeFocused()

    // Observe DOM mutations on the polite region when clicking Export backup a second time.
    await polite.evaluate(node => {
      const records: string[] = []
      ;(window as unknown as { __liveMutations: string[] }).__liveMutations = records
      const observer = new MutationObserver(() => records.push(node.textContent ?? ''))
      observer.observe(node, { childList: true, characterData: true, subtree: true })
    })
    await exportButton.click()
    await expect.poll(() =>
      page.evaluate(() => (window as unknown as { __liveMutations: string[] }).__liveMutations),
    ).toEqual(expect.arrayContaining(['', 'Progress backup downloaded. Your game files were not included.']))
    await expect(exportButton).toBeFocused()

    // Trigger backup restore and verify confirmation announcement without moving focus.
    const licenceLink = page.getByRole('link', { name: 'Source and licences' })
    await licenceLink.focus()
    const validBackup = JSON.stringify({
      format: 'lemmings-progress',
      version: 1,
      progress: [],
      settings: { speed: 1, musicEnabled: false, soundEnabled: false },
      lastLevel: null,
    })
    await page.locator('input[accept=".json,application/json"]').setInputFiles({
      name: 'lemmings-progress.json',
      mimeType: 'application/json',
      buffer: Buffer.from(validBackup),
    })
    await expect(polite).toContainText('Progress and settings restored. Your game files were not changed.')
    await expect(licenceLink).toBeFocused()
  })

  test('mounts persistent live regions on Game view and announces errors and zoom controls without shifting focus', async ({ page }) => {
    await page.goto('/game/1?group=0&level=0')

    const polite = page.locator('.live-announcer [role="status"][aria-live="polite"][aria-atomic="true"]')
    const assertive = page.locator('.live-announcer [role="alert"][aria-live="assertive"][aria-atomic="true"]')
    await expect(polite).toHaveCount(1)
    await expect(assertive).toHaveCount(1)

    // Without game files, loading fails and announces via the persistent assertive region.
    await expect(assertive).toContainText(/missing|Could not load/i)
    const visualError = page.locator('.notice.error').first()
    await expect(visualError).toBeVisible()
    await expect(visualError).not.toHaveAttribute('role', /.+/)
    await expect(visualError).not.toHaveAttribute('aria-live', /.+/)

    // Trigger Zoom in, Zoom out, and repeat Zoom in to verify polite updates and repeat detection without moving focus.
    const zoomIn = page.getByRole('button', { name: 'Zoom in' })
    const zoomOut = page.getByRole('button', { name: 'Zoom out' })
    await zoomIn.focus()
    await zoomIn.click()
    await expect(polite).toContainText(/Zoom \d+%/)
    await expect(zoomIn).toBeFocused()

    await polite.evaluate(node => {
      const records: string[] = []
      ;(window as unknown as { __zoomMutations: string[] }).__zoomMutations = records
      const observer = new MutationObserver(() => records.push(node.textContent ?? ''))
      observer.observe(node, { childList: true, characterData: true, subtree: true })
    })
    await zoomOut.click()
    await expect.poll(() =>
      page.evaluate(() => (window as unknown as { __zoomMutations: string[] }).__zoomMutations),
    ).toEqual(expect.arrayContaining(['', expect.stringMatching(/Zoom \d+%/)]))
    await expect(zoomOut).toBeFocused()
  })

  test('clears queued and displayed route-specific announcements when navigating away', async ({ page }) => {
    await page.goto('/game/1?group=0&level=0')

    const polite = page.locator('.live-announcer [role="status"][aria-live="polite"][aria-atomic="true"]')
    const assertive = page.locator('.live-announcer [role="alert"][aria-live="assertive"][aria-atomic="true"]')
    await expect(assertive).toContainText(/missing|Could not load/i)

    // Queue a debounced zoom status and immediately navigate back to Home before it fires.
    const zoomIn = page.getByRole('button', { name: 'Zoom in' })
    const levelSelectionLink = page.getByRole('link', { name: 'Level selection' }).last()
    await zoomIn.click()
    await levelSelectionLink.click()

    await expect(page).toHaveURL(/\/$/)
    // Wait past the 180ms control debounce and next animation frame.
    await page.waitForTimeout(300)
    await expect(assertive).toHaveText('')
    await expect(polite).not.toContainText(/Zoom \d+%/)
  })
})
