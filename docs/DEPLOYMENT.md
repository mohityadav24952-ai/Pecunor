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

4. Optional, for AI drafts: create a free key on https://console.groq.com and put it into `GROQ_API_KEY`. Without it the assistant
   writes template reports. Health then shows `"assistant":"template"`, and with a key `"assistant":"model"`.

The free server sleeps after 15 minutes without visitors. The next visit takes about a minute.

## 3. Dashboard on Vercel
1. On https://vercel.com import the repository. Set **Root Directory** to `web`.
2. Add the variable `NEXT_PUBLIC_API_URL` with the Render address, without a slash at the end.
3. Deploy. Then put the final address into `ALLOWED_ORIGINS` on Render.

## 4. Check
- The Cases page loads. After the server wakes up, the "saved demo cases" message disappears.
- Log in, open a case, add a note, and find both changes in the audit log.
- On a case page, create a draft report, click a payment number and a document section, then approve or reject the draft.
- A wrong password is refused, and the sixth try within one minute shows a limit message.

## Update from Release 1 to Release 2
The new website works with the old API, so nothing breaks in between. Update the API soon after the merge.
1. Merge the pull request. Vercel then updates the website by itself. For some minutes it may meet the old API. This is fine: the
   example drafts are shown, and only saved drafts are missing.
2. On Render, open `pecunor-api`, **Environment**, and add `GROQ_API_KEY` (optional). Render does not ask for new variables of an
   existing service.
3. Choose **Manual Deploy, Deploy latest commit**. The API adds the empty table `drafts` by itself. Cases, notes and the
   audit log stay as they are.
4. Open `/api/health`. It must show `"status":"ok"` and the field `assistant`.
5. Do the checks of section 4.

To deploy the API strictly first, deploy the branch on Render before the merge: **Settings, Branch**, choose `release-2`, deploy, and
change it back to `main` after the merge.

## New cases after a new model run
`python run.py publish outputs/hi_small/export`, then commit. The API fills an **empty** database only, so that
investigator work is never lost. To load a new set, delete the old tables in Neon first. This also deletes notes. Table `drafts` must then be deleted too.

## Known limits
- The rate limit is kept in memory. It resets when the server restarts. Behind Render's proxy, visitors may share one
  address, and then they share one limit.
- One investigator account. No password reset: create a new hash instead.
