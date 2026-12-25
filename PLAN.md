# Build Plan: Agency Content & Client Management System

Based on [prd.md](prd.md), version 1.0. Status: **Phases 1 to 7 are built, and the app is live on the owner's VPS at https://schedule.187-53-143-18.sslip.io. Left: the first owner account, a backup copy outside the VPS, the logo, and the rollout with real clients.**

## 1. What we are building

One web app that replaces the content sheets and the payment sheet.

- **The team** updates each post once, in one tap.
- **Clients** approve posts from a WhatsApp link, without a login.
- **HR** records payments, and the system works out the balance.
- **The owner** opens one screen and sees every client's content, approvals, month end and dues without asking anyone.

If a choice comes up during the build, the option that means less typing for the team and fewer questions from the owner wins.

## 2. How we will work

1. One phase at a time, in order. Each phase includes its database, screens and tests.
2. A phase is finished only when its "Done when" list passes. You then try it and approve the next one.
3. Permissions are enforced in the database first, then reflected in the screens.
4. Only invented demo data is used until rollout.
5. Nothing from the PRD's "Not in Version 1" list is added.

## 3. Architecture

Everything runs on the Hostinger VPS (KVM 2, Ubuntu 24.04 with Docker). No paid outside service is needed.

```text
Phone / laptop browser
        |  HTTPS
Hostinger VPS
  1. Nginx         HTTPS and routing (already on the VPS; we add one site to it)
  2. Next.js app   screens, backend, login, live updates, daily job
  3. PostgreSQL    all data; not reachable from the internet
  + private folder for preview images, nightly backup
```

This replaces Supabase from PRD section 13. Supabase can be self-hosted, but it runs around ten services; this needs three. The PRD's features and security rules stay the same:

| PRD used Supabase for | We use instead |
|---|---|
| Database and row-level security | PostgreSQL with the same row-level security. The app connects as a restricted user that cannot bypass it |
| Login | Login built into the app, with secure cookies and hashed passwords. Sessions are stored in the database, so deactivating a member works immediately |
| Image storage | Private folder on the VPS, served only after a permission check or with a valid approval link |
| Live updates | PostgreSQL notifications, passed to the browser by the app |
| Daily job | Scheduled inside the app at 00:15 IST, with a database lock so it cannot run twice |
| Direct API calls in the access tests | Calls to the app's API, plus direct queries as each role in the database |

| Part | Choice |
|---|---|
| App | Next.js App Router, TypeScript strict, Tailwind, shadcn/ui |
| Data changes | Database functions that check role, allowed status change and edit conflicts, then write history in the same transaction |
| Excel | SheetJS from its official source (the copy on npm is outdated). Reads cell hyperlinks |
| Tests | Vitest for rules and role access, Playwright for full flows on phone and laptop sizes |

## 4. Phases

### Phase 1: Foundation
**Build**
- Project setup, Git, environment files, design basics (colours, type, status badges, phone and laptop navigation)
- All tables, constraints and security rules from PRD sections 11 and 12
- Login, owner invitations, password reset, deactivating a member
- Team screen (`/team`) with multiple roles per person
- Demo data

**Done when**
- [x] A manager calling the API directly cannot read any price or payment
- [x] A creator cannot open or change someone else's post
- [x] Every role is tested against every table, by direct API call
- [x] A deactivated member loses access immediately
- [x] There is no public sign-up

### Phase 2: Clients and cycles
**Build**
- Client list, client page (Details and Activity tabs) and step-by-step Add Client form
- Packages, cycle date calculation, slot creation spread across the cycle, avoiding Sundays
- Price step visible only to owner and HR

**Done when**
- [x] 12 Nov start gives a 12 Dec end; a post on 12 Dec belongs to the next cycle
- [x] Day-30 client moves 30 Jan → 28 Feb → 30 Mar
- [x] 8 posts + 4 reels + 1 carousel creates exactly 13 slots
- [x] The database rejects overlapping cycles
- [x] A new client can be set up in under 3 minutes

### Phase 3: Content workflow
**Build**
- Post page with comments, preview upload, versions and history
- Table, calendar and board views with filters and bulk actions
- My Tasks for creators
- Status rules, manual corrections, late and at-risk flags, live updates, edit-conflict warning

**Done when**
- [x] A post goes from idea to posted
- [x] Status changes in one tap from table, board and My Tasks
- [x] `changes_needed` cannot be saved without a comment
- [x] Editing an approved caption or creative returns the post to internal review
- [x] Every status change records who, when, old value and new value
- [x] Another user sees a change within 5 seconds

### Phase 4: Payments and month end
**Build**
- Payments tab and `/payments`, add payment, void with reason, discounts
- Payment status and balance calculation
- Draft next cycle, and Renew, Pause and Stop
- Daily job at 00:15 IST

**Done when**
- [x] ₹20,000 price with ₹10,000 received shows Part paid before the due date and Overdue after it, with ₹10,000 due both times
- [x] A voided payment stops counting but stays in history
- [x] No price shows "Price not set", never "Paid"
- [x] Running the daily job twice creates only one draft cycle
- [x] No charge is created without a renewal decision

### Phase 5: Owner dashboard
**Build**
- Summary cards that filter the table
- Needs Attention list in the PRD's order
- Client table with search, sort and filter; cards on phones

**Done when**
- [x] The owner sees all clients on one screen
- [x] A post dated yesterday and not posted shows as late
- [x] Loads within 2 seconds on simulated 4G with 50 clients and 10,000 posts

