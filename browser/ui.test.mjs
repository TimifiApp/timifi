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
        timezoneId: 'Asia/Tehran',
        colorScheme: process.env.TIMIFI_TEST_DARK ? 'dark' : 'light',
        serviceWorkers: 'block',
      })
      let memory = {
        enabled: true,
        revision: 1,
        items: [
          { category: 'interest', id: 'f1', text: 'دوچرخه‌سواری رو دوست دارم.', manual: false },
          { category: 'tool', id: 'f2', text: 'گزارش‌ها در بخش تحلیل سایت هستند.', manual: false },
        ],
      }
      const me = {
        assistant: 'تیمیفی',
        browserAutoSave: true,
        name: 'آزمایش',
        scope: 'test',
        chat: true,
        voice: false,
        shortcuts: [],
        modelChoices: ['gpt-6.1-terra', 'gpt-6.2-sol', 'gpt-6.3-astra'],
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
      const page = await ctx.newPage()
      const shot = async (name) => {
        if (process.env.TIMIFI_TEST_CAPTURE)
          await page.screenshot({
            animations: 'disabled',
            path: resolve(process.env.TIMIFI_TEST_CAPTURE, name + '-' + width + '.png'),
          })
      }
      const now = Date.now()
      const today = Date.parse('2026-12-29T20:30:00Z')
      const sample = (date, n) => ({
        date,
        input: Math.floor(n * 0.78),
        output: n - Math.floor(n * 0.78),
        cached: 0,
        reasoning: 0,
        calls: n ? 1 : 0,
        measured: n ? 1 : 0,
      })
      const daily = Array.from({ length: 30 }, (_, i) =>
        sample(
          today - (29 - i) * 86400000,
          i < 23 ? 0 : [1013, 2130, 640, 1495, 2310, 1010, 3196][i - 23],
        ),
      )
      const hours = [
        0, 0, 0, 0, 0, 0, 33, 70, 286, 440, 250, 171, 189, 431, 312, 164, 516, 334, 0, 0, 0, 0, 0,
        0,
      ]
      const models = new Map()
      const usage = {
        recent: [
          {
            id: 'recent',
            request: 'demo',
            title: 'نمونهٔ گزارش مصرف',
            date: today + 3600000,
            model: 'gpt-6.2-sol',
            effort: 'medium',
            source: 'room',
            input: 136,
            output: 42,
            cached: 20,
            reasoning: 3,
          },
        ],
        today,
        now: today + 17.7 * 3600000,
        since: today - 6 * 86400000,
        daily,
        entries: daily.filter((b) => b.calls).map((b) => ({ ...b, model: 'gpt-6.2-sol' })),
        lifetime: { ...sample(today, 11794), calls: 7, measured: 7 },
        hourly: hours.map((n, i) => sample(today + i * 3600000, n)),
        weekly: [sample(today - 11 * 86400000, 3143), sample(today - 4 * 86400000, 8651)],
        monthly: [sample(today - 8 * 86400000, 11794)],
      }
      let jobs = [
        ['برنامه‌ریزی سفر به شیراز', 'روز اول را از باغ ارم شروع کنیم.', 0],
        ['ایده برای نام برند', 'چند اسم کوتاه و خوش‌آهنگ پیدا کردم.', 1],
        ['خلاصهٔ جلسهٔ تیم', 'سه تصمیم مهم جلسه را جدا کردم.', 2],
        ['مقایسهٔ دو لپ‌تاپ', 'برای کارهای روزمره، شارژدهی مدل دوم بهتر است.', 3],
        ['برنامهٔ تمرین هفتگی', 'برنامه را برای سه روز در هفته چیدم.', 4],
        ['معرفی کتاب برای تعطیلات', 'پنج داستان کوتاه و خواندنی دارم.', 10],
      ].map(([input, text, d], i) => ({
        id: 'sample-' + i,
        room: 'sample-room-' + i,
        input,
        status: 'done',
        created: now - d * 86400000 - 130000,
        version: 1,
        output: { text, blocks: [] },
      }))
      jobs[0].status = 'running'
      jobs[0].output = null
      const events = [],
        errors = []
      page.on('pageerror', (e) => errors.push(e.message.slice(0, 150)))
      page.setDefaultTimeout(4500)
      let state = { live: false, saved: [] }
      const site = await ctx.newPage()
      await site.setViewportSize({ width, height: 760 })
      await site.setContent(`<!doctype html><html dir="rtl" lang="fa"><meta charset="utf-8">
        <style>*{box-sizing:border-box}body{background:#f6f8fc;color:#223456;font:16px sans-serif;margin:0}header{display:flex;justify-content:space-between;background:white;border-bottom:1px solid #e5e9f0;padding:18px 6%}
        main{margin:12vh auto;padding:28px;width:min(390px,90%);background:white;border-radius:20px;box-shadow:0 10px 45px #2330550a}input,button{width:100%;border:1px solid #ccd4e4;border-radius:9px;font:inherit;padding:12px;margin:8px 0 18px}button{color:white;background:#345dce}p{color:#64748b;line-height:1.9;font-size:14px}</style>
        <header><b>سایت نمونه</b><span>۷۴۲۵</span></header><main><h2>به حساب خود وارد شوید</h2><p>این صفحه برای آزمایش مرورگر ساخته شده است.</p><label>نشانی ایمیل<input dir="ltr" placeholder="name@example.org"></label><button>ادامه</button></main></html>`)
      const image = (
        await site.screenshot({
          type: 'jpeg',
          path: process.env.TIMIFI_TEST_CAPTURE
            ? resolve(process.env.TIMIFI_TEST_CAPTURE, 'sample.jpg')
            : undefined,
        })
      ).toString('base64')
      await site.close()
      let mobile
      await ctx.route('**/*', async (r) => {
        const url = new URL(r.request().url())
        if (url.href === 'https://accounts.google.com/gsi/client?hl=en')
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
          if (['open', 'navigate', 'claim', 'share'].includes(body.op))
            assert.equal(body.remember, 'auto')
          if (body.op === 'open' || body.op === 'navigate') mobile = body.mobile
          if (body.op === 'open' || body.op === 'navigate')
            state = {
              ...state,
              live: true,
              origin: new URL(body.url).origin,
              shared: false,
              id: 'a'.repeat(32),
              rev: 'b'.repeat(32),
              mobile: body.mobile,
              width: body.viewport.width,
              height: body.viewport.height,
            }
          if (body.op === 'share') {
            state.shared = true
            if (body.resumeJob) {
              assert.equal(body.resumeJob, jobs[0].id)
              events.push('resumed')
              Object.assign(jobs[0], { status: 'queued', output: null, browsing: true })
              return r.fulfill({ json: { ...state, resumed: jobs[0] } })
            }
          }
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
              field:
                body.op === 'tap'
                  ? { id: 'query', secret: false, kind: 'text', label: 'نام کاربری' }
                  : undefined,
            },
          })
        }
        if (path.startsWith('v1/rooms/') && path.endsWith('/title')) {
          const { title } = r.request().postDataJSON()
          assert.equal(title, 'برنامهٔ تعطیلات')
          return r.fulfill({ json: { roomTitle: title, titleManual: true } })
        }
        if (path.startsWith('v1/rooms/') && path.endsWith('/folder')) {
          const job = jobs.find((j) => j.room === path.split('/')[2])
          const { folder } = r.request().postDataJSON()
          job.folder = folder
          return r.fulfill({ json: { folder } })
        }
        if (path.startsWith('v1/jobs/') && path.endsWith('/seen')) {
          const j = jobs.find((j) => j.id === path.split('/')[2])
          assert.equal(r.request().postDataJSON().unreadAt, j.unreadAt)
          delete j.unreadAt
          events.push('seen')
          return r.fulfill({ json: { seen: true } })
        }
        if (path === 'v1/login/google' && r.request().postDataJSON().returnKey === 'b'.repeat(64))
          return r.fulfill({ json: { handoff: 'a'.repeat(60) } })
        if (path.startsWith('v1/rooms/') && path.endsWith('/model')) {
          const value = models.get(path) ?? { choice: null, revision: 0 }
          if (r.request().method() === 'POST') {
            const { choice, revision } = r.request().postDataJSON()
            assert.equal(revision, value.revision)
            Object.assign(value, { choice, revision: revision + 1 })
            models.set(path, value)
          }
          return r.fulfill({
            json: {
              ...value,
              base: {
                modelChoice: me.preferences.values.modelChoice ?? 'gpt-6.2-sol',
                effort: me.preferences.values.effort ?? 'medium',
              },
            },
          })
        }
        if (path === 'v1/memory') {
          if (r.request().method() === 'POST') {
            const p = r.request().postDataJSON()
            assert.equal(p.revision, memory.revision)
            memory.revision++
            if (p.op === 'toggle') memory.enabled = p.enabled
            if (p.id) memory.items = memory.items.filter((i) => i.id !== p.id)
            if (p.op === 'save') memory.items.unshift({ ...p.item, id: p.id || 'f3', manual: true })
          }
          return r.fulfill({ json: memory })
        }
        if (path === 'v1/preferences') {
          const p = r.request().postDataJSON()
          assert.equal(p.revision, me.preferences.revision)
          me.preferences = {
            revision: p.revision + 1,
            values: { ...me.preferences.values, ...p.patch },
          }
          return r.fulfill({ json: me.preferences })
        }
        if (path === 'v1/jobs' && r.request().method() === 'POST') {
          const { room, id, input } = r.request().postDataJSON()
          const job = {
            room,
            id,
            input: input.text,
            created: now - 12000,
            completedAt: now,
            status: 'done',
            version: 1,
            output: {
              text: 'ورود به سایت',
              browserOpen: true,
              browserWait: true,
              browserTarget: 'https://my.example.org/',
              blocks: [],
            },
          }
          if (input.text === 'آزمون جدول') {
            job.roomTitle = 'مقایسهٔ بازده صندوق‌ها'
            job.progress = [
              {
                kind: 'browser',
                n: 1,
                label: 'جدول بازده رو بررسی می‌کنم.',
                result: 'سه ردیف پیدا شد.',
              },
            ]
            job.output = {
              text: [
                '| صندوق | نوع | ارزش فعلی (ریال) | بازده یک‌ماهه صندوق |',
                '|---|---|---|---|',
                '| عیار | طلا | ۷۷۴٬۰۳۸٬۹۳۳ | ۳٫۷۲٪ افت |',
                '| همسنگ | سهامی شاخصی | ۳۰۱٬۰۸۴٬۹۹۵ | ۳۲٫۱۷٪ رشد |',
                '| توان | اهرمی | ۲۹۵٬۰۸۹٬۶۷۹ | ۳۳٫۸۸٪ رشد |',
              ].join('\n'),
              blocks: [
                {
                  type: 'table',
                  headers: ['عنوان', 'تعداد'],
                  rows: [
                    ['کارگاه سفال', '۴'],
                    ['کارگاه رنگ', '۱'],
                  ],
                },
              ],
            }
          }
          if (input.text === 'جدول عریض') {
            const columns = Array.from({ length: 13 }, (_, i) => 'Column ' + i)
            job.output = {
              text: [columns, columns.map(() => '---'), columns.map((_, i) => String(i))]
                .map((r) => '|' + r.join('|') + '|')
                .join('\n'),
              blocks: [],
            }
          }
          if (input.text === 'آزمون ابزار') {
            job.until = job.version = Date.now() + 300000
            job.status = 'review'
            job.output = {
              text: 'بررسی',
              blocks: [
                {
                  type: 'mcpReview',
                  scoped: true,
                  watch: true,
                  unverified: true,
                  service: 'تقویم',
                  url: 'https://example.org',
                  title: 'پیگیری در پس‌زمینه',
                  params: { ابزار: 'observe', ورودی: { room: 'A' } },
                },
              ],
            }
          }
          if (input.text === 'آزمون گوشی') {
            job.until = job.version = Date.now() + 300000
            job.status = 'review'
            delete job.completedAt
            job.output = {
              text: '',
              blocks: [
                {
                  type: 'phone',
                  device: 'far',
                  remote: true,
                  phone: 'Xiaomi 14',
                  tool: 'call',
                  title: 'تماس تلفنی',
                  args: { to: 'p4' },
                  readOnly: false,
                  confirm: true,
                },
              ],
            }
          }
          if (input.text === 'آزمون خطا') {
            job.status = 'failed'
            job.output = {
              text: 'سرویس در دسترس نیست. اتصال و تنظیمات سرور را بررسی کن.',
              blocks: [],
            }
          }
          if (input.text === 'آزمون اجازه') {
            job.until = job.version = Date.now() + 300000
            job.status = 'review'
            job.output = {
              text: 'درخواست نمونه',
              blocks: [
                {
                  type: 'mcpReview',
                  browser: true,
                  service: 'مرورگر من',
                  url: 'https://example.org',
                  params: { نشانی: 'https://example.org/' },
                  title: 'باز کردن سایت و خواندن متن صفحه',
                },
              ],
            }
          }
          jobs = [job]
          return r.fulfill({ json: job })
        }
        if (path.startsWith('v1/jobs/')) {
          const job = jobs[0]
          if (job.id === 'sample-0' && job.status === 'running') {
            Object.assign(job, {
              status: 'done',
              output: { text: 'روز اول را از باغ ارم شروع کنیم.', blocks: [] },
              unreadAt: Date.now(),
            })
          }
          if (path === 'v1/jobs/' + job.id + '/decision' && job.input === 'آزمون گوشی') {
            assert.deepEqual(r.request().postDataJSON(), { approve: false, version: job.version })
            Object.assign(job, { status: 'cancelled', output: { text: 'لغو شد.', blocks: [] } })
            return r.fulfill({ json: job })
          }
          if (path === 'v1/jobs/' + job.id + '/decision') {
            assert.deepEqual(r.request().postDataJSON(), { approve: true, version: job.version })
            events.push('decision')
            if (job.input === 'آزمون ابزار') {
              job.roomTitle = 'ظرفیت نمایشگاه‌ها'
              job.progress = [
                {
                  kind: 'tool',
                  n: 1,
                  label: 'فهرست نمایشگاه‌ها رو می‌گیرم.',
                  result: 'سه نمایشگاه برای این هفته پیدا شد.',
                },
                { kind: 'browser', n: 2, label: 'ظرفیت سالن‌ها رو بررسی می‌کنم.' },
              ]
            }
            Object.assign(job, {
              status: 'queued',
              version: 1,
              until: null,
              output: null,
              browsing: job.input !== 'آزمون ابزار',
              usingTools: job.input === 'آزمون ابزار',
            })
          }
          if (path === 'v1/jobs/' + job.id + (job.usingTools ? '/stop-tools' : '/stop-browser')) {
            events.push('stop')
            Object.assign(job, {
              status: 'cancelled',
              output: { text: 'بررسی مرورگر متوقف شد.', blocks: [] },
              browsing: false,
            })
          }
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
              'v1/me':
                r.request().headers().authorization === 'Bearer member'
                  ? {
                      ...me,
                      member: true,
                      chat: false,
                      scope: 'new',
                      preferences: { ...me.preferences, revision: 0 },
                    }
                  : me,
              'v1/jobs': jobs,
              'v1/usage': usage,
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
        const swipe = async (from, to, y, dy = 0) => {
          const session = await ctx.newCDPSession(page)
          const touch = (type, x) =>
            session.send('Input.dispatchTouchEvent', {
              type,
              touchPoints:
                type === 'touchEnd' ? [] : [{ x: dy ? from : x, y: dy ? y + x - from : y }],
            })
          try {
            await touch('touchStart', from)
            for (let i = 1; i <= 9; i++) await touch('touchMove', from + ((to - from) * i) / 9)
            await touch('touchEnd', to)
          } finally {
            await session.detach()
          }
        }
        await pin.waitFor()
        await page.getByText('Test Google').waitFor()
        assert.equal(await page.getByText(/کد منبع در گیت‌هاب|Source on GitHub/).count(), 0)
        assert.equal(
          await page.locator('html').evaluate((el) => el.style.colorScheme),
          process.env.TIMIFI_TEST_DARK ? 'dark' : 'light',
        )
        await pin.fill('12345678')
        await pin.press('Enter')
        const composer = page.getByLabel('متن پیام', { exact: true })
        const microphone = page.getByRole('button', { name: /پیام صوتی|ادامه با صدا/ })
        await microphone.waitFor()
        await page.getByRole('button', { name: 'چی صدات کنم؟' }).click()
        await page.getByLabel('نام یا نام کامل', { exact: true }).fill('آوا سادات نیک‌نام')
        await page.getByLabel('اصلاح نام و نام خانوادگی', { exact: true }).click()
        await page.getByLabel('نام', { exact: true }).fill('آوا سادات')
        await page.getByLabel('نام خانوادگی', { exact: true }).fill('نیک‌نام')
        await shot('name')
        await page.getByLabel('ذخیره نام', { exact: true }).click()
        await page.getByLabel('ذخیره نام', { exact: true }).waitFor({ state: 'hidden' })
        assert.deepEqual(me.preferences.values.userProfile, {
          given: 'آوا سادات',
          family: 'نیک‌نام',
        })
        const greeting = page.getByTestId('greeting')
        const intro = await greeting.innerText()
        assert.ok(intro && !intro.includes('نیک‌نام'))
        await shot('welcome')
        await composer.fill('Hello')
        if (width === 390) {
          await page.setViewportSize({ width, height: 445 })
          await page.waitForTimeout(310)
          assert.equal(await greeting.innerText(), intro)
          assert.ok(
            (await greeting.boundingBox()).y + (await greeting.boundingBox()).height <
              (await composer.boundingBox()).y,
          )
          await shot('short')
          await page.setViewportSize({ width, height: 844 })
        }
        assert.equal(await composer.evaluate((el) => getComputedStyle(el).textAlign), 'left')
        await composer.fill('س')
        assert.equal(await composer.evaluate((el) => getComputedStyle(el).textAlign), 'right')
        await page.getByRole('button', { name: 'ارسال', exact: true }).waitFor()
        assert.equal(await microphone.count(), 0)
        await composer.fill('')
        await microphone.waitFor()
        await page.getByRole('button', { name: 'تنظیمات', exact: true }).click()
        if (width < 850) await page.getByRole('button', { name: 'دستیار من', exact: true }).click()
        for (const bot of ['مدار', 'درخشش', 'پیکسل', 'اکو', 'نوا', 'خلبان', 'تیمو']) {
          await page.getByRole('button', { name: 'آیکن ' + bot, exact: true }).click()
          await page.getByRole('button', { name: 'تکرار حرکت ' + bot, exact: true }).waitFor()
        }
        const hero = page.getByRole('button', { name: 'تکرار حرکت تیمو' })
        await page.emulateMedia({ reducedMotion: 'reduce' })
        await hero.click()
        const still = await hero.locator('svg').innerHTML()
        await page.evaluate(
          () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
        )
        assert.equal(await hero.locator('svg').innerHTML(), still)
        await page.emulateMedia({ reducedMotion: 'no-preference' })
        await hero.click()
        await page.waitForFunction(
          ([name, still]) =>
            document.querySelector('[aria-label="' + name + '"] svg')?.innerHTML !== still,
          ['تکرار حرکت تیمو', still],
          { timeout: 2500 },
        )
        await page.getByLabel('نام دستیار', { exact: true }).fill('نوا')
        await page.getByLabel('عنوان دستیار', { exact: true }).fill('همیار روزانه')
        await choose('ذخیره تغییرات')
        await page.getByText('تغییرات دستیار ذخیره شد.').waitFor()
        assert.equal(me.preferences.values.assistantIcon, 'robot')
        assert.equal(me.preferences.values.assistantName, 'نوا')
        await shot('profile')
        if (width < 850) await page.getByLabel('برگشت', { exact: true }).click()
        const button = (name) => page.getByRole('button', { name, exact: true })
        await button('حافظه').click()
        await button('افزودن یادداشت').click()
        await page.getByLabel('متن یادداشت').fill('قهوه رو تلخ می‌خورم.')
        await button('ذخیره یادداشت').click()
        await page.getByText('قهوه رو تلخ می‌خورم.').waitFor()
        await shot('memory')
        await button('ویرایش یادداشت').first().click()
        await page.getByLabel('متن یادداشت').fill('قهوه رو با شیر می‌خورم.')
        await button('ذخیره یادداشت').click()
        await page.getByText('قهوه رو با شیر می‌خورم.').waitFor()
        await button('حذف یادداشت').first().click()
        await button('حذف').last().click()
        await page.getByText('قهوه رو با شیر می‌خورم.').waitFor({ state: 'hidden' })
        assert.equal(memory.items.length, 2)
        await page.getByLabel('به خاطر سپردن', { exact: true }).click()
        await page.getByText(/یادداشت‌ها می‌مونن/).waitFor()
        assert.equal(memory.enabled, false)
        if (width < 850) await page.getByLabel('برگشت', { exact: true }).click()
        await page.getByRole('button', { name: 'گفتگو و پاسخ‌ها', exact: true }).click()
        const model = page.getByRole('radio', { name: /Astra 6.3/ })
        await model.click()
        await page
          .locator('[role="radio"][aria-checked="true"]')
          .filter({ hasText: 'Astra 6.3' })
          .waitFor()
        assert.equal(me.preferences.values.modelChoice, 'gpt-6.3-astra')
        await page.getByRole('radio', { name: 'میزان تلاش مدل، زیاد' }).click()
        await page
          .locator('[role="radio"][aria-checked="true"]')
          .filter({ hasText: 'زیاد' })
          .waitFor()
        assert.equal(me.preferences.values.effort, 'high')
        await shot('model')
        if (width < 850) await page.getByLabel('برگشت', { exact: true }).click()
        await page.getByRole('button', { name: 'مصرف · Usage', exact: true }).click()
        await page.getByText('۱۱٬۷۹۴', { exact: true }).first().waitFor()
        await shot('usage')
        await page.getByText('نمونهٔ گزارش مصرف').click()
        await shot('calls')
        await choose('امروز')
        await page.getByText('ساعتی', { exact: true }).waitFor()
        await shot('hourly')
        await page.getByRole('button', { name: /ساعت ۰۹/ }).click()
        await page.getByText('۴۴۰', { exact: true }).first().waitFor()
        await shot('detail')
        await page.getByRole('button', { name: 'نمایش مجموع بازه' }).click()
        await choose('۳۰ روز')
        await shot('daily')
        await choose('کل')
        await page.getByRole('radio', { name: 'هفتگی' }).click()
        await shot('weekly')
        await page.getByRole('radio', { name: 'ماهانه' }).click()
        await shot('monthly')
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
        if (width < 850) await page.getByLabel('برگشت', { exact: true }).click()
        await page.getByRole('button', { name: 'درباره', exact: true }).click()
        await page.getByText('بررسی به‌روزرسانی', { exact: true }).click()
        await page.getByText('آخرین نسخه را داری.').waitFor()
        await shot('about')
        if (width < 850) {
          const b = await page.getByText('درباره', { exact: true }).last().boundingBox()
          await swipe(245, 85, b.y + b.height / 2)
          await page.getByRole('button', { name: 'درباره', exact: true }).waitFor()
        }
        await page.getByLabel('بستن تنظیمات', { exact: true }).click()
        await page.getByLabel('متن پیام', { exact: true }).waitFor()
        const ready = page.getByRole('button', { name: /شیراز، نتیجهٔ جدید/ })
        await ready.waitFor()
        assert.ok(!events.includes('seen'))
        await shot('inbox')
        await ready.click()
        await page.getByText('روز اول را از باغ ارم شروع کنیم.').last().waitFor()
        await page.waitForTimeout(1250)
        assert.ok(events.includes('seen'))
        await page.getByRole('button', { name: 'گفتگوی تازه', exact: true }).click()
        await ready.waitFor({ state: 'hidden' })
        await shot('chat')
        const modelTrigger = page.getByLabel('مدل این گفتگو', { exact: true })
        const draftField = page.getByLabel('متن پیام', { exact: true })
        const [m, input] = await Promise.all([modelTrigger.boundingBox(), draftField.boundingBox()])
        assert.ok(Math.abs(m.y + m.height / 2 - input.y - input.height / 2) < 4)
        assert.ok(m.x + m.width <= input.x || input.x + input.width <= m.x)
        if (width < 580)
          assert.equal(
            await page.getByRole('button', { name: 'گفتگوی تازه', exact: true }).count(),
            0,
          )
        await draftField.fill('پیش‌نویس')
        const openChoice = () => modelTrigger.click()
        const chooseModel = (name) => page.getByRole('radio', { name, exact: true })
        const saveChoice = async () => {
          const btn = page.getByLabel('ذخیره مدل گفتگو', { exact: true })
          await btn.click()
          await btn.waitFor({ state: 'hidden' })
        }
        await openChoice()
        await chooseModel('Terra 6.1').click()
        await chooseModel('تلاش گفتگو، زیاد').click()
        await saveChoice()
        assert.equal(await draftField.inputValue(), 'پیش‌نویس')
        await draftField.fill('')
        await openChoice()
        await chooseModel('Terra 6.1').waitFor()
        for (const name of ['Terra 6.1', 'تلاش گفتگو، زیاد'])
          assert.equal(await chooseModel(name).getAttribute('aria-checked'), 'true')
        await shot('choice')
        await chooseModel('پیش‌فرض حساب').click()
        await saveChoice()
        if (width < 580) {
          await openChoice()
          await chooseModel('پیش‌فرض حساب').waitFor()
          const b = await page.getByText('مدل این گفتگو', { exact: true }).last().boundingBox()
          await swipe(150, 275, b.y + b.height / 2, 125)
          await chooseModel('پیش‌فرض حساب').waitFor({ state: 'hidden' })
        }
        const history = () => page.getByRole('button', { name: 'گفتگوهای اخیر', exact: true })
        if (width < 980) {
          await swipe(22, width - 45, 290)
          await page.getByLabel('بستن فهرست', { exact: true }).waitFor({ timeout: 3500 })
          await page.waitForFunction(
            () => {
              const rail = document
                .querySelector('[data-testid="conversation-rail"]')
                .getBoundingClientRect()
              const chat = document
                .querySelector('[data-testid="conversation-page"]')
                .getBoundingClientRect()
              return (
                chat.left > innerWidth * 0.76 &&
                chat.left < innerWidth * 0.88 &&
                Math.abs(rail.right - chat.left) < 1
              )
            },
            undefined,
            { timeout: 3000 },
          )
          await shot('push')
          await swipe(275, 44, 311)
          await page
            .getByLabel('بستن فهرست', { exact: true })
            .waitFor({ state: 'detached', timeout: 3500 })
          await history().click()
        }
        await page.getByRole('button', { name: 'گفتگوی تازه', exact: true }).last().waitFor()
        const option = (label) => page.getByRole('button', { name: label, exact: true }).last()
        const row = option('باز کردن گفتگو ایده برای نام برند')
        const menu = option('گزینه‌های ایده برای نام برند')
        if (width >= 980) await row.hover()
        await menu.click()
        await shot('options')
        await option('پین کردن').click()
        await page.getByText('پین‌شده', { exact: true }).waitFor()
        await shot('pins')
        if (width >= 980) await row.hover()
        await menu.click()
        await option('آرشیو کردن').click()
        await row.waitFor({ state: 'hidden' })
        await option('آرشیو گفتگوها').click()
        await row.waitFor()
        await shot('archived')
        if (width >= 980) await row.hover()
        await menu.click()
        await option('برگرداندن از آرشیو').click()
        await row.waitFor({ state: 'hidden' })
        await option('بازگشت به گفتگوها').click()
        await row.waitFor()
        await shot('history')
        await page.getByRole('button', { name: 'جست‌وجو', exact: true }).click()
        const search = page.getByLabel('جست‌وجوی گفتگوها')
        await search.waitFor()
        await search.fill('شـيراز')
        assert.equal(await page.getByText('خلاصهٔ جلسهٔ تیم', { exact: true }).count(), 0)
        await page
          .getByRole('button', { name: 'باز کردن گفتگو برنامه‌ریزی سفر به شیراز', exact: true })
          .click()
        await page.getByText('روز اول را از باغ ارم شروع کنیم.').last().waitFor()
        const answerText = page
          .getByText('روز اول را از باغ ارم شروع کنیم.', { exact: true })
          .last()
        if (width < 980) {
          await page.getByLabel('بستن فهرست', { exact: true }).waitFor({ state: 'detached' })
          const b = await answerText.boundingBox()
          await swipe(b.x + b.width / 2, b.x + b.width / 2 + 87, b.y + b.height / 2)
        } else {
          await answerText.hover()
          await page
            .getByTestId('reply-frame')
            .last()
            .getByRole('button', { name: 'پاسخ به پیام' })
            .click()
        }
        const cancelReply = page.getByRole('button', { name: 'لغو پاسخ' })
        await cancelReply.waitFor({ timeout: 3500 })
        await shot('quote')
        await cancelReply.click()
        await cancelReply.waitFor({ state: 'detached' })
        const editTitle = page.getByRole('button', { name: 'ویرایش عنوان گفتگو' })
        await editTitle.click()
        const inputTitle = page.getByLabel('عنوان جدید گفتگو', { exact: true })
        await inputTitle.fill('برنامهٔ تعطیلات')
        await shot('rename')
        await inputTitle.press('Enter')
        await editTitle.getByText('برنامهٔ تعطیلات', { exact: true }).waitFor()
        if (width >= 980) {
          await page.getByRole('button', { name: 'پاک کردن جست‌وجو' }).click()
          await shot('thread')
          await page.getByRole('button', { name: 'جمع کردن گفتگوها' }).click()
          await history().click()
        }
        await page.getByRole('button', { name: 'گفتگوی تازه', exact: true }).click()
        const plus = page.getByRole('button', { name: 'افزودن پیوست و ابزارها' })
        await plus.click()
        await page.getByRole('button', { name: 'انتخاب عکس' }).waitFor()
        await shot('plus')
        for (const [action, name, mimeType, buffer, label] of [
          [
            'انتخاب عکس',
            'sky.png',
            'image/png',
            readFileSync(resolve(folder, 'timifi.png')),
            'sky.jpg',
          ],
          ['انتخاب فایل', 'list.csv', 'text/csv', Buffer.from('x,y\\n1,2'), 'list.csv'],
        ]) {
          const chooser = page.waitForEvent('filechooser', { timeout: 5000 })
          await page.getByRole('button', { name: action, exact: true }).click()
          await (await chooser).setFiles({ name, mimeType, buffer })
          await page.getByRole('button', { name: 'حذف ' + label }).waitFor()
          if (label === 'sky.jpg') await plus.click()
        }
        await shot('attachments')
        if (width < 500) {
          const img = page.getByRole('button', { name: 'پیش‌نمایش sky.jpg' })
          const size = await img.boundingBox()
          assert.ok(size.height <= 28)
          await img.tap()
          await page.getByRole('button', { name: 'بستن عکس' }).tap()
          const pick = page.waitForEvent('filechooser', { timeout: 5000 })
          await plus.click()
          await page.getByRole('button', { name: 'انتخاب فایل' }).click()
          const long = 'گزارش-آزمایشی-خیلی-بلند-هفته-قبل.pdf'
          await (
            await pick
          ).setFiles({ name: long, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') })
          const remove = page.getByRole('button', { name: 'حذف ' + long })
          await remove.waitFor()
          const third = await remove.boundingBox()
          assert.ok(Math.abs(third.y - size.y) < 4 && third.x >= 0 && third.x < width)
          await shot('three')
          await remove.tap()
        }
        for (const label of ['sky.jpg', 'list.csv'])
          await page.getByRole('button', { name: 'حذف ' + label }).click()
        await plus.click()
        await page.getByRole('button', { name: 'مرورگر من', exact: true }).click()
        await page.getByLabel('نشانی سایت').fill('example.org')
        await shot('web')
        assert.equal(await page.getByRole('button', { name: 'دستیار من', exact: true }).count(), 0)
        await page.getByRole('button', { name: 'باز کردن سایت', exact: true }).click()
        const screen = page.getByLabel('صفحهٔ زندهٔ example.org', { exact: true })
        await screen.waitFor()
        await shot('live')
        assert.ok(events.includes('open') && events.includes('frame'))
        assert.equal(mobile, width < 800)
        const rect = await screen.boundingBox()
        assert.ok(
          rect.width > width - 55 &&
            rect.height > 720 &&
            rect.x >= 0 &&
            rect.x + rect.width <= width + 2,
        )
        if (width < 500) await screen.tap({ position: { x: 52, y: 50 } })
        else await screen.click({ position: { x: 52, y: 50 } })
        const field = page.getByLabel('ورودی مستقیم سایت')
        await field.waitFor()
        assert.equal(await field.getAttribute('placeholder'), 'نام کاربری')
        await shot('input')
        await field.fill('sample')
        assert.notEqual(await field.getAttribute('type'), 'password')
        await shot('typing')
        await page.getByLabel('پنهان کردن', { exact: true }).click()
        assert.equal(await field.getAttribute('type'), 'password')
        await page.getByRole('button', { name: 'درج در سایت', exact: true }).click()
        await page.getByRole('button', { name: 'ادامه در چت', exact: true }).click()
        await page.getByText('تا ۱ روز می‌ماند و در همهٔ گفتگوها').waitFor()
        await shot('handoff')
        await choose('اشتراک صفحه و ادامه')
        await screen.waitFor({ state: 'hidden' })
        await page.getByText('example.org', { exact: true }).waitFor()
        assert.ok(events.includes('text') && events.includes('share'))
        await page.getByText('نوا', { exact: true }).first().waitFor()
        await composer.fill('آزمون جدول')
        await composer.press('Enter')
        await page.getByTestId('message-table').waitFor()
        assert.equal(await page.getByText('پیگیری در پس‌زمینه', { exact: true }).count(), 0)
        for (const id of ['message-table', 'card-table']) {
          const frame = page.getByTestId(id)
          await frame.waitFor()
          const sizes = await frame.evaluate((node) => ({
            width: node.clientWidth,
            scroll: node.scrollWidth,
            rows: [...node.querySelectorAll('[data-testid="table-row"]')].map((row) => ({
              width: row.getBoundingClientRect().width,
              cells: [...row.children].map((el) => el.getBoundingClientRect().width),
            })),
          }))
          assert.ok(sizes.width > 200 && sizes.width <= width)
          assert.ok(sizes.rows.length >= 3)
          for (const row of sizes.rows) {
            assert.ok(Math.abs(row.width - sizes.scroll) < 2, JSON.stringify(sizes))
            assert.ok(
              Math.abs(row.cells.reduce((n, c) => n + c, 0) - row.width) < 2,
              JSON.stringify(sizes),
            )
            assert.deepEqual(row.cells, sizes.rows[0].cells)
          }
          assert.equal(sizes.width, sizes.scroll, JSON.stringify(sizes))
        }
        const firstName = page.getByTestId('message-table').getByText('همسنگ', { exact: true })
        assert.ok(
          await firstName.evaluate((el) => {
            const range = document.createRange()
            range.selectNodeContents(el)
            return (
              range.getBoundingClientRect().height <
              parseFloat(getComputedStyle(el).lineHeight) * 1.5
            )
          }),
        )
        await editTitle.getByText('مقایسهٔ بازده صندوق‌ها', { exact: true }).waitFor()
        assert.equal(await page.getByText('سه ردیف پیدا شد.').count(), 0)
        await page.getByRole('button', { name: 'نمایش مراحل کار' }).click()
        await page.getByText('سه ردیف پیدا شد.').waitFor()
        await page.getByRole('button', { name: 'بستن مراحل کار' }).click()
        await shot('tables')
        await composer.fill('جدول عریض')
        await composer.press('Enter')
        await page.getByText('Column 12', { exact: true }).waitFor()
        assert.ok(
          await page
            .getByTestId('message-table')
            .last()
            .evaluate(
              (e) =>
                e.scrollWidth > e.clientWidth && document.documentElement.scrollWidth <= innerWidth,
            ),
        )
        await composer.fill('آزمون خطا')
        await composer.press('Enter')
        const alert = page.getByTestId('reply-error')
        await alert.waitFor()
        const copy = page
          .getByTestId('reply-frame')
          .last()
          .getByRole('button', { name: 'کپی پاسخ' })
        const opacity = () => copy.evaluate((el) => getComputedStyle(el).opacity)
        const stamp = page.getByTestId('reply-frame').last().getByTestId('reply-time')
        assert.match(await stamp.innerText(), /۱۲ ثانیه/)
        const timeOpacity = () => stamp.evaluate((el) => getComputedStyle(el).opacity)
        if (width >= 980) {
          await page.mouse.move(4, 4)
          assert.equal(await opacity(), '0')
          assert.equal(await timeOpacity(), '0')
          await copy.focus()
          await page.waitForFunction(() => getComputedStyle(document.activeElement).opacity === '1')
          await composer.focus()
          await alert.hover()
          await page.waitForTimeout(80)
          assert.equal(await opacity(), '1')
          assert.equal(await timeOpacity(), '1')
          await shot('reply-time')
          await page.mouse.move(4, 4)
          await page.waitForTimeout(80)
          assert.equal(await opacity(), '0')
        } else {
          assert.equal(await opacity(), '1')
          assert.equal(await timeOpacity(), '1')
        }
        await shot('error')
        await composer.fill('آزمون اجازه')
        await composer.press('Enter')
        const proceed = page.getByRole('button', { name: 'تأیید و ادامه', exact: true })
        await proceed.waitFor()
        const approval = page.getByTestId('approval-card')
        await approval.scrollIntoViewIfNeeded()
        await page.waitForTimeout(220)
        assert.equal(await page.getByText(/درخواست در انتظار تأیید/).count(), 0)
        await shot('approval')
        const bounds = await approval.boundingBox()
        console.log('approval', width, bounds.width, bounds.height)
        assert.ok(bounds.height < (width < 980 ? 138 : 95))
        assert.equal(await approval.getByText('https://example.org/', { exact: true }).count(), 1)
        const details = approval.getByTestId('approval-details')
        await approval.getByRole('button', { name: 'نمایش جزئیات' }).click()
        await details.waitFor()
        await approval.getByRole('button', { name: 'بستن جزئیات' }).click()
        await details.waitFor({ state: 'hidden' })
        await composer.fill('بله دیگه')
        await composer.press('Enter')
        await page.getByText('برای همین درخواست، «تأیید و ادامه» را بزن.').waitFor()
        await proceed.click()
        const stop = page.getByRole('button', { name: 'توقف بررسی سایت', exact: true })
        await stop.waitFor()
        await shot('checking')
        await stop.click()
        await page.getByText('بررسی مرورگر متوقف شد.').last().waitFor()
        assert.deepEqual(
          events.filter((x) => x === 'decision' || x === 'stop'),
          ['decision', 'stop'],
        )
        await composer.fill('آزمون ابزار')
        await composer.press('Enter')
        await page.getByText(/سرویس فقط‌خواندنی بودن ابزار/).waitFor()
        await shot('consent')
        await page.getByRole('button', { name: 'شروع پیگیری', exact: true }).last().click()
        await page.getByText('سه نمایشگاه برای این هفته پیدا شد.').waitFor()
        await page.getByText('ظرفیت سالن‌ها رو بررسی می‌کنم.').waitFor()
        assert.equal(await greeting.count(), 0)
        await page.getByTestId('delivery').last().waitFor()
        await shot('progress')
        await page.getByRole('button', { name: 'توقف بررسی ابزارها', exact: true }).click()
        await page
          .getByRole('button', { name: 'توقف بررسی ابزارها', exact: true })
          .waitFor({ state: 'hidden' })
        // A step on the phone: this screen waits for it and shows how it ended.
        const far = page.getByTestId('phone-elsewhere')
        await composer.fill('آزمون گوشی')
        await composer.press('Enter')
        await far.getByText('اعلان را روی Xiaomi 14 بزن').waitFor()
        await shot('phone')
        Object.assign(jobs[0], { status: 'done', output: { text: 'تماس شروع شد.', blocks: [] } })
        await page.getByText('تماس شروع شد.').last().waitFor()
        await composer.fill('آزمون گوشی')
        await composer.press('Enter')
        await far.getByRole('button', { name: 'لغو', exact: true }).click()
        await far.waitFor({ state: 'hidden' })
        await composer.fill('my.example.org رو باز کن تا لاگین کنم')
        await composer.press('Enter')
        await choose('باز کردن my.example.org')
        await page.getByLabel('صفحهٔ زندهٔ my.example.org', { exact: true }).waitFor()
        assert.ok(events.includes('navigate'))
        await page.getByRole('button', { name: 'ادامه در چت', exact: true }).click()
        await page.getByText(/ادامهٔ بررسی «my.example.org/).waitFor()
        await choose('اشتراک صفحه و ادامه')
        await stop.waitFor()
        assert.equal(events.filter((x) => x === 'resumed').length, 1)
        await stop.click()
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
        await other.goto('https://ui.invalid/personal/?app#app-google=' + 'b'.repeat(64))
        await other.getByText('Test Google').click()
        const back = other.getByRole('link', { name: 'بازگشت به اپ تیمیفی' })
        await back.waitFor()
        assert.equal(
          await back.getAttribute('href'),
          'timifi://google/finish#' + 'b'.repeat(64) + '.' + 'a'.repeat(60),
        )
        await other.close()
        assert.deepEqual(errors, [])
      } catch (e) {
        console.log(width, events, errors, (await page.locator('body').innerText()).slice(-255))
        throw e
      }
    },
  )
}
