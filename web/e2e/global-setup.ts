import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { E2E, RELAY_DIR } from './env'

// Fresh schema for every run, built with the real Alembic migrations.
export default function globalSetup() {
  if (!existsSync(path.resolve('dist/index.html'))) {
    throw new Error('web/dist is missing: run `npm run build` first (npm run test:e2e does it).')
  }
  const env = { ...process.env, RELAY_DATABASE_URL: E2E.databaseUrl }
  for (const target of ['base', 'head']) {
    execFileSync('uv', ['run', 'alembic', target === 'base' ? 'downgrade' : 'upgrade', target], {
      cwd: RELAY_DIR,
      env,
      stdio: 'pipe',
    })
  }
}
