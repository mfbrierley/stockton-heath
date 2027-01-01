# Stockton Heath - Project Context

## What is this?

Stockton Heath is a personal side project - a community utility app for **Stockton Heath**, a village in Warrington, Cheshire, UK. It's built for residents of the area and provides useful local information and services in one place: weather, bin collections, fuel prices, bridge closure alerts, and local amenity info.

The app is **live on the iOS App Store** with active users. There is no web version.

---

## The App (Frontend)

Built with **Expo / React Native** - a cross-platform mobile framework using React and TypeScript. Expo Router handles file-based navigation (similar to Next.js for React Native).

**Text style (Matt, 21 December 2026):** sentence case for every heading, button and label ("Local fuel prices", "Opening hours", "Register as a patient"); never all capitals, so no `textTransform: "uppercase"`; and no small label over a card when its own headline already says what it is. Names keep their capitals (Shop Local, Post Office, Broomfields Leisure Centre, Sandy Lane Tip). Text that businesses or data sources write, such as an offer or a station name like ESSO, is shown as they give it. The heading of every page and section is the light weight, on the tabs as on the pages under them (Matt, 28 December 2026, after trying them all bold); the app's name in the top bar and white headings on a card, such as the greeting, are bold.

### Screens

#### Home Tab

- Personalised greeting card - the user is asked for their first name on first launch (`WelcomeNamePrompt`), stored locally and editable from Settings via `/change-name`
- **The weather is a line in the greeting card** (`components/GreetingCard.tsx`): OpenWeather's icon, then "7°C, broken clouds. 20% chance of rain." - the temperature and OpenWeather's own description in white, the chance of rain in the next hour after it. Until December 2026 it was a "Today's Weather" section of four tiles (conditions, wind, rain, sunset) under the Zap Digital card; Matt had it folded into the greeting and dropped wind and sunset on 21 December 2026. Until the weather arrives, or if it can't be had, the card shows a friendly line instead ("Have a great day in the village.", or "Hope you had a good day!" in the evening) rather than an error
- **Zap Digital card** (`components/ZapDigitalCard.tsx`) - straight under the greeting card: Zap's full logo with zap-digital.com as a text link beside it, then "This app was proudly made by Zap Digital." and "A local Stockton Heath business.", with Zap's mark cropped off the bottom-right corner (made slim on 19 December 2026 at Matt's request, 97 pt tall instead of 187, with the website as a text link instead of a button; Matt wants the full logo at its 109 x 19 size, never the mark on its own; both lines are 20 pt apart, Apple's leading for 15 pt text, after 19 and 17 looked squashed), in Zap's own light branding (its logo and mark from Zap's brand pack in `assets/images/`, the Outfit typeface in `assets/fonts/`, loaded in `app/_layout.tsx`), opening zap-digital.com, tagged `utm_source=stockton-heath-app&utm_medium=app&utm_campaign=village-ad` (Matt, 17 December 2026) so Zap's analytics can count visits from the app. Always shown. It replaced the launch announcement and the Discounts summary card in December 2026
- The **weather** for Stockton Heath comes from the backend, which reads the **OpenWeather One Call API** every 10 minutes. Until October 2026 every phone called OpenWeather itself with a key built into the app, so each app open was a call on the account
- Shows live **local fuel prices**: the six cheapest stations within 5 miles of Stockton Heath, with a Petrol | Diesel switch that swaps between the cheapest six for each and shows only that fuel's price column. The choice is remembered on the phone. Tapping a station opens its own screen (`app/fuel-station/[id].tsx`): address, a map and Get directions button (`components/MapAndDirections.tsx`: the same MapLibre / OpenFreeMap map as the dentists, and Apple Maps on iPhone, Google Maps on Android), prices with when each was updated, distance from Stockton Heath and facilities. The card and the station screen share one request through `hooks/useFuelPrices.ts`. Until November 2026 it was a fixed three: ASDA (Wilderspool Causeway), ESSO (Latchford / Knutsford Road) and Morrisons (Stockton Heath), which keep those names. App versions from before then still show those three (see `GET /fuel-prices` below)
- Fuel prices come from the backend, which polls the UK Government's **Fuel Finder API**
- **Sponsor card** - a paid placement for a local business (currently Rowswood Timber). Hardcoded in `components/SponsorCard.tsx`
- **Bins and swing bridge cards** (`components/HomeBinsCard.tsx`, `components/HomeBridgeCard.tsx`): the bridge card straight under the Zap Digital card, then Local offers, then the bins card (Matt, 29 December 2026; until then bins came first and the two sat together. They replaced two sign-up cards at the bottom of Home on 21 December 2026). The bins card shows the next bin day for the saved address as a calendar tile ("Wed" over "23") beside a small "Bin collections" label, like the bridge card's "Swing bridges" (Matt, 21 December 2026), and which bins go out ("Black bin and food caddy"), with nothing else, so the point of the card reads at a glance (Matt, 28 December 2026: the earlier "Wednesday: black bin and food caddy. In 4 days. Blue bin next, Wed 30 Dec." was too wordy). It is read from the council the same way as the Bins tab and sharing its day's cache (`utils/binSchedule.ts`, green bins out of season left out). With no address it asks for one and opens Bins. The bridge card has the bridge down its right side, fading into the card behind the words (`assets/images/swing-bridge-card.jpg`, cut from the bridge page's `Manchester_Ship_Canal-HD.jpg`; Matt picked it from three layouts on 30 December 2026, in place of an icon). It shows the last closure ("Last closure today at 8:30am", from `GET /bridge-alerts/latest`), and turns dark green with "Closing now, Knutsford Road first" while a closure this phone was alerted to is under way. While notifications are off, each card has a full-width button that turns them on there and then ("Remind me the night before", "Alert me before they close"); once on, a quiet line takes its place ("Reminder at 6pm on Tuesday", "Alerts are on"). Tapping a card opens the Bins tab or the swing bridge page. The on/off state lives in `hooks/useBinReminders.ts` and `hooks/useBridgeAlerts.ts`, shared with the Bins tab, the bridge page and Settings so a change in one shows in the others straight away
- **Local offers** (`components/HomeOffersCard.tsx`), between the bridge card and the bins card (Matt, 29 December 2026): every Premium listing with an offer, and only those, as photo cards to swipe through. It is the one place on Home a business can be, and only by paying. A card opens the business's page and "See all" opens Shop Local. One offer is a single full-width card; with none, the section isn't there. The order is random each time the app starts, so no business is always first. It asks the backend for nothing itself: it draws the last answer anything in the app fetched (`useLatestBusinesses` in `hooks/useLocalBusinessesLive.ts`), which is refreshed at start-up, each time the app comes back to the front and each time Shop Local opens, and is never saved to the phone
- A **gear** on the photo at the top opens **Settings** (Matt, 28 December 2026)
- **Help**, **About this app** and **Contact us** are the last card on Home (`components/HelpLinks.tsx`), and in Settings as well. They were on Home alone until 28 December 2026, when Settings took their place for a day; Matt wanted them in both (29 December 2026). "Change my name" is only in Settings, as "Your name"

#### Bins Tab

Called Services until 28 December 2026, when Matt renamed it and its local
places (surgeries, dentists, leisure centre, Post Office) moved to the new
Village tab. The route is still `app/(tabs)/services.tsx`, so notification
links and the usage counts carry on under `services`.

- **Bin collection lookup**: with no address saved, the top of the Bins tab is one card (`components/PostcodeSection.tsx`): the four bins, "When are your bins collected?", a postcode box and "Find my address". Every address on the postcode is then listed in full to scroll through and tap once to save, with no drop-down, "Show all" or "Set address" step (Matt, 28 December 2026). The rows leave off the town and postcode that every address on it shares. A postcode with no addresses shows "No Warrington addresses for that postcode"; a 500 from the council shows "The council's address search isn't working at the moment" instead, as on 28 December 2026 when its systems were down and every postcode got one. An answer with no collections in it is never kept as the day's bin days (`hasJobs` in `utils/binSchedule.ts`). The bin tiles show only once an address is saved. The app then fetches the upcoming collections from Warrington Borough Council's public API. Reminders on that tab are a "Want a reminder?" card with the same button as Home while they're off, and a quiet line with a switch once on (`components/BinNotificationSection.tsx`)
- Address and bin data is cached locally so it loads instantly on repeat visits
- Users can **subscribe to bin reminders** - a push notification the evening before their collection
- **Green bins are seasonal** (garden waste, a paid subscription): the council empties them from early March to early December only, but its API keeps listing a green bin job every fortnight through the winter for subscribers, "Not Started" like every real job. So the app and the reminders ignore green bin jobs outside the season, and the green tile shows "Winter break, Back 3 Mar" instead (`utils/greenBinSeason.ts`, mirrored in `backend/src/greenBinSeason.ts`). **Add each year's dates to both** when the council publishes them (it opens the next year's subscriptions in December); a year not listed falls back to 1 March to 10 December. 2026 ran 3 March to 4 December; 2027 is 2 March to 3 December. The council's Christmas and New Year day changes, by contrast, are already in the API's dates for the other bins (checked December 2026)
- Links to the **recycling centres** - Sandy Lane (Stockton Heath), Woolston and Gatewarth, each with a map and Get directions button (`components/MapAndDirections.tsx`; each page's `LOCATION` is the site itself, not its postcode's point), accepted items, permit items (DIY waste), and opening hours. Sandy Lane closes for good on 31 January 2027 (council Cabinet decision, September 2026); from 1 February the app shows it as closed permanently, drops its map and directions, and puts Woolston first, with no release needed (`STOCKTON_HEATH_LAST_DAY` in `hooks/useRecyclingCentreHours.ts`). All three close at 4pm on Christmas Eve and New Year's Eve

#### Village Tab

`app/(tabs)/village.tsx`, added 28 December 2026 in place of the Bridge tab
(Matt: "Village replaces it"). Under the same centred "StocktonHeath" bar as
Bins and Shop Local, with its own name in the page: every tab and page keeps to
that, since a big "Village" in the bar itself was cropped on a phone and matched
nothing else (Matt, 28 December 2026). Three groups of rows
(`components/GroupedList.tsx`), each row opening its own page and carrying one
live line:

