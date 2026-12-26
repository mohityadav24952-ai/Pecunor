# Deployment

Everything here is free. **If any site asks for a card, stop.** The dashboard alone (step 3) still works with demo cases.

## Before you start
- Tests pass: `.venv\Scripts\python run.py test`
- The code is on GitHub and the CI run is green.
- Sign in to Render and Vercel with the GitHub account that **owns** the repository. Vercel does not let a collaborator
  import a repository of another personal account. A collaborator can use a fork instead.

## 1. Database on Neon
1. Create a project on https://neon.com. Choose AWS Asia Pacific 1 (Singapore), the same region as the API in
   `render.yaml`. Add no other service: Pecunor needs only Postgres.
2. Copy the connection string. It starts with `postgresql://`. Keep it private.

## 2. API on Render
1. On https://render.com choose **New, Blueprint** and select your repository. It reads `render.yaml`.
2. Fill in:
   - `DATABASE_URL`: the string from Neon.
   - `INVESTIGATOR_PASSWORD_HASH`: create it with `.venv\Scripts\python run.py hash-password`. Paste only the part
     after `=`.
   - `ALLOWED_ORIGINS`: the dashboard address from step 3, without a slash at the end. It does not exist yet, so type
     `http://localhost:3000` for now.
3. Open `https://YOUR-API.onrender.com/api/health`. It must show `"status":"ok"`.

The free server sleeps after 15 minutes without visitors. The next visit takes about a minute.

## 3. Dashboard on Vercel
1. On https://vercel.com import the repository. Set **Root Directory** to `web`.
2. Add the variable `NEXT_PUBLIC_API_URL` with the Render address, without a slash at the end.
3. Deploy. Then put the final address into `ALLOWED_ORIGINS` on Render.

## 4. Check
- The Cases page loads. After the server wakes up, the "saved demo cases" message disappears.
- Log in, open a case, add a note, and find both changes in the audit log.
- A wrong password is refused, and the sixth try within one minute shows a limit message.

## New cases after a new model run
`python run.py publish outputs/hi_small/export`, then commit. The API fills an **empty** database only, so that
investigator work is never lost. To load a new set, delete the old tables in Neon first. This also deletes notes.

## Known limits
- The rate limit is kept in memory. It resets when the server restarts. Behind Render's proxy, visitors may share one
  address, and then they share one limit.
- One investigator account. No password reset: create a new hash instead.
