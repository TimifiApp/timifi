import { mkdir, writeFile } from 'node:fs/promises'
const id = process.argv[2]
if (!id || !/^[a-z][a-z0-9-]{1,39}$/.test(id)) throw Error('Usage: npm run create-connector -- name')
const directory = new URL('../connectors/' + id + '/', import.meta.url)
await mkdir(directory)
await writeFile(
  new URL('index.ts', directory),
  `import { reader, type Connector } from '../../sdk/index.ts'

export const connector: Connector = {
  id: '${id}',
  title: '${id}',
  register(server) {
    reader(server, '${id}_about', 'Connector information', {}, async () => ({ name: '${id}' }))
  },
}
`,
  { flag: 'wx' },
)
console.log('Add tests and register the reviewed connector in gateway.ts')
