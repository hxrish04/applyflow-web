# ApplyTrack Web

ApplyTrack Web is a focused job application tracker built with React, TypeScript, Vite, Supabase, and a lightweight Node API. It lets users create real accounts, search live jobs, save listings into a personal tracker, update statuses, and keep job-search activity in one clean dashboard.

## System Diagram

```mermaid
flowchart TB
  A["Job Seeker"]
  B["Frontend App<br/>React + TypeScript + Vite"]
  C["Core Flows<br/>Auth • Job Search • Application Tracker"]
  D["Backend API<br/>Express service layer"]
  E["Supabase<br/>Auth + Postgres storage"]
  F["External Jobs API<br/>Adzuna"]
  G["Recruiter-Friendly Outputs<br/>Status pipeline + searchable history"]

  A --> B --> C --> D
  D --> E
  D --> F
  E --> G
```

## What it does

- Track applications with company, role, location, source, link, and notes
- Search and filter entries by status
- Update an application through a simple workflow: saved, applied, interview, offer, rejected, withdrawn, and archived
- Edit existing entries without losing the selected record
- Create and sign in to real accounts with Supabase Auth
- Persist applications in a hosted Supabase database
- Pull current job listings from Adzuna through the server and save them into the tracker

## Tech stack

- React 19
- TypeScript
- Vite
- Supabase Auth + Postgres
- Express
- CSS

## Getting started

```bash
npm install
npm run dev
```

`npm run dev` starts both the Vite frontend and the local API server.

For a production build:

```bash
npm run build
```

## Live job listings setup

This project pulls real job listings from Adzuna through the local server.

1. Create a file named `.env.local` in the project root.
2. Copy the values from `.env.example`.
3. Add your real Adzuna credentials:

```bash
VITE_ADZUNA_APP_ID=your_app_id
VITE_ADZUNA_APP_KEY=your_app_key
```

4. Restart `npm run dev`.

The live job search now runs through the local API server, which is a better product setup than exposing the jobs request directly in the browser.

## Supabase setup

1. Open the Supabase SQL Editor.
2. Run the file at `supabase/applytrack_schema.sql`.
3. Make sure your `.env.local` contains:

```bash
VITE_SUPABASE_URL=your_project_url
VITE_SUPABASE_ANON_KEY=your_publishable_key
```

After that, registration, login, and hosted application storage will be live.

Note: old demo emails are no longer used. Authentication now runs through your Supabase project.

## Trying it yourself

The app runs entirely on **your own** free Supabase project and Adzuna API keys
(see setup above). Once `.env.local` is configured, start the app and register an
account in-app — authentication, live job search, and hosted storage all run
through your own services, so there are no shared credentials to manage.

## Screenshots

### Login

![ApplyTrack login screen](./docs/screenshots/login.png)

### Live job dashboard

![ApplyTrack dashboard with live job search](./docs/screenshots/dashboard.png)

### Tracker workflow

![ApplyTrack tracker with filters and status workflow](./docs/screenshots/tracker.png)

## AI-assisted parsing (optional)

The server can parse a pasted resume snippet or job description into structured
tracker fields using the Anthropic Claude API. This is **optional** and gated
behind a key — the app runs normally without it.

To enable it, add an Anthropic API key to `.env.local`:

```bash
ANTHROPIC_API_KEY=your_key
# optional: override the default model (claude-opus-4-8)
# ANTHROPIC_MODEL=claude-opus-4-8
```

When the key is present, a "Parse with AI" box appears in the add-application
form: paste text, click **Parse into form**, and the company/role/location/
link/notes fields are pre-filled (without overwriting anything you already
typed). The request runs server-side through `/api/parse/application`, so the
key never reaches the browser. With no key configured, the endpoint returns 503
and the UI hides the affordance.

## Next improvements

- Support screenshot-based application entry (image → structured fields)
- Track per-stage timestamps for time-in-stage funnel analytics
- Persist AI-parse history and let users re-run a parse on saved entries

## Recently added

- **AI-assisted intake** — paste a job description / resume snippet and Claude
  extracts structured fields via the Express proxy (optional, key-gated).
- **Funnel analytics** — response rate, interview rate, and offer conversion
  computed from your tracked applications.
