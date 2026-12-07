<p align="center">
  <a href="https://www.dryer-ventservices.com/"><img src="public/brand/logo.webp" alt="Dryer Vent Services: Cleaning, Repairs, Installations" width="340"></a>
</p>

<p align="center">
  <img src="docs/banner.svg" alt="DVS Field Suite" width="100%">
</p>

<p align="center">
  <a href="https://office212.github.io/dvs-field-suite/"><b>Open the app</b></a> ·
  <a href="#a-day-with-it">A day with it</a> ·
  <a href="#everything-it-does">Everything it does</a> ·
  <a href="#keyboard">Keyboard</a> ·
  <a href="#under-the-hood">Under the hood</a>
</p>

<p align="center">
  <img alt="offline first" src="https://img.shields.io/badge/offline-first-1b365d?style=flat-square">
  <img alt="no backend" src="https://img.shields.io/badge/backend-none-1b365d?style=flat-square">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-1b365d?style=flat-square&logo=react">
  <img alt="TypeScript strict" src="https://img.shields.io/badge/TypeScript-strict-1b365d?style=flat-square&logo=typescript">
  <img alt="Languages" src="https://img.shields.io/badge/UI-English%20%C2%B7%20%D7%A2%D7%91%D7%A8%D7%99%D7%AA-c2570b?style=flat-square">
</p>

---

A dryer vent job looks simple from the outside. Pull the dryer out, brush the line,
vacuum, done. Then you're standing in a basement in Staten Island with a client who wants
to know *why* it cost $175, a gas dryer pushing 38 CFM through forty feet of crushed foil,
and a phone with one bar of signal.

**DVS Field Suite** is the app I wanted in that basement. It started as a calculator for
anemometer readings and kept growing until it ran the whole business: the visit, the
certificate the customer signs, the schedule, the clients, the money, the van's shelf of
parts. It all lives on the phone. No account, no server, no monthly fee, and it doesn't
care whether there's signal.

<table>
  <tr>
    <td width="25%"><img src="docs/shots/phone-home.png" alt="Today screen"></td>
    <td width="25%"><img src="docs/shots/phone-air.png" alt="Airflow diagnostics"></td>
    <td width="25%"><img src="docs/shots/phone-schedule.png" alt="Schedule"></td>
    <td width="25%"><img src="docs/shots/phone-palette.png" alt="Command palette"></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Today</b>: the morning at a glance</sub></td>
    <td align="center"><sub><b>Airflow</b>: before, after, duct load</sub></td>
    <td align="center"><sub><b>Schedule</b>: day, week, month, route</sub></td>
    <td align="center"><sub><b>⌘K</b>: every action, one box</sub></td>
  </tr>
</table>

## A day with it

**7:40 am, in the van.** The *Today* screen has the four appointments, which one is next and
how long until it starts, who still owes money, whose annual cleaning comes due this month,
and the warning that you're down to one foil-tape roll. Under the list, the **day map**: four
numbered pins, about 31 miles of driving, and *leave by 8:05*. *Optimize* notices that the
11:30 in Brooklyn and the 1:30 in Bay Ridge are backwards and offers to swap them; the
confirmed 8:30 stays put. Pick *20* on the ETA chips and
*"on my way, about 20 minutes"* goes out on WhatsApp; the appointment flips to *en route*.

**8:30, first job.** *Start visit* on the appointment opens a job that already has the
client, the address and the termination type. If they've been a client before, it says so,
shows last year's readings and offers to copy the duct details. The job clock starts.

**8:40, diagnostics.** Type the anemometer reading in whatever the meter shows (CFM, MPH,
km/h or FPM) and the app normalizes it for a 4-inch duct, rates the flow band, flags a
gas dryer running under 80 CFM, and checks the equivalent duct length (5 ft per 90°,
2.5 ft per 45°) against the maker's limit you set for that dryer. Take extra readings at
the hood and the app averages them for you. Gloves on and a brush in one hand? Tap the mic
and say *"before forty two, after one sixty eight, three ninety elbows, bird nest"*: four
fields fill in, the phone says it back, and *"undo"* takes back only what it just did.