- **Getting around** - **Swing bridges** ("Last closure today at 8:30am", or
  "Closing now. About 23 minutes left" in red), opening `app/bridge.tsx`,
  which was the Bridge tab and keeps its path, `/bridge`. Home's bridge card
  and a tapped bridge alert open the same page. **Fuel prices** ("Cheapest
  petrol 129.7p at ASDA", or diesel if that is what the phone last chose),
  opening `/fuel-prices`: the same list as Home's, which stays on Home too.
  The petrol or diesel choice is shared (`hooks/useFuelChoice.ts`), and fresh
  prices reach every screen showing them (`hooks/useFuelPrices.ts`).
- **Health** - a row for each surgery (**Stockton Heath**, **Latchford** and
  **Stretton Medical Centres**: opening hours and links to eConsult,
  appointments, prescriptions and test results) and **NHS dentists**, below.
- **Out and about** - **Broomfields Leisure Centre** (opening hours, gym,
  pool, classes, football pitches, venue hire) and the **Post Office**
  (opening hours, banking, parcels, bills, passport check & send).

**EV charging** is built but **not linked from anywhere yet**. Matt wants to wait
for Be.EV's feed, which has the village's only charger (29 December 2026). To
launch it, revert the commit "Keep EV charging hidden until The Forge is in":
that brings back its row under Fuel prices here, its Help question and its
source on About.

The page (`app/ev-chargers.tsx`, `components/EvChargerCard.tsx`) lists
the public chargers within 3 miles, nearest first: how many of each connector
are available, the price per kWh with VAT, and directions. It has only the
networks whose feed the backend reads (`GET /ev-chargers`), so the note at the
bottom names those and links to Google Maps for the rest. Matt chose the
networks' own free feeds on 28 December 2026 over Zapmap (a contract) and
Google (status but no prices, and it can't be stored). About 30 sites are within
3 miles; the only one in the village is Be.EV's at The Forge car park. In so far:
Tap Electric (four sites) and Evolt (one).

**Opening hours** are in `utils/openingHours.ts`, read by both the place's
page and its Village row ("Open until 6:30pm", "Closed until 8am tomorrow"),
so change them there only. Surgeries count as closed on bank holidays. The
Post Office and Broomfields may open for part of the day, so on a bank
holiday, Christmas Eve or New Year's Eve the row says hours may differ,
unless that date is listed under the place's `special` hours. Broomfields'
Christmas 2026 hours are listed: **replace them each December**. Bank holidays
are built in to the end of 2028 (`utils/bankHolidays.ts`) and topped up from
GOV.UK.

- **NHS Dentists** (`/nhs-dentists`) - every NHS dental practice within 5 miles, nearest first, with whether it is taking on new NHS patients (adults, children, adults entitled to free care), when the practice last confirmed that, and links to call it or open its nhs.uk page. A List / Map toggle switches to a map with a pin per practice, coloured by status; tapping a pin shows the practice with Call and NHS website buttons - see [NHS dentists](#nhs-dentists). Read daily from nhs.uk by the backend

#### Businesses Tab (Local businesses)

The route is still `app/(tabs)/discounts.tsx`, so `stocktonheath://discounts`
keeps working; the tab is titled "Businesses" with a shopping-bag icon. Called
Local discounts until December 2026 - see
[Local businesses](#local-businesses-december-2026) for why it changed.

- **Two tiers, in a fixed order**, read from `GET /local-businesses`: every
  **Premium** listing - those with an offer first, then the rest, each A-Z -
  as a compact card with **Call, Website and
  Directions** buttons under it and its offer, if it has one, as a green pill
  (`components/OfferPill.tsx`) - then every Free listing A-Z,
  as a small card with its name, type of business and phone number
  (`components/FreeListingCard.tsx`), with no page. Both sit in one list with
  the same gap throughout and no heading between them: Matt doesn't want the
  two to feel like different sections (1 January 2027). The phone number is plain
  text (`selectable`, so a long press copies it), not a Call button: being one
  tap away is part of Premium. A business with no number to give can have an
  email address there instead (Matt, 29 December 2026, for James Oswald
  Coaching): it is saved in the listing's `phone`, on Free only, and is
  separate from `contactEmail`, which is never shown. The order is
  the backend's; the app splits the list by `plan` (`splitByTier` in
  `hooks/localBusinesses.ts`).
- Cards are `components/BusinessCard.tsx`: square photo, name, type of
  business, the first line of the description. Drawn to match
  `BusinessPreview` in the portal, which is what a business writes their
  listing against
- **No "Stockton Heath" on listings.** It's the Stockton Heath app, so the
  village's name says nothing: cards show only the type of business, and the
  business page shows the address without it (`streetAddress`). The portal's
  preview card matches.
- **Each paid business has a page** (`app/business/[id].tsx`): its photos as
  a swipeable gallery (`components/PhotoGallery.tsx`: the card's photo, then
  up to five more), the offer in a box, a **booking button** when the
  business gave a booking link (`bookingUrl`, in its own words from
  `bookingLabel`, "Book online" if none - a walk-in barber has no button),
  Call, Website and Directions (Apple Maps on iPhone, Google Maps on
  Android), then the description, which is where opening times go. It
  opens from the copy the list already has (`cachedBusiness` in
  `hooks/localBusinesses.ts`), and fetches the page only when opened from a
  link with nothing cached
- Searchable by business name, offer wording or type of business. A row of
  filters: **Offers** first (every business with an offer, shown only when
  there is one), then the categories the listings actually use. One at a
  time, and tapping the chosen one again shows everything - there is no
  "All". Free listings are searched and filtered by category too
- Pull-to-refresh, and refetches whenever the tab is focused rather than
  caching: a listing leaves the app the moment anything residents see on it
  is edited, so a cached copy would advertise something withdrawn
- An email link at the bottom ("Want your business here?",
  `info@stocktonheathapp.com`) for residents who run a business. Not a link
  to the portal: a link from inside the app to a page selling placement in it
  invites App Review questions
- **Shown only once there is something to show**
  (`hooks/useLocalBusinessesLive.ts`): the tab appears when the backend
  returns any listing, checked at start-up and when
  the app returns to the foreground, and always in development. `href: null`
  keeps the route registered while hidden
- App versions from before December 2026 still read `GET /business-listings`,
  which now returns only Premium listings with an offer, so they show the
  offers and nothing they can't draw

#### What's on Tab (preview, December 2026)

- **Not released.** Between Shop Local and Village, Feather calendar icon, but
  only in development and the TestFlight test copy (see "The test copy"
  below); hidden on the `production` channel. The plan and designs are in
  Claude Docs ("What's on page plan").
- Real local events found on public pages on 19 December 2026, typed into
  `utils/whatsOnEvents.ts` for the preview, each with its source and the date
  it was checked. At launch they move to the backend (added in Admin) so they
  can change without an app update.
- Until 4 January 2027 the tab shows the list as it will look that day, with a
  "Preview" note, so it isn't judged on the week after Christmas.
- One row for every kind of event (`components/EventRow.tsx`); what differs
  shows in its line, price and at most two tags, and which section it's in.
  The rules are in `utils/whatsOn.ts`: the next four weeks day by day, then
  Later by month, then Every week. Weekly events also show under Today and
  Tomorrow; an event on several dates shows on each. An unknown price shows
  nothing. Each event has a page (`app/whats-on/[id].tsx`) with its dates, a
  Book button when there's a link, Directions, Share and where it came from.

#### Swing Bridge Page (`/bridge`, a tab until 28 December 2026)

- Shows the latest **swing bridge closure alert** for the Latchford swing bridge (Warrington)
- Alerts are sourced from the **@trafficwarr** Twitter/X account, which posts automated tweets naming the "Swingbridge" (e.g. "A50 Knutsford Road Swingbridge will close to traffic in about 25 minutes...")
- Users can **subscribe to push notifications** to be alerted whenever a new bridge closure is detected
- **Closure history chart** (`BridgeClosuresChart`) - a hand-rolled SVG chart of recent closure frequency
- The backend checks X every 2 minutes, day and night, and sends Expo push notifications to all subscribed devices when a new alert appears

#### Other Screens

- **Settings** (`/settings`, added 28 December 2026) - your name, your
  address for bins (which opens the Bins tab), a switch each for bin
  reminders and swing bridge alerts, then Help, About and Contact us. The
  switches share their state with Home, the Bins tab and the bridge page.
  When the phone itself refuses notifications the switches show off, say
  so, and open the phone's settings. **The anonymous usage switch is not
  here on purpose**: Matt wanted it less prominent (28 December 2026), so it
  stays at the end of About, where the privacy policy says it is. Don't bury
  it further: counting without asking depends on a "simple and free" way to
  object (see [App usage counts](#app-usage-counts))
- **About** (`/about`) - app version, credits, the disclaimer that this is an
  unofficial app, and every data source with a working link to its publisher
- **Help** (`/help`) - FAQs covering bin lookup, bridge alerts and notifications,
  opening with "Is this an official Warrington Borough Council app?"

### Design

- Colour scheme: dark green (`#1B4332`) as the primary, with warm neutral backgrounds (`#FCF6EF`)
- Fonts: **NotoSerif** for headings, **Plus Jakarta Sans** for body text
- Icons from `@expo/vector-icons` - Feather icon set is preferred
- Consistent design tokens defined in `app/styles/theme.ts`

---

## The Backend

A **Node.js / Express 5** API server written in TypeScript, deployed on a DigitalOcean Droplet.

### What it does

- Serves as a proxy/cache for fuel price data (fetching from the Gov.uk Fuel Finder API every 30 minutes)
- Reads the weather from OpenWeather every 10 minutes and caches it, so every phone shares one reading
- Reads which nearby NHS dentists are taking on new patients from nhs.uk once a day, and caches it
- Polls X's own API for bridge closure posts and stores them in a database
- Stores Expo push notification tokens and fans out push notifications for bridge closures and bin collection reminders
- Exposes a simple REST API consumed by the mobile app

### API Routes

| Route                                | Description                                             |
| ------------------------------------ | ------------------------------------------------------- |
| `GET /`                              | Health check string                                     |
| `GET /health`                        | JSON `{ ok: true }`                                     |
| `GET /test-key` 🔒                   | Reports whether the X API token is configured           |
| `GET /bridge-alerts`                 | All stored bridge alerts, newest first                  |
| `GET /bridge-alerts/latest`          | Most recent bridge alert only                           |
| `GET /bridge-alerts/check` 🔒       | Manually trigger a check for new closure posts          |
| `POST /bridge-alerts/test-notification` 🔒 | Sends a fake bridge alert push to **one** device. Requires `{"token": "ExponentPushToken[...]"}` in the body; 400 without it. It used to fan out to every subscriber, which put a fake closure alert on every user's phone with no undo |
| `POST /notifications/broadcast` 🔒   | An ad hoc push to every subscribed device (bridge, bin or both, each device once), optionally opening a screen when tapped. Never sends on the first call - see [Sending a broadcast](#sending-a-broadcast) |
| `POST /bridge-subscriptions`         | Register an Expo push token for bridge alerts           |
| `DELETE /bridge-subscriptions`       | Unregister a token from bridge alerts                   |
| `POST /bin-subscriptions`            | Register a token + UPRN for bin reminders               |
| `DELETE /bin-subscriptions`          | Unregister a token from bin reminders                   |
| `GET /fuel-prices`                   | `?v=2`: six cheapest within 5 miles, petrol and diesel. Without: the three village stations |
| `GET /app-version`                   | The newest app version in the stores, `{ ios, android }`, for the update prompt. Nulls until the App Store has been read |
| `GET /weather`                       | Cached OpenWeather One Call reading (`current` and `hourly`) with its `fetchedAt`. `503` until the first read after a restart, without `OPENWEATHER_API_KEY`, or once the last good reading is over an hour old |
| `GET /ev-chargers`                   | Public EV chargers within 3 miles, with availability and prices, and when that was checked (`checkedAt`, null if a network isn't answering). `503` until a network's feed has been read, or if none is near |
| `GET /nhs-dentists`                  | Cached NHS dental practices within 5 miles and whether each is taking on new NHS patients. `503` until the first read of nhs.uk after a restart |
| `GET /local-businesses`              | The Shop Local tab: `{ listings }` - every approved listing, Premium with an offer A-Z, other Premium A-Z, then Free A-Z. Premium not paid for is sent as Free, stripped to its name, type and phone. **Empty until launch** |
| `GET /business-listings`             | For app versions before December 2026: approved, paid-for (or complimentary) Premium listings **with an offer** only. **Empty until launch** - see [Launch and the free month](#launch-and-the-free-month) |
| `GET /business-listings/pay/:token`  | The payment link's page: the business's name, its tier, the price and whether it's already paid. Public: the token is the key |
| `POST /business-listings/pay/:token/checkout` | A Checkout URL for that listing's subscription. Public, as above. `409` if it's already paid |
| `GET /business-listings/launch`      | The launch date, the free-month end date, and whether subscribing now starts with the free month. Public; the portal reads it |
| `GET /business-listings/pending` 🔒  | Listings awaiting manual approval                       |
| `GET /business-listings/admin` 🔒    | Every listing, unapproved first, for the approvals and Listings screens. Each carries a `stripeUrl` straight to the subscription (or the customer) in the Stripe dashboard, `hasAccount`, its `payUrl` once made, `seenThisMonth` / `seenLastMonth` (times on someone's screen in the app, UK months), and `usageThisMonth` / `usageLastMonth`: everything its monthly report counts (seen, different people, seen through Offers, page opens, and Call, Website, Directions and Book taps) |
| `POST /admin/listings` 🔒            | The owner adds a listing for a business: name, category and email required, plan defaults to `free`. Saved approved, and nobody is emailed |
| `PATCH /admin/listings/:id` 🔒       | The owner edits any listing, including `plan`, `contactEmail`, `photos`, `bookingUrl`/`bookingLabel` and `complimentary` (ticking it makes the listing Premium; `free` unticks it). Stays approved. Refuses `free` while a subscription is running |
| `POST /admin/listings/:id/image-upload-url` 🔒 | Signed R2 upload URL for a photo on that listing |
| `POST /admin/listings/:id/pay-link` 🔒 | The listing's payment link (`<PORTAL_BASE_URL>/pay/<token>`), made once and the same ever after |
| `POST /mcp`                          | The listings connector for Claude (MCP): look up, preview, add and change listings, and get a payment link. Clerk OAuth access token, and only `OWNER_EMAIL`'s account - see [Listings through Claude](#listings-through-claude) |
| `GET /.well-known/oauth-protected-resource/mcp` | Tells Claude that Clerk does the signing in for `/mcp`. Public, and also served without the `/mcp` on the end |
| `POST /business-listings/:id/approve` 🔒 | Mark a listing as meeting the discount rule         |
| `POST /business-listings/:id/unapprove` 🔒 | Withdraw approval                                 |
| `POST /business-listings/:id/remove` 🔒 | Take a listing out for good: cancels its Stripe subscription immediately, then deletes the row |
| `GET /admin/users` 🔒                | Every Clerk account with its listing, if it has one, for the admin Users page. Each listing carries a `stripeUrl` straight to the subscription (or the customer) in the Stripe dashboard |
| `POST /get-hits`                     | Counts one opening of the website's download link (`/get`), by UK day, `src` tag, kind of phone (`platform`: `ios`, `android`, `other`) and the app it was opened in (`via`: `facebook`, `instagram`, `browser`). Always `204`; anything else in the query is ignored. Totals only, in `AppMeta`; at most 200 new rows a day. Reached through a rewrite on the website, not called by the app |
| `GET /admin/download-link` 🔒        | Those totals for the last `days` days (default 30, today included), newest first, for the portal's Admin > Download link page |
| `POST /app-stats`                    | The app's anonymous usage tallies, `{ visits: [...] }`, sent as it goes to the background - see [App usage counts](#app-usage-counts). `204` once added to the daily totals in `AppMeta`, `400` for a body that isn't a batch (the app drops it), `500` if the write fails (the app keeps it and sends again) |
| `GET /admin/app-usage` 🔒            | Those totals for the last `days` days (default 30, today included), newest first, with the business name of each discount counted, for the portal's Admin > App usage page |
| `GET /admin/app-usage/discounts` 🔒  | How often each discount was on screen, per calendar month since counting began, with business names, for the page's Discounts seen table (all time or one month); and `adverts`, each advert seen and tapped per month (the bin collections sponsor) |
| `GET /admin/app-usage/screens` 🔒    | Views of each screen and the time spent on it, per calendar month since counting began (both phones together), for the page's Screens table (all time or one month) |
| `DELETE /admin/users/:clerkUserId` 🔒 | Erase a person: their Stripe customer, their listing, then their Clerk account. Frees their email for a fresh signup. Refuses while their listing is still paying, and refuses the owner's own account |
| `POST /business-listings/me` 🔑      | A business creates its own listing after signing up     |
| `GET /business-listings/me` 🔑       | The caller's own listing (404 before they create one)   |
| `GET /business-listings/me/is-owner` 🔑 | Whether the caller is the owner, so the portal knows whether to offer the approvals link |
| `PATCH /business-listings/me` 🔑     | Edit listing content                                    |
| `POST /business-listings/me/checkout` 🔑 | Stripe Checkout session URL                         |
| `POST /business-listings/me/portal` 🔑 | Stripe Customer Portal session URL. `{ flow: "payment_method_update" }` sends them straight to the card form and has Stripe redirect them back when done, rather than leaving them on the portal home with only a small "return to" link |
| `POST /business-listings/me/cancel` 🔑 | Cancel at period end                                  |
| `POST /business-listings/me/resume` 🔑 | Undo a pending cancellation                           |
| `POST /business-listings/me/image-upload-url` 🔑 | Signed R2 upload URL for a photo (the portal PATCHes the result back as `imageUrl`, or into `photos`) |
| `POST /stripe/webhook`               | Stripe subscription events (signature-verified)         |

🔑 marks a business portal route, authenticated by a Clerk session token via `requireBusinessAuth`.

🔒 routes accept **either** the `x-admin-token` header or a Clerk session token belonging to
`OWNER_EMAIL`, so approvals work from the portal UI as well as from a script. With no
`OWNER_EMAIL` set only the token works, exactly as before.

🔒 marks an admin-only route. These require an `x-admin-token` header matching the `ADMIN_TOKEN` environment variable, enforced by the `requireAdmin` middleware in `src/index.ts`. The comparison is timing-safe, and the check **fails closed** - if `ADMIN_TOKEN` is unset the routes return `503` rather than falling open. They are gated because they either spend money (a metered X API call) or reach every subscribed device (push).

All other routes are public and unauthenticated, which is intended - they are read-only or accept only an Expo push token. There is no rate limiting, and `cors` is a dependency but is not wired up (it isn't needed while the only client is the native app).

#### Sending a broadcast

`POST /notifications/broadcast` reaches every device subscribed to bridge alerts or bin
reminders. That is as close to "every user" as the backend gets: the app only asks for a push
token when someone turns one of those on, so a user who never did cannot be reached. There is
no undo, so the route works in steps:

```bash
H=(-H "x-admin-token: $ADMIN_TOKEN" -H "Content-Type: application/json")
URL=https://stocktonheath.duckdns.org/notifications/broadcast

# 1. Check it on your own phone. Sends to that one device only.
curl -X POST $URL "${H[@]}" -d '{"title":"Stockton Heath","body":"...","link":"/nhs-dentists","token":"ExponentPushToken[...]"}'

# 2. Dry run: returns the recipient count and sends nothing.
curl -X POST $URL "${H[@]}" -d '{"title":"Stockton Heath","body":"...","link":"/nhs-dentists"}'

# 3. Send, passing back the count from step 2.
curl -X POST $URL "${H[@]}" -d '{"title":"Stockton Heath","body":"...","link":"/nhs-dentists","confirm":123}'
```

To find your own token for step 1, turn bridge alerts off and on in the app - that makes
your phone the newest row - then:

```bash
turso db shell stockton-heath "SELECT token FROM BridgeSubscription ORDER BY id DESC LIMIT 1;"
```

`link` is optional: a screen in the app for the tap to open, such as `/nhs-dentists`. It must
be an app route - letters, digits and hyphens between slashes, no web address or query - or
the call is a `400`, and the app checks the same pattern before following it. Only 1.0.7
and later understand it, plus 1.0.6 once its over-the-air update has been applied; older
ones, and any broadcast without a link, just open the app.

`title` defaults to "Stockton Heath". If the count has changed since the dry run, step 3 is a
`409` that sends nothing and gives the new count. Dead tokens are pruned from both tables, as
for every other send. Repeating step 3 sends the message a second time, because nothing
remembers a broadcast. The payload has no `tweetId`, so tapping the notification never sets
the bridge closure banner.

Broadcasts reach people who signed up for bridge alerts and bin reminders, not for news, and
Apple's guideline 4.5.4 says pushes shouldn't be used for promotion without an explicit
opt-in. Keep them rare and informational - the NHS Dentists launch was a deliberate one-off.

### Database

Uses **Turso** (a hosted libSQL/SQLite service) via **Prisma** ORM. Its tables:

- `BridgeAlert` - each detected bridge closure tweet (tweetId, tweetText, postedAt, detectedAt)
- `BridgeSubscription` - Expo push tokens subscribed to bridge alerts
- `BinSubscription` - Expo push tokens subscribed to bin reminders, each paired with a UPRN
- `AppMeta` - simple key/value store; holds `lastBinNotificationDate` for reminder de-duplication, and `nhsDentists` (the last good NHS dentists list, as JSON) and `nhsDentistsHealth` (`ok`, `stale` or `degraded`) - see [NHS dentists](#nhs-dentists); and one `get-hits|<day>|<src>|<platform>|<via>` row per day and combination, each a running count of openings of the website's download link (see `POST /get-hits`); and one `usage|<day>|<metric>|<platform>|<detail>` row per day and combination for the app's usage counts (see [App usage counts](#app-usage-counts))
- `NhsDentistChange` - one row each time a nearby dental practice's new-patient status changes between two daily reads of nhs.uk. A history only; nothing reads it yet. Created by `20260929000000_add_nhs_dentist_changes`
- `WelcomedUser` - one row per business account already sent a welcome email. Clerk owns sign-up and never tells this backend about it, so the first authenticated request an account makes stands in for the event, and this table is the only thing that can tell that request from every one after it
- `BusinessListing` - a paid Local Offers listing. `approved` (manual editorial review) and `active` (Stripe subscription in good standing) are independent; a listing reaches the app only when both are true. `cancelAtPeriodEnd` and `currentPeriodEnd` mirror Stripe so the portal can show a pending cancellation: `active` stays true through one, because the business has paid to the end of the period, and without these two a cancelled subscription is indistinguishable from a healthy one after a page reload

#### Migrations are applied by hand

**Do not point Prisma's migration commands at the live database.** The files in `backend/prisma/migrations/` are kept as a record of the schema, but the live Turso database has no `_prisma_migrations` table - its tables were created by running the SQL directly. Consequently:

- `prisma migrate dev` would see drift and **reset the database**, destroying every Expo push token. Those exist nowhere else, and losing them silently stops bin and bridge notifications for every subscribed user, with no recovery short of each of them toggling the setting off and on.
- `prisma migrate deploy` would treat the database as empty and fail partway through recreating tables that already exist, leaving migrations in a failed state that blocks future ones.

To add a table **or a column**, write the migration file for the record, then apply its SQL directly:

```bash
turso db shell stockton-heath < backend/prisma/migrations/<name>/migration.sql
```

Applying one twice is a normal accident - there is no ledger to say what has run, so the
only record is memory. Every `CREATE TABLE`, `CREATE INDEX` and data-copy `INSERT` in these
files is therefore written to survive it: `IF NOT EXISTS` and `INSERT OR IGNORE`, so re-running
a whole file is a no-op rather than an error that stops it partway through. That last part is
the point - a bare `CREATE TABLE` that fails aborts the file, so a migration that also seeds
data would create nothing and seed nothing, but *look* like it had only failed the first step.

The exception is `ALTER TABLE ... ADD COLUMN`, in `20260825000000_add_subscription_period_fields`
and `20260826000000_add_listing_removed_at`. SQLite has no `IF NOT EXISTS` for it, so re-running
those two fails with `duplicate column name`. That error is harmless and means the column is
already there.

Nothing applies migrations automatically - the Dockerfile only runs `prisma generate && tsc`. (`backend/dbsetup.js` does call `prisma migrate deploy`, but it is a leftover from an abandoned Fly.io setup, is never copied into the image, and is never executed. It is misleading and worth deleting.)

Two historical notes: the original `PushToken` table was replaced by the two subscription tables in `20260601000000_replace_push_token_with_subscriptions`; and `AppMeta` was absent from the live database until August 2026, which meant bin reminders fell back to an in-memory guard and could double-send if the container restarted between 18:00 and 19:00 UK.

### Background Jobs

All scheduled with `setInterval` in `backend/src/index.ts` - there is no cron or job runner.

- **Bridge polling** (every 2 minutes, day and night; every 10, and 6am-10pm only, until 23 December 2026, and Matt chose the same sound overnight as in the day): reads new posts on `@trafficwarr`'s timeline from X's own API (`src/bridgePosts.ts`) and keeps the ones containing "Swingbridge" (excluding test posts). If a new one is found, it saves it to the database and, if it was posted in the last 30 minutes, pushes to all bridge subscribers via the Expo Push Notification service. X charges $0.005 per post returned from prepaid credit, so an empty check should cost nothing. After fifteen failed checks in a row (half an hour) the owner is emailed, and again when it recovers. That is there because twitterapi.io, which these came through before, closed for good on 19 December 2026 and only the log said so: residents missed the 22 December closure. `postedAt` is stored in X's old date format ("Tue Dec 22 14:12:09 +0000 2026") because that is all the app can read, copies already installed included.
- **Fuel price polling** (every 30 minutes, `src/fuel.ts`): reads the Gov.uk Fuel Finder API using OAuth client credentials. Once a day it reads every forecourt's position (`/api/v1/pfs`) to find those within 5 miles of Stockton Heath; every 30 minutes it reads prices (`/api/v1/pfs/fuel-prices`) for just those. Prices over a month old or outside 100-250p are left out, then the six cheapest for E10 and for B7 are cached in memory, each with its position, address, facilities and distance for the station screen. Facility codes are shown in sentence case (`car_wash` → "Car wash"), with a few words fixed in `AMENITY_WORDS`; the daily log line lists every code seen, so a label that reads badly can be added there. `/fuel-prices?v=2`, which the app asks for from November 2026, sends the petrol six as `data` and the diesel six as `diesel`. Without `v=2` it sends what it always has: the three village stations (ASDA Causeway, ESSO Latchford, Morrisons), with no age or range check. That kept residents' app unchanged until the new one reached them, and has to stay while versions that never had that over-the-air update are in use. The village stations are read whatever happens to the 5-mile list, so a failed `/api/v1/pfs` read only affects `v=2`, which answers 503 until a list has been read. Fuel Finder answers 404 past the last batch rather than an empty list, so that is read as the end of the data. A failed read keeps the last good list.
- **App version polling** (hourly, `src/appVersion.ts`): reads the live App Store version from Apple's public iTunes lookup (`itunes.apple.com/lookup?bundleId=...&country=gb`) for `/app-version`. Apple only reports a version once it is live, so nobody is asked to update to something they can't get. Google Play has no public equivalent, so Android is given the same version: releases ship both stores together and Google usually approves first. If Google is still reviewing when Apple goes live, set `LATEST_ANDROID_VERSION` in `backend/.env` to the version Play has (e.g. `1.0.10`) and redeploy, and remove it once Play has the new one. A failed read keeps the last version.
- **Weather polling** (every 10 minutes, `src/weather.ts`): reads OpenWeather's One Call API 3.0 for Stockton Heath and caches it in memory - 144 calls a day, well inside the 1,000 a day One Call 3.0 gives free, however many people open the app. A failed read keeps the last good one, but `/weather` stops serving it once it is an hour old, so the greeting never shows stale weather as current.
- **EV charger feeds** (checked hourly, each read once a day, `src/evFeeds.ts` and `src/evChargers.ts`): the charging networks have to publish locations, live status and prices free of charge (Public Charge Point Regulations 2023, regulation 10). There is no single list, so each network, or company that runs several networks' feeds, is an entry in `FEEDS`. The daily read keeps what is within 3 miles. Live status is not polled: it is read when someone opens the page, at most once a minute, and a charger shows "No live status" once its feed hasn't answered for 10 minutes. A price of 0 is treated as no price, since feeds send it where none is set
  - **Tap Electric** - its own open API, no key. Its list includes chargers at people's homes, one of them within 3 miles, so the sites are listed by hand in `TAP_SITES`, never by distance. Its prices leave out VAT and the 10% it adds for paying as you go, so both are added
  - **Evolt** - OCPI, open, no key, everything in one reply and no list of just the statuses, so a status read is the whole feed
  - **Eco-Movement** (IONITY, bp pulse, Pod Point and evyve) - OCPI, off until `ECO_MOVEMENT_API_KEY` is set
  - **When adding a feed**, compare a charger near us with Zapmap or the network's own app before the app shows it: whether the price is what someone would pay (VAT, fees), whether anyone can use it, and whether the name says where it is
- **NHS dentists** (checked hourly, runs once the saved list is a day old): reads the nhs.uk find-a-dentist results page, then each practice's appointments page five seconds apart - about four minutes in all. Saved to `AppMeta`, so a restart serves the saved list without reading nhs.uk again. A failed read is retried the next hour. See [NHS dentists](#nhs-dentists).
- **Bin reminders** (checked every minute, fires at 18:00 UK time): groups bin subscriptions by UPRN, queries the council API for each, and pushes "Put out your \<bins\> tonight" to anyone with a collection tomorrow, leaving out green bin jobs outside the garden waste season (see the Bins tab above). De-duplicated per day via `AppMeta` so a redeploy can't double-send.

Invalid Expo push tokens returned by the push service are pruned from the relevant subscription table automatically.

### NHS dentists

`backend/src/nhsDentists.ts` reads nhs.uk rather than the NHS Service Search API because
a production API key is not self-serve - it is requested from the national service desk
and reviewed by hand, and developers have reported waiting months for one. The website
also carries something the API does not: the date each practice last confirmed its
status. It is a plain `fetch` and `cheerio`, not a headless browser; the pages are
rendered on the server, and Chromium would not fit on the droplet.

Two kinds of page are read, once a day:

1. **The results page** for Stockton Heath (the lat/lon the weather uses). It lists the
   nearest 50 practices, which currently reach about 8 miles - comfortably past the 5-mile
   cut-off (`MAX_MILES`) - and gives the list, the
   phone numbers, the distances and a first guess at each status. Every field is read
   from an element id nhs.uk puts on each result (`item_id_N`, `orgname_N`,
   `not_accepting_patients_N`...) - the full list is at the top of the module.
2. **Each practice's appointments page**, five seconds apart as nhs.uk's `robots.txt`
   asks. This is the final word on status, because the results page shows the same
   block for "does not accept new NHS patients" and "has not confirmed whether it does".
   It also has the "Last confirmed" date. Specialist-only practices are skipped - their
   appointments page is a 404.

The new list is published in one go when the practice pages are done, so the app never
sees half of one sync and half of the next. It is also saved to `AppMeta` and loaded at
boot, so a deploy serves the saved list straight away and does not read nhs.uk again until
it is a day old. Only with no saved list at all - the very first boot - is the results page
alone served for those first few minutes.

**Comparing with yesterday.** Each sync is compared with the saved list. A practice that
starts taking a group it wasn't taking gets `opened: { at, groups }`, which the app shows as
"Newly taking adults 18 or over - spotted 26 Sep" for 14 days. Every change of status or
groups is also logged to `NhsDentistChange`, a history for later use (alerts, say). The
first sync has nothing to compare with, so records nothing.

**When nhs.uk changes its markup.** A results page with any practice the parser can't
fully read fails the whole sync, and the last good list is kept with its original
`fetchedAt` - which the app shows - rather than a guess. A practice page it can't read
falls back to the results page's status for that practice, or to yesterday's reading when
the results page shows the same groups as yesterday, so one failed request doesn't lose a
practice's "not confirmed" status or its date.

**You are emailed** (at `OWNER_EMAIL`, through the same Resend setup as Local Offers) when the list's
health changes, never once per failed attempt:

| Email | When |
|---|---|
| `nhsDentistsStale` | No successful read of the results page for 48 hours - two days of hourly retries |
| `nhsDentistsDegraded` | A read finished, but a practice page loaded and wasn't recognised, or more than a fifth of them failed to load. Lists each one |
| `nhsDentistsRecovered` | Back to normal after either of the above |

The state is saved in `AppMeta`, so a restart doesn't send the same email twice. The app
adds its own warning above the list once it is more than 3 days old.

Run this first:

```bash
cd backend
npx tsx scripts/check-nhs-dentists.ts           # what the parser makes of the live results page
npx tsx scripts/check-nhs-dentists.ts --pages   # and of every practice page (about 4 minutes)
```

The log also warns if the 50-result page stops reaching 5 miles, which would mean
practices at the edge are silently missing.

**Licence.** nhs.uk content is reusable, commercially too, under the Open Government
Licence v3.0, on three conditions the screen meets: it is credited as information from
the NHS website with the licence named, it is refreshed daily (at least every 7 days is
required, or an "as at" date shown - the screen shows when it was last checked), and no
NHS logo or branding is used. Keep all three if the screen is redesigned.

**The map.** nhs.uk gives no coordinates, so the backend places each practice by its
postcode, looked up on [postcodes.io](https://postcodes.io) - free, no key, one request
for the whole list, and positions are carried over between syncs so only a new practice
is ever looked up. A list saved before positions existed gets them at boot. A failed
lookup leaves a practice off the map but in the list, and the map says how many are
missing. postcodes.io serves the ONS Postcode Directory under the OGL, which asks for
the ONS, OS and Royal Mail credits in its About entry; the map screen names the source
and says pins are approximate.

The map is **MapLibre** (`@maplibre/maplibre-react-native`, `components/DentistMap.tsx`),
open source and the same on iOS and Android, drawing **OpenStreetMap** data served by
**OpenFreeMap** (`tiles.openfreemap.org/styles/liberty`): free, no API key, no account, no
billing. The pins are one circle layer coloured by status, not a view per pin. MapLibre
shows the "© OpenStreetMap" credit from the style itself - keep `attribution` on - and
OpenStreetMap is listed on About.

- **OpenFreeMap has no uptime promise** - it runs on donations. If it is down the map is
  blank and the list still works. Moving to another provider (MapTiler, Stadia, or tiles
  hosted on R2) is a change to `MAP_STYLE` alone.
- **It is native code**, so it only reaches phones through a store build, never
  `npm run ui-update`. That is why this change took the app to **1.0.6**: updates only
  reach builds with the same version, so 1.0.5 builds without the map library can't be
  sent JavaScript that needs it. The library's Expo plugin is in `app.json`.
- **The app does not use location, and says so.** MapLibre ships an optional "show my
  location" feature, and that code alone is enough for Apple's upload scan to demand a
  location purpose string - build 36 drew ITMS-90683 without one, and App Review can
  reject for it. So `app.json` carries `NSLocationWhenInUseUsageDescription`, saying the
  app doesn't use location. iOS only shows that text in the permission pop-up, which the
  app never triggers, so nobody sees it. MapLibre's Android manifest also adds
  `ACCESS_COARSE_LOCATION` and `ACCESS_FINE_LOCATION`; `android.blockedPermissions`
  strips them, so Play doesn't see an app asking for location it never uses. If "show my
  location" is ever wanted: rewrite the string to describe the real use, remove the two
  blocked permissions, and update Play's Data safety form.
- `DentistMap.web.tsx` is a stand-in so `expo start --web` still runs; the app is not
  published on the web.

---

## Infrastructure & Deployment

### Backend

- Hosted on a **DigitalOcean Droplet** (Ubuntu) - 1 vCPU, 1GB RAM, 25GB disk
- Domain: `https://stocktonheath.duckdns.org` (DuckDNS for dynamic DNS)
- Runs as a plain **Docker container** (`docker run`) on port 3001
- Deployed with `npm run deploy:backend`, which SSHes into the droplet, pulls, prunes dangling images, rebuilds and restarts the container
- No CI/CD pipeline - all deployments are manual

The deploy command is one `&&` chain, which gives it two behaviours worth knowing:

- **A build failure is safe.** The chain stops before `docker stop`, so the running container is never touched.
- **A boot failure is not.** Once `docker stop && docker rm` have run the old container is gone, so a container that crashes on startup leaves the backend down - no weather, fuel, bridge alerts or bin reminders. This is why nothing in `index.ts` throws at boot over missing configuration; missing config disables its own feature and nothing else.

Two constraints have blocked deploys before:

- **Disk.** Every deploy left the previous image untagged and nothing removed them, reaching 99.8% of a 10GB disk. `deploy:backend` now runs `docker image prune -f` before building.
- **Memory.** `tsc` needs a little over 256MB and Node caps its own heap from available RAM, so builds died with "JavaScript heap out of memory". The Dockerfile sets `NODE_OPTIONS=--max-old-space-size=512` for the build.

`backend/Dockerfile` installs, builds and prunes in a **single** `RUN`. A later layer cannot reclaim space from an earlier one, so splitting them shipped the entire dev dependency tree inside the image no matter what the prune removed. `backend/package.json` also once listed `expo`, `react` and `react-native`, which dragged the whole React Native and iOS toolchain into the server image - 978 packages for a server that needs 287.

### Frontend (iOS)

- Built and submitted using **EAS (Expo Application Services)**
- Bundle ID: `com.mattbrierley1.stocktonheath`
- Released on the **iOS App Store**; TestFlight is used for pre-release builds
- Running `npm run testflight` from the repo root builds and submits in one step:
  ```bash
  npx eas-cli build --platform ios --profile production && npx eas-cli submit --platform ios --latest
  ```
- `npm run ui-update` ships an over-the-air JS-only update to the production channel via `npx eas-cli update` (no global install needed). It passes `--environment production`, so the `EXPO_PUBLIC_*` values come from the production EAS environment variables, as in the workflow below. Without that, `eas update` would use whatever local `.env` there is, and an update built without `EXPO_PUBLIC_BACKEND_URL` breaks weather, fuel and discounts on every phone that takes it. `eas update` exports a web bundle too, rendering every screen in Node (`web.output: "static"`), so anything native-only imported when the app loads needs a `.web` stand-in, or the whole update fails - `utils/metaSdk.web.ts` is one, after Meta's SDK stopped every update from 1.0.9 until November 2026
- `.eas/workflows/ota-production.yml` does the same on Expo's servers (run it from expo.dev → Workflows). It reads the `EXPO_PUBLIC_*` values from the **production** EAS environment variables, since `eas update` does not read the build-profile env in `eas.json`. **Prefer `npm run ui-update` from a local checkout of `main`:** it publishes in about a minute, whereas we're on Expo's free plan and workflow jobs wait in the shared queue (~1 hour seen in September 2026)
- Push notifications are delivered via the **Expo Push Notification service**, which wraps APNs on iOS. EAS manages the APNs key, so iOS push needs nothing in the repo - unlike Android, see below

#### The test copy (TestFlight, `preview` channel) - since December 2026

For trying out a feature on the owner's iPhone before residents get it. What's on is the first: its tab shows only in development and in the test copy (`utils/previewFeatures.ts`), never on the `production` channel every store copy is on, so its code can go out in a normal `ui-update` with the tab still hidden.

- `npm run test-copy` builds the iOS app **on the Mac** (`eas build --local`, so no wait in Expo's queue) with the `testflight-preview` profile, then uploads it to App Store Connect for TestFlight. Needs `fastlane` and `cocoapods` (`brew install fastlane cocoapods`) and **Xcode 26** selected (`xcodebuild -version`): Expo SDK 54 doesn't use the UIScene life cycle, and an app built with Xcode 27 without it crashes on launch. If the Mac only has Xcode 27, install 26.x from developer.apple.com/download/all alongside it and `sudo xcode-select -s` it for the build. `npx eas-cli build --platform ios --profile testflight-preview --auto-submit` does the same on Expo's servers.
- The profile sets `APP_VARIANT=preview`, which `app.config.ts` reads to make the test copy's version the next one up (1.0.12 while 1.0.11 is live): App Store Connect won't take another build of a live version. Nothing else changes, and without `APP_VARIANT` every build and update is as before.
- `npm run test-copy:update` sends the checked-out JavaScript to the test copy only (branch `preview`). `npm run ui-update` doesn't reach it: the test copy gets new JavaScript only from `test-copy:update` or a new build.
- It has the store app's bundle ID, so installing it from TestFlight replaces the store app on that phone, data and all. To go back, install the app from the App Store again.

### App usage counts

Added December 2026: anonymous counts of how the app is used, for the owner's
**Admin > App usage** page in the portal. Built in-house rather than with an
analytics service, so nothing leaves our own systems and there is no new
processor to name.

- **The app** (`utils/usageStats.ts`, started from `app/_layout.tsx`) keeps a
  tally of each visit and posts it to `POST /app-stats` when it goes to the
  background. A visit is the app in front for at least two seconds, App Store
  Connect's rule for a session. Each visit carries its length, the screens seen
  (by the first part of the route, so every fuel station is `fuel-station`) and
  the time on each, whether a notification tap started it, the app version, and
  which discount cards were at least half on screen (`app/(tabs)/discounts.tsx`,
  worked out from layout). Since 29 December 2026 an offer at least half on
  screen on Home counts as its business seen too (`components/HomeOffersCard.tsx`),
  still once a visit however many places it was seen in, so figures for
  businesses with an offer step up from then.
- **Business counts** (added 21 December 2026, for a monthly report to each
  business): for each listing, once a visit, whether it was seen while Offers
  was on, whether its own page was opened, and whether its Call, Website,
  Directions or booking button was tapped, on its card or its page
  (`noteListingAction`); and different phones that saw it, the same way as the
  app's people - the phone keeps the ids of listings it has seen this month
  (`usageStats.listingsSeen`, never sent) and each visit names the ones it is
  the first sighting of. The bin collections advert is counted seen (half on
  the Bins screen) and tapped under its name, `BIN_ADVERT` in
  `components/BinSponsorAdvert.tsx`; a new sponsor needs a new name. Stored as
  `listing-people`, `listing-offers`, `listing-page`, `listing-call`,
  `listing-website`, `listing-directions`, `listing-book`, `advert-shown` and
  `advert-tap`, with the platform `all`. Admin > Listings > View shows a
  listing's this month and last; Admin > App usage shows the advert. Nothing
  is sent to businesses yet.
- **People without an id:** the phone stores only the UK date of its last visit
  and says whether each visit is its first of the day, the ISO week (Monday to
  Sunday) or the month, or its first ever. The backend sums those per day; a
  week's or month's people are the sum over its days. Nothing that could tell
  one phone from another is sent or kept, and the backend reads no IP address.
- **Unsent visits** are queued in AsyncStorage (at most 50) and sent with the
  next one. A visit in progress is saved as it goes, so one ended by the phone
  closing the app is counted on the next launch up to when it was last seen.
- **The backend** (`src/appUsage.ts`) adds each batch to daily totals in
  `AppMeta` with one upsert, so there was no migration. Anyone can call the
  route, so it drops visits older than eight days or from the future, caps a
  visit at three hours, and has two ceilings: 1,500 new rows a day and 10,000
  visits a day (in memory), which also bounds the writes against Turso.
- **The off switch** is "Anonymous usage stats" on the About screen, on by
  default. UK law since 5 February 2026 (the statistics exception added to PECR
  by the Data (Use and Access) Act 2025) lets an app store and read something
  on a phone to count how it is used without asking first, provided it says so
  clearly and gives a simple, free way to object. Turning the switch off stops
  counting at once and deletes the stored date and anything unsent. Keep the
  switch, this note and the privacy policy's paragraph in step.
- **Store labels:** App Store "Product Interaction" and Play "App interactions"
  were already declared for Analytics because of Meta's SDK (below); the
  counts are not linked to identity and not used for tracking.
- JavaScript only, so it ships with `npm run ui-update`. Deploy the backend
  first; a `404` from an older backend just leaves visits queued on the phone.

### Meta SDK (app install ads)

Added October 2026 so the app can be advertised with Meta's **App Promotion**
objective, one campaign per platform, instead of a traffic ad pointing at the
website's `/get` page. Meta app "Stockton Heath", App ID `1710831803797789`, in the
Zap Digital business portfolio, with the iOS and Google Play platforms added.

- **Set up by** the `react-native-fbsdk-next` plugin entry in `app.json`, plus
  `utils/metaSdk.ts`, which `app/_layout.tsx` calls once the first screen is up.
- **What it sends:** installs and app opens only, logged automatically
  (`autoLogAppEventsEnabled`). No custom events, no Facebook Login, nothing about
  what someone does in the app.
- **iPhone: Apple's "Allow tracking?" prompt, asked once.** Added before 1.0.9 because
  Apple's own App Privacy guidance counts an ad SDK that measures installs as
  tracking, and apps carrying Meta's SDK without the prompt have been rejected. The
  wording is the `expo-tracking-transparency` plugin entry in `app.json`, and
  deliberately doesn't mention Facebook or Instagram adverts. If someone
  allows it, `utils/metaSdk.ts` turns on advertiser ID collection so the IDFA goes to
  Meta; otherwise none is sent and Meta counts the install only through SKAdNetwork
  and its aggregated measurement (the plugin adds Meta's two SKAdNetwork IDs). This is
  re-checked every launch, so turning tracking off in iOS Settings takes effect on the
  next one. iOS starts the SDK at launch regardless, so on a first launch the install
  can reach Meta before the answer does.
- **Android: no advertising ID, no prompt.** `advertiserIDCollectionEnabled` is `false`
  and `com.google.android.gms.permission.AD_ID` is in `blockedPermissions` (both
  `react-native-fbsdk-next` and `expo-tracking-transparency` would otherwise add it), so
  the Play Console's Advertising ID declaration stays "No". Android installs are
  matched through the Play install referrer.
- The App ID and Client Token in the plugin entry come from developers.facebook.com
  (App settings → Basic, and → Advanced → Security). Neither is secret: both are
  compiled into the app.
- It is native code, so it ships in a store release, never with `npm run ui-update`.
- Declared, as of 28 October 2026:
  - **App Store App Privacy:** Coarse Location, Device ID and Product Interaction, each
    for Developer's Advertising or Marketing and Analytics, not linked to identity,
    used for tracking.
  - **Play Data safety:** Approximate location, App interactions and Device or other
    IDs, each collected and shared, required, for Analytics and Advertising or
    marketing; encrypted in transit; no accounts.
  - **The website's privacy policy** describes the same.
  Change what the SDK sends and all three need updating.

### Releasing a new store version

In Claude Code, `/release` (or asking Claude to release) runs this whole process from
`.claude/skills/release/SKILL.md`:
- it checks what has changed since the last store build
- it agrees the version number and the App Store "What's New" text with you
- it opens the version PR
- it starts the workflow once you've merged it and said "go"
- it follows the run and hands you the App Store steps

The steps below are what it follows.

`.eas/workflows/release.yml` builds both apps from one commit and sends each to its store.
Run it on `main` from expo.dev → Workflows, or with `npx eas-cli workflow:run release.yml`.

1. **Bump `version` in `app.json`** (1.0.7 → 1.0.8) and merge. Neither store takes a second
   release of a version that is already live. Build numbers look after themselves
   (`autoIncrement`, `appVersionSource: remote`).
2. **Run the workflow.** On the free plan the builds wait in Expo's queue, so allow an hour
   or two.
3. **Android needs nothing more.** The `production` submit profile in `eas.json` publishes to
   the production track with `releaseStatus: completed`, so it goes out to everyone once
   Google's review passes. EAS signs in to Play with the **Play Store submissions** Google
   service account key in EAS credentials (Android → Service Credentials) - a different
   slot from the FCM key described under Android below.
4. **iOS stops at App Store Connect.** Apple doesn't let EAS submit for review. Once the
   build has processed (15-30 minutes), add a new iOS version with the same number, paste
   the What's New text, pick the build and press Submit for Review. `ascAppId` in `eas.json`
   is the app's Apple ID, which lets EAS upload without asking questions.

Ship new features this way rather than with `ui-update`. A store update runs the new code
the first time the app opens, while an over-the-air update is only downloaded when the app
starts from closed. From November 2026 (1.0.10 once it has that update, and 1.0.11 on) the
app restarts into an update straight away if the download finishes while the 3-second splash
is still up (`app/_layout.tsx`). Otherwise it applies the next time the app starts, which can
take weeks for people who never close it, and for versions before that it is always the
start after.

**Update prompt.** `hooks/useUpdatePrompt.ts` asks anyone on an older version to update from
the store: an alert, "Update available", with Not now and Update (which opens the App Store
or Google Play page). It checks `/app-version` each time the app opens or comes back to the
screen, after the splash and the first-launch name prompt. Either answer holds it back for
three days (`updatePromptSnoozedUntil` in AsyncStorage), so someone who doesn't update is
asked again, but not every time. The comparison is in `utils/appVersion.ts`. It needs no
native code, so it also went to 1.0.10 over the air. Anyone on an older version than that
only sees it once they have updated by themselves.

`runtimeVersion` uses the `appVersion` policy, so `npm run ui-update` only reaches phones on
the `version` currently in `app.json`. Once a bump is merged, over-the-air fixes stop reaching
the previous version - publish any it needs first.

### Android

`app.json` carries Android configuration (package name, adaptive icon, edge-to-edge).
Android builds and store releases go through `release.yml` with iOS - see
[Releasing a new store version](#releasing-a-new-store-version). The app is now live on
Play after the first submission was rejected.

`eas.json` sets `appVersionSource: "remote"` with `autoIncrement` on the production
profile, so EAS raises the Android `versionCode` itself. A resubmission needs a
production build, not a hand-edited `version` in `app.json`.

#### Push notifications on Android need FCM - two separate pieces

iOS push works with nothing in the repo because EAS handles the APNs key for you.
**Android does not.** Expo's push service talks to Firebase Cloud Messaging, and FCM
needs configuring on both sides:

1. **`google-services.json` at the repo root**, pointed at by
   `expo.android.googleServicesFile` in `app.json`. This is what lets the *app* register
   with FCM and obtain a push token. Download it from the Firebase console
   (Project settings → Your apps → Android app, package `com.mattbrierley1.stocktonheath`).
   It holds only public identifiers, so commit it - do not gitignore it.
2. **An FCM V1 service account key uploaded to EAS.** This is what lets the *backend's*
   pushes to `exp.host` reach the device. Firebase console → Project settings →
   Service accounts → Generate new private key, then `eas credentials` →
   `Android` → `production` → `Google Service Account`. This key is a secret and must
   never be committed.

Piece 1 was missing until September 2026 and Android push was dead in every build up
to and including 1.0.4 (versionCode 10). With no Firebase config the app has no
`google_app_id` resource, `FirebaseApp` never initialises, and
`Notifications.getExpoPushTokenAsync()` throws. `registerForPushNotifications` catches
it and returns a null token, so both the bridge alerts and bin reminders failed at the
"Enable notifications" button with a dialog and never reached the backend - no token was
stored, so nothing was sent to that device when a bridge alert fired. The one Android
user hit exactly this.

**This cannot be fixed by `npm run ui-update`.** `googleServicesFile` is consumed at
prebuild and compiled into the native app, so an over-the-air JS update will not carry
it. It takes a new production build and a Play submission.

`app.json` now names `./google-services.json`, so an Android build **will fail at
prebuild** until that file is present. That is deliberate - a loud failure beats
shipping a third build whose notification button cannot work.

#### Rejected by Google Play, September 2026 - Misleading Claims

Google rejected the first Android submission under the **Misleading Claims** policy:
*"Broken or Inaccessible Source Link"*. An app that shows government information has
to name its sources and link to them, and a reviewer clicks those links.

Two separate things were wrong.

**The store listing carried two dead URLs.** `https://www.warrington.gov.uklaunch` -
the word "launch" glued onto the host, most likely copied off a council page along
with the label of its link - and `fuel-finder.service.gov.uk`, which is missing its
`www` and does not resolve. Neither URL is in this repo. The listing text lives in
Play Console and is the owner's to fix.

**The app named its sources but linked none of them.** About listed "Gov.uk Fuel
Finder" and "Warrington Borough Council" as plain text, and the only statement that
the app is unofficial was in the store description, nowhere in the app. Google
flagged the in-app experience as a second area.

The app half is fixed:

- `utils/dataSources.ts` holds every source and its URL. About, Help, the bin days
  screen and the fuel prices screen all read from it, so a single screen cannot drift
  onto a dead link on its own.
- About opens with a disclaimer card - not affiliated, only reads what those bodies
  already publish, not a way to contact them - above the source list.
- Bin days, fuel prices and the bridge card each repeat the attribution where the
  data is actually shown, so it does not depend on anyone opening About.

**Before changing anything that touches a source link:**

- Check the URL returns 200 first. Every URL in `utils/dataSources.ts` was checked.
- Link a page someone can read, never an API endpoint. The Fuel Finder API host
  (`www.fuel-finder.service.gov.uk`) answers a browser with **403**, which reads as
  broken all over again - link the Fuel Finder collection page,
  `https://www.gov.uk/government/collections/fuel-finder`, instead. Not the old
  guidance page `/guidance/access-fuel-price-data`: GOV.UK withdrew it on 1 May 2026
  and it now renders a "withdrawn" banner, which a reviewer treats as a dead source.
  The council's bin page is `https://www.warrington.gov.uk/bins`.
- Credit the source the data actually comes from. Bridge alerts are read from the
  Traffic Warrington account on X (`https://x.com/trafficwarr`), a third-party feed,
  and About, Help and the bridge page all say so. Never attribute them to a council
  page they do not come from - a wrong attribution is the same policy breach.
- Nothing in the app may imply it is official, endorsed, or able to act on the
  council's behalf.

The resubmission is version **1.0.3**: build 8 and the rejected build 5 both read
1.0.2, which was ambiguous in correspondence with review. Still to do, not blocking:
an in-app privacy policy link. Play's App content declarations are complete, but the
app sends push tokens and a UPRN to the backend, and Play's User Data policy expects a
link inside the app as well as on the listing.

#### Rejected again, October 2026 - Missing Source Link for Government Information

1.0.7 (versionCode 13) was rejected under the same policy, this time as *"Missing
Source Link for Government Information"*. The cause was NHS Dentists, which shows NHS
information. Google named two places, and both lacked an NHS link:

- **The store listing.** Its "OFFICIAL SOURCES" list had no NHS entry, and the
  description didn't mention the dentists feature. The owner added both in Play
  Console.
- **The app.** The screen's only NHS link was at the foot of the list, under every
  practice. A "Source: nhs.uk" line now sits under the subtitle, visible without
  scrolling, in both the list and map views.

Every new data source therefore needs three things: an entry in
`utils/dataSources.ts`, a link on the screen's first view, and a line in the
listing's "OFFICIAL SOURCES". The `/release` skill checks for all three.

### Environment Variables

**Frontend**

The backend URL is committed into `eas.json` per build profile, so EAS builds pick it up without a local `.env`. A local `.env` with the same key is needed for `expo start`:

- `EXPO_PUBLIC_BACKEND_URL` - Backend base URL (`https://stocktonheath.duckdns.org`)

Note that `EXPO_PUBLIC_*` variables are inlined into the client bundle at build time and are therefore readable by anyone with the app - they are not secrets. That is why the OpenWeather key moved to the backend in October 2026: as `EXPO_PUBLIC_OPENWEATHER_API_KEY` anyone could read it out of the app and spend it. Copies of the app from before then still call OpenWeather directly with that key, so the backend has a key of its own and the old one can be deleted in OpenWeather once those copies have updated - they then show "Weather is unavailable" until they do.

**Backend (`backend/.env`)**

- `DATABASE_URL` - Turso libSQL URL
- `TURSO_AUTH_TOKEN` - Turso authentication token
- `X_BEARER_TOKEN` - Bearer token of the app at console.x.com, used to read the bridge posts. Without it (or without credit on that account) there are no bridge alerts, and the owner is emailed; nothing else is affected
- `ADMIN_TOKEN` - shared secret for the admin-only routes above. Generate with `openssl rand -hex 32`. Without it those routes return `503`.
- `FUEL_FINDER_CLIENT_ID` / `FUEL_FINDER_CLIENT_SECRET` - Gov.uk Fuel Finder OAuth credentials
- `LATEST_ANDROID_VERSION` - optional. Holds the Android update prompt at this version while Google Play is still reviewing a release Apple has already put live. Unset otherwise
- `OPENWEATHER_API_KEY` - OpenWeather key with the One Call API 3.0 subscription. Without it `/weather` returns `503`, which is logged once; nothing else is affected
- `ECO_MOVEMENT_API_KEY` - key for Eco-Movement, which runs the open data feeds of IONITY, bp pulse, Pod Point and evyve. Asked for on 28 December 2026. Without it those four networks are left out; nothing else is affected

Local Offers (all optional - each route returns `503` until the variables it needs are set). As of 16 October 2026 everything, R2 included, is configured on the droplet, with Stripe in live mode and Clerk on its production instance:

- `CLERK_SECRET_KEY` - Clerk backend API key; verifies portal session tokens and reads the signed-in business's email address
- `STRIPE_SECRET_KEY` - Stripe secret key
- `STRIPE_WEBHOOK_SECRET` - signing secret for `POST /stripe/webhook`
- `STRIPE_PRICE_ID` - the original £10/month price, which is a listing **with an offer**. Since December 2026 nobody new is put on it; the businesses already on it keep it (the "founding price"). Leave it set, and leave the price unarchived, while any subscription is on it
- `STRIPE_PRICE_MONTHLY` - £15/month, tax exclusive: every new Premium subscription, from the portal or a payment link. Without it Checkout returns `503`; nothing else is affected
- `PORTAL_BASE_URL` - also builds the payment links (`<PORTAL_BASE_URL>/pay/<token>`)
- `LOCAL_OFFERS_LAUNCH_AT` - **optional.** An ISO date-time that moves the launch, e.g.
  `2026-11-06T00:00:00Z` to put it back a week. Unset means 30 October 2026, written in
  `src/launch.ts`. An unreadable value is logged and ignored, never thrown
- `STRIPE_TAX_RATE_ID` - **optional.** A Stripe Tax Rate id (`txr_...`) for UK VAT at 20%,
  created once in Dashboard → Tax rates. Set it and VAT is added on top of the £10 at
  checkout and on every renewal, the portal advertises the price as excluding VAT, and each
  payment emails a link to the VAT invoice. Leave it unset and the £10 is the whole of what
  is charged, with no VAT mentioned anywhere - which is the correct state until the business
  is VAT registered, because an invoice cannot show a VAT number that does not exist yet.
  Set the portal's `VITE_PRICE_EXCLUDES_VAT` at the same time; one says what is charged, the
  other says what is advertised, and they are meant to agree.
  Two things in the Stripe dashboard have to be right for the invoice to be a valid VAT
  invoice: the VAT number under Settings → Business, and `invoice.paid` in the webhook's
  event list. The buyer's half comes from Checkout, which requires a billing address and
  offers Stripe's "purchasing as a business" box for the business name and VAT number
  (optional, since a business that isn't VAT registered can't reclaim the VAT anyway).
  Stripe prints all three on every invoice the subscription raises.
- `PORTAL_BASE_URL` - the portal's base URL, currently `https://stockton-heath-support.vercel.app/business`, moving to `https://www.stocktonheathapp.com/business` with Clerk production (which will not run on `*.vercel.app`). `www`, not the bare domain: Vercel redirects `stocktonheathapp.com` to `www`, so that is the origin browsers send and CORS must match. May carry a path: Stripe's redirect URLs are built from the whole value, while CORS compares against its origin alone.
- `MCP_URL` / `CLERK_PUBLISHABLE_KEY` - **optional, and not set on the droplet.** The listings
  connector's own address and Clerk's (public) publishable key. Both default to the live
  ones in `src/mcp.ts`; set them only to run the connector somewhere else
- `R2_ACCOUNT_ID` / `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` / `R2_BUCKET_NAME` - Cloudflare R2 credentials for listing images
- `R2_PUBLIC_URL` - base URL images are served from

Notification email (optional - with none of it set, nothing is sent and every request still
succeeds; failures are logged, never returned to the caller).

Sent through **Resend's HTTP API**, as `Stockton Heath <info@stocktonheathapp.com>`, not
SMTP. DigitalOcean blocks outbound SMTP on every droplet (ports 25, 465 and 587) and
declined to lift it, so neither nodemailer nor the IONOS mailbox can send from the droplet.
Resend's records are on the domain at IONOS (DKIM at `resend._domainkey`, and the `send`
subdomain's MX and SPF for bounces, sending region Ireland); the domain's own MX, SPF and
DMARC are IONOS's and untouched, so `info@` still receives at IONOS and replies land there.
Until October 2026 mail went through the Gmail API from `stocktonheathapp@gmail.com`, which
is no longer used anywhere - it forwards to `info@` for the copies of the app that still show it.

- `RESEND_API_KEY` - a **sending-only** Resend key restricted to `stocktonheathapp.com`.
  Without it nothing is sent, which is logged once.
- `OWNER_EMAIL` - where "needs approving" and "new subscriber" notices go, and the account
  allowed to approve from the portal UI: the owner's Clerk login address and this must match.
  `info@stocktonheathapp.com`.
- `MAIL_FROM` - optional sender, defaults to `Stockton Heath <info@stocktonheathapp.com>`. Its
  domain must be the one verified in Resend. Written without quotes in `backend/.env`, like
  every value there.

Sends are retried on network errors, Resend server errors and per-second rate limits, with
one idempotency key across the attempts, so a retry can't deliver twice. Emails a Stripe
webhook sends (`subscriptionStarted`, `freeMonthEndingUnapproved`, `invoicePaid`) are keyed
on the Stripe event id: Stripe redelivers an event when the answer is slow or lost, and
Resend drops the repeat for 24 hours. Each successful send logs Resend's email id, which
finds it in Resend's dashboard.

---

### Every email a business can get

Deliberately short. Anything that only confirms what the page in front of them already
says has been taken out - "We've got your discount" used to go out the moment someone
saved one, which told them nothing and trained them to skim the rest.

| When | Template |
|---|---|
| They sign up | `welcomeUser` |
| Their subscription starts | `subscriptionStarted` |
| Every payment | `invoicePaid` (the VAT invoice) |
| A day later, still not paying | `subscriptionReminder`, once ever |
| Their discount goes live | `listingApproved` |
| They change anything residents see on an approved listing | `listingUpdated` |
| An admin removes their listing | `listingRemoved` |

Before launch, none of these says a discount is "live": the approved ones say when
discounts open instead, and a subscription that starts with the free month says when the
first payment is rather than thanking anyone for one.

The last three are event-driven and are not optional extras: `listingApproved` is the
email `subscriptionStarted` promises ("we'll email you as soon as yours is live"),
`listingUpdated` explains why a live discount has come out of the app, and
`listingRemoved` is the only thing that tells someone their listing has gone.

A Free listing gets `listingApproved` too, with what Premium would add. A listing
the owner sets up at Admin > Listings is saved approved and gets nothing until it pays.

The owner gets five emails of their own: `userSignedUp`, `freeListingAdded` (someone wrote a
Free listing, which has no payment to wait for, so it is ready to read), copies inside `listingUpdated` and
`subscriptionStarted`, and `freeMonthEndingUnapproved` - sent when Stripe's
`customer.subscription.trial_will_end` arrives (three days before a free month ends) for a
listing nobody has approved, so it can be approved or removed before its first payment
is taken. Saving a discount sends nothing to anybody.

### Reminding a business that hasn't subscribed

An hourly sweep (`remindUnpaidListings`) emails anyone whose discount is at least 24 hours
old, isn't active, and has never had a Stripe subscription - once, ever. A lapsed business
is deliberately excluded: they did subscribe, so "start your subscription" tells their story
wrong.

`RemindedListing` records who has been sent it; the insert is the lock, so the sweep can run
as often as it likes. The migration that creates the table **seeds it with every listing that
already exists**, so applying it can't blast a backlog of old signups. Only listings written
after that point are ever nudged - to nudge an older one deliberately, delete its row.

The sweep is not run at boot, so a redeploy is a quiet event rather than one that sends mail.

## Before going live

Everything below is the owner's to do by hand - dashboards and environment
variables, not code. The code for all of it is written and merged; it sits
switched off until these are done, which is deliberate.

### VAT (added August 2026, switched on 16 October 2026)

The price is advertised as excluding VAT, so Stripe adds 20% and every
payment produces a VAT invoice. **Decided October 2026: launch at £20 plus VAT;
dropped to £10 plus VAT on 13 November 2026, ahead of emailing local
businesses at the new price.**
Do these in Stripe's live mode, as part of switching to it - tax rates are
separate per mode. Nothing happens until all five of these are done, and doing
them in the wrong order is worse than not starting:

1. **Stripe → Settings → Business**: add the VAT registration number. This is
   what makes the invoice a *VAT* invoice rather than a receipt; without it the
   emails still send and are still not the document a customer needs.
2. **Stripe → Tax rates**: create UK VAT at 20%, **exclusive** (not inclusive -
   inclusive would take the VAT out of the £20 rather than add it on top).
   Copy the `txr_...` id.
3. **Droplet**: set `STRIPE_TAX_RATE_ID` to that id, then `npm run
   deploy:backend`.
4. **Stripe → Webhooks**: add `invoice.paid` to the endpoint's event list.
   Without it no invoice email is ever sent, and nothing anywhere will
   complain - the event simply never arrives.
5. **Vercel**: set `VITE_PRICE_EXCLUDES_VAT=true` and redeploy.

Steps 3-5 belong on the same day in either order. Between 3 and 5 the site
advertises £20 while Stripe charges £24, which is the one genuinely bad state.

**Leave Stripe's own invoice emails off** (Settings → Customer emails →
"Successful payments"). The backend sends one carrying a link to the hosted
invoice; turning Stripe's on as well means two emails for every payment.

### Also outstanding

- **Stripe has been live since 16 October 2026**, in the Zap Digital account
  (`acct_1U7eLsAYotNwImtB`; Stripe is used for nothing else). Launched on price
  `price_1URDIyAYotNwImtBCpRy88h3` (£20/month, tax exclusive); **since 13
  November 2026** new subscriptions use `price_1UaxYgAYotNwImtBFQ6iIWQv`
  (£10/month, tax exclusive) instead. The £20 price is not archived - it's
  left in place for the owner's own test subscription, which stays on it
  until it cancels on 30 November 2026. Tax rate
  `txr_1URDHEAYotNwImtB5y37MZph` (UK VAT 20%, exclusive), webhook
  `we_1URDYpAYotNwImtBnWxtMAAN` on API version `2026-07-29.dahlia` - the version
  the backend's Stripe library uses, and the payload shape `invoice.paid` is read
  in. Stripe's own emails are on for failed payments, payment confirmation (3D
  Secure), trial ending and expiring cards, because the backend sends none of
  those; its receipt and finalised-invoice emails are off, because the backend
  sends the invoice. A renewal that fails every retry cancels the subscription.
  Checkout, invoices and bank statements say Zap Digital, not Stockton Heath.
  The values in `backend/.env` are written `NAME=value` with no quotes: Docker's
  `--env-file` keeps quotes as part of the value, and a name pasted twice
  (`NAME=NAME=value`) gave a key Stripe rejected without logging it.
- **Clerk production has been live since 13 October 2026** for
  `stocktonheathapp.com` (password minimum 8, email confirmed by a code,
  CAPTCHA, paths under `/business`), with the portal on
  `https://www.stocktonheathapp.com/business` and `PORTAL_BASE_URL` set to
  match. The publishable key (Vercel) and secret key (droplet) must always be
  from the same instance - one without the other breaks every login. **Sign-up
  has been open since 18 October 2026** (invitation-only before): businesses
  are emailed a link to the business page and sign up with whichever address
  they want, since the one found for a business online isn't necessarily it.
  Nothing reaches residents without approval and a subscription. Accounts made
  on the old development instance did not carry over.
- **Photo upload works**, served from a `pub-...r2.dev` address, with the
  portal's `www` origin in the bucket's CORS `PUT` rule - the browser uploads
  straight to R2, so without it every upload fails and nothing in the logs
  explains why. A custom domain for `R2_PUBLIC_URL` would avoid `r2.dev`'s
  rate limits, but Cloudflare only attaches one when it also runs the
  domain's DNS, which is at IONOS - so it waits until after launch; at this
  app's traffic `r2.dev` is fine.
- **The portal is at `https://www.stocktonheathapp.com/business`** (domain
  bought at IONOS, on Vercel since 13 October 2026): Clerk production refuses
  `*.vercel.app`.
- **The webhook's event list** needs `customer.subscription.trial_will_end`
  as well as `invoice.paid`.

---

## Monetisation

The app currently carries a single hardcoded sponsor:

- `components/SponsorCard.tsx` - a full "About our sponsor" card on the Home tab
- `components/SponsorBadge.tsx` - a compact "sponsored by" strip on the swing bridge page

Both reference Rowswood Timber directly, including the logo asset. Changing sponsor currently means editing the components and shipping a build.

### Local Offers

The replacement for the hardcoded sponsor: local businesses pay **£10/month plus VAT** by Stripe subscription to advertise a **genuine discount** to residents - the editorial rule that keeps the feature useful rather than just advertising. Businesses are emailed a link to the portal, sign themselves up, write their own listing and pay for it.

The portal is a small React app that does not exist yet. It will live in the **`stockton-heath-support`** repo, served at `https://stockton-heath-support.vercel.app/business` - not a separate repository, as originally planned.

- **Authentication** is handled by **Clerk** - it owns sign-up, passwords and password resets, so no credential reaches this backend. The portal sends a Clerk session token as a bearer token and `requireBusinessAuth` verifies it. Sign-up is open: a signed-in caller with no listing is an expected state rather than an error, and creating one is the next thing they do. A listing is owned by the Clerk account that created it (`clerkUserId` is unique, so one account means one listing), and its contact address is read from that account rather than the request body.
- **Every listing carries a category**, one of eight defined by
  `LISTING_CATEGORIES` in `backend/src/index.ts` and mirrored in the portal's
  `listingFields.ts`. Stored as the label rather than a code, because SQLite
  has no enum type and the backend refuses anything off the list anyway. It is
  required to create a listing, and changing it does **not** send the listing
  back for review - it is cataloguing, not a claim a resident acts on. Rows
  written before the column existed were backfilled to `Other`.
- **The owner can re-file a listing** from the portal's Listings page, where
  the category cell is a dropdown that saves on change
  (`POST /business-listings/:id/category`). It **emails nobody**: being moved
  to Home & Garden is not news a business can act on, and if they disagree
  they can set it back from their own page. Its own route rather than a reuse
  of `PATCH /me`, which sends `listingUpdated` unconditionally - that shortcut
  is exactly what would send the email this must not send.
- **Nothing a stranger signs up for is visible.** A listing reaches the app only once it is approved and paid, so an unwanted sign-up costs no more than a row in the pending queue.
- **Billing** is Stripe Checkout in subscription mode. `customer.subscription.*` webhooks are the single source of truth for `active`, so cancelling from the portal and cancelling from Stripe's own Customer Portal behave identically. The cancel route sets `cancel_at_period_end` and deliberately does not touch `active` itself.
- **Checkout opts out of Stripe Managed Payments** (`managed_payments: { enabled: false }`). That is Stripe's merchant-of-record product, enabled by default on the account: it adds 3.5% per transaction, requires a product tax code, and would make Stripe rather than the app's owner the party selling advertising. Without opting out, checkout fails outright. It is set in code rather than the dashboard so the decision travels with the repository. The parameter is newer than `stripe@22`'s types, so the params type is extended locally.
- **The webhook needs the raw request body.** `express.raw` is mounted on `/stripe/webhook` above the global `express.json()`; body-parser marks the request as already read, so the JSON parser leaves that one path alone.
- **Images** are uploaded directly to Cloudflare R2 via a short-lived signed URL; the portal PATCHes the resulting public URL back once the upload succeeds. The browser shrinks the picture to 1200px and re-encodes it as JPEG first, which keeps residents off 5MB downloads, sidesteps HEIC (which iPhones produce, the backend rejects and React Native won't render), and drops the EXIF block - which is where the GPS coordinates of somebody's home live. Sending an empty `imageUrl` clears the photo; anything else must start with `R2_PUBLIC_URL`, so the field cannot be pointed at another host. **The old file is deleted from R2 whenever the photo is replaced, cleared, or the listing is removed** - which includes deleting a user, where leaving the picture up would make the erasure untrue. The delete happens after the row is written, never throws, and only ever targets a key derived from a URL that starts with `R2_PUBLIC_URL`.
- **Any edit residents would see resets `approved` to `false`** - the business name, the offer, the description, the photo, and since December 2026 the type of business, address, phone, website and any photo added to the page (`REVIEWED_FIELDS`). Edits the owner makes at Admin > Listings don't: he wrote them. Clearing one of them does not: taking something off can't put anything unchecked in front of residents. Every listing is read before it goes live, and that has to stay true after an edit: the description is where an offer's terms go, and a terms change unread is an unread offer. The cost is that a typo fix takes a live listing out of the app until it is approved again. Until October 2026 only the discount and photo did this.
- **A new account is welcomed on its first authenticated request**, because Clerk owns sign-up and never tells this backend it happened. `requireBusinessAuth` only looks for a `WelcomedUser` row when the caller has **no listing** - anyone with one was welcomed long ago - so the extra lookup is paid by new signups and very little else. The insert is the lock: whoever creates the row sends the emails, so two requests arriving together cannot both send. The Clerk lookup happens before the insert, so a Clerk failure leaves no row and the next request tries again rather than marking someone welcomed having sent nothing. The owner gets a row but no email.
- **Deleting a user is an erasure, and looks their listing up by email as well as Clerk id.** The two normally agree, but a Clerk account deleted and remade with the same address leaves a row pointing at the old id - and `contactEmail` is unique, so a row matched by neither would hold that address for ever with no login left to reach it. It deletes their Stripe customer too, found by email rather than by the row's `stripeCustomerId`, so a listing removed on its own doesn't strand one. Stripe first, then the row, then the account: every step is safe to repeat, so a failure part-way is retried by pressing Delete again. Invoices and charges survive at Stripe on purpose - they are financial records and not ours to throw away.
- **An admin has two ways to take a listing down, and they are deliberately different.** Unapproving hides it while it carries on paying, and is undone with one click - that is the one to reach for. Removing it (`/remove`) cancels the subscription **there and then** rather than at the end of the period, because a business should not be charged for a month no resident can see; it then deletes the row outright, which frees the business's email and Clerk id, so signing in afterwards looks exactly like the first visit ever did, and emails the business to say their discount is out of the app and their subscription is stopped. Not undoable from the portal. Deleting a user goes through the same route, so the two can't drift apart.
- All Local Offers config is read lazily. A missing variable returns `503` from the affected route rather than throwing at boot, because `deploy:backend` removes the running container before starting the new one - a boot-time throw would take weather, fuel, bridge alerts and bin reminders down with it.
- **CORS** is scoped to `PORTAL_BASE_URL` and compares against its **origin**, since a browser's `Origin` header never carries a path and `PORTAL_BASE_URL` does. The mobile app sends no `Origin` header and is unaffected, as are all the pre-existing routes.

#### Launch and the free month

Discounts open in the app on **30 October 2026**, and anyone who starts their
subscription before then pays nothing until **30 November 2026**. Both dates are in
`backend/src/launch.ts`, as UK midnight (00:00 UTC - the clocks go back on 25 October).

- **The launch switch is the public route.** `GET /business-listings` returns `[]` until
  launch however much is approved and paid, so nothing has to ship on the day. The app
  shows its Shop Local tab only once there is something on it (`hooks/useLocalBusinessesLive.ts`),
  which also stops the page ever appearing empty. `LOCAL_OFFERS_LAUNCH_AT` moves the date without a code
  change - set it on the droplet and `npm run deploy:backend`.
- **The free month is a fixed `trial_end`, not a 30-day trial,** or early sign-ups would
  be billed before the month residents can see. Checkout adds it to any session created
  before launch ("signing up before launch" means starting the subscription before it).
  After launch, Checkout charges straight away. Stripe refuses a `trial_end` less than 48
  hours away, so a launch postponed past 28 November would stop offering it.
- Checkout still takes the card, so the first payment happens on 30 November without the
  business coming back; `trial_settings` cancels rather than leaves owing if one is
  somehow missing. `trialing` counts as paid (`PAID_SUBSCRIPTION_STATUSES`), so a listing
  in its free month is `active`.
- **Cancelling in the free month costs nothing:** the cancel route sets
  `cancel_at_period_end`, and during a trial the period ends at `trial_end`, so Stripe
  ends the subscription without raising an invoice.
- Every renewal after that falls on the 30th (the 28th in February).
- **An unapproved listing in its free month will be charged on 30 November.** The
  `trial_will_end` email warns the owner three days before. Approve it, or remove it -
  removing cancels the subscription immediately, so nothing is charged.

#### Verifying it

`backend/scripts/verify-local-offers.mjs` walks the whole flow against the deployed server and real Clerk, without needing the portal: it creates a throwaway Clerk user, mints the same kind of session token the portal will send, then signs up, creates a listing, checks the pending queue, approves, and exercises the editing rules. Integrations that aren't configured report `SKIP` rather than failing.

```bash
cd backend
BACKEND_URL=https://stocktonheath.duckdns.org ADMIN_TOKEN=... CLERK_SECRET_KEY=sk_test_... \
  node scripts/verify-local-offers.mjs
```

It leaves one listing row behind, prints the command to remove it, and prints the Stripe checkout URL - paying that with card `4242 4242 4242 4242` is the only way to exercise the webhook, since nothing else can make Stripe call the server.

#### Current status (August 2026)

| Piece | State |
| --- | --- |
| `BusinessListing` table | created on the live database |
| Admin review routes | working |
| Public route the app reads | working; returns the approved, paid listings |
| Clerk sign-up, login, listing creation | working; sign-ups are **open**, not invitation-only |
| Stripe checkout and webhook | configured and paid end to end in a **sandbox** (test mode) |
| Cloudflare R2 image upload | **not configured** - the routes return `503` |
| The business portal | built, in `mfbrierley/stockton-heath-support` |
| The app's Discounts tab | built, and **hidden on the `production` channel** until it is signed off - see below |

Stripe went live on 16 October 2026 - see "Also outstanding" under "Before going live" for the account and its ids.

### Local businesses (December 2026)

Local discounts became **Local businesses** because most businesses had no
discount to give, and selling straight into a paid listing hadn't worked. So
there is a **free tier to get as many businesses into the app as possible**,
and one paid tier to upgrade them to. Three tiers (Free, Premium, Offer
listed first) were built first and replaced the same day, before any of it
shipped: Matt decided an offer should be optional and give **no placement
benefit**, with residents finding offers through an **Offers** filter. On
17 December 2026 he changed the order: Premium listings with an offer now come
first (A-Z), then the other Premium listings (A-Z), then Free (A-Z). An offer
is still optional, still Premium only, and the Offers filter stays.

**Tiers** (`BusinessListing.plan`):

| Plan | What residents see | Price |
| --- | --- | --- |
| `free` | Name, type of business and phone number, or an email address in its place (plain text, not a button), one row in the Directory at the bottom, A-Z. No page, no offer | £0 |
| `premium` | A card with photo, description and Call / Website / Directions buttons, above the Directory (those with an offer first, each group A-Z), and a page with up to five more photos (`photos`) and a booking button if `bookingUrl` is set. An offer (`discountText`) is optional, costs nothing extra, shows as a green pill and puts the card in the first group | £15/month + VAT |
| `premium` on the founding price | as Premium | £10 (`STRIPE_PRICE_ID`, the businesses that signed up before December keep it, with their offers) |

- **What decides what residents see is `shownTier`**: a `premium` listing
  shows as such only while it is paid for (`active`) or ticked **Not through
  Stripe** (`complimentary`). Otherwise it shows as Free - stripped to its
  name, type and phone in `GET /local-businesses` - and keeps everything else,
  so paying again brings the card straight back. A cancelled subscription
  drops a listing to Free without touching its plan.
- **Premium never paid for is not in the app at all** (`awaitingFirstPayment`,
  Matt, 19 December 2026): plan `premium`, not complimentary, not active and
  no `stripeSubscriptionId`. It is left out of `GET /local-businesses` and
  goes in, as Premium, when it is paid. So a listing Matt sets up and texts a
  payment link for doesn't show as Free while the business decides, and
  switching a live Free listing to Premium takes it out until it pays. Only a
  listing that has paid and stopped (it keeps its subscription id) carries
  on as Free. The portal's `awaitingFirstPayment` in `status.ts` mirrors it
  for Admin's "Not in the app until paid".
- **Offers are Premium only** (Matt, 16 December 2026). Going `free` clears
  the offer; on Premium it is optional and blank means none. Going `free`
  while a subscription runs is refused (`409`): that is cancelling.
- `monthlyPence` in the portal: £10 on `STRIPE_PRICE_ID` or a subscription
  with no recorded price, £15 otherwise; before paying, £15 (0 for Free or
  complimentary).
- Every approved listing is in the app, Free included. A Free listing a
  business writes waits for approval like any other (the owner gets
  `freeListingAdded`); it has no payment to wait for, so it is in the
  approvals queue at once.
- Data for the first listings was filled in by judgement, not asked for
  (Matt): categories were already required, and type, address, phone,
  website and booking link come from each business's own site.

**Done-for-you sales** (Matt, 16 December 2026, after Andy at Martin Berry
said signing up, writing a listing and paying in Stripe was the barrier):
listings are set up for them (by text, since 19 December), and the business
only pays.

- Admin > Listings > **Add a business** (`POST /admin/listings`): either
  tier, saved approved. Name, category and email are required; the email has
  to be unused, since it is who receipts go to and how they'd sign in later.
- Every listing has a **payment link**: `Copy payment link` on Admin >
  Listings or the listing's edit page (`POST /admin/listings/:id/pay-link`)
  gives `https://www.stocktonheathapp.com/business/pay/<token>`, the same link
  for good. The page shows the business, Premium and £15 + VAT, and one
  button opens Checkout for that listing (a new session each time, with the
  same VAT, billing address and metadata as the portal's). No account
  needed. To fill in a Free listing's Premium details first, change its plan
  to Premium (it carries on showing as Free until paid), then send the link;
  paying through a link on a listing still on Free makes it Premium.
- **Not through Stripe** (`complimentary`, "On us" before the two tiers):
  Premium with no subscription and no payment link, for a business that pays
  the owner some other way. Martin Berry Opticians (Andy) sponsors the bin
  collections advert, pays by monthly bank transfer, and gets his Premium
  listing this way (Matt, 16 December 2026). There is no record of transfers
  in the app: unticking it is how a listing drops to Free. The payment link
  refuses to charge a listing that has it.
- **Claiming**: a business that later signs in to the portal with a
  listing's email, where the listing has no login yet, gets that listing
  (`claimListing` in `requireBusinessAuth`) and can edit it and manage the
  subscription themselves.
- **Self-serve still works**: sign up at `/business`, pick Free or Premium,
  and Premium goes to Checkout from the subscription card.
- **By text, not email** (Matt, 19 December 2026): he sets every new
  listing up himself and sends the payment link by text. So:
  - Nothing saved at Admin > Listings (`PATCH /admin/listings/:id`, photos
    included) emails anyone, whichever listing it is.
  - A listing with **no login** (`clerkUserId` null, "No login" in Admin) is
    `ownerManaged` in `email.ts`: it gets its **VAT invoice** for each
    payment and nothing else. No "approved" or "removed" email, and no
    business copy of `subscriptionStarted` (the invoice arrives the same
    minute; only a free period, which has no invoice, still sends it). Its
    emails never link to `/listing`: they say "just let us know". Matt's own
    "New subscriber" note says the listing has no login.
  - The pay page does **not** show the listing (Matt: don't preview it
    there). Its wording says to reply to the message the link came in.
  - Admin's listing page has "Text it to 07..." beside Copy payment link
    for a UK mobile number (an `sms:` link with the payment link in it).
  - The portal's business page leads with "We'll set it up for you" (a
    mailto to info@ for now); creating an account is the secondary link.
  - Businesses with a login (two signed themselves up) are emailed exactly
    as before. One that later claims a listing by signing in joins them.

#### Listings through Claude

Matt can add and change listings by asking Claude instead of filling in the
Admin form (his ask, 22 December 2026). It is a remote MCP server in this
backend, `src/mcp.ts`, at `https://stocktonheath.duckdns.org/mcp`, which he
adds to his Claude account as a custom connector.

- **Tools**: `find_listings`, `get_listing`, `preview_listing`,
  `save_listing`, `get_payment_link`. There is deliberately nothing for
  deleting, hiding or approving a listing, photos, Not through Stripe, or
  anything at Stripe: those stay in Admin.
- **Same rules as Admin**: it goes through the same checks as
  `POST` / `PATCH /admin/listings` (`checkNewListing`, `checkListingEdit`), so
  an email address is required and has to be unused, a new listing is saved
  approved, and nobody is emailed.
- **Preview, then save**: `preview_listing` saves nothing and returns a
  `confirm` code made from the details and the listing's `updatedAt`.
  `save_listing` refuses without the matching code, so what is saved is
  exactly what was laid out. The code can't prove Matt said yes; Claude's
  instructions ask for it and its own permission prompt on `save_listing` is
  the backstop, so that tool shouldn't be set to "Always allow".
- **Sign-in is Clerk's** (Agents > MCP servers, production instance): Claude
  sends Matt to the portal's sign-in and Clerk's consent page and gets an
  access token whose audience is the `/mcp` address. Each request checks the
  token, its audience, and that the account is `OWNER_EMAIL`. A business with
  a login gets a `403`. The token doesn't open the Admin routes, and a
  portal session doesn't open `/mcp`.
- Saves are logged as `Listing <id> added through Claude`, the only record
  of who changed a listing.
- `@clerk/backend` has to be 3.19 or later: earlier versions don't check an
  OAuth token's audience properly.

Setting it up: deploy the backend; at Clerk (production) add
`https://stocktonheath.duckdns.org/mcp` under Agents > MCP servers, which also
turns on the audience claim and lets Claude identify itself; then in Claude,
[Customize > Connectors](https://claude.ai/customize/connectors) > Add custom
connector, the same address, and sign in as `info@stocktonheathapp.com`. If the
backend's address ever changes, change `mcpUrl` in `src/mcp.ts`, the entry at
Clerk and the connector in Claude together.

**The bin collections advert** (`components/BinSponsorAdvert.tsx`, Bins
tab, under the bin tiles): Martin Berry Opticians' light, logo-only advert,
136pt tall, in place of Rowswood Timber's strip (which stays on the swing
bridge page). Tapping it opens his Premium page in the app, found among the listings
by his website (`opticianwarrington.co.uk`), so it needs no listing id; with
no such Premium listing it opens his website. The advert itself (logo,
tagline, "Book an eye test") is in the app, so a new sponsor is an app
update.

**Views per business**, for upselling Free listings ("Company X pays £15 and
is seen N times a month"): the app's `discount-shown` count (once a visit,
when half a card or Directory row is on screen) is now counted for every
tier. Admin > Listings shows it for this UK month and last; Admin > App usage
has it by month. Since 21 December 2026 the app also counts each listing's
different people, page opens and button taps (see [App usage
counts](#app-usage-counts)), for a monthly report to each business.

**Rolling it out** - in this order:

1. Apply `backend/prisma/migrations/20261214120000_local_businesses/migration.sql`
   to the live database by hand with `turso db shell` (never `prisma migrate`).
2. In Stripe (live): one new **£15 monthly** price on the existing product,
   tax exclusive. Leave `STRIPE_PRICE_ID` (the founding £10) alone.
3. On the droplet's `backend/.env`: `STRIPE_PRICE_MONTHLY=<that price id>`.
   Merge this repo's pull request, then `npm run deploy:backend`.
4. Merge the portal (`mfbrierley/stockton-heath-support`). At Admin >
   Listings, fill in Olive Tree's and Z's details, and add Martin Berry
   Opticians as Premium, ticked **Not through Stripe**, with his website
   (the bin advert finds his page by it). Zap Digital is left off the
   Shop Local tab for now (its card on Home stays).
5. `git pull` on `main` locally, then `npm run ui-update` for the app.

---

## Tech Stack Summary

| Layer                | Technology                                                                          |
| -------------------- | ----------------------------------------------------------------------------------- |
| Mobile app           | Expo SDK 54, React Native, TypeScript                                               |
| Routing              | Expo Router (file-based)                                                            |
| State / data         | React hooks, AsyncStorage for local caching                                         |
| Backend              | Node.js 22, Express 5, TypeScript                                                   |
| Database             | Turso (libSQL/SQLite) via Prisma 7                                                  |
| Push notifications   | Expo Push Notification service (APNs on iOS, FCM on Android)                        |
| Containerisation     | Docker                                                                              |
| Hosting              | DigitalOcean Droplet                                                                |
| Build / distribution | EAS Build, EAS Submit, EAS Update, App Store                                        |
| Business auth        | Clerk (`@clerk/backend`)                                                            |
| Payments             | Stripe (Checkout, Customer Portal, subscription webhooks)                           |
| Image storage        | Cloudflare R2 (signed uploads via the S3-compatible API)                             |
| External APIs        | OpenWeather One Call, X API, Gov.uk Fuel Finder, Warrington Borough Council, postcodes.io, EV charging networks' OCPI feeds |
| Scraped pages        | nhs.uk find-a-dentist (parsed with `cheerio`)                                        |
| Maps                 | MapLibre React Native with OpenStreetMap tiles from OpenFreeMap (no API key)        |

---

## Location Context

Stockton Heath is a village suburb of Warrington in Cheshire, England. Key local landmarks referenced in the app:

- **Swing bridges** - Chester Road (A5060), London Road (A49) and Knutsford Road (A50) over the Manchester Ship Canal, which swing open for shipping and close to traffic; the bridge alerts feature monitors them
- **Broomfields Leisure Centre** - local council-run sports and fitness facility
- **Medical centres** - Stockton Heath, Latchford and Stretton surgeries
- **Stockton Heath Post Office** - 49 Walton Road
- **Community recycling centres** - Sandy Lane (Stockton Heath, closing 31 January 2027), Woolston and Gatewarth
- Local petrol stations: the six cheapest within 5 miles of Stockton Heath, from Fuel Finder
