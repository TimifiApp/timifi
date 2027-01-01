import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolve, sep } from 'node:path'
import { chromium } from 'playwright-core'
test(
  'Live call with synthetic microphone, mocked transport and no real account',
  { skip: !process.env.TIMIFI_TEST_LIVE },
  async (t) => {
    const app = await chromium.launch({
      executablePath: process.env.TIMIFI_CHROME || '/opt/google/chrome/chrome',
      headless: true,
      args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
    })
    t.after(() => app.close())
    const folder = resolve(process.env.TIMIFI_TEST_LIVE)
    const me = {
      scope: 'test',
      chat: true,
      voice: true,
      realtime: true,
      shortcuts: [],
      name: 'Demo',
      assistant: 'Timifi',
      modelChoices: ['gpt-6.2-sol'],
      preferences: {
        revision: 1,
        values: {
          userProfile: null,
          assistantName: 'تیمیفی',
          assistantTitle: 'دستیار شخصی',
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
    const page = await app.newPage({
      viewport: { width: 360, height: 780 },
      timezoneId: 'Asia/Tehran',
      colorScheme: 'dark',
      serviceWorkers: 'block',
    })
    page.setDefaultTimeout(6500)
    const errors = []
    let job, room, trigger
    const decisions = []
    const id = 'c82b40a1-f846-4ed8-9165-4198f4485510'
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route('**/*', (r) => {
      const url = new URL(r.request().url())
      if (url.host !== 'timifi.ir' || !url.pathname.startsWith('/personal/')) return r.abort()
      const path = url.pathname.slice(10)
      if (path === 'v1/live') {
        const body = r.request().postDataJSON()
        assert.equal(body.inlineReview, true)
        room = body.room
      }
      if (path === 'v1/jobs/' + id + '/decision') {
        decisions.push(r.request().postDataJSON())
        job = { ...job, status: 'done', output: { text: 'آماده شد', blocks: [] } }
        return r.fulfill({ json: job })
      }
      if (path === 'v1/jobs/' + id) return r.fulfill({ json: job })
      if (path.startsWith('v1/'))
        return r.fulfill({
          json:
            {
              'v1/pair': { token: 'fake', me },
              'v1/me': me,
              'v1/live': { ticket: 'one-use' },
              'v1/jobs': job ? [job] : [],
              'v1/watches': { items: [] },
            }[path] || {},
        })
      const file = resolve(folder, path || 'index.html')
      return file.startsWith(folder + sep) ? r.fulfill({ path: file }) : r.abort()
    })
    let frames = 0
    await page.routeWebSocket('**/v1/live', (ws) => {
      trigger = () => {
        const version = Date.now() + 300000
        job = {
          id,
          room,
          status: 'review',
          version,
          until: version,
          created: Date.now(),
          input: 'بررسی گزارش',
          output: {
            text: 'بررسی',
            blocks: [
              {
                type: 'mcpReview',
                browser: true,
                scoped: true,
                service: 'مرورگر',
                url: 'https://example.org',
                title: 'مشاهدهٔ گزارش',
                params: { page: 'one' },
              },
            ],
          },
        }
        ws.send(JSON.stringify({ type: 'working' }))
        ws.send(JSON.stringify({ type: 'review', data: id }))
        return version
      }
      ws.onMessage((data) => {
        if (data === 'one-use') return ws.send(JSON.stringify({ type: 'ready' }))
        if (data === 'mute') return
        assert.equal(Buffer.from(data, 'base64').length, 1920)
        if (++frames === 1)
          for (const msg of [
            { type: 'speech' },
            { type: 'wait' },
            { type: 'caption', data: 'سلام! صدات رو می‌شنوم.' },
            { type: 'audio', data: Buffer.alloc(4800).toString('base64') },
            { type: 'end' },
          ])
            ws.send(JSON.stringify(msg))
      })
    })
    const shot = async (name) => {
      if (process.env.TIMIFI_TEST_CAPTURE)
        await page.screenshot({
          path: resolve(process.env.TIMIFI_TEST_CAPTURE, 'qa-call-' + name + '.png'),
        })
    }
    try {
      await page.goto('https://timifi.ir/personal/')
      const pin = page.getByLabel('کد ورود', { exact: true })
      await pin.fill('12345678')
      await pin.press('Enter')
      const button = page.getByRole('button', { name: 'گفت‌وگوی زنده', exact: true })
      await button.waitFor()
      await shot('home')
      await page.getByRole('button', { name: 'گفتگوهای اخیر' }).click()
      await page.getByRole('button', { name: 'تنظیمات', exact: true }).waitFor()
      await page.waitForTimeout(350)
      await shot('sidebar')
      await page.getByRole('button', { name: 'تنظیمات', exact: true }).click()
      await page.getByRole('button', { name: 'دستیار من', exact: true }).waitFor()
      await page.getByLabel('بستن تنظیمات', { exact: true }).click()
      await button.click()
      assert.equal(await page.getByRole('button', { name: 'شروع', exact: true }).count(), 0)
      assert.equal(await page.getByText(/OpenRouter/i).count(), 0)
      await page.getByText('سلام! صدات رو می‌شنوم.').waitFor()
      await shot('talk')
      await page.getByLabel('قطع میکروفون', { exact: true }).click()
      await page.getByText('میکروفون خاموشه').waitFor()
      await page.getByLabel('روشن کردن میکروفون').click()
      const version = trigger()
      const approval = page.getByTestId('live-approval')
      await approval.waitFor()
      await shot('review')
      assert.deepEqual(decisions, [])
      await approval.getByRole('button', { name: /تأیید/ }).first().click()
      await approval.waitFor({ state: 'hidden' })
      assert.deepEqual(decisions, [{ approve: true, version }])
      await page.getByLabel('بستن گفت‌وگوی زنده').click()
      await button.waitFor()
      assert.ok(frames > 0)
      assert.deepEqual(errors, [])
    } catch (err) {
      await shot('fail')
      console.log(errors)
      throw err
    }
  },
)
