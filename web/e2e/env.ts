import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
export const RELAY_DIR = path.resolve(here, '../../relay')

const port = Number(process.env.E2E_PORT ?? 8020)

export const E2E = {
  port,
  baseURL: `http://localhost:${port}`,
  boxURL: `ws://localhost:${port}/ws/box`,
  databaseUrl:
    process.env.E2E_DATABASE_URL ??
    'postgresql+asyncpg://compagnon:compagnon@localhost:5432/compagnon_e2e',
}
