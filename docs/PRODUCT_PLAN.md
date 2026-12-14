# TendNest: product and backend plan

_Last updated: 14 December 2026_

## The idea in one line

One app for "I need a hand":

1. **Book home services in minutes**: cleaning, cooking, laundry and small repairs at fixed prices, like Snabbit, Pronto and Urban Company InstaHelp.
2. **Help Nearby**: post any small task, say what you'll pay, and a verified helper close by accepts it and comes. It works like Uber, but for tasks: "stand in this queue", "pick up my parcel", "push my scooter to the pump", "carry this sofa upstairs".

## The market today

Instant home help in India is now a well-funded three-way race:

- **Urban Company InstaHelp** reported about 50,000 bookings in a single day in February 2026, and is still losing money on each instant order.
- **Pronto** raised a $45M Series B in May 2026.
- **Snabbit** says it does about 1.5 million jobs a month and is moving into instant beauty services.

Competing with them head-on in metro cleaning, with less money, is the hardest way in. TendNest needs a wedge they don't have.

## Where TendNest can win

1. **Help Nearby is the wedge.** The big three sell a fixed menu. Nobody offers "any small task, at your price, with a verified person". It catches demand that has no app today: errands, queues, pickups, roadside trouble, carrying and moving, checking on an elderly parent. It also needs no inventory or supplies.
2. **Helper-first pay.** Gig workers at the instant-help apps complain about opaque earnings and unpaid waiting time. TendNest's rule is simple: **the helper keeps 100% of the customer's offer**, the platform fee is added on top, and there is a minimum offer per area. Fair, visible pay makes it easier to recruit helpers, and helper supply decides who wins in each neighbourhood.
3. **One helper pool, two kinds of work.** A cleaner between bookings can take a nearby errand. More paid hours per helper means better retention and better unit economics.
4. **Win one neighbourhood at a time.** Dispatch only works when enough helpers are online within about 5 km. "Everywhere" is reached by repeating dense micro-markets, not by launching thinly across India. The backend already models this with zones, and admins open a new area with one API call.

## The petrol example: what to change

Asking a stranger to buy petrol and bring it to you sounds natural, but it should **not** be launched as described:

- In India, petrol may only be sold loose in approved containers, and states such as Odisha enforce bans on selling it in bottles or plastic cans. PESO, the petroleum safety regulator, has acted against unlicensed doorstep fuel delivery.
- A helper carrying petrol in a bottle on a two-wheeler is a fire risk, and the platform could be held responsible.

So the backend **refuses "buy/bring petrol" requests by default** and suggests the safe alternatives instead: a push or tow to the nearest pump, or a mechanic. "Push my scooter to the petrol pump" is allowed. Later, you could partner with licensed doorstep fuel-delivery companies where they operate. A single setting (`ALLOW_FUEL_ERRANDS`) turns the block off, but get a lawyer's written view before you do.

**Get legal advice on these categories as well before launch:**
- **Alcohol** is state-regulated, and the backend blocks it.
- **Prescription medicines:** picking up an order already bought from a pharmacy is fine; buying prescription drugs for someone is not.
- **Carrying cash.**
- **Giving people rides.** Help Nearby must never turn into an unlicensed taxi.

## Trust and safety (must exist before the first real customer)

| Risk | What's built | What's still needed |
|---|---|---|
| Fake or unsafe helpers | Only admin-verified helpers can go online. Adding a new skill sends the profile back to review. Admins can suspend a helper instantly. | Aadhaar/DigiLocker ID check, police verification, a skills test for trades |
| Wrong person turns up | 4-digit start code shown only to the customer; 5 wrong tries lock the job | Helper photo shown in the customer's app |
| Harassment after the job | Phone numbers and live location are shared only while the job is active | Masked calling (Exotel, Knowlarity) |
| Emergencies | — | SOS button, share-trip link, 24×7 support line |
| Disputes and no-shows | Every state change is logged (`job_events`); two-way ratings | Dispute flow, cancellation fees, receipt and proof photos for errands |
| Illegal requests | Weapons, narcotics, alcohol and fuel errands are blocked | Report button, human review queue |

## Compliance checklist (India): confirm each one with a lawyer or CA

- **Payments:** don't hold customers' money in your own bank account. Collect and split it through a licensed payment aggregator (Razorpay Route or Cashfree Easy Split), which pays helpers directly.
- **Gig worker law:** the Code on Social Security, 2020 came into force on 21 November 2025. Aggregators will contribute 1–2% of turnover, capped at 5% of what they pay workers, from a date the government will notify. Platform workers register on e-Shram. Karnataka has its own platform-worker law. Record helper earnings cleanly from day one; the backend already stores the payout for every job.
- **GST:** for housekeeping-type services sold through an app, the platform may have to pay the GST itself (section 9(5)). Ask your CA.
- **Data protection (DPDP Act):** you need a consent screen, a way for users to delete their data, a breach plan, and data hosted in India.
- **SMS:** OTP messages need DLT registration.
- **Terms of service** that include the prohibited-items list.

## What the backend does now

It's in `server/` and documented in `server/README.md`. In short:

