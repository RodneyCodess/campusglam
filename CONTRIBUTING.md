# Contributing to Campus Glam

This guide explains how we work together on this repo. If you're new, start with the [README](README.md) to get the project running locally, then read this.

---

## Branches

We use three kinds of branches:

| Branch | What it's for | Who pushes to it |
|---|---|---|
| `main-production` | Stable, demo-ready code. This is what gets deployed. | Nobody directly. Only merged from `dev`. |
| `dev` | Finished, reviewed features. Our shared working version. | Nobody directly. Only merged from feature branches through pull requests. |
| `feature/...`, `fix/...`, `docs/...` | One task each. Short-lived and deleted after merging. | You, for your own task. |

Code always flows **upward**:

```
your branch  →  dev  →  main-production
```

**Never push directly to `dev` or `main-production`.** Never create branches off `main-production`. Always branch off `dev`.

### Branch naming

Start with the type of change, then a short description using dashes:

- `feature/create-services-table`: new functionality
- `fix/login-redirect-bug`: fixing something broken
- `docs/update-readme`: documentation only

If the task has a Linear issue, include its ID, e.g. `feature/CAM-12-create-services-table`. This links the branch to the issue automatically.

---

## Working on a task, step by step

### 1. Start from the latest `dev`

```bash
git checkout dev
git pull
```

Always pull first so you're building on your teammates' latest work.

### 2. Create your branch

```bash
git checkout -b feature/your-task-name
```

### 3. Do the work and commit as you go

```bash
git add .
git commit -m "Add POST /services endpoint"
```

Commit messages should be short and describe what the commit does, starting with a verb: "Add", "Fix", "Update", "Remove". Small, frequent commits are better than one giant commit at the end.

Before every commit, run `git status` and make sure no `.env` files or `node_modules/` are included.

### 4. Push your branch

The first time you push a new branch:

```bash
git push -u origin feature/your-task-name
```

After that, just:

```bash
git push
```

### 5. Open a pull request

On GitHub, open a pull request with:

- **base:** `dev`
- **compare:** your branch

Fill in the description using the template below and request a review from a teammate. Move the Linear issue to **In Review**.

### 6. Address review feedback (if needed)

Make any requested changes on the same branch, commit, and `git push`. The pull request updates automatically.

### 7. Merge and clean up

Once approved, merge the pull request on GitHub and delete the branch (GitHub shows a button for this). Move the Linear issue to **Done**. Then locally:

```bash
git checkout dev
git pull
git branch -d feature/your-task-name
```

---

## Keeping your branch up to date

If `dev` has changed while you've been working, pull those changes into your branch:

```bash
git checkout dev
git pull
git checkout feature/your-task-name
git merge dev
```

If Git reports a **merge conflict**, it means you and a teammate changed the same lines. Don't panic and don't just delete their code. Open the conflicting files, decide which version to keep (or combine them), and ask the person whose code it is if you're not sure.

---

## Building a feature

Build each feature from the bottom up, and test each layer before moving to the next:

1. **Database:** create or change tables with a migration (see below).
2. **Backend:** add the route, controller, and database query in `server/src/`. Name files after the feature, e.g. `routes/services.ts`, `controllers/services.ts`, `db/services.ts`.
3. **Test the endpoint on its own** with Postman or Thunder Client before touching the frontend. If it works here, any later bug is in the frontend.
4. **Frontend:** build the page or component in `client/src/`, with API calls in `client/src/api/`.

If the endpoint isn't ready yet, frontend work can start with hardcoded fake data that matches the agreed API format, then swap in the real call later.

Before building a new endpoint, add it to the shared API doc, [docs/api.md](docs/api.md), so everyone knows what it takes in and returns.

---

## How to add a new page

All pages are listed in one place: `client/src/App.tsx`.

1. Create the page component in `client/src/pages/`, e.g. `pages/FavoritesPage.tsx`:

   ```tsx
   export default function FavoritesPage() {
     return <h1>Favorites</h1>;
   }
   ```

