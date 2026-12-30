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
      const page = await ctx.newPage()
      const shot = async (name) => {
        if (process.env.TIMIFI_TEST_CAPTURE)
          await page.screenshot({
            animations: 'disabled',
            path: resolve(process.env.TIMIFI_TEST_CAPTURE, name + '-' + width + '.png'),
          })
      }
      let jobs = []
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
        if (url.href === 'https://accounts.google.com/gsi/client')
          return r.fulfill({
            contentType: 'application/javascript',
            body: `window.google={accounts:{id:{initialize(options){this.options=options},renderButton(node){
           const button=document.createElement('button')
           button.innerText='Test Google'
           button.onclick=()=>this.options.callback({credential:'fixture'})
           node.appendChild(button)
         }}}}`,
          })
        if (url.hostname !== 'ui.invalid') return r.abort()
        const path = url.pathname.replace(/^\/personal\//, '')
        if (path === 'v1/browser') {
          const body = r.request().postDataJSON()
          events.push(body.op)
          if (body.op === 'open' || body.op === 'navigate')
            state = {
              ...state,
              live: true,
              origin: new URL(body.url).origin,
              shared: false,
              id: 'a'.repeat(32),
              rev: 'b'.repeat(32),
              width: body.mobile ? 412 : 1080,
              height: body.mobile ? 660 : 690,
            }
          if (body.op === 'share') state.shared = true
          if (body.op === 'sites')
            return r.fulfill({
              json: {
                ...state,
                pages: [],
                saved: [{ origin: 'https://example.org', until: Date.now() + 7000000 }],
              },
            })
          return r.fulfill({
            json: {
              ...state,
              ...(['frame', 'tap', 'text'].includes(body.op) ? { image } : {}),
              keyboard: body.op === 'tap' ? 'keyboard' : '',
            },
          })
        }
        if (path === 'v1/preferences') {
          const p = r.request().postDataJSON()
          assert.equal(p.revision, me.preferences.revision)
          me.preferences = { revision: p.revision + 1, values: { ...me.preferences.values, ...p.patch } }
          return r.fulfill({ json: me.preferences })
        }
        if (path === 'v1/jobs' && r.request().method() === 'POST') {
          const { room, id, input } = r.request().postDataJSON()
          const job = {
            room,
            id,
            input: input.text,
            created: Date.now(),
            status: 'done',
            version: 1,
            output: {
              text: 'ورود به سایت',
              browserOpen: true,
              browserTarget: 'https://my.example.org/',
              blocks: [],
            },
          }
          jobs = [job]
          return r.fulfill({ json: job })
        }
        if (path.startsWith('v1/')) {
          const json =
            {
              'v1/pair': { token: 'fake', me },
              'v1/login/google/options': { clientId: 'fixture', challenge: 'nonce' },
              'v1/login/google': {
                token: 'member',
                me: {
                  ...me,
                  member: true,
                  chat: false,
                  scope: 'new',
                  preferences: { ...me.preferences, revision: 0 },
                },
              },
              'v1/me': me,
              'v1/jobs': jobs,
              'v1/usage': {
                today: Date.now(),
                since: Date.now(),
                lifetime: {
                  input: 11689,
                  output: 105,
                  reasoning: 0,
                  cached: 300,
                  calls: 1,
                  measured: 1,
                },
                entries: [
                  {
                    date: Date.now(),
                    model: 'gpt-6.2-sol',
                    input: 11689,
                    output: 105,
                    cached: 300,
                    reasoning: 0,
                    calls: 1,
                    measured: 1,
                  },
                ],
              },
              'v1/sessions': {
                items: ['Safari · iPhone', 'Chrome · Windows'].map((label, i) => ({
                  id: String(i),
                  label,
                  current: i === 0,
                  mobile: i === 0,
                  seen: Date.now(),
                  created: Date.now() - 120000,
                  expires: Date.now() + 600000,
                })),
              },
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
        if (width < 850) await page.getByRole('button', { name: 'دستیار من', exact: true }).click()
        await page.getByLabel('نام دستیار', { exact: true }).fill('نوا')
        await page.getByLabel('عنوان دستیار', { exact: true }).fill('همیار روزانه')
        await choose('ذخیره تغییرات')
        await page.getByText('نام و عنوان دستیار ذخیره شد.').waitFor()
        assert.equal(me.preferences.values.assistantName, 'نوا')
        await shot('profile')
        if (width < 850) await page.getByLabel('برگشت', { exact: true }).click()
        await page.getByRole('button', { name: 'مصرف · Usage', exact: true }).click()
        await page.getByText('۱۱٬۷۹۴', { exact: true }).first().waitFor()
        await shot('usage')
        await choose('کل')
        await page.getByText('۱۱٬۷۹۴', { exact: true }).first().waitFor()
        if (width < 850) await page.getByLabel('برگشت', { exact: true }).click()
        await page.getByRole('button', { name: 'مدیریت نشست‌ها', exact: true }).click()
        await page.getByText('این دستگاه', { exact: true }).waitFor()
        await shot('devices')
        await choose('سایت‌های مرورگر')
        await page.getByText('example.org', { exact: true }).waitFor()
        await choose('۱ روز')
        await page.getByText('مدت نگهداری برای ذخیره‌های بعدی تغییر کرد.').waitFor()
        assert.equal(me.preferences.values.browserDays, '1')
        await shot('sites')
        await page.getByLabel('بستن تنظیمات', { exact: true }).click()
        await page.getByLabel('متن پیام', { exact: true }).waitFor()
        await shot('chat')
        await page.getByRole('button', { name: 'مرورگر من', exact: true }).click()
        await page.getByLabel('نشانی سایت').fill('example.org')
        await shot('web')
        assert.equal(await page.getByRole('button', { name: 'دستیار من', exact: true }).count(), 0)
        await choose('باز کردن سایت')
        await page.getByText('سایت باز است', { exact: true }).waitFor()
        await shot('live')
        assert.deepEqual(events, ['sites', 'info', 'open'])
        await page.getByText('ذخیرهٔ ورود تا ۱ روز').waitFor()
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
        await page.getByText('نوا', { exact: true }).first().waitFor()
        const composer = page.locator('textarea').last()
        await composer.fill('my.example.org رو باز کن تا لاگین کنم')
        await composer.press('Enter')
        await choose('باز کردن my.example.org')
        await page.getByLabel('صفحهٔ زندهٔ my.example.org', { exact: true }).waitFor()
        assert.ok(events.includes('navigate'))
        const other = await ctx.newPage()
        other.setDefaultTimeout(5000)
        other.on('pageerror', (e) => errors.push(e.message.slice(0, 150)))
        await other.addInitScript(() => {
          localStorage.clear()
          sessionStorage.clear()
        })
        await other.goto('https://ui.invalid/personal/')
        await other.getByText('Test Google').click()
        await other.getByLabel('نام دستیار', { exact: true }).waitFor()
        await other.getByLabel('عنوان دستیار', { exact: true }).waitFor()
        await other.close()
        assert.deepEqual(errors, [])
      } catch (e) {
        console.log(width, events, errors, (await page.locator('body').innerText()).slice(-255))
        throw e
      }
    },
  )
}
