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

3. **Never put an ID in the path** (no `/providers/:id`): our host can't serve those on a refresh. Use a fixed path and a query string, like `/provider?id=7`. Build the URL with a helper in `client/src/lib/routes.ts` (e.g. `providerUrl(7)`), and read the ID with `const [searchParams] = useSearchParams(); const id = searchParams.get("id");` from `react-router`. Treat a missing or invalid ID as "not found".
4. Link to it with `<Link to="/favorites">` (not `<a href>`, which reloads the whole app). To add it to the navbar, edit the `links` list in `components/AppLayout.tsx`.
5. Add the path to `STATIC_ROUTES` in `client/scripts/copy-spa-routes.mjs`, or opening or refreshing the URL on the deployed site shows "Not Found".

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
- **`npm run migrate`** runs the TypeScript migrations directly. The knex CLI loads them with `ts-node`. `ts-node` and `typescript` are regular `dependencies` (not devDependencies), so this also works where only `dependencies` are installed, like the Docker image. It uses the same database settings as the app (`DATABASE_URL`, `DATABASE_SSL`, `DATABASE_SSL_CA_FILE`). It doesn't need the Clerk, CORS or storage variables. Check first with `npx knex migrate:list`, which shows applied and pending migrations without changing anything.
- Don't run `npm run seed:dev` against production. It refuses when `NODE_ENV=production`.

Run migrations **before** starting the new version of the app, so the new code never runs against old tables. The Docker image does this for you on every start.

### Docker image

`server/Dockerfile` builds the image that runs on ECS. It's a two-stage build: the first stage compiles TypeScript, and the final image (Node 24 slim, `linux/amd64`, runs as the unprivileged `node` user) gets only the compiled app, production dependencies, migrations and the RDS certificate bundle. On start, `docker-entrypoint.sh` runs `knex migrate:latest` and then the server. If a migration fails, the server doesn't start and the container exits with an error. Set `RUN_MIGRATIONS=false` to skip migrations. On `SIGTERM` (ECS stopping a task), the server finishes requests in progress and closes the database pool before exiting.

