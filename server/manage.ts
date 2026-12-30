import { load, save } from './config.ts'
import { discover } from './mcp.ts'
import { pairCode } from './api.ts'
import { init, closeDb } from './db.ts'
import { available } from './localSpeech.ts'
const [, , cmd, id] = process.argv
try {
  const c = load()
  if (cmd === 'pair' && id) {
    await init()
    console.log(await pairCode(id))
  } else if (cmd === 'nava' && id && c.accounts[id]) {
    if (!available()) throw Error('Install the local speech runtime and download Nava first.')
    const p = c.profiles[c.accounts[id].profile]
    if ((c.models.nava && c.models.nava.baseUrl !== 'local:nava') || (p.speech && p.speech !== 'nava'))
      throw Error('Speech is already configured. Check the profile first.')
    c.models.nava = { baseUrl: 'local:nava', model: 'nava-nano-q8' }
    p.speech = 'nava'
    save(c)
    console.log('Local speech enabled for profile', c.accounts[id].profile)
  } else if (cmd === 'discover' && id && c.servers[id])
    console.log(JSON.stringify(await discover(c.servers[id]), null, 2))
  else if (cmd === 'init') {
    save(c)
    console.log('Server configuration ready.')
  } else {
    console.log('npm run tools -- init | discover <server> | pair <account> | nava <account>')
    process.exitCode = 1
  }
} finally {
  await closeDb()
}