**8:55, the inspection.** The transition behind the dryer is white vinyl, there are three
screws through the joints and the run is 22 ft with three elbows. The *Code inspection*
does the arithmetic (39.5 ft developed length against a 35 ft limit), grades the system a
**C**, lets you **sketch the run** with your thumb (dryer, foil, 90° up, wall, cap) and and offers to put the fixes on the quote. The certificate gets a short inspection
block; the full report is one tap away in Documents.

**9:10, work done.** Tap the hazards you found. Each one suggests the add-on that fixes
it. *Standard clean* checks off the usual three actions in one tap. Photos go in before
and after (HEIC from a Samsung or an iPhone gets converted on the device), with a slider to
compare them. The client signs on the glass.

**9:15, money.** The cleaning tier follows the access (2nd floor costs more than a
basement), add-ons are one tap each, discounts are $ or %, and tax, tip and deposit are
there when you need them. *Mark paid · Zelle*.

**9:16, the paper.** A certificate in English, Spanish or Hebrew with before/after airflow,
findings, work, photos, the signature and a QR code for your Google review page. Print it
to PDF, or send the client a **link** to their own digital certificate (no app, no login,
no photos, no street address in it). Circle the crushed hose on the photo before you send
it, and post a branded before/after card to WhatsApp, or tap *Make a video* and get a
fifteen-second vertical **reel** (your logo, the before photo, 42 → 168 CFM counting up, the
after photo, your phone number) ready for Instagram, TikTok or a WhatsApp status. If they'd rather pay later,
*Request payment* sends the balance with Venmo, Cash App, PayPal and card links filled in, or
shows a QR they can scan right there. The review ask goes out tomorrow.

**12:30, lunch in the van.** A call comes in. *New lead* takes the name and the problem in
four taps while you're still on the phone, flags that the number belongs to a client from
two years ago, and sets the follow-up for tomorrow. The vent is 48 ft through two floors,
so it needs more than a cleaning: *Write a proposal* turns the lead into a booster-fan
quote with Good / Better / Best, parts from the van's stock and a deposit, sent on WhatsApp
before you finish your sandwich.

Meanwhile someone found you on Google and used your **booking link**: picked *dryer vent
cleaning*, chose Thursday 10–12 from the windows that are actually free, and sent it. Paste
their message into *Leads* and it becomes a lead and an appointment in one step.

**6:00 pm, back at the office.** *Money* shows what came in, who owes what and for how long, the van's
gas and tolls, and the month's profit against your goal. *Insights* shows which borough
pays best and how often you find foil hose (so you know to keep transitions on the shelf).
It's October, so *Marketing* suggests the heating-season campaign to everyone due for a
cleaning; the send queue walks you through them one tap each. Before bed, a *day pack*
goes to the helper's phone with tomorrow's three jobs.

**December.** *Insights* has a new banner: **Your season**. Tap it and the year plays back
as a story: 93 vents, 1,897 feet of duct (45% of the way across the Verrazzano), 182 fire
risks caught, the best month, the most loyal client. Every slide is a 1080×1920 card you can
post.

<p align="center">
  <img src="docs/shots/desktop-home.png" alt="Today on a laptop" width="100%">
  <br><sub>Same app on a laptop: your logo in the side rail, every screen a keystroke away.</sub>
</p>

## New in 7

<table>
  <tr>
    <td width="25%"><img src="docs/shots/phone-voice.png" alt="Voice mode"></td>
    <td width="25%"><img src="docs/shots/phone-sketch.png" alt="Sketch the run"></td>
    <td width="25%"><img src="docs/shots/phone-route.png" alt="Day map"></td>
    <td width="25%"><img src="docs/shots/phone-recap.png" alt="Your season"></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Voice</b>: say the readings</sub></td>
    <td align="center"><sub><b>Sketch</b>: draw the run</sub></td>
    <td align="center"><sub><b>Day map</b>: route and leave-by</sub></td>
    <td align="center"><sub><b>Your season</b>: the year as a story</sub></td>
  </tr>
</table>

- **A new coat of paint.** A navy hero on *Today* with the day's progress ring, counting
  numbers, a raised *New* button with a sliding pill under the bottom tabs, sheets you can
  drag down, a proper dark theme, and screens that slide in instead of blinking.
