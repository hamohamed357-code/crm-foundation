# CRM Foundation (PeakPoint Operations Platform) — Work in Progress

> **Project Status:** Work in progress. This repository contains the frontend application, file-based routes, UI components, and Supabase PostgreSQL schema migrations generated and iterated on during early platform development. It is **not** a finished production CRM, and automated tests have not yet been added.

## Overview

`crm-foundation` is a TypeScript full-stack web application prototype (**PeakPoint Operations Platform**) built with React 19, TanStack Start/Router/Query, Tailwind CSS, Radix UI, and Supabase. The codebase scaffolds an internal operations and CRM portal covering client/campaign tracking alongside employee, team, recruitment, attendance, performance, document, and audit-log views.

## Current Implementation Status

Based on the current repository source:

- **Implemented in Code (`src/routes/_authenticated/` & `supabase/migrations/`):**
  - Authentication and password-reset routes (`/auth`, `/reset-password`) backed by Supabase Auth and route guards (`src/routes/_authenticated/route.tsx`).
  - Role definitions and navigation filtering (`super_admin`, `admin`, `operations_manager`, `team_leader`, `hr`, `recruiter`, `sales`, `employee` in `src/lib/permissions.ts`).
  - Authenticated route modules for `/dashboard`, `/clients`, `/clients/$clientId`, `/campaigns`, `/campaigns/$campaignId`, `/employees`, `/employees/$employeeId`, `/teams`, `/teams/$teamId`, `/recruitment`, `/attendance`, `/tasks`, `/performance`, `/documents`, `/reports`, `/audit-log`, and `/settings`.
  - Five Supabase PostgreSQL migration scripts defining enums, tables, RLS policies, and helper functions under `supabase/migrations/`.
- **Not Yet Completed / Out of Scope in Current State:**
  - No automated unit, integration, or end-to-end test suite (`package.json` defines `dev`, `build`, `preview`, `lint`, and `format` scripts only).
  - Requires a live, configured Supabase project (with applied migrations and seeded user/role records) to run authenticated flows.
  - No local build or live deployment screenshots are included in this repository yet.

## Technology Stack

- **Frontend & SSR Framework:** React 19, TypeScript, TanStack Start, TanStack Router, TanStack Query, Vite
- **UI & Forms:** Tailwind CSS v4, Radix UI primitives, Lucide icons, React Hook Form, Zod, Recharts
- **Backend & Database:** Supabase (`@supabase/supabase-js`, PostgreSQL migrations & Row-Level Security)
- **Tooling:** ESLint, Prettier

## Project Structure

```text
crm-foundation/
├── src/
│   ├── routes/
│   │   ├── __root.tsx               # Root application shell
│   │   ├── index.tsx                # Session redirect (/ -> /dashboard or /auth)
│   │   ├── auth.tsx                 # Sign-in route
│   │   ├── reset-password.tsx       # Password reset route
│   │   └── _authenticated/          # Auth-gated dashboard, CRM, HR & operations pages
│   ├── components/
│   │   ├── crm/                     # Form dialogs, detail sheets, status badges & report widgets
│   │   └── ui/                      # Reusable Radix/Tailwind UI primitives
│   ├── hooks/                       # Auth context & shared query reference hooks
│   ├── integrations/supabase/       # Browser client, server admin client & auth middleware
│   └── lib/                         # Role permissions, status mappings & helpers
├── supabase/
│   ├── config.toml                  # Supabase project config
│   └── migrations/                  # PostgreSQL schema, enums & RLS SQL migrations
├── .env.example                     # Environment variable template (placeholders)
└── package.json
```

## Prerequisites

- **Node.js 20+** and **npm** (or **Bun**)
- A **Supabase** project with the SQL migrations in `supabase/migrations/` applied

## Local Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env` and populate your Supabase project values (never commit `.env`):
   ```bash
   cp .env.example .env
   ```

   Required variables:
   - `SUPABASE_PROJECT_ID` / `VITE_SUPABASE_PROJECT_ID`
   - `SUPABASE_URL` / `VITE_SUPABASE_URL`
   - `SUPABASE_PUBLISHABLE_KEY` / `VITE_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (server-side only, if running admin server functions; never expose to client bundles)

3. **Run the development server:**
   ```bash
   npm run dev
   ```

4. **Build and lint:**
   ```bash
   npm run build
   npm run lint
   ```

## Testing

No automated tests are currently configured in this repository (`package.json` does not include a `test` script yet).
