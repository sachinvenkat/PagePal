# Pageflow

Pageflow is an AI-assisted reading and study planner. The first implementation slice is a responsive reading-goal planner backed by a Django forecast API. PDF/article ingestion, persistent accounts and sessions, the reader, and AI actions are planned next.

## Run locally

Install the Python dependencies from the workspace root:

```powershell
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
```

In one terminal, run the backend:

```powershell
.\.venv\Scripts\python.exe backend\manage.py runserver 127.0.0.1:8000
```

In a second terminal, install and run the frontend:

```powershell
Set-Location frontend
npm install
npm run dev -- --hostname 127.0.0.1
```

The frontend expects the API at `http://localhost:8000`. Set
`NEXT_PUBLIC_API_BASE_URL` to override it.

## Tests

```powershell
.\.venv\Scripts\python.exe backend\manage.py test planner
Set-Location frontend
npm run lint
npm run build
```
