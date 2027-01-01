import test from 'node:test'
import assert from 'node:assert/strict'
import { endpoint, publicIP } from '../mcpNetwork.ts'

test('local hub requires operator opt-in and canonical TLS routes', () => {
  const base = 'https://mcp.timifi.ir'
  const before = process.env.TIMIFI_LOCAL_MCP
  try {
    delete process.env.TIMIFI_LOCAL_MCP
    assert.throws(() => endpoint(base + '/mcp'))
    process.env.TIMIFI_LOCAL_MCP = '1'
    for (const path of ['/mcp', '/paziresh24/mcp']) assert.equal(endpoint(base + path).href, base + path)
    for (const url of [
      'https://timifi.ir/mcp',
      'https://other.timifi.ir/mcp',
      'https://127.0.0.1/mcp',
      ...['/', '/admin', '/../mcp', '/%2fmcp', '/mcp?token=x', ':444/mcp', '/mcp/'].map((p) => base + p),
    ])
      assert.throws(() => endpoint(url))
    assert.equal(publicIP('127.0.0.1'), false)
  } finally {
    if (before === undefined) delete process.env.TIMIFI_LOCAL_MCP
    else process.env.TIMIFI_LOCAL_MCP = before
  }
})
