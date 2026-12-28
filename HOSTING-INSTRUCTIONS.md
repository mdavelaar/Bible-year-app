# Hosting "Bible in a Year 2027" for free

This folder holds the Bible Year reading app, ready to put online so anyone you share the link with can use it. The app is a plain website: it has no database, no sign-in, and no server code. Each person's checked-off readings are saved only in their own phone or computer's browser.

Any of the three free hosts below will work. **GitHub Pages is the one to pick if you already have a GitHub login.** Pick just one host.

---

## Before you start

- Unzip `bible-year-2027-hosting-package.zip`. You will get a folder named `bible-year-2027`. The files that go online are the ones **inside** that folder (`package.json`, `src`, `public`, `.github`, and so on).
- Make sure hidden files are visible when you upload, so the `.github` folder and `.gitignore` file come along. On a Mac, press **Cmd + Shift + .** in Finder. On Windows, open File Explorer, go to **View → Show → Hidden items**.
- Don't upload `node_modules`, `.next`, or `out` folders if you ever see them. The hosting service builds the site itself.

---

## Option 1: GitHub Pages (free)

Your site address will be `https://<your-github-username>.github.io/bible-year-2027/`.

### Step 1. Create the repository

1. Sign in at [github.com](https://github.com).
2. Click the **+** in the top-right corner, then **New repository**.
3. Repository name: `bible-year-2027`.
4. Choose **Public**. (Free GitHub accounts can only publish Pages sites from public repositories. The code is visible to anyone, but nobody's reading progress is in it.)
5. Leave "Add a README" **unchecked**, so the repository starts empty.
6. Click **Create repository**.

### Step 2. Upload the files

**Easiest way, in the browser:**

1. On the new repository's page, click **uploading an existing file** (or **Add file → Upload files**).
2. Open the unzipped `bible-year-2027` folder, select **everything inside it** (including the `.github` folder), and drag it onto the upload area.
3. At the bottom, click **Commit changes**.

If dragging the `.github` folder doesn't work in your browser, you can add the workflow file by hand instead: click **Add file → Create new file**, type `.github/workflows/deploy-pages.yml` as the name, paste in the contents of that file from the package, and click **Commit changes**.

**Or with Git, from a computer:**

```bash
cd bible-year-2027
git remote add origin https://github.com/<your-github-username>/bible-year-2027.git
git push -u origin main
```

### Step 3. Turn on GitHub Pages

1. In the repository, click **Settings** (top menu).
2. In the left sidebar, click **Pages**.
3. Under **Build and deployment**, set **Source** to **GitHub Actions**.

### Step 4. Let it build

1. Click the **Actions** tab. You should see a run called **Deploy to GitHub Pages**.
2. If it didn't start on its own (for example, if you turned on Pages after uploading), open **Deploy to GitHub Pages** on the left, click **Run workflow**, then **Run workflow** again.
3. If the first run failed because Pages wasn't turned on yet, open the failed run and click **Re-run all jobs**.
4. Wait about 2 minutes, until both steps show a green check mark.

### Step 5. Open your site

Go back to **Settings → Pages**. The live link is shown at the top, usually `https://<your-github-username>.github.io/bible-year-2027/`.

From then on, any change committed to the `main` branch is published automatically.

> Tip: if you name the repository `<your-github-username>.github.io` instead, the site is served at `https://<your-github-username>.github.io/` with no folder on the end. The included workflow handles both cases.

---

## Option 2: Cloudflare Pages (free, unlimited bandwidth)

Your site address will be something like `https://bible-year-2027.pages.dev`, served from the root.

**Connect your GitHub repository (recommended, updates automatically):**

1. First put the files in a GitHub repository (Option 1, Steps 1 and 2).
2. Sign up or sign in at [dash.cloudflare.com](https://dash.cloudflare.com).
3. Go to **Workers & Pages → Create → Pages → Connect to Git** (Cloudflare sometimes labels this under "Import an existing Git repository").
4. Authorize GitHub and pick the `bible-year-2027` repository.
5. Build settings:
   - **Framework preset:** Next.js (Static HTML Export), if listed; otherwise None.
   - **Build command:** `npm run build`
   - **Build output directory:** `out`
6. Click **Save and Deploy** and wait a minute or two for the `pages.dev` link.

**Or drag and drop (no GitHub needed, but you build the site yourself):**

1. On a computer with [Node.js](https://nodejs.org) installed, open a terminal in the `bible-year-2027` folder and run:
   ```bash
   npm install
   npm run build
   ```
   This creates an `out` folder.
2. In Cloudflare, go to **Workers & Pages → Create → Pages → Upload assets** (direct upload).
3. Drag the `out` folder in and deploy.

Leave `NEXT_PUBLIC_BASE_PATH` unset for Cloudflare; the site is served from the root.

---

## Option 3: Vercel (free Hobby tier)

Your site address will be something like `https://bible-year-2027.vercel.app`, served from the root.

1. First put the files in a GitHub repository (Option 1, Steps 1 and 2).
2. Sign up or sign in at [vercel.com](https://vercel.com), choosing **Continue with GitHub**. The free plan is called **Hobby**.
3. Click **Add New… → Project** and import the `bible-year-2027` repository.
4. Leave the settings as they are (Vercel detects Next.js) and click **Deploy**.
5. After about a minute, Vercel shows your live link.

Leave `NEXT_PUBLIC_BASE_PATH` unset for Vercel.

---

## Adding the app to an iPhone Home Screen

1. Open the site link in **Safari** on the iPhone.
2. Tap the **Share** button (the square with an arrow pointing up).
3. Scroll down and tap **Add to Home Screen**, then **Add**.

It opens like an app, with its own icon. On Android, use Chrome's menu and **Add to Home screen** or **Install app**.

## Keeping progress if you move from an old link

Checked-off readings are stored by the browser **for each website address**. Progress saved on the old link does not appear automatically on a new link.

1. On the **old** link, open the **Year** tab and tap **Back up**. Save the backup file (for example to Files or iCloud Drive).
2. On the **new** link, open the **Year** tab, tap **Restore**, and choose that backup file.

Anyone else using the old link should do the same. It's also a good idea to use **Back up** now and then as a safety copy.

## If something goes wrong

- **GitHub Actions run fails with a Pages error:** check that **Settings → Pages → Source** is set to **GitHub Actions**, then re-run the workflow.
- **The page loads but has no styling or the icon is missing:** the site was built for the wrong folder. For GitHub Pages project sites the build needs `NEXT_PUBLIC_BASE_PATH="/<repository-name>"`; the included workflow sets this for you. For Vercel, Cloudflare, or a custom domain, leave it unset.
- **The GitHub Pages link shows 404:** wait a couple more minutes, and make sure the repository is public and the deploy run succeeded.
