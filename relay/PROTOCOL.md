# Protocole boîtier ↔ relais (WebSocket)

Document de référence pour l'équipe « Embarqué et voix » : ce que le Raspberry Pi doit envoyer et recevoir. `scripts/fake_box.py` est une implémentation de référence (environ 60 lignes).

## Connexion

- URL : `wss://<relais>/ws/box` (`ws://localhost:8000/ws/box` en développement).
- Authentification : en-tête HTTP `Authorization: Bearer <jeton du boîtier>`. Le jeton est donné **une seule fois** par `scripts/create_device.py` et le serveur n'en garde que l'empreinte SHA-256.
- C'est toujours le boîtier qui ouvre la connexion (sortante), donc aucun port n'est à ouvrir sur la box Internet de la personne.
- Si le jeton est refusé, le relais ferme avec le code **4401** : ne pas se reconnecter en boucle.
- En cas de coupure, se reconnecter avec un délai croissant (1 s, 2 s, 4 s… plafonné à 30 s).
- Plusieurs connexions avec le même jeton sont acceptées : chacune reçoit tous les événements.

Tous les messages sont des objets JSON (une trame texte par objet). Les heures sont en `HH:MM:SS` (heure locale de la personne) et les horodatages en ISO 8601 UTC.

## Relais → boîtier

### `sync` : toujours le premier message après la connexion

```json
{"type": "sync",
 "settings": {"sleep_start": "22:00:00", "sleep_end": "07:00:00",
              "inactivity_threshold_hours": 12, "max_initiatives_per_day": 6,
              "tts_speed": 0.9, "updated_at": "..."},
 "reminders": [ <Reminder>, ... ]}
```

Le boîtier **remplace** ses rappels et réglages locaux (SQLite) par ce contenu.

Juste après, le relais renvoie chaque message que le boîtier n'a pas encore acquitté (statut `sent`), sous forme d'événements `message`.

### `message` : un proche a écrit

```json
{"type": "message", "id": "3a96…", "author_name": "Camille",
 "text": "Bonjour Mamie !", "created_at": "2026-12-13T19:43:02.105219Z"}
```

À faire :
1. enregistrer le message localement, puis envoyer `ack` avec le statut `delivered` ;
2. l'annoncer au bon moment, selon les règles de garde : « Camille vous a écrit, je vous le lis ? » ;
3. une fois lu à voix haute, envoyer `ack` avec le statut `read`.

### `reminder_upsert` / `reminder_delete`

```json
{"type": "reminder_upsert", "reminder": {
   "id": "43c3…", "device_id": "…", "author_id": "…", "label": "Cachet",
   "at_time": "12:00:00", "days": [0,1,2,3,4,5,6], "on_date": null,
   "active": true, "created_at": "…"}}
{"type": "reminder_delete", "id": "43c3…"}
```

- `days` : 0 = lundi … 6 = dimanche.
- Un rappel ponctuel a `days: []` et une date dans `on_date` (`YYYY-MM-DD`).
- Si `active` vaut `false`, le rappel est en pause : ne pas le déclencher.

### `settings`

```json
{"type": "settings", "settings": { ...mêmes champs que dans sync... }}
```

### Réponses

- `{"type": "pong"}` en réponse à un `ping`.
- `{"type": "alert_received", "id": "…"}` en réponse à une `alert`.
- `{"type": "error", "code": "invalid_event" | "unknown_message"}` quand un événement est refusé.

## Boîtier → relais

| Événement | Exemple | Effet |
|---|---|---|
| `ack` | `{"type":"ack","message_id":"3a96…","status":"delivered"}` | Statut du message (`delivered`, puis `read`). Le statut ne recule jamais : un `ack` en double ou dans le désordre est ignoré. Envoyer directement `read` est aussi accepté. |
| `alert` | `{"type":"alert","kind":"emergency","text":"Jeanne dit être tombée"}` | Crée une alerte, prévient tous les proches en direct et répond `alert_received`. `kind` vaut `emergency`, `inactivity` ou `other` ; `text` fait au plus 500 caractères. |
| `ping` | `{"type":"ping"}` | Maintien de la connexion (toutes les 30 s environ). |

Rappels pour le boîtier :
- les alertes partent **après** la réponse fixe locale (« Appelez le 15… ») : le relais n'est qu'un moyen de prévenir les proches ;
- si la connexion est coupée, mettre l'alerte en file d'attente locale et l'envoyer dès la reconnexion (mode dégradé F8) ;
- ne jamais envoyer de contenu de conversation ni d'audio au relais (exigence FC1).

## Page des proches (navigateur) : `/ws/proche?token=<JWT>`

Les événements envoyés à tous les proches associés au boîtier :
- `message_new` ;
- `message_status` ;
- `alert` ;
- `alert_ack` ;
- `box_status` (`{"device_id": "…", "online": true}`).

Le navigateur peut envoyer `ping` (en texte brut) et reçoit `pong` en réponse.
