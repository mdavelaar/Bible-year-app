# Bible Year daily reminder Worker

This Cloudflare Worker stores optional morning reminder subscriptions and sends a Web Push notification with that day’s 2027 Tabletalk passages. The static Bible Year site still builds and runs if this Worker is not deployed yet.

The Worker uses the free Cloudflare Workers + KV tier.

## 1. Install

```bash
cd push-worker
npm install
npx wrangler login
```

## 2. Create the KV namespace

```bash
npx wrangler kv namespace create SUBSCRIPTIONS
```

Copy the printed `id` into `wrangler.toml`, replacing `REPLACE_WITH_KV_NAMESPACE_ID`.

## 3. Generate VAPID keys

```bash
npm run generate-vapid
```

Save both values. The public key is also used by the static app as `NEXT_PUBLIC_VAPID_PUBLIC_KEY`.

## 4. Set Worker secrets

```bash
npx wrangler secret put VAPID_PUBLIC_KEY
npx wrangler secret put VAPID_PRIVATE_KEY
npx wrangler secret put VAPID_SUBJECT
```

For `VAPID_SUBJECT`, use a contact URI such as `mailto:you@example.com`. You can also edit the fallback in `wrangler.toml`.

## 5. Deploy

```bash
npx wrangler deploy
```

Wrangler prints a URL like `https://bible-year-push.<your-subdomain>.workers.dev`. Check `GET /health`.

The Worker exposes:

- `POST /subscribe` — save or update `{ endpoint, keys, hour, minute, timezone }`
- `POST /unsubscribe` — delete `{ endpoint }`
- `GET /health`

A cron trigger runs every 15 minutes, converts each subscriber’s chosen time into their timezone (including DST), and sends that local date’s Old Testament and New Testament passages, or the shared weekend reading.

## 6. Point the GitHub Pages build at the Worker

In the GitHub repository, open **Settings → Secrets and variables → Actions**.

Add either repository **variables** or **secrets**:

- `NEXT_PUBLIC_PUSH_WORKER_URL` = the Worker URL, with no trailing slash
- `NEXT_PUBLIC_VAPID_PUBLIC_KEY` = the VAPID public key

The Pages workflow already reads those optional values. Re-run **Deploy to GitHub Pages** after saving them.

Until they are set, the Year tab shows **Daily reminder setup is pending** and the static build still succeeds.

## 7. Turn reminders on

On iPhone, open the site in Safari, tap **Share → Add to Home Screen**, then open the Home Screen app. On the **Year** tab, enable **Daily Reminder** and pick a time. The default is 7:00 AM in the device timezone.
