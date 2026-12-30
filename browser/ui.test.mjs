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
        0, 0, 0, 0, 0, 0, 33, 70, 286, 440, 250, 171, 189, 431, 312, 164, 516, 334, 0, 0, 0, 0, 0, 0,
      ]
      const usage = {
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
              browserWait: true,
              browserTarget: 'https://my.example.org/',
              blocks: [],
            },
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
                  params: null,
                  title: 'انتخاب گزینهٔ آزمایشی',
                },
              ],
            }
          }
          jobs = [job]
          return r.fulfill({ json: job })
        }
        if (path.startsWith('v1/jobs/')) {
          const job = jobs[0]
          if (path === 'v1/jobs/' + job.id + '/decision') {
            assert.deepEqual(r.request().postDataJSON(), { approve: true, version: job.version })
            events.push('decision')
            Object.assign(job, {
              status: 'queued',
              version: 1,
              until: null,
              output: null,
              browsing: true,
            })
          }
          if (path === 'v1/jobs/' + job.id + '/stop-browser') {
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
              'v1/me': me,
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
        await pin.fill('12345678')
        await pin.press('Enter')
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
        await page.getByRole('button', { name: 'مصرف · Usage', exact: true }).click()
        await page.getByText('۱۱٬۷۹۴', { exact: true }).first().waitFor()
        await shot('usage')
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
        await page.getByLabel('بستن تنظیمات', { exact: true }).click()
        await page.getByLabel('متن پیام', { exact: true }).waitFor()
        await shot('chat')
        const history = () => page.getByRole('button', { name: 'گفتگوهای اخیر', exact: true })
        if (width < 980) await history().click()
        await page.getByRole('button', { name: 'گفتگوی تازه', exact: true }).last().waitFor()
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
          ['انتخاب عکس', 'sky.png', 'image/png', readFileSync(resolve(folder, 'timifi.png')), 'sky.jpg'],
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
        await shot('input')
        await field.fill('sample')
        await shot('typing')
        assert.equal(await field.getAttribute('type'), 'password')
        await page.getByRole('button', { name: 'درج در سایت', exact: true }).click()
        await page.getByRole('button', { name: 'ادامه در چت', exact: true }).click()
        await page.getByText('ذخیرهٔ ورود تا ۱ روز').waitFor()
        await shot('handoff')
        await choose('اشتراک صفحه و ادامه')
        await screen.waitFor({ state: 'hidden' })
        await page.getByText('example.org', { exact: true }).waitFor()
        assert.ok(events.includes('text') && events.includes('share'))
        await page.getByText('نوا', { exact: true }).first().waitFor()
        const composer = page.locator('textarea').last()
        await composer.fill('آزمون اجازه')
        await composer.press('Enter')
        const proceed = page.getByRole('button', { name: 'تأیید و ادامه', exact: true })
        await proceed.waitFor()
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
        await other.close()
        assert.deepEqual(errors, [])
      } catch (e) {
        console.log(width, events, errors, (await page.locator('body').innerText()).slice(-255))
        throw e
      }
    },
  )
}