- **Phone login** with one-time codes. Codes and tokens are stored only as hashes, with rate limits and lockouts.
- **Fixed-price bookings** (now or scheduled up to 14 days ahead), priced by the server from the catalogue.
- **Help Nearby requests** with the customer's offer, an optional item budget, a minimum offer per area, "raise your offer", and safety rules.
- **Payment first, then dispatch.** Every verified, online, nearby helper with the right skill is notified the moment a job is paid.
- **Uber-style flow:** first to accept wins, even when several helpers accept at the same instant. A database constraint prevents double booking. Then arrive → start code → complete, with the item cost reported at the end.
- **Live updates:** jobs appear for helpers, and the customer sees the helper's distance update in real time (server-sent events), plus a notification inbox.
- **Expiry:** jobs nobody accepts expire, and paid ones are queued for refund. Customers can cancel; helpers can hand a job back before arriving.
- **Admin tools:** verify or suspend helpers, open new areas, see all jobs.
- **78 automated tests.** Breaking any of the key safeguards on purpose makes them fail, so they really guard the rules.

The website is connected to the API: login, bookings, Help Nearby, live job tracking, helper mode, the admin page for verifying helpers, and notifications. Groceries are still a browser-only preview.

**Not built yet,** because each needs a business account or decision: real SMS, Razorpay payments, refunds and payouts, push notifications, masked calling, KYC and SOS. The README lists exactly where each one plugs in.

## Roadmap

**Next 4–6 weeks (build)**
1. ~~Connect the web app to the API.~~ Done. Next: show the helper on a map and add address search (needs a maps account).
2. Build the helper app. It needs a phone app, not a website, for background location and push notifications. A React Native/Expo or Capacitor app can share code with the web app.
3. Add Razorpay in test mode, an SMS provider and push notifications. (A basic admin page for verifying helpers exists.)
4. Add the trust pieces from the table above.

**Pilot (about 8 weeks): one micro-market of about 5 km in one city**
- Recruit and verify 50–100 helpers before marketing to customers. Supply first.
- Measure:
  - **Fill rate:** at least 85% of paid jobs accepted.
  - **Time to accept:** under 2 minutes at the median.
  - Cancellations, repeat customers, helper earnings per hour, and profit per job after payment fees.

**After the pilot works**
- **Suggested price** for Help Nearby, based on distance, time and how often similar offers were accepted. This stops lowballing and speeds up acceptance.
- **Expanding search radius:** start at 2 km, then widen to 5 and 8 km if nobody accepts.
- **Helper home base and weekly hours,** so scheduled jobs reach helpers who aren't online right now. The web app already has this form.
- **Recurring bookings** (daily cook or maid), the highest-retention product in this category.
- Proof photos, tips, and helper insurance cover.

## Backend scaling path

- **Now:** one Node.js service plus PostgreSQL/PostGIS. That comfortably handles thousands of jobs a day.
  - Host it in Mumbai for speed and Indian data residency: any managed Postgres with PostGIS, plus a container host.
  - Live updates need a long-running server, not "serverless functions".
- **When you run more than one API server:** move rate limits to Redis or Postgres.
- **Later:** move dispatch into a background worker with smarter matching (ETA from a maps API, batching), split hot tables, and add analytics.

## Sources

- [Business Today: Are Snabbit, Urban Company and Pronto fighting India's next app war? (May 2026)](https://www.businesstoday.in/latest/corporate/story/are-snabbit-urban-company-and-pronto-fighting-indias-next-app-war-531140-2026-05-12)
- [The Ken: How Urban Company turned the tables on Snabbit](https://the-ken.com/story/how-urban-company-turned-the-tables-on-snabbit/)
- [Entrepreneur India: Deep pockets, more burn, India's instant househelp market heats up](https://india.entrepreneur.com/business-news/deep-pockets-more-burn-indias-instant-househelp-market-heats-up)
- [The Week: Who pays the price when you order home services through apps (May 2026)](https://www.theweek.in/news/biz-tech/2026/05/04/instant-home-services-india.html)
- [Inc42: The ground reality for the gig workers powering India's instant help boom](https://inc42.com/features/the-ground-reality-for-the-gig-workers-powering-indias-instant-help-boom/)
- [PIB: Code on Social Security in force, aggregator contribution to be notified](https://pib.gov.in/PressReleasePage.aspx?PRID=2198746)
- [DLA Piper: India mandates aggregator onboarding to e-Shram](https://knowledge.dlapiper.com/dlapiperknowledge/globalemploymentlatestdevelopments/2026/india-mandates-aggregator-onboarding-to-eshram-portal-to-expand-social-security-coverage)
- [The Quint: The dangerous business of home delivery of petrol and diesel](https://www.thequint.com/car-and-bike/2017/04/23/home-delivery-of-petrol-and-diesel-licensing-norms-safety-hazard)
- [The Bridge Chronicle: PESO strikes down door-to-door fuel sale plan](https://www.thebridgechronicle.com/news/nation/peso-strikes-down-door-door-sale-plan-oil-companies-3727)
- [The Cool Down: Odisha enforces ban on fuel sales in plastic bottles](https://www.thecooldown.com/green-business/odisha-fuel-ban-plastic-gasoline-diesel/)