- **Hands-free voice.** Readings in any unit, traverse points, hazards, elbows, duct length,
  the job clock, the safety checklist, notes, *next step*, *save*, *undo*. English and
  Hebrew, numbers as words (*"one fifty five"*, *"ארבעים ושתיים"*), two commands in one
  breath. It ignores *"hand me the brush"*.
- **Sketch the run.** Tap pieces in order (transition, rigid, 90° up, 45°, wall, roof, booster,
  lint box, cap) and the app draws it, totals the developed length, flags what's over the
  limit, and puts the drawing on the certificate.
- **Video reel.** A vertical before/after clip built on the phone from the job's own photos
  and readings, in English, Spanish or Hebrew.
- **Day map.** The day's stops on a map with the route line, drive time between stops,
  leave-by times, a running-late warning, one-tap Waze / Google Maps / *on my way*, an
  optimizer that respects confirmed times, and *Log miles* into expenses.
- **Your season.** A recap story for the month, the quarter or all time, with share cards.

### And 553 smaller things in 7.1

The kind of detail you only notice when it's missing. A few from each corner:

- **On the visit:** *Explain the price* turns the quote into plain sentences the customer can read; a pre-send checklist jumps you to whatever is missing; parts used come off the van's stock as you add them; each hazard asks for its photo and captions it; the meter tells you when a reading looks wrong; static pressure, exhaust temperature and the lint trap go on the report; *Same as last time* for returning clients; gate codes and pets that never reach the customer's paper.
- **Schedule and clients:** drag an appointment to move it or stretch it; repeating visits; days off and travel padding that the booking link respects too; a waitlist that fills a cancelled slot; a client timeline with every visit, payment and message; vCard/CSV import, duplicate merge, several addresses per landlord; a lead score with hot/warm/cold and snooze.
- **Money:** part payments and refunds; reminders that escalate Friendly → Firm → Final; a P&L by month; a QuickBooks-ready CSV; the quarterly estimated tax with IRS dates; recurring expenses; stock par levels, a walk-the-van count and a shopping list; plan MRR and churn; badges with tiers.
- **What the customer sees:** pay straight from the certificate link; a star rating that sends happy clients to Google and unhappy ones to you; *Add my next cleaning to my calendar*; estimate approval by WhatsApp; OVERDUE stamps, a warranty card, a thank-you card, receipts in three languages; proposals signed on your phone; a message library in English, Spanish and Hebrew.
- **Today and growth:** arrange or hide every card on *Today*; *Who to call today*; an end-of-day summary you send to yourself; the weather with a roof-and-ladder warning; a daily goal and streak; A/B tests for campaigns; referral codes; printable flyers, door hangers and "we're on your street" cards with your booking QR; new calculators and an IRC M1502 cheat sheet.
- **Everywhere:** colours that pass WCAG AA; a calculator and `@client` / `#job` search in ⌘K; focus that stays inside sheets; Settings search; high contrast, bold text and reduced motion; a photo cleanup tool; a 5-step tour; an offline pill; share a `.dvspack` straight into the app.

## Everything it does

<details open>
<summary><b>The visit</b>: intake → airflow → work → price → send</summary>

- Step bar with a check on each step that's done, and `1`–`5` / `[` `]` on a keyboard
- Client autocomplete from past jobs; a **returning client** card with last visit, last readings, last note, and one tap to reuse the system details
- Call, WhatsApp, Google Maps, Waze and **GPS pin** straight from the intake
- Pipeline stage (lead → scheduled → on site → done → closed) and free **#tags**
- **Voice dictation** for technician notes (English or Hebrew)
- **Job clock** with start/stop, survives reloads, feeds revenue-per-hour stats
- Anemometer in **CFM / MPH / km/h / FPM**, converting live when you switch units
- **Multi-point traverse**: extra readings, average, spread, "use average"
- Recovery gauge, flow band, lint-carry velocity check (~1,000 FPM), gas-dryer warning, CO ppm
- Equivalent duct length vs. a per-job maker limit, with a visual bar
- Hazard checklist that **suggests the matching add-on**; work presets (*Standard clean*, *Full restore*, *Exterior only*, *Gas safety*)
- Up to 8 before + 8 after photos per job, HEIC conversion, **reorder**, full-screen viewer, before/after **compare slider**
- Meter-display photos, finger **signature**
- Pricing that follows the access, live **price book**, custom lines, $ or % discount, tax, **tip**, deposit, balance
- Readiness score that lists exactly what's missing before you send
- Certificate or estimate in **EN / ES / HE**, with **QR code** to your review page and license number
- WhatsApp, SMS, share sheet, PDF, Housecall Pro note, next-day review ask
- **Quick messages**: on my way (with ETA), booking confirmation, reminder, payment reminder, annual due, estimate follow-up. Edit them or write your own
- **Undo / redo** for everything on the visit (`Ctrl Z` / `Ctrl ⇧ Z`)
</details>

