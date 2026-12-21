import { resolve } from 'node:path'
import { expect, test } from '@playwright/test'
import { build } from 'vite'

test('toolbar pan buttons meet 44px target size and document button and keyboard panning', async ({ page }) => {
  await page.goto('/game/1?group=0&level=0')
  const toolbar = page.locator('.game-toolbar')
  const leftButton = toolbar.getByRole('button', { name: 'Move view left' })
  const rightButton = toolbar.getByRole('button', { name: 'Move view right' })
  await expect(leftButton).toBeVisible()
  await expect(rightButton).toBeVisible()

  for (const button of [leftButton, rightButton]) {
    const box = await button.boundingBox()
    expect(box).not.toBeNull()
    expect(box!.height).toBeGreaterThanOrEqual(44)
    expect(box!.width).toBeGreaterThanOrEqual(44)
  }

  const canvas = page.getByLabel('Lemmings level. Use the Move view buttons, keyboard arrows, or drag to move the view.')
  await expect(canvas).toBeVisible()
  await expect(page.locator('#keyboard-instructions')).toContainText('Shift with arrow keys')
  await expect(page.locator('#keyboard-instructions')).toContainText('Move view left and Move view right')
})

test('keyboard shortcuts pan the real stage viewport in preview and zoomed active play', async ({ page }) => {
  const built = await build({
    configFile: false,
    logLevel: 'silent',
    build: {
      write: false,
      lib: {
        entry: {
          stage: resolve('src/game/view/stage.ts'),
          keyboard: resolve('src/game/view/keyboard-targeting.ts'),
        },
        formats: ['es'],
      },
    },
  })
  const output = Array.isArray(built) ? built[0] : built
  if (!('output' in output)) throw new Error('Could not build stage/keyboard fixture')
  const chunks = new Map(output.output.filter(item => item.type === 'chunk').map(item => [item.fileName, item.code]))
  await page.route('**/__pan_fixture/**', route => {
    const name = route.request().url().split('/__pan_fixture/')[1]
    const code = chunks.get(name)
    if (!code) return route.abort()
    return route.fulfill({ contentType: 'text/javascript', body: code })
  })

  await page.goto('/')
  const result = await page.evaluate(async () => {
    const stagePath = '/__pan_fixture/stage.js'
    const keyboardPath = '/__pan_fixture/keyboard.js'
    const { Stage } = await import(stagePath)
    const { KeyboardTargeting } = await import(keyboardPath)
    const canvas = document.createElement('canvas')
    canvas.width = 800
    canvas.height = 480
    canvas.tabIndex = 0
    document.body.append(canvas)

    const stage = new Stage(canvas, 2)
    const scene = stage.getGameDisplay()
    scene.initSize(1600, 160)
    const pixels = new Uint8ClampedArray(1600 * 160 * 4)
    for (let i = 0; i < pixels.length; i += 4) pixels.set([40, 120, 40, 255], i)
    scene.setBackground(pixels)
    stage.redraw()

    let viewportEvents = 0
    stage.onGameViewportChange.on(() => { viewportEvents++ })
    const announcements: string[] = []
    const targeting = new KeyboardTargeting(canvas, stage, () => null, () => undefined, (msg: string) => announcements.push(msg))

    const initial = stage.getGameViewport()
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }))
    const afterRight = stage.getGameViewport()
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }))
    const afterEnd = stage.getGameViewport()
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }))
    const afterHome = stage.getGameViewport()

    stage.zoomGame(4)
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true, bubbles: true, cancelable: true }))
    const afterDown = stage.getGameViewport()

    targeting.dispose()
    stage.dispose()
    canvas.remove()
    return { initial, afterRight, afterEnd, afterHome, afterDown, announcements, viewportEvents }
  })

  expect(result.initial).toMatchObject({ x: 0, width: 400, worldWidth: 1600, worldHeight: 160 })
  expect(result.afterRight?.x).toBe(200)
  expect(result.afterEnd?.x).toBe(1200)
  expect(result.afterHome?.x).toBe(0)
  expect(result.afterDown?.y).toBeGreaterThan(0)
  expect(result.viewportEvents).toBeGreaterThanOrEqual(4)
  expect(result.announcements).toContain('Moved to right edge of level.')
  expect(result.announcements).toContain('Moved to left edge of level.')
})
