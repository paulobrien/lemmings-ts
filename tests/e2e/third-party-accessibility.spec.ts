import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

test.describe('third-party licence page accessibility', () => {
  test('has no WCAG 2.2 AA target-size violations and meets 44px touch targets', async ({ page }) => {
    await page.goto('/third-party.html')
    await expect(page.getByRole('heading', { name: 'Source and licences' })).toBeVisible()

    const results = await new AxeBuilder({ page })
      .withTags(['wcag22aa'])
      .analyze()

    const targetSizeViolations = results.violations.filter(violation => violation.id === 'target-size')
    expect(targetSizeViolations).toEqual([])
    expect(results.violations).toEqual([])
    expect(results.passes.some(rule => rule.id === 'target-size')).toBe(true)

    const links = page.locator('main a')
    const count = await links.count()
    expect(count).toBeGreaterThanOrEqual(6)

    for (let i = 0; i < count; i++) {
      const box = await links.nth(i).boundingBox()
      expect(box).not.toBeNull()
      expect(box!.width).toBeGreaterThanOrEqual(44)
      expect(box!.height).toBeGreaterThanOrEqual(44)
    }

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    )
    expect(hasHorizontalOverflow).toBe(false)
  })

  test('has no target-size violations or horizontal overflow at 320x640', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await page.goto('/third-party.html')
    await expect(page.getByRole('heading', { name: 'Source and licences' })).toBeVisible()

    const results = await new AxeBuilder({ page })
      .withTags(['wcag22aa'])
      .analyze()

    expect(results.violations).toEqual([])
    expect(results.passes.some(rule => rule.id === 'target-size')).toBe(true)

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    )
    expect(hasHorizontalOverflow).toBe(false)
  })
})