<details>
<summary><b>Code inspection</b>: the run against the code</summary>

29 checks in ten groups (material and size, joints, transition, length, termination,
support, booster fan, lint trap, gas, closet air), each with severity, why it matters and
the fix, in English, Spanish and Hebrew. The developed length is computed from the run
(5 ft per 90°, 2.5 ft per 45°) against 35 ft or the dryer maker's own limit. Pass / Fail /
N/A buttons sized for a thumb, a grade from A to F (one hazard caps it at D), *add the fixes
to the quote*, a WhatsApp summary, and a full printable inspection report with a signature
line. Based on common code requirements; the local code and the install manual win.
</details>

<details>
<summary><b>Proposals</b>: re-routes, booster fans, new vents, whole buildings</summary>

Eight templates (re-route, booster fan, through-wall, through-roof, transition, cap and
bird guard, multi-unit, custom), each with Good / Better / Best options built from real
lines: rigid pipe by the 5 ft, elbows, UL-181 tape, damper caps, listed booster fans,
labor at your rate. Parts come from the van's stock. Tax, deposit, validity, P-2026-###
numbering, send on WhatsApp/SMS in three languages, *client said yes* with the chosen
option, print to PDF, and *start the job* from the accepted option. Open value, win rate
and what expires this week sit on top.
</details>

<details>
<summary><b>Booking link</b>: people book themselves</summary>

A link (and QR) that opens a branded page in English, Spanish or Hebrew: pick the service,
pick a 2-hour arrival window from the slots your schedule actually has free, leave name,
phone, address and gas/electric, and send it to you on WhatsApp or SMS. No server: the
offer lives in the link, the request comes back as a message with a short code at the end.
Paste it into the app and it becomes a lead, an appointment, or both, with a duplicate
check against your clients.
</details>

<details>
<summary><b>Getting paid</b>: Venmo, Cash App, PayPal, card link, Zelle</summary>

Fill in the handles you use once in Setup. *Request payment* on any visit or unpaid job
builds the message with the amount already in each link (25 / 50 / 100% for deposits), shows
a big QR for the client to scan at the door, and records the payment when it lands. Partial
payments count toward the balance. Invoices print the same options with a QR.
</details>

<details>
<summary><b>Marketing</b>: bring past clients back</summary>

Audiences built from your own history: due for cleaning, lapsed 18+ months, plan members,
not on a plan, landlords, restricted airflow last time, never asked for a review, leads
that went cold, or a tag. Eight seasonal presets (heating-season fire safety, spring
cleaning, plan offer, review ask, win-back, referral...) in three languages, a live preview
with SMS segment count, then a send queue: big card, one tap opens WhatsApp / SMS / email
with the text in, *sent, next*. Jobs booked within 90 days are credited to the campaign.
Opt-outs are respected everywhere. Plus a referral card with a QR.
</details>

<details>
<summary><b>Crew sync</b>: the boss's phone and the helper's</summary>

No server, so sync travels as a file. A *day pack* carries tomorrow's appointments, client
notes, each client's last visit, prices, templates and the safety list to the helper. A
*return pack* brings back the saved jobs (photos optional), appointment statuses, expenses,
new leads and parts used. Opening a pack shows exactly what will change, group by group,
with a choice on conflicts; applying it twice never duplicates anything.
</details>

<details>
<summary><b>Photo studio</b>: mark it up, make it shareable</summary>

Full-screen editor on any job photo: arrow, circle, box, freehand pen, text labels,
**blur** (house numbers, faces), crop with presets, rotate, undo/redo, save in place or as
a copy. **Share cards**: a 1080×1350 branded image (before/after photos with the airflow
numbers, an airflow-only gauge, or a thank-you card) drawn on the device, right-to-left in
Hebrew, ready for WhatsApp or Instagram through the share sheet. *Download all* saves every
photo of the job.
</details>

