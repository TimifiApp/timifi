# Timifi

[MCP hub](https://mcp.timifi.ir/) · [Build and run connectors](mcp/README.md)

[فارسی](README.md) · [Website](https://timifi.ir/en/) · [AGPLv3](LICENSE)

**An open source AI assistant with English and Persian interfaces that gets work done with your own tools.**

Timifi is a chat app for Android, iOS and the web. It connects to your services over [MCP](https://modelcontextprotocol.io), reads reports, shows lists and charts, and follows your per-tool approval settings. The server and the data stay with you.

![Four screens of the app: start, booking approval, chart and a second organization](docs/images/app.png)

## Two products, one codebase

- **For organizations:** name, color, logo, tools, shortcuts, forms and assistant rules are defined on the server. The same app takes the shape of each organization. The picture shows one build with two made-up organizations.
- **Personal:** people set up their own assistant, MCP connections, browser, follow-ups and look.

## What it does

- The model chooses the tools and their order, and uses tool errors to correct its work.
- In the organization product, no action that changes data runs without an approval card, and none is repeated automatically after a lost connection.
- Accounts and organizations are isolated. Access to each tool depends on the person's role and plan.
- Persian voice messages can be transcribed on your own server.
- With a slow or missing connection, messages wait in line and are sent once when it returns.
- Each organization turns web search on or off for itself.

## Quick start

You need Node.js 24.10 or a later 24.x release, and a private network such as home Wi-Fi.

```bash
git clone https://github.com/TimifiApp/timifi.git
cd timifi
(cd server && npm ci)
(cd mobile && npm ci)
node dev.mjs
```

On Windows, run `Start-Timifi.cmd` instead. Then:

1. Open the admin panel at [127.0.0.1:4391](http://127.0.0.1:4391), choose the `demo` account and press «کد یک‌بارمصرف» for a one-time code.
2. Open the web app at the network address of the same machine, `http://IP:8081`, or scan the panel's QR code with Expo Go. Enter the code.
3. Press «نوبت‌ها» (appointments). Sign in with the `demo_facility` account to see the second organization.

Shortcuts work with made-up data and no model. For free conversation, add a model with a Chat Completions compatible API and function calling in the panel.

## Code map

| Folder | Purpose |
| --- | --- |
| `mobile/` | Expo and React Native app for Android, iOS and the web |
| `server/` | Fastify API, queue worker, MCP client, model loop, admin panel |
| `server/examples/` | Data and tools of the two made-up organizations |
| `browser/` | Server-side browser for the personal assistant |
| `infrastructure/` | Deployment files of timifi.ir, useful as an example |
| `site/` | Public website |

## Documentation

The detailed guides are in Persian: [setup](docs/setup.md), [self-hosting](docs/self-hosting.md), [design language](mobile/DESIGN.md). Translations are welcome. [Contributing](CONTRIBUTING.md), the [roadmap](ROADMAP.md) and [security](SECURITY.md) have English sections.

## Status

Timifi is under active development and has no stable release. Settings and the API may change. The interface is Persian and right-to-left only for now. The owner account of the personal product depends on Codex running on the server and is harder to set up than the organization product. Background sending and the Android assistant role have not been tested on a real phone yet.

## License

The code is available under [AGPL-3.0](LICENSE). You may run, change and share it. If you let others use a modified version over a network, you must also offer them its source code.

The license does not grant rights to the name "Timifi / تیمیفی" or its logo. The artwork is in `mobile/*.png`, `mobile/public/*.png` and `site/public/brand/`. Use your own name and icon when you publish your own version. The website font has its own license.

## Language and device features

The interface starts in Persian for Tehran and Kabul time zones and English elsewhere. Override it on the sign-in screen or in Settings → My account. Reply language is independent. Voice transcription depends on the speech model you configure. Native phone tools require an installed personal Android build. Automatic listening is opt-in. Phone calls and SMS require confirmation.
