import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { launch } from './service.mjs'

// Exercise the exported app entirely offline. All network requests are fulfilled by the fixture.
for (const width of [390, 1240]) {
  test(
    'offline personal web: browser control at ' + width,
    { skip: !process.env.TIMIFI_TEST_WEB },
    async (t) => {
      const folder = resolve(process.env.TIMIFI_TEST_WEB)
      const app = await launch({ address: () => ({ port: 1 }) })
      t.after(() => app.close())
      const ctx = await app.newContext({
        viewport: { width, height: 844 },
        hasTouch: width < 500,
        serviceWorkers: 'block',
      })
      const me = {
        assistant: 'تیمیفی',
        store: 'آزمایش',
        scope: 'test',
        chat: true,
        voice: false,
        shortcuts: [],
        preferences: {
          revision: 1,
          values: {
            accent: 'iris',
            fontSize: 'medium',
            enterToSend: true,
            replyStyle: 'balanced',
            tone: 'friendly',
            language: 'auto',
            context: true,
          },
        },
      }
      const page = await ctx.newPage()
      const events = [],
        errors = []
      page.on('pageerror', (e) => errors.push(e.message.slice(0, 150)))
      page.setDefaultTimeout(4500)
      let state = { live: false, saved: [] }
      const image = Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600"></svg>',
      ).toString('base64')
      await ctx.route('**/*', async (r) => {
        const url = new URL(r.request().url())
        if (url.hostname !== 'ui.invalid') return r.abort()
        const path = url.pathname.replace(/^\/personal\//, '')
        if (path === 'v1/browser') {
          const body = r.request().postDataJSON()
          events.push(body.op)
          if (body.op === 'open')
            state = {
              ...state,
              live: true,
              origin: 'https://example.org',
              id: 'a'.repeat(32),
              rev: 'b'.repeat(32),
              width: body.mobile ? 412 : 1080,
              height: body.mobile ? 660 : 690,
            }
          if (body.op === 'share') state.shared = true
          return r.fulfill({
            json: {
              ...state,
              ...(['frame', 'tap', 'text'].includes(body.op) ? { image } : {}),
              keyboard: body.op === 'tap' ? 'keyboard' : '',
            },
          })
        }
        if (path.startsWith('v1/')) {
          const json =
            {
              'v1/pair': { token: 'fake', me },
              'v1/me': me,
              'v1/jobs': [],
              'v1/mcp': { links: [], revision: 0 },
              'v1/watches': { items: [], subscribed: false },
            }[path] || {}
          return r.fulfill({ json })
        }
        const file = resolve(folder, path || 'index.html')
        if (!file.startsWith(folder + sep)) return r.abort()
        if (path.endsWith('.js'))
          return r.fulfill({
            contentType: 'application/javascript',
            body: readFileSync(file, 'utf8').replaceAll(
              'https://timifi.ir/personal',
              'https://ui.invalid/personal',
            ),
          })
        return r.fulfill({ path: file })
      })
      const choose = (name) => page.getByText(name, { exact: true }).last().click()
      try {
        await page.goto('https://ui.invalid/personal/')
        const pin = page.getByLabel('کد ورود', { exact: true })
        await pin.fill('12345678')
        await pin.press('Enter')
        await page.getByRole('button', { name: 'تنظیمات', exact: true }).click()
        await choose('مرورگر من')
        await page.getByLabel('نشانی سایت').fill('example.org')
        await choose('باز کردن سایت')
        await page.getByText('سایت باز است', { exact: true }).waitFor()
        assert.deepEqual(events, ['info', 'open'])
        await choose('ورود یا کنترل دستی')
        const screen = page.getByLabel('صفحهٔ زندهٔ example.org', { exact: true })
        await screen.waitFor()
        const rect = await screen.boundingBox()
        assert.ok(rect.width > 225 && rect.x >= 0 && rect.x + rect.width <= width + 2)
        if (width < 500) await screen.tap({ position: { x: 52, y: 50 } })
        else await screen.click({ position: { x: 52, y: 50 } })
        const field = page.getByLabel('ورودی مستقیم سایت')
        await field.fill('sample')
        assert.equal(await field.getAttribute('type'), 'password')
        await choose('درج در سایت')
        await choose('اتصال به گفتگو')
        await page.getByText('example.org', { exact: true }).waitFor()
        assert.ok(events.includes('text') && events.includes('share'))
        assert.deepEqual(errors, [])
      } catch (e) {
        console.log(width, events, errors, (await page.locator('body').innerText()).slice(-255))
        throw e
      }
    },
  )
}
