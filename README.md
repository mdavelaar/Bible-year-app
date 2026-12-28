# Bible Year

A reading companion for the Tabletalk "Bible in a Year 2027" plan.

Each day has an Old Testament reading and a New Testament reading. Weekends share one combined reading. Passages open on ESV.org, which the ESV Bible iPhone app can claim for those links. Partial verses open the whole verse.

Checked-off progress is saved only in the browser on that device, in local storage and IndexedDB. The app does not sign anyone in, and the server does not store or share progress. The Year tab can back up and restore that progress as a file.

After the first visit, the app shell can be used offline, including the Today, Catch up, and Year tabs. Optional daily morning reminders need the Cloudflare Worker in `push-worker/`; until that Worker is configured, the Year tab shows that reminder setup is pending.

## Local development

```bash
npm install
npm run validate
npm run dev
```

## Hosting

See [HOSTING-INSTRUCTIONS.md](HOSTING-INSTRUCTIONS.md) for free hosting on GitHub Pages, Cloudflare Pages, or Vercel.

See [push-worker/README.md](push-worker/README.md) to activate optional daily reminder notifications.
