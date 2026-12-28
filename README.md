# Bible Year

A reading companion for the Tabletalk "Bible in a Year" plan.

Each day has an Old Testament reading and a New Testament reading. Weekends share one combined reading. Passages open on ESV.org, which the ESV Bible iPhone app can claim for those links. Partial verses open the whole verse.

The default start date is January 1, 2027. Settings can change that start date, and the remaining readings keep Saturday and Sunday as one weekend slot. Checked-off progress and schedule settings are saved only in the browser on that device, in local storage and IndexedDB. The app does not sign anyone in, and the server does not store or share progress. Settings can back up and restore that progress as a file.

After the first visit, the app shell can be used offline, including the Today and Progress tabs. Optional daily morning reminders need the Cloudflare Worker in `push-worker/`; until that Worker is configured, Settings shows that reminder setup is pending.

## Local development

```bash
npm install
npm run validate
npm run dev
```

## Hosting

See [HOSTING-INSTRUCTIONS.md](HOSTING-INSTRUCTIONS.md) for free hosting on GitHub Pages, Cloudflare Pages, or Vercel.

See [push-worker/README.md](push-worker/README.md) to activate optional daily reminder notifications.
