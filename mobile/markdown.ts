import { marked, type Token } from 'marked'
import hljs from 'highlight.js/lib/core'
import javascript from 'highlight.js/lib/languages/javascript'
import typescript from 'highlight.js/lib/languages/typescript'
import python from 'highlight.js/lib/languages/python'
import json from 'highlight.js/lib/languages/json'
import bash from 'highlight.js/lib/languages/bash'
import css from 'highlight.js/lib/languages/css'
import xml from 'highlight.js/lib/languages/xml'
import sql from 'highlight.js/lib/languages/sql'

for (const [name, language] of Object.entries({
  javascript,
  typescript,
  python,
  json,
  bash,
  css,
  xml,
  sql,
}))
  hljs.registerLanguage(name, language)

export function lex(body: string): Token[] {
  try {
    if (languageOf(body) === 'json') return [{ type: 'code', raw: body, text: body, lang: 'json' }]
    return marked.lexer(body, { gfm: true, breaks: true })
  } catch {
    return [{ type: 'text', raw: body, text: body }]
  }
}
export function languageOf(code: string, tag?: string) {
  const explicit = tag?.trim().split(/\s+/)[0]?.toLowerCase()
  if (explicit && /^[a-z0-9.+#_-]{1,22}$/.test(explicit)) return explicit
  if (/^\s*[\[{]/.test(code)) {
    try {
      JSON.parse(code)
      return 'json'
    } catch {}
  }
  return 'code'
}
const palette: Record<string, string> = {
  attr: '#90D3FF',
  attribute: '#90D3FF',
  name: '#90D3FF',
  string: '#ABDEAE',
  number: '#FFC389',
  keyword: '#D8ADFF',
  literal: '#FFC389',
  built_in: '#80DBEF',
  title: '#9AB9FF',
  comment: '#99A5BC',
  meta: '#FFB5C1',
  operator: '#F6A9C2',
  variable: '#F9C78D',
}
const entities: Record<string, string> = {
  '&lt;': '<',
  '&gt;': '>',
  '&amp;': '&',
  '&quot;': '"',
  '&#x27;': "'",
}
type Piece = { body: string; color?: string }
// Consume just the highlighter's span tokens. Never pass message HTML to a WebView.
export function highlight(code: string, lang: string): Piece[] {
  const plain = [{ body: code }]
  if (code.length > 9000 || !hljs.getLanguage(lang)) return plain
  try {
    const value = hljs.highlight(code, { language: lang, ignoreIllegals: true }).value
    const result: Piece[] = []
    const stack: (string | undefined)[] = []
    for (const part of value.split(/(<span class="[^"]+">|<\/span>)/g)) {
      if (!part) continue
      if (part === '</span>') stack.pop()
      else if (part.startsWith('<span '))
        stack.push(palette[part.match(/hljs-([\w-]+)/)?.[1] || ''] || stack.at(-1))
      else
        result.push({
          color: stack.at(-1),
          body: part.replace(/&(lt|gt|amp|quot|#x27);/g, (m) => entities[m]),
        })
      if (result.length > 1300) return plain
    }
    return result.map((p) => p.body).join('') === code ? result : plain
  } catch {
    return plain
  }
}