<details>
<summary><b>Documents and the digital certificate</b></summary>

A documents center with **invoice** (net 7/15/30, Zelle and check instructions, PAID stamp),
**estimate** with acceptance signature, **receipt**, **client statement** with running
balance (built for landlords with several units) and **plan agreement**, in English,
Spanish or Hebrew, each printing cleanly to PDF.

The **digital certificate link** packs the customer-facing part of a job into the URL
itself (compressed, no server involved) and opens as a clean read-only page with the airflow
result, findings, work, charges, next due date and a review button. It never carries
photos, the signature image or the street address.
</details>

<details>
<summary><b>Leads</b>: new business, before it's a job</summary>

Phone-call intake that works one-handed, duplicate check against past clients, pipeline
from new → contacted → quoted → won / lost (board on a laptop, tabs on a phone),
follow-ups due at the top, lost reasons, *book* or *start visit* straight from the lead,
conversion and value by source (Google, referral, Yelp, Thumbtack…), CSV export.
</details>

<details>
<summary><b>Plans</b>: maintenance memberships</summary>

Basic, Plus and Landlord tiers (per-unit pricing for buildings), plans created from an
existing client in two taps, ARR / MRR, renewals in the next 30 days with a WhatsApp
renewal message, pause / cancel / renew, and *schedule plan visits for the next 60 days*:
it previews every visit, packs them into free slots and never books the same visit twice.
</details>

<details>
<summary><b>Today</b>: the morning dashboard</summary>

Greeting, quick actions, today's appointments with a countdown to the next one, today's
book (visits, collected, outstanding, hours), month-to-date against your goal with pace
projection, unpaid jobs with *mark paid* and a payment-reminder button, annual cleanings
coming due, estimates still waiting on an answer, low stock, and a few personal records.
</details>

<details>
<summary><b>Schedule</b></summary>

Day timeline, week, month and agenda views; appointment editor with client autocomplete,
area tags and duration presets; overlap warnings and the next free slot; one-tap status
(booked → confirmed → en route → done / no-show); confirmation, reminder and on-my-way
messages; **multi-stop Google Maps route** for the day; *send tomorrow's reminders* one by
one; annual-due list with *Book*; **.ics export** and *Add to Google Calendar*.
</details>

<details>
<summary><b>Clients</b>: a CRM built from your jobs</summary>

Clients are grouped from job history by phone (or address), with lifetime value, visits,
outstanding balance, next due date, hazards seen, an airflow sparkline across visits,
private notes, tags and a do-not-contact flag. Search, sort and filter (due soon, owes
money, VIP); open any visit; start a new visit or book the next one; **vCard export** to
your phone's contacts.
</details>

<details>
<summary><b>Money</b>: receivables, expenses, profit</summary>

Month-to-date overview against your goal; receivables with **aging buckets**
(0–30 / 31–60 / 61–90 / 90+), mark paid by method, payment reminders; expenses with
categories, quick-add chips, receipt photos and a **mileage logger**; **profit & loss**
for any period, sales tax collected, and CSV exports for the accountant.
</details>

<details>
<summary><b>Insights</b>: what the numbers say</summary>

Range picker, KPIs (revenue, average ticket, collection rate, minutes on site, revenue per
hour, profit), monthly revenue (paid vs. due), jobs by weekday, revenue by area, hazard
frequency, airflow before/after trend, flow-band mix, payment methods, top add-ons, busiest
hours, and a short write-up in plain words of what changed.
</details>

<details>
<summary><b>Toolbox</b>: field calculators</summary>

Detailed equivalent duct length (periscopes, caps, in-wall boxes) with *apply to visit* ·
airflow converter for 3"–6" round and rectangular ducts · traverse average with outlier
check · **energy & money savings** of a clean vent (gas or electric) · lint-fire risk
score · CO reference · backpressure estimate · job price builder · tip / split / change due
· day planner · unit converter · ladder 4:1 rule. Pin your favorites.
</details>

<details>
<summary><b>Stock</b>: the van's shelf</summary>

