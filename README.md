# Manchester Technologies — Question Paper Generator

Create question papers easily. Save time. Simplify examinations.

A web app for teachers and administrators to build NEET, JEE, CET and assignment papers from a shared question bank,
print them (paper, paper + answers, answer key, solutions) and export them to PDF and Word. It also opens the shared
grand-test and previous-year paper library.

- `mobile/`: React + Vite website (Vercel, root directory `mobile`)
- `backend/`: Node + Express API (Render, root directory `backend`)

## What it does

- **Paper home with folders.** Create NEET / JEE / CET / Assignment papers.
- **Subject screen.** Chapters, concepts, Select all, concept groups, questions from each chapter, type and difficulty numbers,
  Enlarge panel, auto-fill, the repeat rule, Pick by hand, and Swap with chapter then concept.
- **Print screen.** Layouts, 1 or 2 columns, option labels, the "Key:" line, Paper + answers, Answer key, Solutions,
  watermark, match tables, maths display, and sets P / Q / R / S.
- **Exports.** PDF and Word.
- **Library.** Grand test papers and previous-year papers (view, print, use their questions).
- **Logins.** Admin and teacher. Admins also see faculty management, System (repeat rule, maintenance) and About & Plans.

A teacher's change to a question while making a paper is saved **inside that paper only**. The shared question banks are
never changed by this app.

## Databases

| What | Variables | Access |
|---|---|---|
| The 8 subject question banks | `DB_PHY_11_URL` … `DB_BIO_12_URL` | **Read-only**, shared |
| Grand test / previous-year library | `DB_QBP_CONTROL_URL`, `DB_QBP_CONTROL_KEY` | **Read-only**, shared |
| This site's own data: users, papers, drafts, print settings, `question_usage`, app settings, notifications, uploaded grand tests / previous-year papers | `DATABASE_URL`, `DIRECT_DATABASE_URL` | Read and write; tables are created here only |

The server never creates tables or runs migrations on the shared databases. The only statements it runs there are `SELECT`.

**This site's own tables live in the schema `manchester_qpg`**, never in `public`, so `DATABASE_URL` can point at a
database another app already uses (that app's `public.users` and other tables are never created, read or changed).
`npm run init:db` creates the schema and its tables; `scripts/migrate.js` records applied migrations in
`manchester_qpg.schema_migrations`.

### Make the shared databases refuse writes themselves

Give this app its own database user that can only read. Run this once per subject database, in the Supabase SQL editor,
signed in as the project owner. Pick a long random password and keep it only in `backend/.env`.

```sql
CREATE ROLE qpg_readonly WITH LOGIN PASSWORD 'choose-a-long-random-password';
GRANT CONNECT ON DATABASE postgres TO qpg_readonly;
GRANT USAGE ON SCHEMA public TO qpg_readonly;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO qpg_readonly;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO qpg_readonly;
-- belt and braces: every session of this user is read-only
ALTER ROLE qpg_readonly SET default_transaction_read_only = on;
```

Then build each `DB_*_URL` with that user. For the Supabase pooler, the user name is `qpg_readonly.<project-ref>`.
An `INSERT` made with it fails with "permission denied".

`DB_QBP_CONTROL_KEY` is a Supabase API key, not a database user. Do not use the service-role key here. Create a key
whose role only has `SELECT` on the library tables, or use the anon key with a row-level-security policy that allows
`SELECT` only.

## Set up

```bash
cd backend && npm ci
cp .env.example .env          # fill in every value (never commit .env)
npm run init:db               # creates this site's tables in DATABASE_URL
npm start

cd ../client && npm ci
npm run dev                   # http://localhost:5173 (talks to the API on :5000)
```

`mobile/.env.production` holds `VITE_API_URL`, the address of the deployed API. `vercel.json` and `mobile/vercel.json`
forward `/api` and `/uploads` to the same address.

## Checks

```bash
cd backend && npm test         # unit tests
cd backend && npm run check:bank   # reads every question in the banks; the card check must show 0 problems
cd mobile && npm test
```

**Sandbox** (`.claude/launch.json`: "sandbox-api" then "client"). This runs the real API against a throw-away
in-memory database. It reads questions from the shared banks and writes nothing to them. Never run `vite preview` on
a production build for testing: it would talk to the live server.

## Teacher sign-up and plans

- **One account, one subject**: a teacher picks Physics, Chemistry, Mathematics or Biology at sign-up, and every paper and
  purchase is for that subject. Papers keep the exam patterns with that subject only: NEET 45 questions (Biology: Botany 45
  + Zoology 45), JEE 25 (last 5 numerical), CET 60. Only the administrator can change a teacher's subject (paid time moves
  with it). All-subject access (trial account, institution plans) lifts the limit.
- **Sign-up** (`/signup`): name, email, mobile and subject; a 6-digit code is emailed (SMTP settings); then a password.
  **Forgot password** (`/forgot-password`) works the same way.
- **Free paper**: every new teacher may make `FREE_PAPERS` (1) paper of any kind before buying. Its questions can be
  chosen during its first 7 days.
- **Plans**: `PLAN_PRICE_INR` (₹199) per subject for `PLAN_DAYS` (30) days, paid with Razorpay on **My plan**. A paper
  needs every subject in it (Physics, Chemistry, Mathematics, Biology; Botany and Zoology count as Biology). Buying again
  adds a month after the current end. Names, dates, print settings and printing of existing papers are never blocked.
- **Razorpay**: set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` (test keys first). In Razorpay, add a webhook to
  `https://<api-host>/api/account/razorpay/webhook` for `payment.captured` with `RAZORPAY_WEBHOOK_SECRET`, so a payment
  is added even when the teacher closes the page before it confirms. A payment is added once, whichever arrives first.
- **Administrator**: *Teachers & plans* lists teachers, their subjects and payments, and gives or ends a subject or
  all-subject access (for all-subject and institution plans). Teachers the administrator creates keep their assigned
  subject without paying.
- **Trial account** (all subjects, unlimited): set `TRIAL_EMAIL` and `TRIAL_PASSWORD` in `backend/.env`, then
  `npm --prefix backend run trial:account`.
- The tables (`otps`, `payments`, `subscriptions` and a few columns on `users`) are created in `manchester_qpg` on first use.

## Maintenance mode

Admin → System switches on the "updates going on" screen. Admins can still sign in. If the site is down, set
`MAINTENANCE_MODE=1` on the server.

## Contact

Manchester Technologies · hello@manchestertechnologies.in · 9036351517 · Innovate. Develop. Dominate.
