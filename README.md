# BackendCrt — API CRT Radès

REST API (`/api/v1`) for the crtRades app (MongoDB).

## Colis (structured parcels + QR)

- **Model**: each physical colis belongs to a `CampaignAction`, has composition lines, status (`draft` → `prepared` → `distributed` / `cancelled`), optional beneficiary family, and a unique **`publicToken`** (never put Mongo `_id` in QR codes).
- **KPI**: `metrics.deliveredPacksCount` is **recomputed** from the number of colis with `status: distributed` for that campaign (`src/utils/colisSync.js`). Prefer recording deliveries via the colis endpoints so counts stay aligned with the dashboard.
- **Public lookup**: `GET /api/v1/public/colis/:token` — optional `Authorization: Bearer` for a fuller payload when the user is allowed on the campaign.
- **PDF tags**: `GET /api/v1/actions/:actionId/colis/export-tags.pdf` (auth, pilotage / responsable). QR encodes `crt://colis/<token>` (override scheme with `COLIS_QR_SCHEME`). The PDF also prints the public API URL line for quick tests in a browser.
- **QR image (one colis)**: `GET /api/v1/actions/:actionId/colis/:colisId/qr.png` (auth, tout participant à la campagne) — PNG haute résolution pour étiquette.
- **Deliver without Mongo id** (e.g. after scanning only the token): `POST /api/v1/colis/deliver-token/:token`.

### Workflow de modification (colis non distribués)

- Tout bénévole lié à la campagne peut **proposer** une modification (`PATCH` ou affectation famille) : la proposition est stockée dans `pendingEdit` jusqu’à validation.
- **Validation directe** (application immédiate) : **responsable sociale** (`responsable sociale`), **chef d’action** (`owner.responsibleUserId`), ou **admin**.
- **Approuver / rejeter** : `POST .../approve-pending` et `POST .../reject-pending` (mêmes rôles que ci-dessus).
- **Livraison** : impossible tant qu’une proposition est en attente (il faut approuver ou rejeter d’abord).

### Local tests

1. `npm run seed` — creates sample colis with fixed tokens such as `qrseed_social_ramadan_002_bbbbbbbbbbbbbbbbbbbbbbbb` on the “Ramadan Aid 2026” campaign.
2. Open: `GET http://localhost:4000/api/v1/public/colis/<token>` (no auth).
3. Deep link in app: `crt://colis/<token>` (requires `scheme` in the Expo app).
4. Export PDF from the app (Campagne → Colis → **PDF étiquettes**) or via curl with a JWT.

Environment (see `.env.example`):

- `COLIS_QR_SCHEME` — default `crt` (produces `crt://colis/...` in QR).
- `PUBLIC_API_BASE_URL` — absolute API base printed on PDFs (defaults to request host).
- `RSV_MIN_DAYS_BEFORE_START` — (optionnel, défaut **1**) nombre de jours minimum entre aujourd’hui et la date de début pour considérer une campagne **active** comme « ouverte au RSVP » et déclencher l’invitation push (une fois par campagne, champ `rsvpInviteSentAt`).

## RSVP avant campagne & notifications push

- **Modèle** : `participantRsvp` sur `CampaignAction` (`{ [userId]: { status: 'joining'|'declined', updatedAt } }`). Distinct des **présences terrain** (`attendanceRecords` / QR le jour J).
- **API** : `PATCH /api/v1/actions/:id/rsvp`, `GET /api/v1/actions/:id/rsvp-summary`, `POST /api/v1/actions/:id/notify-participants` (message libre, droits pilotage / chef / resp. jeunesse / resp. section).
- **Push** : `POST /api/v1/auth/push-token` enregistre le jeton Expo par utilisateur (`pushExpoTokens` sur `User`, jamais renvoyé au client). Envoi serveur via **Expo Push API** (`src/services/pushService.js`). Invitation automatique une fois quand la campagne devient **éligible** (statut `active` + fenêtre de dates).

### Côté développeur (app Expo)

Les notifications réelles nécessitent un build avec **EAS**, un **projet Expo** (`extra.eas.projectId` dans `app.json` ou généré par `eas init`), et les **credentials** FCM (Android) / APNs (iOS) dans le tableau de bord EAS. Les simulateurs iOS ne reçoivent pas les pushes ; tester sur appareil physique.
