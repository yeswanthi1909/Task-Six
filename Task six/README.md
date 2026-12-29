# InternTrack
Internship application dashboard: REST API, SQLite, search, filters, analytics, activity log, password protection.

## Run locally (Node.js 22.13+)
1. Copy `.env.example` to `.env` and set ADMIN_PASSWORD (8+ characters).
2. `npm start`
3. Open http://localhost:3000 and sign in.

## Push to GitHub
Create an empty repository on github.com, then in this folder:

    git remote add origin https://github.com/YOUR-USERNAME/interntrack.git
    git push -u origin main

## Deploy on Render
1. In Render: New > Blueprint, then connect the repository (it reads render.yaml).
2. Enter ADMIN_PASSWORD when asked.
3. Open the URL Render gives you. `/health` should show {"ok":true}.

## Environment variables
ADMIN_USER, ADMIN_PASSWORD, HOST, PORT, DB_FILE

## API
- GET /api/roles, /api/analytics, /api/activity
- GET /api/applications?q=&role=&status=
- POST /api/applications (name, email, role)
- GET, PATCH (status), DELETE /api/applications/:id
- GET /health (no sign-in)

## Before real use
- Render's free plan loses the SQLite file on redeploy, restart or spin-down. Use a paid persistent disk (set DB_FILE to it) or a hosted database.
- One shared admin login and no login rate limit: use a long password.
