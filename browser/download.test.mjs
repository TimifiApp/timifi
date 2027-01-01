import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

test('download page and release history', { skip: !process.env.TIMIFI_TEST_SITE }, async (t) => {
  const app = await chromium.launch({
    executablePath: process.env.TIMIFI_CHROME || '/opt/google/chrome/chrome',
    headless: true,
  })
  t.after(() => app.close())
  for (const en of [false, true]) {
    const ctx = await app.newContext({
      timezoneId: en ? 'Europe/London' : 'Asia/Tehran',
      reducedMotion: 'reduce',
    })
    const page = await ctx.newPage()
    const errors = []
    page.setDefaultTimeout(4800)
    page.on('pageerror', (err) => errors.push(err.message))
    const origin = 'https://site.invalid'
    let feed = { version: '0.2.6', versionCode: 9, bytes: 57900649, sha256: 'a'.repeat(64) }
    await page.route('**/*', (r) => {
      const u = new URL(r.request().url())
      if (u.origin !== origin) return r.abort()
      if (u.pathname === '/downloads/android/latest.json')
        return feed ? r.fulfill({ json: feed }) : r.fulfill({ status: 503 })
      const path = fileURLToPath(
        new URL(
          '../site/public' + u.pathname + (u.pathname.endsWith('/') ? 'index.html' : ''),
          import.meta.url,
        ),
      )
      return existsSync(path) ? r.fulfill({ path }) : r.fulfill({ status: 404 })
    })
    await page.goto(origin + '/')
    const prefix = en ? '/en/' : '/'
    await page.waitForURL(origin + prefix)
    await page.locator('.get-app').click()
    await page.waitForURL(origin + prefix + 'download/')
    await page.locator('.featured').waitFor()
    assert.equal(await page.locator('details').count(), 7)
    assert.equal(await page.locator('details a').count(), 0)
    assert.equal(await page.locator('a[download]').count(), 1)
    assert.match(
      await page.locator('.apk').getAttribute('href'),
      /^\/downloads\/android\/latest\/Timifi\.apk\?v=/,
    )
    await page.evaluate(() => document.fonts.ready)
    for (const width of [1280, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 910 })
      for (const colorScheme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme })
        await page.waitForSelector('html[data-theme="' + colorScheme + '"]')
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
          0,
        )
        if (process.env.TIMIFI_TEST_CAPTURE && width !== 768 && width !== 320)
          await page.screenshot({
            path:
              process.env.TIMIFI_TEST_CAPTURE +
              '/dl-' +
              (en ? 'en' : 'fa') +
              '-' +
              width +
              '-' +
              colorScheme +
              '.png',
            fullPage: true,
          })
      }
      assert.equal(
        await page
          .locator('details[open] summary')
          .evaluate((el) => getComputedStyle(el, '::after').content),
        'none',
      )
      if (width === 1280) {
        await page.locator('.scan').click()
        await page.locator('dialog img').evaluate((el) => el.decode())
        await page.keyboard.press('Escape')
      }
    }
    await page.locator('.toggle').click()
    assert.equal(await page.locator('details[open]').count(), 7)
    await page.locator('.toggle').click()
    assert.equal(await page.locator('details[open]').count(), 0)
    await page.locator('summary').last().click()
    assert.equal(await page.locator('details[open]').count(), 1)
    await page.locator('.appearance').click()
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'light')
    feed = { ...feed, versionCode: 10, version: '0.2.7' }
    await page.reload()
    await page.waitForSelector('.apk[aria-label]')
    assert.equal(await page.locator('.featured').count(), 0)
    assert.ok((await page.locator('.meta').innerText()).includes(en ? '0.2.7' : '۰.۲.۷'))
    feed = null
    await page.reload()
    assert.equal(
      await page.locator('.apk').getAttribute('href'),
      '/downloads/android/latest/Timifi.apk',
    )
    await page.locator('.language').click()
    await page.waitForURL(origin + (en ? '/download/?lang=fa' : '/en/download/?lang=en'))
    assert.deepEqual(errors, [])
    await ctx.close()
  }
})
