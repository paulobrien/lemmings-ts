import { expect, test } from '@playwright/test'

test('scopes warning and focus tokens to light Windows panels while keeping dark-surface focus intact', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('lemmings.game-mode.v1', 'windows')
  })
  await page.goto('/game/1?group=0&level=0')

  const main = page.locator('main.game-page.windows-mode')
  await expect(main).toBeVisible()

  // Verify semantic Windows tokens are defined on :root and dark-surface root tokens remain unchanged.
  const rootTokens = await page.evaluate(() => {
    const css = getComputedStyle(document.documentElement)
    return {
      focus: css.getPropertyValue('--color-focus').trim(),
      warning: css.getPropertyValue('--color-warning').trim(),
      windowsFocus: css.getPropertyValue('--color-windows-focus').trim(),
      windowsWarning: css.getPropertyValue('--color-windows-warning').trim(),
    }
  })
  expect(rootTokens).toEqual({
    focus: '#f2ce7d',
    warning: '#f9e3b3',
    windowsFocus: '#10376c',
    windowsWarning: '#5c2b00',
  })

  // Verify .windows-mode .game-toolbar overrides --color-focus and --color-warning.
  const toolbar = page.locator('.windows-mode .game-toolbar')
  await expect(toolbar).toBeVisible()
  const toolbarTokens = await toolbar.evaluate(element => {
    const css = getComputedStyle(element)
    return {
      background: css.backgroundColor,
      focus: css.getPropertyValue('--color-focus').trim(),
      warning: css.getPropertyValue('--color-warning').trim(),
    }
  })
  expect(toolbarTokens).toEqual({
    background: 'rgb(192, 192, 192)',
    focus: '#10376c',
    warning: '#5c2b00',
  })

  // Keyboard focus inside .game-toolbar (button and select) uses #10376c outline.
  const zoomOut = toolbar.getByRole('button', { name: 'Zoom out' })
  await zoomOut.focus()
  await page.keyboard.press('Tab') // moves focus to Zoom in with :focus-visible active
  const zoomIn = toolbar.getByRole('button', { name: 'Zoom in' })
  await expect(zoomIn).toBeFocused()
  expect(await zoomIn.evaluate(el => getComputedStyle(el).outlineColor)).toBe('rgb(16, 55, 108)')

  const speedSelect = toolbar.getByLabel('Speed')
  await speedSelect.focus()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Tab')
  await expect(speedSelect).toBeFocused()
  expect(await speedSelect.evaluate(el => getComputedStyle(el).outlineColor)).toBe('rgb(16, 55, 108)')

  // Dark-surface controls (.game-header, canvas, .level-navigation) retain #f2ce7d outline.
  const soundButton = page.locator('.game-header').getByRole('button', { name: /Sound/ })
  await soundButton.focus()
  await page.keyboard.press('Tab') // moves focus to canvas with :focus-visible active
  const canvas = page.locator('canvas')
  await expect(canvas).toBeFocused()
  expect(await canvas.evaluate(el => getComputedStyle(el).outlineColor)).toBe('rgb(242, 206, 125)')

  await page.keyboard.press('Shift+Tab')
  await expect(soundButton).toBeFocused()
  expect(await soundButton.evaluate(el => getComputedStyle(el).outlineColor)).toBe('rgb(242, 206, 125)')

  const levelSelectionLink = page.locator('.level-navigation .pause-link')
  await levelSelectionLink.focus()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Shift+Tab')
  await expect(levelSelectionLink).toBeFocused()
  expect(await levelSelectionLink.evaluate(el => getComputedStyle(el).outlineColor)).toBe('rgb(242, 206, 125)')

  // Verify scoped CSS rules apply to .skill-section (.interaction-notice) and .pause-menu (.pause-link, button)
  // even when game files are not loaded by mounting matching DOM nodes inside .game-controls with the same scope attribute.
  const panelComputed = await page.evaluate(() => {
    const controls = document.querySelector('.game-controls')!
    const scopeAttr = Array.from(controls.attributes).find(attr => attr.name.startsWith('data-v-'))!.name

    const skillSection = document.createElement('section')
    skillSection.className = 'skill-section'
    skillSection.setAttribute(scopeAttr, '')
    const notice = document.createElement('p')
    notice.className = 'interaction-notice'
    notice.setAttribute(scopeAttr, '')
    notice.textContent = 'Nuke will bomb all lemmings. Press Confirm nuke to proceed.'
    const skillBtn = document.createElement('button')
    skillBtn.type = 'button'
    skillBtn.setAttribute(scopeAttr, '')
    skillBtn.textContent = 'Nuke'
    skillSection.append(skillBtn, notice)

    const pauseMenu = document.createElement('section')
    pauseMenu.className = 'pause-menu'
    pauseMenu.setAttribute(scopeAttr, '')
    const pauseLink = document.createElement('a')
    pauseLink.className = 'pause-link'
    pauseLink.href = '#test'
    pauseLink.setAttribute(scopeAttr, '')
    pauseLink.textContent = 'Level selection'
    pauseMenu.append(pauseLink)

    controls.append(skillSection, pauseMenu)
    try {
      const noticeCss = getComputedStyle(notice)
      const skillSectionCss = getComputedStyle(skillSection)
      const pauseMenuCss = getComputedStyle(pauseMenu)
      return {
        noticeColor: noticeCss.color,
        skillSectionBg: skillSectionCss.backgroundColor,
        skillSectionFocus: skillSectionCss.getPropertyValue('--color-focus').trim(),
        pauseMenuBg: pauseMenuCss.backgroundColor,
        pauseMenuFocus: pauseMenuCss.getPropertyValue('--color-focus').trim(),
        pauseMenuWarning: pauseMenuCss.getPropertyValue('--color-warning').trim(),
      }
    } finally {
      skillSection.remove()
      pauseMenu.remove()
    }
  })
  expect(panelComputed).toEqual({
    noticeColor: 'rgb(92, 43, 0)',
    skillSectionBg: 'rgb(192, 192, 192)',
    skillSectionFocus: '#10376c',
    pauseMenuBg: 'rgb(192, 192, 192)',
    pauseMenuFocus: '#10376c',
    pauseMenuWarning: '#5c2b00',
  })
})

test('preserves DOS mode warning and focus tokens unchanged', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('lemmings.game-mode.v1', 'dos')
  })
  await page.goto('/game/1?group=0&level=0')

  const main = page.locator('main.game-page')
  await expect(main).toBeVisible()
  await expect(main).not.toHaveClass(/windows-mode/)

  const toolbar = page.locator('.game-toolbar')
  const toolbarTokens = await toolbar.evaluate(element => {
    const css = getComputedStyle(element)
    return {
      focus: css.getPropertyValue('--color-focus').trim(),
      warning: css.getPropertyValue('--color-warning').trim(),
    }
  })
  expect(toolbarTokens).toEqual({
    focus: '#f2ce7d',
    warning: '#f9e3b3',
  })

  const zoomOut = toolbar.getByRole('button', { name: 'Zoom out' })
  await zoomOut.focus()
  await page.keyboard.press('Tab')
  const zoomIn = toolbar.getByRole('button', { name: 'Zoom in' })
  await expect(zoomIn).toBeFocused()
  expect(await zoomIn.evaluate(el => getComputedStyle(el).outlineColor)).toBe('rgb(242, 206, 125)')
})
