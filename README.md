# TendNest

TendNest is an app for home services and local help. Book a helper for cleaning, cooking, laundry or repairs, or use **Help Nearby**: say what you need and what you'll pay, and verified helpers close to you get an alert. The first to accept comes over.

## What's included

- **Phone login** with a 6-digit code.
- **Home visits:** choose **Now** or **Schedule** (a day and time up to 14 days ahead), pick tasks, pay, and follow the visit live: helper assigned, distance, start code, completion, rating.
- **Help Nearby:** errands, roadside help and odd jobs at your own price, with an optional item budget (the helper is repaid what they spend and the rest comes back to you). You can raise the offer if nobody accepts, or cancel for a full refund before the job starts.
- **Helper mode:** apply with your skills, go online, see paid jobs near you with what you'll earn, accept, mark arrived, start with the customer's code and complete.
- **Admin page** for reviewing and verifying helpers.
- **Notifications and live updates** without refreshing the page.
- **Delete account** under **Account**, as Google Play requires, plus a public page at `/delete-account` that explains it (this is the link for Play's Data safety form). Personal details are erased; past job amounts are kept without them for accounts and tax.
- **Groceries** remain a local preview: the basket and orders are stored only in your browser.

The app is laid out for phones, with four tabs at the bottom: **Home**, **Nearby** (Help Nearby), **Requests** and **Account**. Helper mode, Admin, location, roadside help and help & safety are under **Account**. On a computer the same layout shows as a centred column.

## Run locally

The website needs the API. Start the API first (setup steps in [server/README.md](server/README.md)):

```bash
cd server
npm run dev
```

Then, in a second terminal, start the website from the project folder:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

The website calls the API at `http://localhost:4000` by default. To use another address, copy `.env.example` to `.env.local` and change `NEXT_PUBLIC_API_URL`. That value is built into the browser code, so never put secrets in it. The API only accepts browsers from the addresses in its `CORS_ORIGINS` setting (default `http://localhost:3000`).

In development the app shows a **Test mode** banner: login codes appear on screen instead of by SMS, and payments go through instantly without moving money.

To try every role on one computer:

1. Log in as a customer and book a visit or post a Help Nearby request.
2. Log out (**Account → Log out**), log in with a second number and apply under **Account → Become a helper**.
3. Make a third number an admin (`npm run make-admin -- <number>` in `server/`), log in with it and verify the helper under **Account → Admin**.
4. Log back in as the helper, open **Account → Helper mode** and go online. The browser asks for your location; helpers only see jobs close to where they are.

## Backend

The API lives in [`server/`](server/README.md): phone login, bookings, Help Nearby, payment-first dispatch, live updates and helper verification. It runs on Node.js 24+ and PostgreSQL with PostGIS, and has 85 automated tests. GitHub runs those tests, the type checks and the website build on every pull request and every push to `main`.

The product and backend plan is in [`docs/PRODUCT_PLAN.md`](docs/PRODUCT_PLAN.md).

## Android app

The same code is also an Android app for Google Play, built with [Capacitor](https://capacitorjs.com). `npm run build` makes a static copy of the website in `out/`, and Capacitor packs it into the Android project in `android/`.

- **Test app:** every pull request builds a test version on GitHub. Open the run under **Actions → Android app** and download `tendnest-test-app` (an `.apk` you can install on an Android phone).
- **Which server it talks to:** the address is built into the app. Set the repository variable `APP_API_URL` (**Settings → Secrets and variables → Actions → Variables**) to the API's online `https://` address, and add `https://localhost` to the API's `CORS_ORIGINS`, because that's the address the app runs at. Until then the test app can't reach the server.
- **Test app for another server:** under **Actions → Android app → Run workflow**, type a server address to build a test app that uses it, for example a temporary link to the API on your own computer.
- **On your own computer:** install [Android Studio](https://developer.android.com/studio), then run `npm run android:sync` and `npx cap open android`.
- **App ID:** `in.tendnest.app` (in `capacitor.config.ts`). It becomes permanent at the first upload to Google Play, so change it before then if you prefer another.
- **Icon:** a simple stand-in (a house with a warm light, in TendNest green). Replace it with the final logo before publishing.
- **Android details:** location is asked for only while the app is open (never in the background), app data is not copied to cloud backups, and the back button steps back through the app before closing it.

## What still needs provider accounts

Real SMS codes, Razorpay payments and refunds, push notifications to closed apps, masked calling, helper ID and police checks, and address search on a map. The list, and where each one plugs in, is at the end of [server/README.md](server/README.md).

## Media and fonts

Local image and font license notes are recorded in [ASSET-LICENSES.md](ASSET-LICENSES.md).
