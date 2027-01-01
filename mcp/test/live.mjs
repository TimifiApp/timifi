import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import assert from 'node:assert/strict'

const [query, city] = process.argv.slice(2)
if (!query || !process.env.MCP_TOKENS) throw Error('Set MCP_TOKENS and pass a public doctor name')
const client = new Client({ name: 'smoke', version: '1' })
try {
  await client.connect(
    new StreamableHTTPClientTransport(new URL('http://127.0.0.1:4470/paziresh24/mcp'), {
      requestInit: { headers: { Authorization: 'Bearer ' + process.env.MCP_TOKENS.split(',')[0] } },
    }),
  )
  const call = async (name, args) => {
    const result = await client.callTool({ name, arguments: args })
    assert.ok(!result.isError, result.content[0].text)
    return result.structuredContent
  }
  const { results } = await call('paziresh24_search_doctors', { query, city, limit: 1 })
  assert.ok(results.length, 'No doctor returned for this query')
  const profile = await call('paziresh24_get_profile', { url: results[0].url })
  assert.equal(profile.source, results[0].url)
  assert.equal(profile.heading, results[0].label)
  console.log(JSON.stringify({ match: results[0].label, heading: profile.heading, url: profile.source }))
} finally {
  await client.close()
}
