import { networkInterfaces } from 'node:os'
import { resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { existsSync, copyFileSync, mkdirSync, unlinkSync, constants } from 'node:fs'
import { createServer } from 'node:net'
process.chdir(import.meta.dirname)
if (!existsSync('server/.env')) copyFileSync('server/.env.example', 'server/.env', constants.COPYFILE_EXCL)
const ips = Object.entries(networkInterfaces()).flatMap(([name, items]) =>
  (items || [])
    .filter(
      (x) =>
        x.family === 'IPv4' &&
        !x.internal &&
        /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(x.address),
    )
    .map((x) => ({ name, address: x.address })),
)
const ip =
  process.env.TIMIFI_LAN ||
  ips.find((x) => !/virtual|wsl|hyper-v|docker|vmware|vpn/i.test(x.name))?.address
if (!ip || !ips.some((x) => x.address === ip))
  throw Error('Connect to a private LAN or specify a private IPv4 address in TIMIFI_LAN.')
for (const [port, host] of [
  [4390, ip],
  [4391, '127.0.0.1'],
  [4392, '127.0.0.1'],
  [8081, '0.0.0.0'],
]) {
  await new Promise((ok, fail) => {
    const probe = createServer()
    probe.once('error', fail)
    probe.listen(port, host, () => probe.close(ok))
  })
}
const children = []
let closing = false
const flag = 'server/data/stop-dev'
mkdirSync('server/data', { recursive: true })
if (existsSync(flag)) unlinkSync(flag)
function stop(code = 0) {
  if (closing) return
  closing = true
  for (const child of children) if (child.exitCode === null) child.kill()
  process.exitCode = code
  clearInterval(timer)
}
const timer = setInterval(() => {
  if (existsSync(flag)) {
    unlinkSync(flag)
    stop()
  }
}, 750)
function start(folder, args, vars) {
  const child = spawn(process.execPath, args, {
    cwd: resolve(folder),
    stdio: ['ignore', 'inherit', 'inherit'],
    windowsHide: true,
    env: { ...process.env, ...vars },
  })
  children.push(child)
  child.on('exit', (code) => {
    if (!closing) {
      console.error(args[0], 'stopped', code)
      stop(1)
    }
  })
}
process.on('SIGINT', () => stop())
process.on('SIGTERM', () => stop())
const address = 'exp://' + ip + ':8081'
console.log('Phone:', address, '\nPair on this computer: http://127.0.0.1:4391\nPress Ctrl+C to stop.')
start('server', ['examples.ts'], { EXAMPLES_PORT: '4392' })
start('server', ['--env-file-if-exists=.env', 'api.ts'], {
  API_HOST: ip,
  API_PORT: '4390',
  ADMIN: 'on',
  EXPO_LAN_URL: address,
  WEB_ORIGIN: 'http://' + ip + ':8081',
})
start('server', ['--env-file-if-exists=.env', 'worker.ts'], {})
start(
  'mobile',
  ['node_modules/expo/bin/cli', 'start', '--go', '--lan', '--port', '8081', '--max-workers', '3'],
  {
    REACT_NATIVE_PACKAGER_HOSTNAME: ip,
    EXPO_PUBLIC_API_URL: 'http://' + ip + ':4390',
    EXPO_NO_TELEMETRY: '1',
    __UNSAFE_EXPO_HOME_DIRECTORY: resolve('mobile/.expo/cli'),
  },
)
