# Home Inventory

A calm, responsive shared inventory demo for Lewis, Fornadel, and Ludwig. It tracks household items, locations, ownership, checkouts, loan requests, return reminders, and private in-app notifications.

## Demo authentication warning

**The demo profile switcher is not production authentication.** It is an intentionally replaceable session boundary for demonstrating Lewis, Fornadel, and Ludwig. Do not expose this application as a real private inventory on the public internet or at `inventory.fornadel.net` until Authentik or another equivalent identity provider is configured and every route uses its verified identity.

The active demo user is stored in an HTTP-only cookie by `/api/auth/login`. Authorization derives the current identity from that server-side session; item owners, borrowers, and notification recipients are never taken from client request bodies. Replace `src/lib/auth.ts` and the login/logout routes with Authentik/OIDC session verification when production authentication is available.

## Local development

Requirements: Node.js 22+ and npm.

```bash
npm install
npm run dev
```

Open `http://localhost:3000`, then choose Lewis, Fornadel, or Ludwig. SQLite and uploaded images are stored under `./data` by default.

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm start
```

## Docker

```bash
docker build -t home-inventory .
docker run --rm -p 3000:3000 -v home-inventory-data:/app/data home-inventory
```

Or use Compose:

```bash
docker compose up --build
```

The container runs as the `node` user where practical. The named `inventory-data` volume persists SQLite and uploaded images across container recreation. SQLite uses `/app/data/inventory.db`; uploads use `/app/data/uploads`.

To start fresh, remove the named volume with `docker compose down -v` only when you intentionally want to erase all inventory data.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATA_DIR` | `./data` | Persistent application data directory |
| `DATABASE_PATH` | `<DATA_DIR>/inventory.db` | SQLite database file |
| `PORT` | `3000` | Container/listen port |
| `DEMO_AUTH_ENABLED` | unset | Documents/demo gate; demo login remains explicitly demo-only |
| `SQL_VERBOSE` | unset | Set to `1` for Better SQLite query logging |

## Persistence and seeding

The SQLite schema is initialized safely at startup. Missing demo profile rows are added idempotently; realistic sample inventory is seeded only when the users table was empty. Restarting or rebuilding does not reseed or replace existing inventory data.

Image uploads are limited to JPEG, PNG, WebP, and GIF files up to 5 MB. Files are validated on upload and stored in the persistent data directory. External image URLs are not accepted.

## Demo inventory and flows

Browse, search, shared category/availability filtering, sorting, item details, notifications, and owner management are available after profile selection. “Things I’m checking out” shows items checked out to the active member. The Settings tab manages household-wide categories. A category cannot be deleted while inventory items use it. Item details include a shared question/comment thread; borrowers or owners can optionally attach a return note when marking an item available. Owners can add, edit, assign, return, and delete items. Non-owners can request checkout or intentionally force-checkout. Owners approve or decline pending requests. Borrowers and owners can return an item.

Checkout reminders support no reminder, 1 day, 1 week, 2 weeks, or 1 month. Reminder state is persisted as a real due timestamp and shown in inventory and in-app activity. The demo does not send email.

## Future domain and authentication

`inventory.fornadel.net` is the intended future domain. DNS, TLS, a reverse proxy, and hosting are intentionally not assumed. Before a real deployment, add Authentik/OIDC behind HTTPS, bind identities to the existing user keys or migrate users, replace demo cookies, set secure session configuration, configure CSRF protection appropriate to the proxy, and add a backup/restore strategy for the SQLite volume.