Parts with quantity, minimum, cost and SKU; ± buttons; low items on top; link a part to a
price-book line and it's taken off the shelf automatically the first time a job using it
is saved; a shopping list you can send on WhatsApp; CSV export.
</details>

<details>
<summary><b>Setup</b></summary>

Business details and license number; English / Hebrew (full RTL); light or dark; six
accent colors; three text sizes (the large one is for gloves); vibration feedback; work
hours, slot length, annual-reminder interval, monthly goal, mileage rate; the **price
book** (re-price, hide, add your own lines in three languages); message templates with
placeholders and live preview; storage usage, backups, reset.
</details>

<details>
<summary><b>Everywhere</b></summary>

- **⌘K / Ctrl K command palette**: hundreds of actions, fuzzy search, every saved job and client, recent commands first
- Keyboard shortcuts for everything (press `?`)
- Installable PWA with home-screen shortcuts (*New visit*, *Today*, *Schedule*, *Clients*)
- Works offline after the first visit; updates wait until you tap *Update*, so a job in progress is never reloaded under you
- IndexedDB storage with a quota warning, persistent-storage request and one-file JSON **backup / restore** (merges, never overwrites)
- CSV export of jobs, expenses and P&L; .ics for calendars; .vcf for contacts
- **Your logo** on the app, every certificate and document, the customer pages and share cards (upload a different one in Setup)
- **Safety checklist** on every visit (gas off, breaker, ladder 4:1, nest check, leak test…), editable in Setup
- **Job history**: clock, stage, payment, signature, photos and saves are logged on the job automatically
- **Achievements**: eleven tiered badges (Marathon day, Nest buster, Airflow hero, Foil hunter…) earned from real job history
- **First-launch tour**, **backup reminders** on your interval (save straight to a folder on desktop Chrome), and a **30-minute heads-up** before each appointment
- A screen that crashes shows a recoverable card instead of a white page; your data is already saved
- **Demo business**: ⌘K → *Load a demo business* fills six months of believable jobs, appointments and expenses so you can explore. *Remove demo data* takes out exactly that
</details>

<p align="center">
  <img src="docs/shots/certificate.png" alt="Service certificate" width="420">
  <br><sub>The certificate the customer keeps. Prints on one letter page.</sub>
</p>

## Keyboard

The app is built for a thumb, but put it on a laptop and it's quick from the keyboard.

| Keys | Does |
| --- | --- |
| <kbd>⌘</kbd> <kbd>K</kbd> · <kbd>Ctrl</kbd> <kbd>K</kbd> · <kbd>/</kbd> | Command palette |
| <kbd>Ctrl</kbd> <kbd>S</kbd> | Save the visit |
| <kbd>Ctrl</kbd> <kbd>Z</kbd> · <kbd>Ctrl</kbd> <kbd>⇧</kbd> <kbd>Z</kbd> | Undo · redo |
| <kbd>1</kbd> – <kbd>5</kbd> · <kbd>[</kbd> <kbd>]</kbd> | Visit steps |
| <kbd>g</kbd> then <kbd>h</kbd> <kbd>v</kbd> <kbd>s</kbd> <kbd>l</kbd> <kbd>c</kbd> <kbd>o</kbd> <kbd>p</kbd> <kbd>r</kbd> <kbd>m</kbd> <kbd>i</kbd> <kbd>t</kbd> <kbd>k</kbd> | Today, Visit, Schedule, Leads, Clients, Proposals, Plans, Marketing, Money, Insights, Toolbox, Stock |
| <kbd>n</kbd> | New visit |
| <kbd>c</kbd> | Job clock |
| <kbd>⇧</kbd> <kbd>D</kbd> | Dark / light |
| <kbd>,</kbd> | Setup |
| <kbd>?</kbd> | All of the above, in the app |

<table>
  <tr>
    <td width="50%"><img src="docs/shots/desktop-insights.png" alt="Insights"></td>
    <td width="50%"><img src="docs/shots/desktop-palette.png" alt="Command palette on desktop"></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/shots/desktop-leads.png" alt="Leads pipeline"></td>
    <td width="50%"><img src="docs/shots/desktop-invoice.png" alt="Invoice in the documents center"></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/shots/desktop-proposals.png" alt="Proposals"></td>
    <td width="50%"><img src="docs/shots/desktop-schedule.png" alt="Schedule on desktop"></td>
  </tr>
