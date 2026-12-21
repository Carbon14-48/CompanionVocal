import { expect, test } from '@playwright/test'
import { createBox, FakeBox, linkBox, registerUser, uniqueEmail } from './helpers'

let fakeBox: FakeBox | null = null
test.afterEach(() => {
  fakeBox?.stop()
  fakeBox = null
})

test('a relative signs up, links the box and a message is delivered then read @desktop', async ({ page }) => {
  const box = createBox('Jeanne')
  await registerUser(page, 'Camille')
  await linkBox(page, box)

  // The Pi is not connected yet: the page says so.
  await expect(page.getByTestId('box-status')).toHaveText('Boîtier hors ligne')
  await page.getByLabel('Votre message').fill('Bonjour Mamie, je passe dimanche !')
  await page.getByRole('button', { name: 'Envoyer' }).click()
  const bubble = page.getByTestId('message').filter({ hasText: 'je passe dimanche' })
  await expect(bubble).toContainText('Envoyé')

  // The box comes online, receives the waiting message, the senior listens to it.
  fakeBox = new FakeBox(box).start(0.5)
  await expect(page.getByTestId('box-status')).toHaveText('Boîtier connecté')
  await fakeBox.waitForEvent((e) => e.type === 'message' && e.text === 'Bonjour Mamie, je passe dimanche !')
  await expect(bubble).toContainText(/Lu à \d{2}:\d{2}/)

  // While online, a new message arrives within the FP2 target (< 2 s) and is read.
  const started = Date.now()
  await page.getByLabel('Votre message').fill('Et je vous apporte des fleurs.')
  await page.getByRole('button', { name: 'Envoyer' }).click()
  await fakeBox.waitForEvent((e) => e.text === 'Et je vous apporte des fleurs.')
  expect(Date.now() - started).toBeLessThan(2_000 + 500) // +500 ms for log-file polling
  await expect(page.getByTestId('message').filter({ hasText: 'fleurs' })).toContainText(/Lu à/)

  // Messages survive a reload.
  await page.reload()
  await expect(page.getByTestId('message')).toHaveCount(2)
})

test('reminders are created, paused and deleted, and pushed to the box', async ({ page }) => {
  const box = createBox('Robert')
  await registerUser(page, 'Paul')
  await linkBox(page, box)
  fakeBox = new FakeBox(box).start()
  await expect(page.getByTestId('box-status')).toHaveText('Boîtier connecté')

  await page.getByRole('link', { name: 'Rappels' }).click()
  await page.getByLabel('Intitulé').fill('Rendez-vous chez le kiné')
  await page.getByLabel('Heure').fill('15:00')
  await page.getByLabel('Une seule fois').check()
  await page.getByLabel('Date').fill('2027-01-05')
  await page.getByRole('button', { name: 'Ajouter le rappel' }).click()

  const card = page.getByTestId('reminder').filter({ hasText: 'kiné' })
  await expect(card).toContainText('Le mardi 5 janvier 2027 à 15:00')
  await fakeBox.waitForEvent(
    (e) => e.type === 'reminder_upsert' && (e.reminder as { label: string }).label === 'Rendez-vous chez le kiné',
  )

  await card.getByRole('switch').uncheck()
  await expect(card).toContainText('En pause')
  await fakeBox.waitForEvent(
    (e) => e.type === 'reminder_upsert' && (e.reminder as { active: boolean }).active === false,
  )

  page.once('dialog', (dialog) => void dialog.accept())
  await card.getByRole('button', { name: /Supprimer/ }).click()
  await expect(page.getByText('Aucun rappel pour l’instant.')).toBeVisible()
  await fakeBox.waitForEvent((e) => e.type === 'reminder_delete')
})

test('an alert from the box reaches the page live and is acknowledged @desktop', async ({ page }) => {
  const box = createBox('Jeanne')
  await registerUser(page, 'Camille')
  await linkBox(page, box)
  fakeBox = new FakeBox(box)

  fakeBox.alert('emergency', 'Jeanne dit être tombée dans la cuisine')
  const banner = page.getByRole('alert').filter({ hasText: 'alerte non traitée' })
  await expect(banner).toHaveText(/1 alerte non traitée/)
  await banner.getByRole('link', { name: 'Voir' }).click()

  const card = page.getByTestId('alert').first()
  await expect(card).toContainText('Demande d’aide')
  await expect(card).toContainText('Jeanne dit être tombée dans la cuisine')
  await card.getByRole('button', { name: 'J’ai pris connaissance' }).click()
  await expect(card).toContainText('Pris en charge par Camille')
  await expect(banner).toBeHidden()
})