### Phase 6: Client approval
**Build**
- Send to Client for one or many posts, with an editable WhatsApp message and "Did you send it?"
- Approval page (`/a/[token]`) designed for phones
- Link expiry, revoking, rate limit and version check

**Done when**
- [x] A client can approve or request changes from a phone, without a login
- [x] A link shows only its own posts, and never prices, internal comments or other clients
- [x] Expired, revoked, already answered and outdated links each show a clear message
- [x] Opening a link never approves anything by itself (WhatsApp opens links to build previews)

### Phase 7: Import and alerts
**Build**
- Content and payment import: upload, choose tab, match columns, preview, confirm
- Notifications with unread count
- Payments export to Excel

**Done when**
- [x] Holiday and empty rows do not become posts
- [x] Links behind text such as "1 Dec" are saved as real URLs
- [x] An import with an unresolved error saves nothing
- [x] The real content workbook imports in one go (16 tabs, 400 posts). The payment sheet is still to be tested
- [x] The same event never notifies twice

### Phase 8: Go live and rollout
**8a. Deploy to Hostinger**
- Full test run, security review and accessibility check
- The VPS is shared with other live apps: use separate containers, network, database and memory limits, and do not change server-wide settings or other apps without the owner's approval
- Build the app image off the VPS, so the build does not slow the other apps
- Install the app, connect the domain, turn on HTTPS and automatic restart
- Create the production database, with nightly backups and a tested restore
- Send an encrypted copy of each backup off the VPS
- Test every role on the live link

**8b. Rollout**
- Trial with 2–3 clients, then fix what the team finds
- Import the remaining clients, then make the old sheets read-only

**Done when**
- [x] The live HTTPS link works on phone and laptop for every role (tested with invented people, then erased)
- [x] A backup has been restored successfully
- [ ] An encrypted copy of each backup is kept outside the VPS (needs a place chosen by the owner)
- [ ] All active clients are in the system with price, dates and payment status

## 5. Gaps found in the PRD

The PRD does not fully settle these. I will use the default unless you change it.

| # | Gap | Default |
|---|---|---|
| 1 | Invitations need an email service, which the PRD does not mention | The owner copies an invite link and sends it on WhatsApp. Password resets work the same way |
| 2 | A client may approve before the manager taps "Yes, sent" | Accept the answer; it proves the message arrived |
| 3 | Only editing after `approved` is covered, not editing while the client is reviewing | Same rule: back to internal review, and the old link says a newer version is coming |
| 4 | Payment is due on the cycle start date, so a new client shows Overdue the next day | Keep the PRD default, with adjustable due days per client |
| 5 | Unticked rows in old sheets become `idea`, so past ones would all show as Late | The import preview asks what to do with past unticked rows: posted, cancelled or keep as pending |
| 6 | Posts belong to a cycle by date, so moving one to the next cycle needs a new date | Ask for the new date when moving |
| 7 | A post could be dragged to a date that has no cycle | Block it and explain why |
| 8 | What happens to work when there is no renewal decision by the end date | The old cycle closes and the draft stays workable, but no charge applies until the owner renews |
| 9 | What happens to the draft cycle on Pause or Stop | Empty slots are removed. If work has started, the owner is asked first |
| 10 | The billing day after a paused client resumes | The owner picks a new start date, which becomes the billing day |
| 11 | HR may see post counts, but post content is not mentioned | HR sees counts and dates only |
| 12 | Who may give a discount | Owner and HR, same as price. Always recorded in history |

**Decided by the owner on 24 Dec 2026:** Owner and Manager are one role, shown as "Owner / Manager", with full access. "Social manager" stays as a separate, limited role that cannot see prices.

**Chosen in Phase 2:** when a client is added part-way through a month, slots are placed from today, so none start out late.

**Chosen in Phase 4:** a decision to pause or stop takes effect when the current month ends. The package and price entered when renewing become the client's usual ones. Work already started for a next month that is then cancelled moves to the last month as Cancelled, so nothing is lost.

I will also use all eight defaults in PRD section 16.

## 6. Main risks

| Risk | How we handle it |
|---|---|
| Prices leak to the wrong role | Separate billing tables, database rules and direct API tests from Phase 1 |
| The team goes back to the sheets | One-tap updates, a table view that looks like the sheet, a small trial first |
| Real sheets are messier than the PRD describes | Test with copies of your sheets in Phase 7, kept out of the code |
| The VPS fails and takes app and data with it | Nightly backups, with a copy kept off the VPS |
| Other software already on the VPS is disturbed | Check what is running first; keep this app in its own containers and network |
| Wrong dates because of time zones | All date rules use `Asia/Kolkata`, with month-end tests |

## 7. What is needed from you

| When | What |
|---|---|
| **Done** | SSH key added; login to the VPS confirmed |
| **Phase 1** | Agency name, logo and brand colours (placeholders until then) |
| **Phase 7** | Copies of one content sheet and the payment sheet |
| **Phase 8** | Optional: your own domain or subdomain. Without one we use a free address like the other apps, such as `schedule.187-53-143-18.sslip.io`. Also a place for off-server backups, such as Google Drive |

**Do not put passwords or private keys in chat or in this project's documents.** The VPS is accessed with an SSH key made for this project. Production secrets are generated on the VPS and stay there. Local ones go in a settings file that Git ignores.
