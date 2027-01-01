# Blockbake

**Fast static websites from your Notion pages.**

Write in Notion. Blockbake turns a page and everything under it into a plain,
fast website on your own domain, and keeps it up to date every night.

- **Fast.** Visitors get a small HTML page and one stylesheet, with no JavaScript unless you add some.
- **Free to run.** Works with the free plans of Notion, GitHub and Cloudflare.
- **Private by default.** Your Notion pages don't need to be public, and [new pages stay off the site](#add-a-new-page) until you approve them.
- **Safe.** If an update fails, the site that is online stays as it was.

Works with Notion. Not affiliated with, endorsed by or sponsored by Notion.

## How much faster

A small club moved its website to Blockbake. Before, each visit loaded Notion's own
app through a proxy on the club's domain. The pages and their content stayed the same.

| Home page on a slow phone | Notion through a proxy | Blockbake |
|---|---|---|
| First content appears | 24.3 s | **1.6 s** |
| Main content appears | 33.6 s | **2.3 s** |
| Downloaded | 14.9 MB | **16 KB** |
| Requests | 860 | **5** |
| Lighthouse performance score | 25 | **98** |

Measured in December 2026 with Lighthouse 12.8.2, which simulates a mid-range phone on
a slow connection. Each number is the median of three runs. Your results depend on your
pages, and mostly on the size of your images.

## Contents

