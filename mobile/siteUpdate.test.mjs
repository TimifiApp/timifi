import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { createRequire } from 'node:module'
const ts = createRequire(import.meta.url)('typescript')
import { newer } from './releaseRules.ts'

// Exercise the real foreground effect with deterministic AppState, time and network.
const code = ts.transpileModule(
  readFileSync(new URL('./SiteUpdate.tsx', import.meta.url), 'utf8'),
  {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
    },
    fileName: 'SiteUpdate.tsx',
  },
).outputText
const sixHours = 6 * 3600000
function mount(web = false) {
  let now = 100000000,
    change,
    cleanup,
    presentations = 0
  const tasks = new Map(),
    requests = [],
    storage = new Map()
  const AppState = {
    currentState: 'active',
    addEventListener(_, fn) {
      change = fn
      return {
        remove() {
          change = null
        },
      }
    },
  }
  const advance = async (ms) => {
    const end = now + ms
    for (;;) {
      const next = [...tasks.entries()]
        .filter(([, v]) => v.time <= end)
        .sort((a, b) => a[1].time - b[1].time)[0]
      if (!next) break
      tasks.delete(next[0])
      now = next[1].time
      void next[1].fn()
      await flush()
    }
    now = end
  }
  const flush = () => new Promise((r) => setImmediate(r))
  const react = {
    useEffect(fn) {
      cleanup = fn()
    },
    useState(v) {
      return [v, () => presentations++]
    },
    useRef(current) {
      return { current }
    },
    useCallback(fn) {
      return fn
    },
    createContext() {
      return { Provider: 'check' }
    },
    createElement(_, props) {
      return props
    },
  }
  const mocks = {
    'expo-constants': { expoConfig: { extra: { siteRelease: { versionCode: 10 } } } },
    react,
    'react-native': { AppState, Platform: { OS: web ? 'web' : 'android' } },
    './assist': { assistReady: true },
    './identity': { personal: true },
    './releaseRules': { newer },
    './net': { personalPath: '/personal/' },
    './keep': { keep: { read: (k) => storage.get(k), write: (k, v) => storage.set(k, v) } },
  }
  const exports = {}
  runInNewContext(code, {
    exports,
    require: (name) => mocks[name] ?? {},
    AbortController,
    Date: { now: () => now },
    localStorage: { getItem: () => null },
    document: { hidden: false, scripts: [{ src: 'index-' + 'a'.repeat(32) + '.js' }] },
    setTimeout(fn, delay) {
      const id = Symbol()
      tasks.set(id, { fn, time: now + delay })
      return id
    },
    clearTimeout(id) {
      tasks.delete(id)
    },
    fetch(url, { signal }) {
      return new Promise((resolve, reject) => {
        requests.push({ url, resolve, reject })
        signal.addEventListener('abort', () => reject(Error('timeout')), { once: true })
      })
    },
  })
  const view = exports.UpdateCheck({ children: null })
  return {
    requests,
    advance,
    storage,
    manual: () => view.value(true),
    unmount: () => cleanup(),
    shown: () => presentations,
    state(next) {
      AppState.currentState = next
      change(next)
    },
    async fail() {
      requests.at(-1).reject(Error('offline'))
      await flush()
    },
    async ok(versionCode = 10) {
      requests
        .at(-1)
        .resolve({
          ok: true,
          json: async () => ({
            version: '1.2.3',
            versionCode,
            bytes: 1000,
            sha256: 'ab'.repeat(32),
          }),
        })
      await flush()
    },
  }
}
async function overlap() {
  const app = mount()
  await app.advance(3499)
  assert.equal(app.requests.length, 0)
  await app.advance(1)
  assert.equal(app.requests.length, 1)
  app.state('background')
  app.state('active')
  await app.advance(3500)
  assert.equal(app.requests.length, 1)
  return app
}
test('foreground return during a failed check retries once after 9 seconds', async () => {
  const app = await overlap()
  await app.fail()
  await app.advance(8999)
  assert.equal(app.requests.length, 1)
  await app.advance(1)
  assert.equal(app.requests.length, 2)
  await app.fail()
  await app.advance(13000)
  assert.equal(app.requests.length, 2)
})
test('multiple foreground changes during a timeout still schedule a single retry', async () => {
  const app = await overlap()
  app.state('background')
  app.state('active')
  await app.advance(8500)
  await app.advance(9000)
  assert.equal(app.requests.length, 2)
})
test('success after return respects the six-hour automatic cooldown', async () => {
  const app = await overlap()
  await app.ok()
  app.state('background')
  app.state('active')
  await app.advance(sixHours - 3500)
  assert.equal(app.requests.length, 1)
  app.state('background')
  app.state('active')
  await app.advance(3500)
  assert.equal(app.requests.length, 2)
})
test('no retry in background, after unmount or when auto checks are off', async () => {
  for (const mode of ['background', 'unmount', 'disabled']) {
    const app = await overlap()
    await app.fail()
    if (mode === 'background') app.state(mode)
    if (mode === 'unmount') app.unmount()
    if (mode === 'disabled') app.storage.set('auto-updates', false)
    await app.advance(20000)
    assert.equal(app.requests.length, 1)
  }
})
test('an available release is presented once even if two effects observed the request', async () => {
  const app = await overlap()
  await app.ok(11)
  assert.equal(app.shown(), 1)
  assert.equal(app.requests.length, 1)
})
test('manual checks bypass the cooldown without starting parallel requests', async () => {
  const app = mount()
  await app.advance(3500)
  const busy = app.manual()
  assert.equal(app.requests.length, 1)
  await app.ok()
  await busy
  const manual = app.manual()
  assert.equal(app.requests.length, 2)
  await app.ok()
  assert.equal(await manual, 'current')
})
test('web foreground checks do not inherit the Android retry', async () => {
  const app = mount(true)
  await app.advance(3500)
  assert.equal(app.requests[0].url, '/personal/')
  await app.fail()
  await app.advance(20000)
  assert.equal(app.requests.length, 1)
})
