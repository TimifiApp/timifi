import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'

export class PublicError extends Error {}
export type Connector = {
  id: string
  title: string
  relay?: boolean
  available?: boolean
  tools?: string[]
  register(server: McpServer, signal: AbortSignal): void
}

export function reader<S extends z.ZodRawShape>(
  server: McpServer,
  name: string,
  description: string,
  fields: S,
  run: (input: z.output<z.ZodObject<S>>) => Promise<Record<string, unknown>>,
) {
  const inputSchema = z.strictObject(fields)
  server.registerTool(
    name,
    {
      description,
      inputSchema,
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async (args: unknown) => {
      try {
        const data = await run(inputSchema.parse(args))
        return {
          structuredContent: data,
          content: [{ type: 'text' as const, text: JSON.stringify(data) }],
        }
      } catch (err) {
        return {
          isError: true,
          content: [
            {
              type: 'text' as const,
              text:
                err instanceof PublicError
                  ? err.message
                  : 'دریافت اطلاعات ممکن نشد. اتصال و دسترسی به سایت را بررسی کنید.',
            },
          ],
        }
      }
    },
  )
}
