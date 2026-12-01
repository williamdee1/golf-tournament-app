# Setup Checklist: End Tournament Emails + Google/Apple Sign-In

Work top to bottom. Set the Railway variables (parts 1–3) **before** deploying (part 4).
Railway variables live in: Railway → **golf** project → **golf** service → **Variables**.

Replace `<your-site>` below with your Netlify subdomain.

---

## 1. Email (End Tournament results)

Railway's Hobby plan blocks normal (SMTP) email, so this uses Resend, which sends over HTTPS.

- [x] Create a free account at [resend.com](https://resend.com)
- [x] In Resend, create an **API key**
- [x] Railway variable: `RESEND_API_KEY` = the API key
- [x] In Resend, **add and verify a domain** you own (add the DNS records it gives you)
  - Until a domain is verified, Resend only delivers to the email address you signed up with
- [x] Railway variable: `EMAIL_FROM` = `Caddie <results@yourdomain.com>` (must use the verified domain)
- [x] Railway variable: `APP_URL` = `https://<your-site>.netlify.app` (the **View Tournament** link in the email; without it the email has no link)

---

## 2. Sign in with Google

- [x] Open [Google Cloud Console](https://console.cloud.google.com) and create or select a project
- [x] **APIs & Services → OAuth consent screen**: choose *External*, set app name `Caddie` and a support email
- [ ] **Publish** the consent screen (in *Testing* mode, only the test users you list can sign in)
- [x] **APIs & Services → Credentials → Create credentials → OAuth client ID** → type **Web application**
- [x] Under **Authorized JavaScript origins**, add all three:
  - [x] `https://<your-site>.netlify.app`
  - [x] `http://localhost:8082`
  - [x] `http://localhost`
- [x] Railway variable: `GOOGLE_CLIENT_ID` = the Client ID (ends in `.apps.googleusercontent.com`). You don't need the client secret.

---

## 3. Sign in with Apple

Needs a paid Apple Developer Program membership ($99/year). Apple sign-in does **not** work on `localhost`, so test it on the live site.

- [x] Join the [Apple Developer Program](https://developer.apple.com/programs/)
- [x] **Certificates, Identifiers & Profiles → Identifiers → +** → **App IDs**
  - [x] Use the bundle ID you'll ship the iOS app with (e.g. `com.yourname.caddie`) - I used 'com.rh-apps.caddie'
  - [x] Tick **Sign in with Apple**
  - [x] Update the placeholder `com.yourname.golftournamentapp` in `golf-tournament-app/app.json` to match
    - iOS `bundleIdentifier`: `com.rh-apps.caddie`. Android `package`: `com.rhapps.caddie`, because Android package names can't contain hyphens. Don't change the Android one after the app is on Google Play
- [x] **Identifiers → +** → **Services IDs** → create one, e.g. `com.yourname.caddie.web` - I used 'com.rh-apps.caddie.web'
- [x] Open that Services ID, tick **Sign in with Apple** → **Configure**:
  - [x] Primary App ID: the App ID from above
  - [x] Domains: `<your-site>.netlify.app` (no `https://`)
  - [x] Return URLs: `https://<your-site>.netlify.app`
- [ ] If Apple asks you to verify the domain: download the file and put it at `golf-tournament-app/public/.well-known/apple-developer-domain-association.txt`, then redeploy the frontend
- [x] Railway variable: `APPLE_CLIENT_ID` = the **Services ID** (e.g. `com.yourname.caddie.web`), not the App ID
- [ ] Only if Apple later rejects the redirect URL: set the Railway variable `APPLE_REDIRECT_URI` to exactly the Return URL you registered

---

## 4. Deploy

- [x] Commit and push the code changes to GitHub
- [x] Deploy the backend (Railway is not connected to GitHub, so this is manual):
  ```
  cd backend
  railway login
  railway up --detach --service golf
  ```
- [x] Check the Railway deploy logs for `📧 Email service: using Resend API`
- [x] Open `https://golf-production-2296.up.railway.app/api/auth/providers` and check that `google` and `apple` show your IDs (not `null`)
- [x] Redeploy the frontend to Netlify (Netlify auto-deploys when you push to GitHub)
- [x] Resend accepted a test email from `results@rh-apps.com`, so the domain is verified

---

## 5. Test it

**End Tournament email**
- [ ] On a throwaway test tournament (ending one marks it completed), tap **🏁 End Tournament** as the creator and enter your email
- [ ] The email arrives, and the standings and stats look right
- [ ] The **View Tournament** button in the email opens that tournament (after login if needed)
- [ ] **Email Results** on the completed tournament sends it again

**Google**
- [ ] The login screen shows only **Continue with Google** / **Continue with Apple** (no username/password form)
- [ ] First sign-in: it asks "Have you played on Caddie before?" → **Yes, link my old account** → enter your existing username and password
- [ ] Your existing tournaments are all there
- [ ] Sign out, then sign in with Google again: it goes straight in
- [ ] Already made a new Google account by mistake (no tournaments)? The home screen shows **Link your old account**: enter your old username and password and it switches you to the old account

**Apple** (live site only)
- [ ] Repeat the Google checks with **Continue with Apple**

**Score saving** (on your phone)
- [ ] Open a group scorecard, switch on airplane mode, and enter a score: a "not saved yet" banner appears and the score stays on screen
- [ ] Switch airplane mode off: the banner disappears within a few seconds and the score shows on the leaderboard
- [ ] With a second phone on the same group scorecard, enter a score on one: it shows on the other within 30 seconds

**New scorecard features** (on your phone)
- [ ] Hold **+** on a player: it records a pick-up (marked *)
- [ ] **Edit** on a group scorecard: add a guest and a side game part-way through a round. The Side game tab counts the holes already played
- [ ] **Whole round** shows every hole for the group without scrolling sideways
- [ ] New tournament: pick a scoring format (e.g. Net, every round). The standings show it; as creator, **Change** under the standings switches it
- [ ] Profile (your initial, top right of the home screen): set your handicap index. Your next new scorecard on a course starts with it as your course handicap

**Security clean-up**
- [ ] Ask Claude to check whether the demo accounts `TestPlayer1` / `TestPlayer2` (password `password123`) exist in production, and remove them if they do. The live site no longer has a password sign-in to try it with

**Friends**
- [ ] Tell everyone: the first time you use Google or Apple, answer **Yes, link my old account** and enter your existing username and password. If someone picks "I'm new" by mistake, they can fix it from **Link your old account** on the home screen, as long as they haven't joined a tournament with the new account.

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| Google or Apple button doesn't appear | The `/api/auth/providers` URL above shows `null` → the variable is missing or the backend wasn't redeployed |
| Google popup says `origin_mismatch` | The site URL isn't in **Authorized JavaScript origins** exactly as shown in the browser (changes can take a few minutes to apply) |
| Google says "Access blocked… app is being tested" | Publish the OAuth consent screen, or add the user as a test user |
| Apple says "Invalid web redirect url" | The Return URL doesn't match: set `APPLE_REDIRECT_URI` to the exact registered URL |
| Email arrives but has no **View Tournament** button | `APP_URL` isn't set on Railway |
| "Tournament ended, but the email could not be sent: …" | Read the message. Usually `EMAIL_FROM` isn't on a Resend-verified domain, or `RESEND_API_KEY` is wrong. Fix it, then use **Email Results** |

---

## Later (optional)

- [ ] Google/Apple sign-in in the native iOS/Android apps (needs native SDKs and a dev build; Apple requires Apple sign-in on iOS if Google is offered)
- [ ] Turn off username/password sign-up and sign-in on the server too. The web app no longer offers them, but the API still accepts them, and the native apps still use them until native Google/Apple sign-in exists
- [x] Hash stored passwords (done: the server hashes any plain-text passwords when it starts)