2. Add a `<Route>` for it in `App.tsx`, inside the right group:
   - **Signed-in pages** go inside the `RequireAuth` → `AppLayout` group. They get the login check and the navbar automatically, so don't add your own.
   - **Provider-only pages** go inside the `RequireProvider` group as well.
   - **Public pages** go at the top level, next to `/`.

   ```tsx
   <Route path="/favorites" element={<FavoritesPage />} />
   ```

3. For a URL with an ID like `/providers/:id`, read the ID with `const { id } = useParams();` from `react-router`.
4. Link to it with `<Link to="/favorites">` (not `<a href>`, which reloads the whole app). To add it to the navbar, edit the `links` list in `components/AppLayout.tsx`.

---

## How to protect a route and get the current user

### Server: `requireUser`

Add `requireUser` before your controller. It rejects signed-out requests with `401`, rejects users who haven't finished setup with `403`, and otherwise loads the logged-in user's `users` row into `req.user`.

```ts
// routes/services.ts
import { Router } from "express";
import { createService } from "../controllers/services";
import { requireUser } from "../middleware/requireUser";

export const servicesRouter = Router();

servicesRouter.post("/api/services", requireUser, createService);
```

```ts
// controllers/services.ts
import type { Request, Response } from "express";

export async function createService(req: Request, res: Response) {
  // The ! tells TypeScript req.user is set. Only true on routes that use requireUser.
  const userId = req.user!.id;
  // ...find the provider_profiles row where user_id = userId, then insert
  // the service with provider_id = that profile's id
  res.status(201).json({ userId });
}
```

Never take a user ID from the request body or URL to decide who is acting. Always use `req.user.id`.

### Client: `useApi` and `useCurrentUser`

Call the server with `useApi()` from `client/src/hooks/useApi.ts`. It attaches the Clerk session token for you, sends and parses JSON, and on failure throws an `ApiError` (from `client/src/api/client.ts`) with the HTTP `status`. The function it returns never changes between renders, so it's safe to use inside `useEffect`.

```tsx
import { ApiError } from "../api/client";
import { useApi } from "../hooks/useApi";
import { useCurrentUser } from "../hooks/useCurrentUser";

function NewServiceButton() {
  const api = useApi();
  const { user, loading } = useCurrentUser();

  if (loading || !user) return null;

  async function handleClick() {
    try {
      await api<Service>("/api/services", {
        method: "POST",
        body: { category: "braids", title: "Box braids", price: 40, duration_min: 120 },
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        // e.g. show "You need a provider profile first."
      }
    }
  }

  return <button onClick={handleClick}>Add service as {user.full_name}</button>;
}
```

If you already have a token (outside a component, for example), call `apiFetch(path, { method, body, token })` from `client/src/api/client.ts` directly.

`useCurrentUser()` returns `{ user, loading, error, refresh }`. Call `refresh()` after changing the user's own row so the app shows the new values.

---

## Database changes and migrations

All changes to the database's structure (creating tables, adding or removing columns) go through **migrations**. Never change tables by hand in your local database.

Run these from the `server/` folder:

```bash
npx knex migrate:make create_services_table -x ts   # create a new migration file
npx knex migrate:latest                             # run any migrations you haven't run yet
npx knex migrate:rollback                           # undo the most recent batch
```

Rules:

- **Never edit a migration after it's been merged.** Teammates have already run it, so your edit won't reach their databases. Write a new migration instead.
- **Every migration needs both `up` and `down`.** `up` makes the change; `down` undoes it.
- **After pulling `dev`, run `npx knex migrate:latest`** in case someone added a migration.

---

## Building and running the server in production

Run these from the `server/` folder.

```bash
npm ci              # install everything, including devDependencies (TypeScript, ts-node)
npm run build       # compile src/ to dist/ (dist/index.js is the app)
npm run migrate     # apply new migrations to the database in DATABASE_URL
npm start           # run the compiled app: node dist/index.js
```

What each part needs:

- **`npm run build`** needs TypeScript, a devDependency. Only `src/` is compiled. `scripts/`, `migrations/` and `knexfile.ts` are not part of the app build.
- **`npm start`** needs only the regular `dependencies`. It reads its settings from environment variables (see [below](#production-environment-variables)). Set them on the host instead of using a `.env` file. If any required one is missing, the server exits right away and lists what to fix.
- **`npm run migrate`** runs the TypeScript migrations directly. The knex CLI loads them with `ts-node`, a devDependency, so run it somewhere devDependencies are installed and that can reach the database: your machine, or the host's build or pre-deploy step. It uses the same database settings as the app (`DATABASE_URL`, `DATABASE_SSL`, `DATABASE_SSL_CA_FILE`), so set those three for that one command. It doesn't need the Clerk or CORS variables. Check first with `npx knex migrate:list`, which shows applied and pending migrations without changing anything.
- If the host removes devDependencies before migrations run, move `ts-node` from `devDependencies` to `dependencies`.
- Don't run `npm run seed:dev` against production. It refuses when `NODE_ENV=production`.

Run migrations **before** starting the new version of the app, so the new code never runs against old tables.

### Production environment variables

| Variable | Required? | What it's for | Example |
|---|---|---|---|
| `NODE_ENV` | Set it in production | `production` turns on the production checks: `CORS_ORIGINS` becomes required, and `seed:dev` refuses to run. | `production` |
| `PORT` | No (default `4000`) | The port the server listens on. In App Runner, set it to the same port as the service's **Port** setting. | `8080` |
| `DATABASE_URL` | Yes | Postgres connection string. Don't add `?sslmode=...` when `DATABASE_SSL=true`: the server refuses that, because it would override the certificate settings. | `postgres://campusglam:PASSWORD@campusglam.abc123.us-east-1.rds.amazonaws.com:5432/beauty_glam` |
| `DATABASE_SSL` | For RDS | `true` encrypts the database connection and verifies the server's certificate. Leave it unset (or `false`) for local Docker Postgres. | `true` |
| `DATABASE_SSL_CA_FILE` | For RDS | Path to the certificate authority bundle used to verify the database's certificate. Relative to `server/`. | `certs/rds-global-bundle.pem` |
| `CLERK_PUBLISHABLE_KEY` | Yes | Clerk key used to check sign-ins. Use the **production** instance's key. | `pk_live_...` |
| `CLERK_SECRET_KEY` | Yes | Clerk secret key. Treat it like a password: store it as a secret in App Runner, never in git. | `sk_live_...` |
| `CORS_ORIGINS` | Yes in production | Comma-separated websites allowed to call the API from a browser: scheme + host (+ port), no path. Outside production it defaults to `http://localhost:5173`. | `https://campusglam.app,https://www.campusglam.app` |

**SSL for AWS RDS.** RDS certificates are signed by Amazon's own certificate authority, which Node doesn't trust by default. Download Amazon's bundle once into the repo (it only contains public certificates, so it's safe to commit):

```bash
mkdir -p server/certs
curl -o server/certs/rds-global-bundle.pem https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem
```

Then set `DATABASE_SSL=true` and `DATABASE_SSL_CA_FILE=certs/rds-global-bundle.pem`. Don't switch certificate checking off instead (`rejectUnauthorized: false`). The connection would still be encrypted, but the app would accept *any* server claiming to be the database, including an attacker's.

**App Runner settings.** Set the health check to **HTTP** with path **`/health`**. It needs no login and doesn't touch the database, so a slow database won't get the app restarted.

---

## Pull requests

### Description template (if you want)

```
## What this does
Short summary of the change.

## How to test
1. Steps a reviewer can follow to check it works.
2. Include any endpoints to call or pages to visit.

## Linear issue
CAM-XX
```

---

## Environment variables

- Each folder (`client/` and `server/`) has a `.env.example` file. Copy it to `.env` and fill in your own values.
- **Never commit `.env` files.** They're in `.gitignore` for a reason.
- If you add a new environment variable, add it (without a real value) to the matching `.env.example` so teammates know about it.
- Never put secrets in `client/.env`. Anything there is visible to anyone using the site.

---

## Using Linear

- Every task should have a Linear issue, assigned to one person.
- Move issues through the statuses as you work: **Todo → In Progress → In Review → Done**.
- Only the current week's work goes in the current cycle. Everything else stays in the Backlog.
- If a task turns out to be bigger than a day or two, split it into smaller issues.

---