test('settings are saved and sent to the box; data can be erased', async ({ page }) => {
  const box = createBox('Jeanne')
  await registerUser(page, 'Camille')
  await linkBox(page, box)
  fakeBox = new FakeBox(box).start()
  await expect(page.getByTestId('box-status')).toHaveText('Boîtier connecté')
  await page.getByLabel('Votre message').fill('Un message à effacer')
  await page.getByRole('button', { name: 'Envoyer' }).click()

  await page.getByRole('link', { name: 'Réglages' }).click()
  await expect(page.getByTestId('pairing-code')).toHaveText(box.pairing_code)
  await page.getByLabel('Coucher').fill('21:30')
  await page.getByLabel('Seuil d’inactivité (heures)').fill('8')
  await page.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page.getByText('Enregistré')).toBeVisible()
  await fakeBox.waitForEvent(
    (e) =>
      e.type === 'settings' &&
      (e.settings as { sleep_start: string }).sleep_start === '21:30:00' &&
      (e.settings as { inactivity_threshold_hours: number }).inactivity_threshold_hours === 8,
  )

  page.once('dialog', (dialog) => void dialog.accept())
  await page.getByRole('button', { name: 'Effacer messages, rappels et alertes' }).click()
  await expect(page.getByText('Les données ont été effacées.')).toBeVisible()
  await page.getByRole('link', { name: 'Messages' }).click()
  await expect(page.getByText('Aucun message pour l’instant. Écrivez le premier !')).toBeVisible()
})

test('a second relative joins with the code; strangers cannot see the box', async ({ page, browser }) => {
  const box = createBox('Jeanne')
  await registerUser(page, 'Camille')
  await linkBox(page, box)

  // Paul joins with the same code and sees Camille's messages live.
  const paulCtx = await browser.newContext({ locale: 'fr-FR' })
  const paul = await paulCtx.newPage()
  await registerUser(paul, 'Paul')
  await linkBox(paul, box)
  await page.getByLabel('Votre message').fill('Coucou de Camille')
  await page.getByRole('button', { name: 'Envoyer' }).click()
  await expect(paul.getByTestId('message').filter({ hasText: 'Coucou de Camille' })).toContainText('Camille')
  await paul.getByRole('link', { name: 'Réglages' }).click()
  await expect(paul.getByText(/Seul le proche référent/)).toBeVisible()

  // A stranger who guesses the URL is sent to the link page.
  const strangerCtx = await browser.newContext({ locale: 'fr-FR' })
  const stranger = await strangerCtx.newPage()
  await registerUser(stranger, 'Intrus')
  await stranger.goto(`/boxes/${box.device_id}/messages`)
  await expect(stranger.getByRole('heading', { name: 'Associer un boîtier' })).toBeVisible()
  await expect(stranger.getByText('Coucou de Camille')).toHaveCount(0)

  await paulCtx.close()
  await strangerCtx.close()
})

test('the page can be used in English, and the choice is remembered', async ({ page }) => {
  const box = createBox('Jeanne')
  await registerUser(page, 'Camille')
  await linkBox(page, box)

  await page.getByRole('button', { name: 'English' }).click()
  await expect(page.getByRole('heading', { name: 'Messages to Jeanne' })).toBeVisible()
  await expect(page.getByTestId('box-status')).toHaveText('Companion offline')
  await page.getByRole('link', { name: 'Reminders' }).click()
  await expect(page.getByRole('heading', { name: 'New reminder' })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('heading', { name: 'New reminder' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')

  await page.getByRole('button', { name: 'Français' }).click()
  await expect(page.getByRole('heading', { name: 'Nouveau rappel' })).toBeVisible()
})

test('log out, wrong password, log back in', async ({ page }) => {
  const email = uniqueEmail('camille')
  await registerUser(page, 'Camille', email)
  await page.getByRole('button', { name: 'Se déconnecter' }).click()
  await expect(page.getByRole('heading', { name: 'Connexion' })).toBeVisible()

  await page.getByLabel('Adresse e-mail').fill(email)
  await page.getByLabel('Mot de passe').fill('mauvais-mdp')
  await page.getByRole('button', { name: 'Se connecter' }).click()
  await expect(page.getByRole('alert')).toHaveText('Adresse e-mail ou mot de passe incorrect.')

  await page.getByLabel('Mot de passe').fill('motdepasse1')
  await page.getByRole('button', { name: 'Se connecter' }).click()
  await expect(page.getByRole('heading', { name: 'Associer un boîtier' })).toBeVisible()
})
