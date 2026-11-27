# Algorien React frontend

The React + TypeScript app served on algorien.com. It reads and writes data only through the
Django API (`/api/v1/...`, relative URLs). See [`docs/`](docs/) for architecture notes and the
repository's `AGENTS.md` for the project rules.

## Local development

```bash
npm install
npm run dev
```

Vite serves the app at http://localhost:5173 and forwards `/api` to the Django backend at
http://localhost:8000 (`python manage.py runserver` in `backend/`). To work against another
server instead, without a local backend:

```bash
VITE_API_PROXY_TARGET=https://algorien.com npm run dev
```

## Deployment

**On algorien (Fly.io):** the repository's `Dockerfile` runs `npm run build` and Django serves
the result. Nothing in this folder needs to change for that.

**Standalone (Vercel or Netlify):** the same folder can also be deployed on its own, as the
moocai project does. Two files are only for that:

| File | Used by | What it does |
|---|---|---|
| `vercel.json` | Vercel | Build settings, forwards `/api/*` to `https://algorien.com/api/*`, sends every other path to `index.html`, security headers |
| `netlify.toml` | Netlify | The same, for Netlify |

Forwarding `/api` keeps the API on the same origin as the page, so the backend needs no CORS
setup. If the app starts loading something from a new external host, add that host to the
`Content-Security-Policy` in these files, or the standalone deploy will block it.

The algorien deploy ignores both files: they are not part of the build output and change
nothing on Fly. **When the app is no longer deployed on Vercel or Netlify, delete them.**