</table>

<table>
  <tr>
    <td width="25%"><img src="docs/shots/phone-booking.png" alt="Booking page"></td>
    <td width="25%"><img src="docs/shots/phone-marketing.png" alt="Marketing"></td>
    <td width="25%"><img src="docs/shots/phone-payment.png" alt="Request payment"></td>
    <td width="25%"><img src="docs/shots/phone-leads.png" alt="Leads"></td>
  </tr>
  <tr>
    <td align="center"><sub>The booking page your clients open</sub></td>
    <td align="center"><sub>Marketing</sub></td>
    <td align="center"><sub>Request payment</sub></td>
    <td align="center"><sub>Leads</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td width="25%"><img src="docs/shots/phone-customer-link.png" alt="Digital certificate"></td>
    <td width="25%"><img src="docs/shots/phone-plans.png" alt="Plans"></td>
    <td width="25%"><img src="docs/shots/phone-work.png" alt="Safety checklist and work"></td>
    <td width="25%"><img src="docs/shots/phone-money.png" alt="Money"></td>
  </tr>
  <tr>
    <td align="center"><sub>What the customer opens from the link</sub></td>
    <td align="center"><sub>Maintenance plans</sub></td>
    <td align="center"><sub>Safety checklist + work</sub></td>
    <td align="center"><sub>Money</sub></td>
  </tr>
</table>

## עברית

הממשק כולו זמין בעברית, מימין לשמאל, כולל הכתבה קולית ופקודות קוליות בעברית ("לפני ארבעים ושתיים, אחרי מאה שישים ושמונה"). ההודעות ללקוח יוצאות
באנגלית, בספרדית או בעברית, לפי הבחירה בכל עבודה.

<table>
  <tr>
    <td width="33%"><img src="docs/shots/phone-he-home.png" alt="מסך היום"></td>
    <td width="33%"><img src="docs/shots/phone-he-intake.png" alt="קליטת לקוח"></td>
    <td width="33%"><img src="docs/shots/phone-clients.png" alt="Clients"></td>
  </tr>
</table>

## Under the hood

A static single-page app. There's no server and nothing to log into: the phone is the
database.

```mermaid
flowchart LR
  UI["Screens<br/><sub>React 19 · Tailwind 4</sub>"] -->|actions| Store["Zustand store<br/><sub>persist v6 + migrations</sub>"]
  Store -->|debounced 600 ms| IDB[("IndexedDB")]
  Store --> Lib["Pure domain lib<br/><sub>calc · report · analytics · ledger · crm</sub>"]
  Lib --> UI
  Palette["⌘K registry"] -.->|registerCommands| UI
  SW["Service worker"] -.->|offline shell| UI
```