The build needs `server/certs/rds-global-bundle.pem` (download command [below](#production-environment-variables)).

**Build and run it locally** against your Docker Postgres. Inside a container, `localhost` means the container itself, so the database address must be `host.docker.internal` (Docker Desktop's name for your computer) instead. Make a container copy of your `.env` with that swapped in. `.env.*` files are ignored by both git and Docker, so the copy never gets committed or baked into the image.

```bash
cd server
docker build -t campusglam-server .
sed 's/@localhost:/@host.docker.internal:/' .env > .env.docker
docker run --rm --name campusglam-server --env-file .env.docker \
  -e NODE_ENV=development -e PORT=8080 -p 8080:8080 campusglam-server
```

In PowerShell, make the copy with `(Get-Content .env) -replace '@localhost:', '@host.docker.internal:' | Set-Content .env.docker` and put the `docker run` on one line (drop the `\`). Then open `http://localhost:8080/health`, and stop it with `Ctrl+C` or `docker stop campusglam-server`.

`NODE_ENV=development` is there because the image defaults to `production`, which also requires `CORS_ORIGINS` and the `STORAGE_*` variables. Photo storage running on your computer (SeaweedFS) is reached the same way: `STORAGE_ENDPOINT=http://host.docker.internal:8333`. Browsers would then get photo URLs with that name, so also set `STORAGE_PUBLIC_URL=http://localhost:8333/campusglam-dev`.

### Production environment variables

| Variable | Required? | What it's for | Example |
|---|---|---|---|
| `NODE_ENV` | Set it in production | `production` turns on the production checks: `CORS_ORIGINS`, `STORAGE_BUCKET` and `STORAGE_REGION` become required, and `seed:dev` refuses to run. | `production` |
| `PORT` | No (default `4000`; the Docker image sets `8080`) | The port the server listens on. Must match the ECS **container port**. | `8080` |
| `RUN_MIGRATIONS` | No (default `true`) | Docker image only. `false` skips running migrations when the container starts. | `true` |
| `DATABASE_URL` | Yes | Postgres connection string. Don't add `?sslmode=...` when `DATABASE_SSL=true`: the server refuses that, because it would override the certificate settings. | `postgres://campusglam:PASSWORD@campusglam.abc123.us-east-1.rds.amazonaws.com:5432/beauty_glam` |
| `DATABASE_SSL` | For RDS | `true` encrypts the database connection and verifies the server's certificate. Leave it unset (or `false`) for local Docker Postgres. | `true` |
| `DATABASE_SSL_CA_FILE` | For RDS | Path to the certificate authority bundle used to verify the database's certificate. Relative to `server/`. | `certs/rds-global-bundle.pem` |
| `CLERK_PUBLISHABLE_KEY` | Yes | Clerk key used to check sign-ins. Use the **production** instance's key. | `pk_live_...` |
| `CLERK_SECRET_KEY` | Yes | Clerk secret key. Treat it like a password: keep it in AWS Secrets Manager and reference it from ECS (below), never in git. | `sk_live_...` |
| `CORS_ORIGINS` | Yes in production | Comma-separated websites allowed to call the API from a browser: scheme + host (+ port), no path. Outside production it defaults to `http://localhost:5173`. | `https://campusglam.app,https://www.campusglam.app` |
| `STORAGE_BUCKET` | Yes in production | The S3 bucket that holds service and profile photos. | `campusglam-photos` |
| `STORAGE_REGION` | Yes in production | The bucket's AWS region. | `us-east-1` |
| `STORAGE_ENDPOINT` | No (local only) | Address of S3-compatible local storage (SeaweedFS). **Leave unset on AWS.** | `http://localhost:8333` |
| `STORAGE_PUBLIC_URL` | No | Where browsers load photos from. Defaults to the bucket's own address (`https://<bucket>.s3.<region>.amazonaws.com`). Set it to a CDN like CloudFront later; no data changes needed, because the database stores only keys. | `https://photos.campusglam.app` |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | No (local only) | Keys for local storage. **Don't set them on ECS:** the server uses the ECS task role instead (below). | (local values below) |

**SSL for AWS RDS.** RDS certificates are signed by Amazon's own certificate authority, which Node doesn't trust by default. Download Amazon's bundle once into the repo (it only contains public certificates, so it's safe to commit):

```bash
mkdir -p server/certs
curl -o server/certs/rds-global-bundle.pem https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem
```

Then set `DATABASE_SSL=true` and `DATABASE_SSL_CA_FILE=certs/rds-global-bundle.pem`. Don't switch certificate checking off instead (`rejectUnauthorized: false`). The connection would still be encrypted, but the app would accept *any* server claiming to be the database, including an attacker's.

### Deploying on Amazon ECS Express Mode (Fargate)

Express Mode creates the load balancer, HTTPS address and scaling for you from a container image. (We don't use App Runner: it's closed to new AWS customers.)

1. **Push the image** to an Amazon ECR repository (ECR's **View push commands** button shows the exact `docker login`, `docker tag` and `docker push` lines). Build with `docker build -t campusglam-server .` from `server/`.
2. **Create the Express Mode service** with that image URI and:
   - **Container port:** `8080`.
   - **Health check path:** `/health`. It needs no login and doesn't touch the database, so a slow database won't get tasks replaced.
   - **Environment variables:** the [table above](#production-environment-variables). Put `DATABASE_URL` and `CLERK_SECRET_KEY` in AWS Secrets Manager and add them as **secrets** rather than plain values.
   - **Task execution role:** used by ECS itself to pull the image, write logs and read those secrets.
   - **Task role:** used by *our code* while it runs. It needs the S3 permissions in [Photo storage on AWS](#photo-storage-on-aws-s3) below, and nothing else.
3. **Migrations** run automatically each time a task starts. Migrations run before the server listens, so a long migration delays the first passing health check. If several tasks start at once, knex lets only one of them migrate. The others fail with "Migration table is already locked", exit, and ECS starts them again. To avoid that, set `RUN_MIGRATIONS=false` on the service and run migrations as a one-off task (same image, same variables) before each deploy.
4. RDS must accept connections from the service's security group on port 5432.

### Photo storage on AWS (S3)

Photos go straight from the browser to S3 using short-lived upload forms our server signs (see [Photo uploads in docs/api.md](docs/api.md#photo-uploads)). Set up the bucket once:

**1. ECS task role (no access keys).** Create an IAM role that ECS tasks can use (trusted entity: **Elastic Container Service Task**, `ecs-tasks.amazonaws.com`) and choose it as the service's **task role**. This is not the task *execution* role. The AWS SDK picks up the task role's temporary credentials automatically, so no keys are stored anywhere. Give it only this policy (replace `BUCKET`):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "CampusGlamPhotos",
      "Effect": "Allow",
      "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"],
      "Resource": [
        "arn:aws:s3:::BUCKET/services/*",
        "arn:aws:s3:::BUCKET/providers/*"
      ]
    }
  ]
}
```

- `s3:PutObject`: a signed upload form runs with the permissions of whoever signed it (our server), so the role needs it even though the browser does the uploading.
- `s3:GetObject`: the confirm step checks the uploaded file's size, type and first bytes.
- `s3:DeleteObject`: deleting photos, replacing a profile photo, and removing files that fail the checks.
- No `s3:ListBucket` on purpose. Without it, S3 answers `403` instead of `404` for a missing file; the server treats both as "upload not found."

**2. Public read for photos only.** In the bucket's **Permissions**, edit "Block public access" and turn off only the two settings about **bucket policies** (keep the two about ACLs on). If the same settings are also on for the whole AWS account (**S3 → Block Public Access settings for this account**), those win, so check there too. Then add this bucket policy:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "PublicReadPhotos",
      "Effect": "Allow",
      "Principal": "*",
      "Action": "s3:GetObject",
      "Resource": [
        "arn:aws:s3:::BUCKET/services/*",
        "arn:aws:s3:::BUCKET/providers/*"
      ]
    }
  ]
}
```

Anyone can view a photo if they have its URL (URLs contain a random id, so they can't be guessed or listed). Nobody can list the bucket or upload without a signed form. Photos are stored with `Cache-Control: public, max-age=31536000, immutable` (keys are never reused), so browsers cache them.

**3. CORS, so browsers may upload.** In the bucket's **Permissions → CORS**, allow your site (the same origins as `CORS_ORIGINS`):

```json
[
  {
    "AllowedOrigins": ["https://campusglam.app", "https://www.campusglam.app"],
    "AllowedMethods": ["POST", "GET"],
    "AllowedHeaders": ["*"],
    "MaxAgeSeconds": 3000
  }
]
```

**4. ECS variables:** `STORAGE_BUCKET` and `STORAGE_REGION`. No access keys.

Uploads that are never confirmed leave a small file behind (at most 5 MB each, and only through 5-minute forms). That's acceptable for now; a cleanup rule can come later.

### Photo storage locally (SeaweedFS)

Locally we use [SeaweedFS](https://github.com/seaweedfs/seaweedfs), an open-source server that speaks the same S3 API, in Docker like our Postgres container. Nobody needs AWS keys. (We don't use MinIO: it no longer publishes free Docker images.)

**1. Start it** (once; it keeps its data in a Docker volume):

```bash
docker run -d --name campusglam-seaweedfs -p 8333:8333 \
  -v campusglam-seaweedfs-data:/data \
  chrislusf/seaweedfs:4.55 server -dir=/data -s3
```

In PowerShell, put it on one line (drop the `\`). In **Git Bash** on Windows, run `export MSYS_NO_PATHCONV=1` first, or Git Bash rewrites `/data` into a Windows path and the container stops.

**2. Create the bucket and lock it down** (once). A fresh SeaweedFS lets anyone do anything until a user exists. These commands create the bucket, a local user, and anonymous **read-only** access (so `<img>` tags work), and work in bash and PowerShell alike:

```bash
echo "s3.bucket.create -name campusglam-dev" | docker exec -i campusglam-seaweedfs weed shell
echo "s3.configure -user=campusglam-dev -access_key=campusglam-dev-key -secret_key=campusglam-dev-secret -actions=Read,Write,List,Tagging,Admin -apply" | docker exec -i campusglam-seaweedfs weed shell
echo "s3.configure -user=anonymous -actions=Read:campusglam-dev -apply" | docker exec -i campusglam-seaweedfs weed shell
```

The key and secret above are made up and only work on your own local container. Pick your own if you like. Never put real AWS keys in `.env`.

**3. Add to `server/.env`:**

```
STORAGE_BUCKET=campusglam-dev
STORAGE_REGION=us-east-1
STORAGE_ENDPOINT=http://localhost:8333
AWS_ACCESS_KEY_ID=campusglam-dev-key
AWS_SECRET_ACCESS_KEY=campusglam-dev-secret
```

Restart `npm run dev`. Photos are then served from `http://localhost:8333/campusglam-dev/...`. SeaweedFS already allows browser uploads from any origin, so no CORS setup is needed locally.

**Later:** `docker start campusglam-seaweedfs` after a reboot, `docker stop campusglam-seaweedfs` to stop it. Without the `STORAGE_*` lines, the server still runs; only the photo endpoints answer `503`.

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
