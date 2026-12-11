# Patient Contacts (v2)

A clinic reminder app. Add children, and the app works out vaccine dates and follow-ups, then prepares a Gujarati WhatsApp/SMS message for each parent.
Built for phones first (installable like an app), and works on a computer too. Hosted on Vercel.

## Project structure

```
patient-contacts/
├── api/                    Vercel serverless functions (the backend)
│   ├── login.js            POST  password -> signed token
│   └── data.js             GET/PUT  the clinic data (stored in Redis)
├── lib/
│   └── server.js           password/token checks + Redis helper
├── public/                 Everything the browser loads
│   ├── index.html          page shell
│   ├── manifest.webmanifest, icon.svg, sw.js    install-as-app + offline start
│   ├── css/styles.css      mobile-first layout, sidebar on desktop
│   └── js/
│       ├── logic.js        dates, vaccine schedule, reminders, messages (no screen code)
│       ├── store.js        saves on the phone and syncs to the server
│       └── app.js          screens and buttons
├── vercel.json             headers
├── package.json
├── .env.example            names of the settings you must add
└── README.md               this guide
```

How it works: each phone keeps a full copy of the data (so it works with poor signal) and syncs it to one shared Redis record. The newest edit of each patient wins, so two staff can use it at the same time.

---

## Guide: run and host it

### Step 1. Put the project on GitHub
1. Create a free account at github.com and a new **private** repository.
2. Upload all files of this folder (or run `git init`, `git add .`, `git commit`, `git push`).

### Step 2. Create the Vercel project
1. Sign up at vercel.com with your GitHub account.
2. Click **Add New → Project**, choose your repository, and click **Deploy**.
   Leave Framework as **Other**; no build command is needed.

### Step 3. Add the database (free)
1. In your Vercel project open the **Storage** tab (or Marketplace) and add **Upstash Redis** (free plan).
2. Connect it to this project. Vercel adds `KV_REST_API_URL` and `KV_REST_API_TOKEN` for you.

### Step 4. Add your password settings
In **Project → Settings → Environment Variables** add:

| Name | Value |
|---|---|
| `APP_PASSWORD` | the password your staff will type to sign in |
| `AUTH_SECRET` | a long random text (at least 32 characters; mash the keyboard or use a password generator) |

### Step 5. Redeploy
Go to **Deployments → ⋯ → Redeploy** so the new settings take effect. Open your `https://your-project.vercel.app` address and sign in.

### Step 6. Install on each phone
- **Android (Chrome):** menu ⋮ → **Install app** / **Add to Home screen**.
- **iPhone (Safari):** Share → **Add to Home Screen**.
- **Computer:** open the address in Chrome or Edge. Use the install icon in the address bar if you like.

### Step 7. Move your old data (optional)
In the old single-file app go to Settings → **Export backup**. In the new app go to Settings → **Import backup**. Vaccine ticks are converted automatically. Check a few patients afterwards.

---

## Run on your own computer (for changes)
1. Install Node.js 18+ and run `npm i -g vercel` (do not add a "dev" script to package.json that calls `vercel dev`; it causes a recursion error).
2. In the project folder run `vercel link`, then `vercel env pull .env.local` (this downloads your settings).
3. Run `vercel dev` and open http://localhost:3000.

## Daily use
1. **＋** adds a patient. Enter the birth date to switch on vaccine reminders.
2. **Reminders** shows what to send. Tap **WhatsApp**, press send in WhatsApp, return and tap **Mark sent**.
3. After the visit tap **💉 Given** or **✓ Visited** so it stops reminding.
4. Overdue items stay in the grey **Overdue** section for 180 days, so missed children are not forgotten.

## Troubleshooting
| Problem | Fix |
|---|---|
| "Server not set up" on sign-in | `APP_PASSWORD` or `AUTH_SECRET` missing. Add it and redeploy. |
| "Storage error: Redis is not connected" | Connect Upstash Redis to the project (Step 3) and redeploy. |
| Status shows "Sync problem" | Check the internet. Your data is still saved on the phone and syncs later. |
| Signed out suddenly | Sign-in lasts 30 days. Sign in again; nothing is lost. |
| Changed code but phones show the old app | Close and reopen the app; if needed bump `C = 'pc-v2'` in `public/sw.js`. |

## Good to know
- The vaccine schedule is a starter list. Have your doctor check it against the latest IAP chart (Settings → Vaccine schedule).
- Change the sign-in password by editing `APP_PASSWORD` in Vercel and redeploying.
- This stores children's health details. Use a strong password, keep the repository private, and do not share backup files.
- Messages are tap-to-send. Fully automatic WhatsApp sending needs the paid WhatsApp Business API and is not included.
