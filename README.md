# Pageflow

Pageflow is a private reading and study planner. The current milestone supports per-account PDF and public article imports, an in-browser reader, persisted reading position and sessions, saved highlights, and per-document completion forecasts.

## Run locally

Install the backend dependencies:

```powershell
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
```

Apply migrations and start Django:

```powershell
.\.venv\Scripts\python.exe backend\manage.py migrate
.\.venv\Scripts\python.exe backend\manage.py runserver 127.0.0.1:8000
```

In a second terminal, install and start the Next.js frontend:

```powershell
Set-Location frontend
npm install
npm run dev -- --hostname 127.0.0.1
```

Open <http://localhost:3000>. Django uses SQLite and local private media storage
for development. Set `NEXT_PUBLIC_API_BASE_URL` to change the frontend API URL.
Set `DJANGO_SECRET_KEY`, `DJANGO_DEBUG=false`, `DJANGO_ALLOWED_HOSTS`,
`CORS_ALLOWED_ORIGINS`, and `CSRF_TRUSTED_ORIGINS` for a non-local environment.

## Tests and checks

From the workspace root:

```powershell
.\.venv\Scripts\python.exe backend\manage.py test library planner
.\.venv\Scripts\python.exe backend\manage.py check
Set-Location frontend
npm run lint
npm run build
```

## Current boundaries

- User accounts use Django sessions and CSRF-protected APIs; documents and
  reading data are scoped to their owner.
- PDF uploads are limited to 25 MB. Article imports accept public HTTP(S)
  pages up to 3 MB, reject private/reserved IP destinations and unsafe redirects,
  and pin outbound connections to validated public addresses.
- Article fetching and extraction currently run synchronously with bounded
  timeouts and response sizes. Celery/RabbitMQ offloading and private S3 are
  deployment milestones, not configured in this local slice.
- Reading time pauses when the tab is hidden, manually paused, or idle for two
  minutes. Position and accumulated active time are periodically saved.
- PDF/EPUB AI actions, OCR, EPUB support, cloud storage, and production AWS
  deployment remain future milestones; Explain/Summarize controls are shown as
  not yet available rather than returning placeholder answers.
