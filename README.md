# Personal finance app

A phone-first web app for tracking one person's spending, budgets and investments. It replaced a hand-kept spreadsheet in
November 2026 and is in daily use.

All screenshots below use **made-up data** (generic accounts, round amounts). No real figures appear in this repository.

<p>
<img src="screenshots/summary.jpg" width="250" alt="Summary screen">
<img src="screenshots/invest.jpg" width="250" alt="Portfolio tile with the value chart">
<img src="screenshots/summary-dark.jpg" width="250" alt="Summary screen in dark mode">
</p>

## Contents

- [How it works](#how-it-works)
- [Features by screen](#features-by-screen)
- [How the investment figures are worked out](#how-the-investment-figures-are-worked-out)
- [Privacy and security](#privacy-and-security)
- [Backups](#backups)
- [What has been built](#what-has-been-built)
- [In the pipeline](#in-the-pipeline)
- [About this repository](#about-this-repository)

## How it works

| Part | What it is |
|---|---|
| Data | A private Google Sheet. It stays the source of truth and can always be opened and edited by hand, so there is no lock-in. Entries are kept in one tab per financial year (April to March); accounts, categories, budgets, month-end investment values, settings and an audit log have a tab each. |
| Server | A small Google Apps Script web app in front of the Sheet. It checks who is calling, validates every field, takes a lock for each write and records every change in the audit log. |
| App | This repository: plain HTML, CSS and JavaScript (no framework, no build step), served by GitHub Pages and added to the phone's home screen. It holds no data. |
| Cost | Free: Google and GitHub free tiers only. |

The app keeps screens it has already shown in memory, so going back to one is instant while a fresh copy loads quietly; it
replaces what you see only if something changed. Nothing financial is stored on the phone (the one exception is an
unsaved Add form, kept so a half-typed entry survives switching apps).

## Features by screen

### Summary

<img src="screenshots/summary.jpg" width="260" align="right" alt="Summary screen">

One month at a time, picked from a list grouped by financial year (arrows step across year boundaries).

- **Left to spend**: the month's budget minus what has been spent, with a meter.
- **Pace check**: compares *everyday* spending (the categories you tick, such as food, fuel and shopping) with how much of
  the month has gone, and says **On track**, **Ahead of pace** or **Over budget**. Bills paid on a fixed date and
  investments are left out, so paying rent on the 3rd does not look like overspending.
- **Extra amount**: money in your accounts minus the budget not spent yet. Once the month ends, or goes over
  budget, nothing is set aside: what is left of the budget is extra, and an overspend comes out of it.
- **Net worth**: account balances plus the latest investment values.
- **Where the money went**: Needs, Wants and Investment, then the biggest spending categories.
- **Budget by category** and **Accounts** (balances), folded until opened.
- **Income this month**, and the date of the last expense entered, so a gap in entries is easy to spot.

<br clear="right">

### Entries

<img src="screenshots/entries.jpg" width="260" align="right" alt="Entries screen">

- Every entry of the month, newest first, with search by note, filters by category and account, and a filter for entries
  that need review or have no date.
- A transfer between your own accounts shows as one line (from → to) rather than two.
- Tap an entry to edit it. Delete asks twice and offers *Undo*; a deleted entry is only marked deleted, never erased.
- Entries flagged for review are easy to find from the Summary.

<br clear="right">

### Add

<img src="screenshots/add.jpg" width="260" align="right" alt="Add screen">

- **Expense**, **Income** or **Transfer**.
- *Counts toward* sets the budget month separately from the date (a bill paid on 1 May can count toward April).
- An expense can have no account: your share of a split bill, or something paid by someone else, counts in the budget
  without touching a balance.
- Saving twice by accident does not create a duplicate.

<br clear="right">

### Budget

<img src="screenshots/budget.jpg" width="260" align="right" alt="Budget screen">

- A budget per spending and investment category, grouped into Needs, Wants and Investment with each group's share.
- **Copy from** the previous month, and **Suggest Misc**, which fills a miscellaneous line with what is left of the
  salary after every other budget.
- The next month can be planned before it starts.

<br clear="right">

### Invest

<img src="screenshots/invest-chart-all.jpg" width="260" align="right" alt="Portfolio chart, all months">

- **Portfolio tile**: total value as of the latest month with values typed, the gain on money put in, and a chart of
  value against money put in (the shaded gap is the gain) over **6 months, 1 year or all months**. Tap a month to see
  its figures.
- **Performance**: total invested, current value, total gain, yearly return (XIRR), gain this financial year, and
  **budget vs invested** for the year so far (an amber bar says how much is left to invest to reach 100%).
- **By investment**: the same figures for each type, its share of the portfolio and its own budget bar.
- **Earnings by financial year**, and one card per month with money put in and the values typed.
- **Update month-end values**: one box per type; a sum such as `30100+19600` can be typed and is kept as typed.

<br clear="right">

<p>
<img src="screenshots/invest-performance.jpg" width="260" alt="Performance card">
<img src="screenshots/invest-by-type.jpg" width="260" alt="By investment card">
</p>

Investment types follow the **Investment** group in Settings > Categories: adding a category there (for example Gold or
Silver) gives it a value box and a tile. A type that has been sold completely shows as a single line with the gain it made;
if it is bought again later, its tile shows only the new holding, with one line about the earlier one.

### Settings

<img src="screenshots/settings.jpg" width="260" align="right" alt="Settings screen">

- **Appearance**: Light, Dark or System (follows the phone).
- **Accounts** and **Categories**: add, switch off (switched-off items move to an *Inactive* fold and leave the pickers),
  and tick the *Everyday* categories used by the pace check.
- **Financial years**: start the next year (the old one closes and becomes read-only) or reopen a closed one.
- **Speed check**: times the main requests and shows where the time goes.
- **Backups**: status of the last backup, and *Back up now*.
- **This device**: sign out here, or on all devices.

<br clear="right">

## How the investment figures are worked out

The app has no units or prices. It knows two things: **money put in or taken out** (each investment entry, dated) and the
**value of each type at month end** (typed by you, which already includes every buy and sell inside the month).

| Figure | Meaning |
|---|---|
| Total invested | Money put in minus money taken out. |
| Total gain | Current value minus total invested. It includes what sold types made. |
| Gain XIRR | The yearly return that matches every dated amount in and out (the standard measure for monthly SIPs). |
| Gain this year | Earnings since 1 April (Modified Dietz: the year's start value, money added during the year weighted by how long it was invested, and the value now). A holding started during the year counts from its first month. |
| Budget vs invested | Budget for investment categories against money put in, from April up to and including the current month. A sale counts against it, since money taken out and not reinvested is a gap. |
| Chart | Each month: the sum of the values typed (a type not typed that month keeps its last value; it becomes 0 only when 0 is typed) against money put in up to that month. A type joins the chart from its first typed value. |

All of this is calculated in the app from data it already has, with no extra requests.

## Privacy and security

- Only one Google account can use the app. Every request carries a Google sign-in token that the server checks with
  Google, together with the app's own client id; anything else is refused.
- A sign-in lasts 7 days on a device. *Sign out on all devices* ends every session at once.
- This repository and the website contain code only: no data, no secrets. The server address and Google client id in
  `config.js` are public by design.
- The Sheet, the backups and the backup repository are private.
- Entries are validated on the server (types, lengths, allowed values), and text from the data is never inserted as HTML.

## Backups

- Monthly by default, and on demand from Settings.
- Each run writes a full snapshot (with a checksum) and one CSV per tab to a private Google Drive folder, then reads it
  back to verify it. A copy outside Google is committed to a private GitHub repository when anything changed, so its
  history is a version history.
- A failed or overdue backup is flagged in Settings and by e-mail (the e-mail contains no financial data).
- Restoring builds a **new** spreadsheet and checks every cell against the backup; it never overwrites the live data.
  A restore rehearsal has been done.

## What has been built

| When | What |
|---|---|
| Nov 2026 | Moved from the old spreadsheet: a migration that reconciles every month with the old sheet; the server; the app; went live. |
| 29 Nov 2026 | Backups live (Drive and a private GitHub repository) and a restore rehearsal. |
| 3 Dec 2026 | Redesign: Summary health snapshot, net worth, spending breakdown, loaders on every action, light and dark themes. |
| Dec 2026 | Speed: measured on the phone, then fewer requests in a row, screens kept in memory, and a short server cache of the small tabs. |
| Dec 2026 | Last expense date on Summary; saving after switching apps fixed; a 7-day sign-in instead of signing in again and again. |
| 14 Dec 2026 | Earlier years imported, so the investment figures cover the whole history. |
| Dec 2026 | One tab per financial year, start and reopen a year from Settings; closed years are read-only. |
| Dec 2026 | Investment KPIs: XIRR, gain this year, earnings by financial year. |
| 20 Dec 2026 | Pace check on everyday spending; clearer Performance labels; Settings folded into sections with Everyday merged into Categories; budget vs invested bars. |
| 21 Dec 2026 | Every investment type follows the Investment group; sold and bought-again holdings; portfolio chart (6 months, 1 year, all). |
| 23 Dec 2026 | Extra amount: a finished month's leftover budget counts as extra, and an overspend comes out of it. |

## In the pipeline

Ideas recorded for later. None is being built now.

| Idea | Notes |
|---|---|
| New version picked up at once | After publishing, the phone can keep old files for up to 10 minutes. Adding a version to each file name would fix that, together with a version label in Settings. |
| Faster screens, phase 2 | Load the next and previous month ahead of time; cache entries on the server. Waiting until the app feels slow again. |
| Offline entry | Save entries without a connection and send them later. |
| "How this is calculated" hints | Short explanations under figures such as Extra amount, pace and XIRR. |
| Smaller ideas | Last expense date per account; a warning after several days with no expense; narrower Google permissions. |

## About this repository

This repository is the published copy of the app (what GitHub Pages serves). The source, tests and documentation live
in a separate private project; this README and its screenshots are generated there and published with each release.

- Tests: 146 logic tests, 169 server tests and 60 browser checks at phone size (headless Chrome against the real server
  code running locally on test data). They run before every release.
- Screenshots: taken by a script from the app running locally on a generated, made-up data set.

*Last updated: 26 December 2026.*
