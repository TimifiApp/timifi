import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { gateway, directory } from '../gateway.ts'
import { guides } from '../core/guides.ts'
import { toolLabels } from '../core/tools.ts'

test('the bilingual service directory and guides work without JS, and do not replace MCP routes', async (t) => {
  const extra = Object.keys(guides)
    .filter((id) => !['paziresh24', 'aparat'].includes(id))
    .map((id) => ({
      id,
      title: id,
      relay: true,
      tools: guides[id].example?.slice(0, 1) as string[] | undefined,
      available: !!guides[id].example,
      register() {},
    }))
  const app = gateway([...directory(), ...extra], ['x'.repeat(42)])
  app.listen(0, '127.0.0.1')
  t.after(() => {
    app.close()
    app.closeAllConnections()
  })
  await once(app, 'listening')
  const addr = app.address()
  assert.ok(addr && typeof addr === 'object')
  const get = (p: string) => fetch('http://127.0.0.1:' + addr.port + p, { redirect: 'manual' })
  const root = 'https://mcp.timifi.ir'
  assert.match(await (await get('/robots.txt')).text(), /Sitemap: https:\/\/mcp.timifi.ir\/sitemap.xml/)
  const xml = await (await get('/sitemap.xml')).text()
  const paths = Array.from(xml.matchAll(/<loc>(.+?)<\/loc>/g), (m) => new URL(m[1]).pathname)
  assert.equal(new Set(paths).size, 2 * (1 + Object.keys(guides).length))
  const titles = new Set(),
    descriptions = new Set()
  for (const path of paths) {
    const res = await get(path)
    assert.equal(res.status, 200)
    const html = await res.text(),
      en = path.startsWith('/en/'),
      slug = path.slice(en ? 4 : 1)
    assert.ok(html.includes('<link rel="canonical" href="' + root + path + '">'))
    assert.ok(html.includes('hreflang="fa" href="' + root + '/' + slug + '"'))
    assert.ok(html.includes('hreflang="en" href="' + root + '/en/' + slug + '"'))
    assert.equal(html.match(/<h1\b/g)?.length, 1)
    assert.doesNotMatch(html, /undefined|<!--(cards|head|options|search|language)-->/)
    titles.add(html.match(/<title>(.+?)<\/title>/)?.[1])
    descriptions.add(html.match(/name="description" content="([^"]+)"/)?.[1])
    const data = JSON.parse(html.match(/type="application\/ld\+json">(.+?)<\/script>/)?.[1] || '{}')
    assert.equal(data['@graph'][0].url, root + path)
    if (!slug) {
      for (const id of Object.keys(guides)) assert.ok(html.includes('href="' + path + id + '/"'))
      assert.ok(html.includes('<option value="paziresh24">'))
      assert.ok(!html.includes('<option value="neshan">'))
    } else {
      assert.equal(data['@graph'][1]['@type'], 'BreadcrumbList')
      assert.ok(html.includes('href="https://my.timifi.ir/"'))
      if (slug === 'neshan/') assert.doesNotMatch(html, /\?service=neshan/)
      else {
        const id = slug.slice(0, -1)
        const name = guides[id].example![0]
        assert.ok(html.indexOf('https://my.timifi.ir/') < html.indexOf('?service=' + id + '#panel'))
        assert.ok(html.includes(toolLabels[name][en ? 1 : 0]))
        assert.ok(html.includes(root + '/' + slug + 'mcp'))
      }
    }
  }
  assert.equal(titles.size, paths.length)
  assert.equal(descriptions.size, paths.length)
  assert.equal((await get('/paziresh24')).headers.get('location'), '/paziresh24/')
  assert.equal((await get('/paziresh24/mcp')).status, 405)
  assert.equal((await get('/not-a-service/')).status, 404)
  assert.equal((await get('/en/not-a-service/')).status, 404)
})
test('private or custom connectors cannot inject markup into public cards', async (t) => {
  const app = gateway(
    [{ id: 'example', title: '<script>bad()</script>', tools: ['<b>unsafe</b>'], register() {} }],
    ['z'.repeat(40)],
  )
  app.listen(0, '127.0.0.1')
  t.after(() => {
    app.close()
    app.closeAllConnections()
  })
  await once(app, 'listening')
  const addr = app.address()
  assert.ok(addr && typeof addr === 'object')
  const html = await (await fetch('http://127.0.0.1:' + addr.port + '/')).text()
  assert.doesNotMatch(html, /<script>bad|<b>unsafe|href="\/aparat\/"/)
  assert.match(html, /&lt;script&gt;bad/)
})