- [How much faster](#how-much-faster)
- [Before you start](#before-you-start)
- Set up your site
  1. [Create the site folder](#1-create-the-site-folder)
  2. [Connect Notion](#2-connect-notion)
  3. [Download and preview](#3-download-and-preview)
  4. [Put it online](#4-put-it-online)
  5. [Add your domain](#5-add-your-domain-optional) (optional)
  6. [Turn on HTTPS and redirect www](#6-turn-on-https-and-redirect-www-optional) (optional)
  7. [Turn on automatic updates](#7-turn-on-automatic-updates)
- [Everyday use](#everyday-use)
  - [Add a new page](#add-a-new-page)
- [Settings](#settings)
- [Commands](#commands)
- [What works from Notion](#what-works-from-notion)
- [Problems and fixes](#problems-and-fixes)
- [Privacy](#privacy)
- [Working on Blockbake](#working-on-blockbake)

## Before you start

You need:

- [Node.js](https://nodejs.org) 22.19 or newer
- [Git](https://git-scm.com)
- A Notion workspace where you are a **workspace owner**
- A free [Cloudflare](https://dash.cloudflare.com/sign-up) account, which hosts the site
- A free [GitHub](https://github.com/signup) account, for automatic updates
- A domain, if you want your own address. You can start without one.

In Notion, put the whole site under one page. That page becomes your home page,
and each page under it becomes a page on the site.

> [!IMPORTANT]
> Every page under your home page can end up on the site. Move private notes and
> drafts somewhere else first, or list them under `exclude` in the settings.

## 1. Create the site folder

Open a terminal and run these one at a time. Use any folder name you like. It
also becomes part of your test address.

```bash
mkdir my-site
```
```bash
cd my-site
```
```bash
npm init -y
```
```bash
npm install blockbake
```
```bash
npx blockbake init
```

`init` asks for the site's name and the link to your home page. To get the link,
open the page in Notion and choose **Share**, then **Copy link**.

Then install the Cloudflare tool that `init` added:

```bash
npm install
```

## 2. Connect Notion

Blockbake needs a token that lets it read your pages.

**Create the connection**

1. Open [Notion's connections page](https://app.notion.com/developers/connections).
2. Check that the sidebar shows the workspace that holds your pages. You can't change this later.
3. On the **Developer connections** tab, select **New connection**.
4. Type a **Connection name**, such as `My website`. The create button stays gray until you do.
5. Under **Authentication method**, choose **API token**.
6. If you see **Token expiration**, choose **No expiration**. Otherwise updates stop when the token runs out.
7. Select **Create connection**.

Don't use a **personal access token**. It can see and change everything you can.

**Make it read-only**

On the connection's **Configuration** tab, keep **Read content** on and turn
everything else off. For user information, choose **No user information**.

**Choose what it can see**

On the **Content access** tab, select **Edit access** and pick your home page.
The pages under it are included.

**Save the token**

1. In your site folder, make a copy of `.env.example` named `.env`:

   ```bash
   cp .env.example .env
   ```

2. On the **Configuration** tab in Notion, copy the **API token**.
3. Open `.env` in a text editor and paste the token right after `NOTION_TOKEN=`, with no spaces or quotes.

Treat the token like a password. Git ignores `.env`, so it stays on your computer.

## 3. Download and preview

See which pages Blockbake finds. This changes nothing:

```bash
npx blockbake pages
```

Download them. The first time, it lists every page and asks before going on:

```bash
npx blockbake pull
```

Preview the site on your computer:

```bash
npx blockbake dev
```

Open the address it shows. Press `Ctrl+C` in the terminal to stop.

## 4. Put it online

Sign in to Cloudflare. This opens your browser:

```bash
npx wrangler login
```

> [!WARNING]
> The site is published under the `name` in `wrangler.jsonc`. If your Cloudflare
> account already has a Worker with that name, it will be replaced. Change the
> name first if you want to keep it.

Publish:

```bash
npm run deploy
```

This downloads the latest content, builds the site, checks it and puts it online.
It then shows your address, which ends in `workers.dev`. If Cloudflare asks you to
pick a `workers.dev` name, choose any name you like.

Search engines are told not to list the site yet.

## 5. Add your domain (optional)

These steps use `example.com`. Use your own domain instead.

1. If the domain isn't on Cloudflare yet, [add it to your account](https://developers.cloudflare.com/dns/zone-setups/full-setup/setup/) and wait until it shows as **Active**.
2. In Cloudflare, open **Workers & Pages** and select your site.
3. Go to **Settings**, then **Domains & Routes**, then **Add**, then **Custom Domain**.
4. Enter `example.com` and select **Add Custom Domain**. If Cloudflare says a DNS record already exists, remove the old record for that name first. Make sure nothing else still uses it.
5. In `blockbake.config.mjs`, set the domain. If you want search engines to list the site, turn on indexing too:

   ```js
   domain: 'example.com',
   ```
   ```js
   indexing: true,
   ```

6. Publish again:

   ```bash
   npm run deploy
   ```

## 6. Turn on HTTPS and redirect www (optional)

We recommend both if you use your own domain. In Cloudflare, open **Domains** and
select your domain. These settings belong to the domain, so you won't find them
under **Workers & Pages**.

### Send http:// visitors to https://

1. Open **SSL/TLS**, then **Edge Certificates**.
2. Turn on **Always Use HTTPS**.

If the setting isn't there, open **SSL/TLS**, then **Overview**, and check that
the encryption mode isn't **Off**.

### Send www.example.com to example.com

First, make `www` reach Cloudflare. Repeat steps 2 to 4 of
[Add your domain](#5-add-your-domain-optional), and enter `www.example.com`.
Skip this if `www` already opens your site.

Then add the redirect:

1. In your domain's menu, open **Rules**, then **Overview**.
2. Select **Create rule**, then **Redirect Rule**.
3. Fill it in like this:

   | Field | Value |
   |---|---|
   | Rule name | `www to main address` |
   | When incoming requests match | **Wildcard pattern** |
   | Request URL | `http*://www.*` |
   | Target URL | `https://${2}` |
   | Status code | **301** |
   | Preserve query string | On |

4. Select **Deploy**.
5. If you see **This rule may not apply to your traffic**, choose **Ignore and deploy rule anyway**. Cloudflare misreads the `http*` in the pattern. Don't create a new DNS record.

To test it, open `http://www.example.com`. You should land on `https://example.com`.

## 7. Turn on automatic updates

GitHub can update the site every night, and whenever you press a button.

**Create the repository**

1. On GitHub, [create a new repository](https://github.com/new).
2. Make it **Private**. It holds a copy of your content and its history.
3. Leave the README, .gitignore and license options off, so it starts empty.

**Get your Cloudflare details**

1. Your account ID. This command shows it:

   ```bash
   npx wrangler whoami
   ```

2. An API token:
   1. Open [Account API tokens](https://dash.cloudflare.com/?to=/:account/api-tokens) in Cloudflare and select **Create Token**.
   2. Give it a name, such as `Website updates`.
   3. For permissions, pick the **Edit Cloudflare Workers** template.
   4. Limit it to the account that holds your site.
   5. Create it and copy the token. Cloudflare shows it only once.

**Add three secrets**

In your GitHub repository, open **Settings**, then **Secrets and variables**, then
**Actions**. Select **New repository secret** for each of these:

| Name | Value |
|---|---|
| `NOTION_TOKEN` | The token from your `.env` file, without `NOTION_TOKEN=` |
| `CLOUDFLARE_API_TOKEN` | The API token you just made |
| `CLOUDFLARE_ACCOUNT_ID` | Your account ID |

**Push the site**

Run these in your site folder. Use your own repository address in the fourth one:

```bash
git init -b main
```
```bash
git add .
```
```bash
git commit -m "Add my website"
```
```bash
git remote add origin https://github.com/YOUR-NAME/YOUR-REPOSITORY.git
```
```bash
git push -u origin main
```

The first update starts right away. Watch it on the repository's **Actions** tab.
A green check means your site is up to date.

> [!IMPORTANT]
> Automatic updates publish changes to pages that are already on your site. **New
> pages don't appear on their own.** You approve each one once, as shown in
> [Add a new page](#add-a-new-page), or [turn approval off](#publish-new-pages-automatically).

## Everyday use

| What you do in Notion | What the nightly update does |
|---|---|
| Edit a page that's on the site | Publishes the change |
| Rename a page | Updates the title and keeps the address |
| Delete a page | Removes it from the site |
| Add a new page | **Nothing, until you approve the page** |

**Publish now.** On GitHub, open **Actions**, then **Update website**, then select
**Run workflow**. Leave the boxes empty to publish your latest edits.

### Add a new page

New pages wait for your approval, so an unfinished draft can't end up online. You
approve each page once. After that, its edits go live like any other page's.

1. In Notion, put the page under your home page, or under any page on the site.
2. Choose **Share**, then **Copy link**.
3. On GitHub, open **Actions**, then **Update website**, then select **Run workflow**.
4. Paste the link into the first box.
5. If you want, type an address in the second box, such as `/summer-camp`. Without one, the address comes from the page's title.
6. Select the green **Run workflow** button.

Add pages one at a time if you want to choose their addresses. Otherwise, you can
paste several links into the first box, with spaces between them.

To change a page's address later, do the same with its link and the new address.
The old address redirects to the new one.

On your computer, `npx blockbake pull` asks about each new page. To choose the
address there, use `npx blockbake pull --approve NOTION_LINK --address /summer-camp`.
Then commit and push.

### Publish new pages automatically

To skip approval, change this in `blockbake.config.mjs`, then commit and push:

```js
newPages: 'publish',
```

> [!WARNING]
> Every new page under your home page then goes online with the next update,
> including unfinished drafts. Write drafts somewhere else in Notion, and move them
> in when they are ready.

### Other changes

**Remove a page.** Delete it in Notion or move it out from under your home page.
If many pages disappear at once, the update stops in case it was a mistake. If you
meant it, select **Run workflow** and tick **Continue even if many pages were
removed**.

**Change the settings or design.** Get the latest content first with `git pull`.
Then edit, commit and push. The push updates the site.

**Get a new version of Blockbake.** Run `git pull`, then `npm install blockbake@latest`.
To get the newest **Run workflow** page too, delete `.github/workflows/blockbake.yml`
and run `npx blockbake init`. It puts the file back and keeps your other files. If
you changed the nightly time, set it again. Then commit and push.

The nightly update runs at about 08:23 UTC, and GitHub can start it late. To pick
another time, change `cron` in `.github/workflows/blockbake.yml`.

## Settings

Everything is in `blockbake.config.mjs`. Only `siteName` and `home` are required.
Wherever a page is needed, you can use its Notion link or its ID.

| Setting | What it does |
|---|---|
| `siteName` | Name of the site |
| `home` | Your home page in Notion |
| `domain` | Your domain, such as `'example.com'` |
| `language` | Language of the site, such as `'en'` |
| `slugs` | Your own page addresses, such as `'/about': 'NOTION_LINK'` |
| `exclude` | Pages that must never be published, with everything under them |
| `include` | Pages outside the home page to publish too |
| `newPages` | `'hold'` keeps [new pages](#add-a-new-page) off the site until you approve them. This is the default. `'publish'` puts them online with the next update, including unfinished drafts. |
| `menu` | Links at the top of every page. See [Menu and social links](#menu-and-social-links). |
| `social` | Icons at the bottom of every page that link to your profiles or email, with optional text in front |
| `theme.accent` | Color of links and highlights |
| `theme.font` | `'system'`, `'serif'` or `'mono'` |
| `theme.css` | Your own CSS file, added after the default styles |
| `theme.head` | HTML file added to the head of every page. See [Analytics and other code](#analytics-and-other-code). |
| `theme.header`, `theme.footer` | Your own HTML files for the top and bottom of every page. They replace `menu` and `social`. |
| `theme.favicon` | Image for the browser tab. The default is your home page's icon. |
| `analytics.google` | Google Analytics Measurement ID, such as `'G-XXXXXXXXXX'` |
| `analytics.cookieBanner` | `true` asks visitors before Google Analytics starts. See [Cookie banner](#cookie-banner). |
| `seo.indexing` | `true` lets search engines list the site. This needs a `domain`. |
| `seo.description` | Description of the home page in search results |
| `seo.author` | Author of every page |
| `seo.image` | Image for link previews of pages that have none |
| `seo.pages` | Title, description, author or image for single pages. See [Authors and share images](#authors-and-share-images). |
| `redirects` | Old addresses to new ones, such as `'/old': '/new'` |
| `checks.maxPageDrop` | Stop if this share of pages disappears at once. `0.3` means 30%. |

### Menu and social links

Both are optional and need Blockbake 0.7.0 or newer. Add them to
`blockbake.config.mjs`, then commit and push:

```js
menu: {
    'Calendar': '/calendar',
    'Questions': '/faq',
},

social: {
    text: 'Connect with us',
    instagram: 'https://www.instagram.com/your-name/',
    email: 'name@example.com',
},
```

**Menu.** Your site's name is on the left and links to your home page. The menu is on
the right, in the order you write it, and the current page is underlined. Each item
can be an address on your site, a Notion link or any web address. Keep it to about five
links. On phones, they wrap onto more lines if they need to. If you delete a page in
Notion, its menu item goes away too, and the next update shows a warning.

**Social links.** Choose from `email`, `facebook`, `github`, `instagram`, `linkedin`,
`x` and `youtube`. The icons appear in the order you write them, after the `text` if
you add any. They are part of your site, so these networks can't track your visitors
unless they select one. An email address here is public, so spammers can find it too.

### Authors and share images

When someone shares a link to your site, apps such as LinkedIn and Slack show a
preview. Its text is the page's first full sentence, and its image is the page's cover
or first image. You can set your own text with `description` under `pages`,
choose another image, and name the author (this needs Blockbake 0.8.0 or newer):

```js
seo: {
    indexing: true,
    author: 'Your Name',
    image: './share.png',
    pages: {
        'NOTION_LINK': { author: 'Guest Writer', image: './summer.jpg' },
    },
},
```

`author` and `image` are for the whole site. The ones under `pages` are for single
pages. The site's `image` is only used on pages that don't have one of their own.

An image can be a file in your site folder or a web address. Use a PNG or JPG that is
1200 by 630 pixels. Previews need a `domain`. Apps remember them, so a change can take
a while to show.

### Analytics and other code

#### Google Analytics

Add your Measurement ID (this needs Blockbake 0.8.0 or newer):

```js
analytics: {
    google: 'G-XXXXXXXXXX',
},
```

It only counts visits to your own `domain`, not previews on your computer. Google
Analytics uses cookies, so some countries require you to ask visitors first. See
[Cookie banner](#cookie-banner). It also makes pages heavier. Cloudflare Web Analytics is
a lighter choice that needs no setting here. You can turn it on in Cloudflare.

#### Cookie banner

The banner is optional and off by default. To ask visitors before Google Analytics
starts, add this line (it needs Blockbake 0.8.1 or newer):

```js
analytics: {
    google: 'G-XXXXXXXXXX',
    cookieBanner: true,
},
```

Nothing loads from Google until a visitor selects **Accept**. Their choice is
remembered for a year on that device. They can change it with the **Cookie settings**
link at the bottom of every page. The banner also appears in previews, but Google
Analytics doesn't start there.

You can use your own words, and link to a privacy policy:

```js
cookieBanner: {
    text: 'We use cookies to count visits. Is that OK?',
    accept: 'Accept',
    decline: 'Decline',
    settings: 'Cookie settings',
    links: { 'Privacy policy': '/privacy' },
},
```

The banner only controls `analytics.google`, not code in `theme.head`. Rules differ
between countries, so check what yours requires.

#### Other tools

Save the code the tool gives you in a file named `head.html`, and add
it to `theme`:

```js
theme: {
    head: './head.html',
},
```

Blockbake adds the file to every page exactly as you wrote it, including in previews.
Only use code from services you trust, because it can read and change your pages.

## Commands

| Command | What it does |
|---|---|
| `npx blockbake init` | Sets up a new site. Never replaces your files. |
| `npx blockbake pages` | Lists the pages that would be published |
| `npx blockbake pull` | Downloads content from Notion |
| `npx blockbake build` | Turns the content into a website in `dist/` |
| `npx blockbake check` | Looks for problems before the site goes online |
| `npx blockbake dev` | Previews the site on your computer |
| `npm run deploy` | Runs pull, build and check, then publishes |

Add `--help` to any `blockbake` command to see its options.

## What works from Notion

**Works:** text with formatting and colors, headings, bulleted and numbered lists,
to-dos, toggles, quotes, callouts, dividers, images, simple tables, code,
bookmarks, link previews, columns, subpages, links between pages, synced blocks, page
icons and page covers.

**Works in a simpler form:** tabs appear one below the other. Columns do too, but only
on phones. Files and PDFs appear as links that visitors can open or download.

**Not yet:** databases, video, audio, embeds, equations, tables of contents and
Notion's built-in icons. Emoji and uploaded icons work.

Blockbake never drops anything quietly. It prints a warning with a link to each
block it can't show.

## Problems and fixes

**Notion says the page can't be found.**
The connection can't see it. Pick your home page on the connection's **Content
access** tab, as in [Connect Notion](#2-connect-notion).

**Windows says running scripts is disabled.**
Use Command Prompt instead of PowerShell, or type `npm.cmd` and `npx.cmd` instead
of `npm` and `npx`.

**A page is missing from the site.**
New pages don't appear until you approve them. See [Add a new page](#add-a-new-page).
The latest run on GitHub's **Actions** tab shows a warning for each page that is waiting.

**The update failed on GitHub.**
The site that is online hasn't changed. Open the failed run on the **Actions** tab.
The message says what to fix.

**The nightly update stopped.**
In public repositories, GitHub turns off nightly runs after 60 days without
activity. Blockbake adds a small commit after 45 quiet days to prevent this. If it
still happens, open the workflow on the **Actions** tab and turn it back on.

**A cover photo cuts off the wrong part.**
Notion doesn't share where you positioned a cover. Add a `custom.css` file, set it as
`theme.css`, and choose which part to keep. `0%` is the top and `100%` is the bottom:

```css
.cover { object-position: 50% 25%; }
```

**Put an earlier version back online.**
In Cloudflare, open **Workers & Pages**, select your site and open **Deployments**.
You can roll back to an earlier version there.

## Privacy

- The site's repository holds a copy of your content and its history, even for pages you later remove. Keep it private.
- Blockbake only reads from Notion. It never downloads comments or details about people.
- Blockbake removes hidden details, such as where a photo was taken, from JPG, PNG and WebP images. Images it can't download still load from the site they are on.
- Files and PDFs are published as they are, and so are photos added as files. They can contain hidden details, such as the author's name, so remove those before adding them to Notion.
- Blockbake collects no usage data.
- Cloudflare can add its own Web Analytics script to sites on your domain. You can turn that off in your Cloudflare dashboard.

## Working on Blockbake

You need Node.js 22.19 or newer. There are no dependencies to install.

```bash
npm test
```

To see the sample site, which uses invented content and no Notion account:

```bash
node bin/blockbake.js dev --site examples/sample-site
```

To support another Notion block, add a file to `src/render/blocks` and list it in
`index.js` there.

## License

[MIT](LICENSE)
