import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect, type Page } from '@playwright/test'
import { E2E, RELAY_DIR } from './env'

export interface Box {
  device_id: string
  name: string
  token: string
  pairing_code: string
}

/** Provisions a box in the e2e database, like the team will do before shipping one. */
export function createBox(firstName = 'Jeanne'): Box {
  const out = execFileSync(
    'uv',
    ['run', 'python', 'scripts/create_device.py', firstName, '--json', '--database-url', E2E.databaseUrl],
    { cwd: RELAY_DIR, encoding: 'utf8' },
  )
  return JSON.parse(out.trim().split('\n').pop()!) as Box
}

/** Runs scripts/fake_box.py: the stand-in for the Raspberry Pi. */
export class FakeBox {
  private proc: ChildProcess | null = null
  readonly logFile: string

  constructor(readonly box: Box) {
    this.logFile = path.join(mkdtempSync(path.join(tmpdir(), 'fakebox-')), 'events.jsonl')
  }

  start(readDelay = 0.5) {
    this.proc = spawn(
      'uv',
      [
        'run', 'python', 'scripts/fake_box.py', this.box.token,
        '--url', E2E.boxURL, '--read-delay', String(readDelay), '--log', this.logFile,
      ],
      { cwd: RELAY_DIR, stdio: 'ignore' },
    )
    return this
  }

  stop() {
    this.proc?.kill('SIGTERM')
    this.proc = null
  }

  events(): Array<Record<string, unknown>> {
    if (!existsSync(this.logFile)) return []
    return readFileSync(this.logFile, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Record<string, unknown>)
  }

  async waitForEvent(match: (e: Record<string, unknown>) => boolean) {
    await expect.poll(() => this.events().some(match), { timeout: 7_000 }).toBe(true)
  }

  /** One-shot connection that raises an alert, as the box does on "je suis tombée". */
  alert(kind: 'emergency' | 'inactivity' | 'other', text: string) {
    execFileSync(
      'uv',
      ['run', 'python', 'scripts/fake_box.py', this.box.token, '--url', E2E.boxURL, '--alert', kind, text],
      { cwd: RELAY_DIR, stdio: 'pipe', timeout: 15_000 },
    )
  }
}

let counter = 0
export function uniqueEmail(prefix: string) {
  counter += 1
  return `${prefix}.${Date.now()}.${counter}@example.com`
}

export async function registerUser(page: Page, name: string, email = uniqueEmail(name.toLowerCase())) {
  await page.goto('/register')
  await page.getByLabel('Votre prénom').fill(name)
  await page.getByLabel('Adresse e-mail').fill(email)
  await page.getByLabel('Mot de passe').fill('motdepasse1')
  await page.getByRole('button', { name: 'Créer mon compte' }).click()
  await expect(page.getByRole('heading', { name: 'Associer un boîtier' })).toBeVisible()
  return email
}

export async function linkBox(page: Page, box: Box) {
  await page.getByLabel('Code d’association').fill(box.pairing_code.toLowerCase())
  await page.getByRole('button', { name: 'Associer', exact: true }).click()
  await expect(page.getByRole('heading', { name: `Messages à ${box.name.replace('Boîtier de ', '')}` })).toBeVisible()
}
