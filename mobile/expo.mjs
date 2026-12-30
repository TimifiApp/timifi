import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
const result = spawnSync(process.execPath, ['node_modules/expo/bin/cli', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, EXPO_NO_TELEMETRY: '1', __UNSAFE_EXPO_HOME_DIRECTORY: resolve('.expo', 'cli') },
})
process.exitCode = result.status ?? 1