| Piece | Where |
| --- | --- |
| Data model, store, migrations, undo history | `src/lib/dvs/types.ts`, `store.ts` |
| Airflow math, pricing, totals, dates | `src/lib/dvs/calc.ts` |
| Customer text: report, follow-up, Housecall Pro note | `src/lib/dvs/report.ts` |
| Analytics, receivables, CRM, calculators, scheduling | `src/lib/dvs/analytics.ts`, `ledger.ts`, `crm.ts`, `toolbox.ts`, `scheduling.ts` |
| Leads, plans, achievements, automatic job history | `src/lib/dvs/leads.ts`, `plans.ts`, `achievements.ts`, `joblog.ts` |
| Digital certificate link (compressed payload in the URL) | `src/lib/dvs/sharelink.ts`, `src/components/dvs/CustomerView.tsx` |
| Photo editor and share cards (canvas) | `src/components/dvs/studio/*`, `src/lib/dvs/canvas.ts` |
| Invoice, estimate, receipt, statement, plan agreement, inspection report | `src/components/dvs/docs/*` |
| Code inspection checklist and length check | `src/lib/dvs/inspection.ts`, `src/components/dvs/inspection/*` |
| Proposals (templates, options, pricing) | `src/lib/dvs/proposals.ts`, `src/components/dvs/proposals/*` |
| Booking link and request parser | `src/lib/dvs/booking.ts`, `src/components/dvs/booking/*` |
| Payment links, QR and requests | `src/lib/dvs/payments.ts`, `src/components/dvs/payments/*` |
| Marketing audiences, presets, attribution | `src/lib/dvs/campaigns.ts`, `src/components/dvs/marketing/*` |
| Crew sync packs (gzip, validation, merge) | `src/lib/dvs/sync.ts`, `src/components/dvs/sync/*` |
| Voice commands (parser, number words in two languages) | `src/lib/dvs/voice.ts`, `src/components/dvs/voice/*` |
| Run sketch (pieces, layout, developed length, PNG) | `src/lib/dvs/diagram.ts`, `src/components/dvs/diagram/*` |
| Video reel (canvas scenes → MediaRecorder) | `src/lib/dvs/reel.ts`, `src/components/dvs/studio/reel/*` |
| Day map (geocoding cache, tile renderer, route optimizer) | `src/lib/dvs/geo.ts`, `src/components/dvs/route/*` |
| Season recap (stats, story, share cards) | `src/lib/dvs/recap.ts`, `src/components/dvs/recap/*` |
| Brand (logo, palette) | `src/lib/dvs/brand.ts`, `public/brand/*` |
| CSV / ICS exports | `src/lib/dvs/exporters.ts`, `ics.ts` |
| Command palette registry and fuzzy search | `src/lib/dvs/commands.ts` |
| Photo pipeline (HEIC → JPEG, EXIF orientation, compression) | `src/lib/dvs/photos.ts` |
| Persistence (IndexedDB adapter, legacy localStorage migration) | `src/lib/dvs/idb.ts` |
| App shell, navigation, shortcuts | `src/App.tsx`, `src/components/dvs/nav.ts`, `shortcuts.tsx` |
| Screens | `src/components/dvs/screens/*` and `panels.tsx` for the visit |
| Certificate (screen and print) | `src/components/dvs/Certificate.tsx` |

A few decisions worth knowing:

- **Nothing leaves the device** unless you send it. Messages open WhatsApp/SMS with the text filled in; you press send.
- **Data from older builds is upgraded, not dropped.** v1 lived in localStorage; v2 moved to IndexedDB; v3 turned single photos into galleries; v4 added the business layer; v5 added leads, plans, the safety checklist and job history; v6 added the brand, proposals, campaigns, inspections and payment handles; v7 added the run sketch (no migration needed: older jobs simply have none). Each step migrates the previous shape.
- **Saving is explicit.** The visit on screen autosaves as you work, but it goes into the job history (and takes parts off the shelf) only when you hit *Save*.
- **Copy lives next to the markup.** Newer screens use a tiny `tx(lang, "English", "עברית")` helper; the customer-facing dictionary (with Spanish) stays in `i18n.ts`.
- **Anything can add a palette command.** A screen calls `registerCommands()` at load and the palette picks it up.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run typecheck
npm run build      # static site in dist/
npm run preview    # serve the build
```

Pushing to `main` builds and publishes to GitHub Pages (`.github/workflows/deploy.yml`).
Asset paths are relative, so the same build works from
`office212.github.io/dvs-field-suite/` or from the root of a custom domain. The first
time, set **Settings → Pages → Source** to **GitHub Actions**.

On a phone: open the site, then *Add to Home Screen*. From then on it starts like an app
and works with no signal.

## Backups

All data is on the device, so back it up: **Setup → Data → Export backup** writes one
JSON file with every job, photo, signature, appointment, expense, part, template and
setting. Import merges by id, so restoring onto a phone that already has data never
overwrites anything.

## What's next

- [x] Printable statements for landlords with several units
- [x] Photo annotations (circle the crushed spot, the nest, the gap)
- [x] Sync between two phones (a helper and the boss)
- [x] Booster-fan and full re-route quotes with a parts list
- [x] Online booking, payment requests, marketing campaigns
- [x] Code inspection with a printable report
- [ ] Spanish interface (customer documents and pages already speak it)
- [x] Route map for the day with drive times
- [x] Voice mode, run sketches, video reels, a season recap
- [ ] Text-message sending from the app (needs a server; links and WhatsApp cover it today)

---

<sub>Built for Dryer Vent Services, Staten Island and the rest of NY / NJ. If you clean
vents somewhere else and want to use it, change the business details in Setup and it's yours.</sub>
