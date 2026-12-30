import test from 'node:test'
import assert from 'node:assert/strict'
import { submitKey, fieldHeight, rtl, safeHref } from './chatRules.ts'
import { lex, highlight, languageOf } from './markdown.ts'

test('Enter submits without interfering with multiline editing or IMEs', () => {
  const e = { key: 'Enter' }
  assert.ok(submitKey(e, true))
  for (const part of [{ shiftKey: true }, { key: 'a' }, { isComposing: true }, { keyCode: 229 }])
    assert.equal(submitKey({ ...e, ...part }, true), false)
  assert.equal(submitKey(e, false), false)
  assert.deepEqual([0, 80.2, 177].map(fieldHeight), [46, 81, 154])
  assert.ok(rtl('') && rtl('۱۲. کد MCP'))
  assert.ok(!rtl('const a = 1'))
})
test('Mixed Persian and Markdown preserves fenced JSON, list, and table', () => {
  const json = JSON.stringify(
    { mcpServers: { test: { url: 'https://example.org/mcp', id: 1234 } } },
    null,
    2,
  )
  const fence = String.fromCharCode(96).repeat(3)
  const t = lex(
    'برای **MCP** این کار رو بکن\n\n1. تنظیمات\n2. کار بعدی\n\n' +
      fence +
      'json\n' +
      json +
      '\n' +
      fence +
      '\n\n|عنوان|عدد|\n|---|---|\n|کد|2|',
  )
  assert.equal(t[0].tokens[1].type, 'strong')
  assert.equal(t.find((x) => x.type === 'list').items.length, 2)
  assert.equal(t.find((x) => x.type === 'table').rows.length, 1)
  const c = t.find((x) => x.type === 'code')
  assert.equal(c.text, json)
  assert.equal(languageOf(json), 'json')
  assert.equal(lex(json)[0].type, 'code')
  assert.equal(c.lang, 'json')
  const pieces = highlight(c.text, c.lang)
  assert.ok(pieces.some((p) => p.color))
  assert.equal(pieces.map((p) => p.body).join(''), json)
})
test('Syntax highlighting never alters code and unsupported tags fall back to plain text', () => {
  const src = '<script>window.a="&quot;";</script> 12345\n\tپیام'
  for (const tag of ['html', 'js', 'python', 'bash', 'json', 'other', '__proto__']) {
    assert.equal(
      highlight(src, tag)
        .map((p) => p.body)
        .join(''),
      src,
    )
  }
  assert.equal(lex('<script>alert(1)</script>')[0].type, 'html')
  for (const bad of [
    'javascript:alert(0)',
    'data:image/png',
    'https://hello@evil.com',
    'file:///data',
    '//example.org',
  ])
    assert.equal(safeHref(bad), false)
  assert.equal(safeHref('https://example.org/mcp'), true)
})
