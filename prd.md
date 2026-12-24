# PRD: Agency Content & Client Management System

**Version:** 1.0
**Date:** 24 December 2026
**Users:** One digital marketing agency (15+ clients, 12+ team members)
**Type:** Web app for phone and laptop

> Items marked **[Assumption]** are defaults chosen while writing this PRD. Section 16 lists the ones the owner should confirm.

---

## 1. Problem

The agency makes graphics, reels and carousels for each client. Today:

- Each client has a separate content calendar sheet, edited by hand.
- Content is sent to the client's WhatsApp group. The client approves there, and a team member then updates the sheet.
- The sheet has only one tick box, so nobody can see whether a post is being designed, waiting for the client, or approved.
- Client start dates, end dates and payments are in another sheet with no amounts, so the balance due is unknown.
- HR and the social manager control the sheets. The owner has to ask them for information.

## 2. Goal

One system where **the team updates its work once, and the owner sees every client's content, approvals, month end and payments without asking anyone.**

### Success measures

| Measure | Target |
|---|---|
| Changing a post's status | 1 tap from any list, 2 taps at most |
| Owner checking all clients | One screen, no sheet requests |
| Active clients with a price, cycle dates and payment status | 100% |
| Setting up a new client with a month of empty slots | Under 3 minutes |
| Clients managed outside the system after rollout | 0 |

## 3. Scope

### In Version 1
- Login, team members and roles
- Clients, packages and monthly cycles
- Content calendar (table, calendar and board views)
- Post workflow, comments, versions and history
- WhatsApp share button and client approval link
- Owner dashboard
- Payments and renewals
- My Tasks
- Import from Excel
- In-app notifications

### Not in Version 1
- Automatic posting to Instagram or Facebook
- Reading or sending WhatsApp group messages automatically
- AI captions or calendar ideas
- GST invoices or online payment collection
- Salary, attendance or leave
- Native Android/iOS apps
- Selling the system to other agencies (the data model allows for it later)

## 4. Roles and permissions

A person can have more than one role; their permissions add together.

| Action | Owner | HR | Social Manager | Creator |
|---|:-:|:-:|:-:|:-:|
| Owner dashboard | Yes | No | No | No |
| View prices, payments and balances | Yes | Yes | **No** | **No** |
| Record payments | Yes | Yes | No | No |
| Edit or void payments | Yes | No | No | No |
| Set package price | Yes | Yes | No | No |
| Add or edit client profile | Yes | Yes | Yes | No |
| View cycle dates and post counts | Yes | Yes | Yes | Assigned clients |
| Renew, pause or stop a client | Yes | No | No | No |
| Create, edit and assign posts | Yes | No | Yes | No |
| Work on posts | Yes | No | Yes | Assigned posts |
| Mark client approval | Yes | No | Yes | No |
| Mark as posted | Yes | No | Yes | No |
| Import content calendar | Yes | No | Yes | No |
| Import payments | Yes | Yes | No | No |
| Manage team and roles | Yes | No | No | No |

- **Creator** means a designer, video editor or caption writer. Job title is a separate text field.
- **Client** is not a login role. Clients only use approval links.
- Hidden financial data must be blocked by the database, not just hidden in the interface.

## 5. Key concepts

### 5.1 Client cycle
Each client has its own monthly cycle, such as 12 Nov to 12 Dec. It is **not** the calendar month.

- `end_date` is the renewal date and the first day of the next cycle.
- A post belongs to a cycle when `start_date <= publish_date < end_date`.
- Example: for a cycle of 30 Nov to 30 Dec, a post on 31 Dec belongs to the next cycle.
- Store the client's original `billing_day`. For a client on day 30: 30 Jan → 28 Feb → 30 Mar. A short month must not permanently change the day.
- Cycles for one client must not overlap.

### 5.2 Package
How many posts of each type the client gets per cycle, plus the price. When a cycle is created, the package is **copied** into it, so later package changes don't alter old cycles.

### 5.3 Post statuses

| Status | Meaning |
|---|---|
| `idea` | Empty slot or topic only |
| `in_progress` | Creator is working |
| `internal_review` | Ready for the manager to check |
| `sent_to_client` | Waiting for the client |
| `changes_needed` | Manager or client asked for a change |
| `approved` | Client approved |
| `posted` | Published |
| `cancelled` | Not being made; excluded from progress |

**Allowed changes**

| From | To | Who |
|---|---|---|
| `idea` | `in_progress` | Assigned creator, manager, owner |
| `in_progress` | `internal_review` | Assigned creator, manager, owner |
| `internal_review` | `sent_to_client`, `changes_needed` | Manager, owner |
| `sent_to_client` | `approved`, `changes_needed` | Manager, owner, or client by link |
| `changes_needed` | `in_progress` | Assigned creator, manager, owner |
| `approved` | `posted` | Manager, owner |
| Any except `posted` | `cancelled` | Manager, owner |

- Manager and owner may jump to any status to correct a mistake. The history marks this as a manual correction.
- `changes_needed` requires a comment.
- `posted` asks for the live post link, but it can be skipped.
- Changing the creative or caption after `approved` returns the post to `internal_review`, after a warning.

### 5.4 Calculated flags
Calculate these; don't let users set them. All dates use `Asia/Kolkata`.

| Flag | Rule |
|---|---|
| **Late** | `publish_date` is before today and status is not `posted` or `cancelled` |
| **At risk** | `publish_date` is today or within 2 days, and status is not `approved`, `posted` or `cancelled` |
| **Client waiting long** | `sent_to_client` for more than 24 hours |
| **Ending soon** | Active cycle ends within 7 days |
| **Not updated** | Client has late or at-risk posts and no post activity for 3 days |

### 5.5 Payment status

`balance = cycle price - discount - total of non-void payments`

Check in this order:

1. No price → **Price not set**
2. Balance is 0 or less → **Paid** (show any extra amount as credit)
3. Balance above 0 and due date passed → **Overdue**
4. Some money received → **Part paid**
5. Otherwise → **Due**

Always show the amount received and the balance beside the status. An overdue client may have paid part of the amount.

## 6. Main user flows

### 6.1 Add a client
1. Enter name, logo, contact person, phone and platforms.
2. Enter posts per type, such as 8 posts, 4 reels and 1 carousel.
3. Enter the start date. The end date is filled automatically and can be edited.
4. Owner or HR enters price, advance and due date. If a manager creates the client, this step is hidden and the owner sees **Price not set**.
5. The system creates the first cycle and its empty slots, spread across the cycle and avoiding Sundays **[Assumption]**.
6. The manager drags slots to change dates and assigns people.

### 6.2 Make and approve content
1. Creator opens **My Tasks** and starts a post.
2. Creator adds a preview image or Google Drive link and taps **Ready**.
3. Manager checks it and taps **Send to client**.
4. WhatsApp opens with a prepared message and approval link. The manager selects the client's group and sends it.
5. The client either:
   - replies in WhatsApp, and the manager taps **Approved** or **Changes needed**; or
   - opens the link and responds there, and the status updates automatically.
6. After publishing, the manager taps **Posted**.

The manager can select several posts and send them in one message with one link.

### 6.3 Record a payment
1. HR opens the client and taps **Add payment**.
2. HR enters amount, date, method (UPI, bank, cash, cheque or other), and optional reference and note.
3. Balance and status update immediately.

Payments are never deleted. The owner can void one with a reason.

### 6.4 Month end
1. Seven days before the end date, the system creates a **draft** next cycle with its empty slots.
2. The client appears under **Ending soon** on the owner dashboard.
3. The owner chooses:
   - **Renew:** confirms the draft. Package, price and dates can be edited first.
   - **Pause:** no new cycle until resumed.
   - **Stop:** client moves to Inactive; history is kept.
4. If there is no decision by the end date, show **Renewal not decided** at the top of the dashboard. Do not create a charge automatically.
5. Unfinished posts stay in the old cycle as pending work. The manager can move them to the next cycle.
6. An unpaid balance stays on the old cycle and still counts in the client's total due.

## 7. Screens

### 7.1 Owner dashboard (`/dashboard`)

**Summary cards:** active clients, late posts, waiting for client, cycles ending in 7 days, total amount due. Tapping a card filters the client table.

**Needs attention**, in this order:
1. Renewal not decided
2. Overdue payments
3. Late posts
4. Ending soon
5. At-risk posts
6. Price not set
7. Not updated

**Client table**

| Column | Example |
|---|---|
| Client | Sample Clinic |
| Content | 9 of 14 posted |
| Waiting for approval | 2 |
| Late | 1 |
| Month ends | 6 days (30 Dec) |
| Payment | Part paid, ₹10,000 due |
| Last updated | 2 hours ago, by Sara |

Search, sort and filter are available. On phones, each row becomes a card. Tapping a client opens its page.

### 7.2 Clients (`/clients`, `/clients/[id]`)
Client page tabs:
- **Content:** current cycle, with a selector for older cycles
- **Payments:** owner and HR only
- **Details:** contacts, platforms, package, WhatsApp group name, brand colours, logo and Drive folder
- **Activity:** changes with name and time. Financial changes are visible only to owner and HR.

### 7.3 Content calendar
- **Table:** looks like the existing sheet, with inline editing and quick status buttons. Default on laptop.
- **Calendar:** month view with drag to change date.
- **Board:** one column per status, with drag between columns.
- Filters: client, person, post type, status, date and late only.
- Bulk actions: assign, change status, change date and send to client.
- Managers can view all clients together.

### 7.4 Post
Client, publish date, type, topic, caption, platforms, assigned person, internal due date, preview, Drive link, live link, status, versions, comments and history.

### 7.5 My Tasks (`/my-tasks`)
Default page for creators. Sections: **Changes needed**, **Late**, **Today**, **Next 7 days**, **Waiting for review**. Each card has one main action button.

### 7.6 Payments (`/payments`)
Owner and HR only. Every cycle with price, received, balance, due date and status. Filters by status, client and month; export to Excel.

### 7.7 Client approval page (`/a/[token]`)
- No login; designed for phones.
- Shows agency name, client name, and the posts included in the link.
- Each post shows the preview or video link, caption and publish date, with **Approve** and **Request changes**.
- **Request changes** requires a comment. The client enters their name once.
- Never shows internal comments, prices, team tasks or other clients.
- Shows a clear message if the link has expired or the post was already answered.

### 7.8 Import (`/import`) and Team (`/team`)
Described in sections 9 and 4.

## 8. WhatsApp sharing

Use a share link: `https://wa.me/?text=<encoded message>`. The user chooses the group. No WhatsApp API is needed.

Default message, editable before sending:

```text
Hello {client_name} team,
{count} post(s) are ready for your approval:
{approval_link}

You can approve on the link or reply here.
```

- This link carries text only. Files must be attached in WhatsApp by hand if needed.
- Opening WhatsApp does not prove the message was sent. After returning, ask **"Did you send it?"** Change status to `sent_to_client` only on **Yes**.

## 9. Excel import

Accept `.xlsx` and `.csv`. Recommend `.xlsx`, because CSV loses hyperlinks. Google Sheets can be downloaded as `.xlsx`.

**Steps:** upload → choose sheet tab → match columns → preview with errors → confirm. Nothing is saved before confirmation. The whole import succeeds or fails together.

### 9.1 Content sheet

| Sheet column | Goes to | Rule |
|---|---|---|
| `DAY` | Ignored | Calculated from the date |
| `DATE` | `publish_date` | Detect format; user confirms day/month order in preview |
| `POST TYPE` | `type` | Remove spaces. `Holiday` or blank: skip, unless the row has content, then show for review |
| `CONTENT` | `topic` | |
| `POST LINK` | `live_url` | Read the cell's **hyperlink**, not only its text (such as "1 Dec") |
| `CREATED BY` | `assignee` | Remove spaces; match to a team member or leave unassigned |
| `UPDATE` | `status` | `TRUE` → `posted`; `FALSE` → `idea` **[Assumption]** |

- Place each post in the cycle matching its date. If none matches, show it in the preview so the user can create a cycle or skip the row.
- Flag a possible duplicate when client, date, type and topic match an existing post.

### 9.2 Payment sheet

| Sheet column | Goes to |
|---|---|
| `Client Name` | Match an existing client or create one |
| `Starting Date`, `End Date` | Cycle dates |
| `Payment Recive Date` | Payment date; user must enter the amount |
| `Advance Payment` | Amount, or a percentage of price |
| `Advance payment date` | Advance payment date |

- Ignore merged month headings such as `NOVEMBER`, and blank rows.
- The current sheet has no price. The preview must let the user enter one per client. A percentage advance cannot be saved as a payment without a price.

## 10. Notifications

In-app only in Version 1, with an unread count.

| Event | Who is notified |
|---|---|
| Post assigned | Assigned creator |
| Post ready for review | Social managers |
| Changes needed | Assigned creator |
| Client responds by link | Social managers and assigned creator |
| Post becomes late | Assigned creator and social managers |
| Cycle ends in 7 days, and again in 1 day | Owner |
| Payment becomes overdue | Owner and HR |

Do not send the same notification twice for the same event.

## 11. Data model

PostgreSQL. Every table has `id uuid`, `agency_id uuid`, `created_at` and `updated_at`. Money is stored as **integer paise**, never as a decimal float.

| Table | Main fields |
|---|---|
| `agencies` | name, logo_url, timezone (`Asia/Kolkata`). No `agency_id` |
| `profiles` | user_id, full_name, job_title, phone, is_active |
| `user_roles` | profile_id, role (`owner`, `hr`, `manager`, `creator`) |
| `clients` | name, logo_url, contact_name, contact_phone, whatsapp_group_name, platforms[], brand_colors[], drive_folder_url, billing_day, status (`active`, `paused`, `inactive`) |
| `package_items` | client_id, post_type, quantity |
| `client_billing` | client_id, default_price_paise, default_due_days |
| `cycles` | client_id, start_date, end_date, status (`draft`, `active`, `completed`), renewal_decision (`pending`, `renew`, `pause`, `stop`) |
| `cycle_items` | cycle_id, post_type, quantity |
| `cycle_billing` | cycle_id, price_paise (nullable), discount_paise, due_date |
| `payments` | cycle_id, amount_paise, paid_on, kind (`advance`, `regular`), method, reference, note, recorded_by, voided_at, voided_by, void_reason |
| `posts` | client_id, cycle_id, type (`post`, `reel`, `carousel`, `story`, `other`), topic, caption, platforms[], publish_date, internal_due_date, assignee_id, status, status_changed_at, live_url, current_version_id |
| `post_versions` | post_id, version_no, preview_path, asset_url, caption, created_by |
| `post_comments` | post_id, author_id (nullable), client_name (nullable), body, is_internal |
| `approval_links` | client_id, token_hash, expires_at, revoked_at, created_by |
| `approval_link_posts` | link_id, post_id, version_id, decision (`pending`, `approved`, `changes_needed`), client_name, comment, decided_at |
| `notifications` | recipient_id, type, entity_id, dedupe_key (unique), read_at |
| `activity_log` | actor_id (nullable), actor_label, entity_type, entity_id, client_id, action, old_value, new_value, is_financial |

**Why billing tables are separate:** PostgreSQL row-level security controls rows, not columns. Keeping prices outside `clients` and `cycles` lets managers read cycle dates without reading prices.

**Constraints**
- `cycles.end_date > start_date`; no overlapping cycles per client.
- `payments.amount_paise > 0`; discount cannot exceed price.
- `post_versions` is unique on `(post_id, version_no)`.
- A client response applies only to the version in the link. If a newer version exists, ask the client to open the new link.

## 12. Security

- Accounts are created by owner invitation only. No public sign-up.
- Turn on row-level security for every table, and filter by `agency_id`.
- `client_billing`, `cycle_billing`, `payments` and financial activity rows are readable only by `owner` and `hr`.
- Creators can read only posts assigned to them and basic details of those clients.
- Creators may change only allowed fields and statuses. Do this through server functions, not direct table updates.
- Approval tokens: at least 32 random bytes, only the hash stored, 14-day expiry **[Assumption]**, revocable and rate-limited.
- The approval page reads data through a server function that returns only permitted fields.
- Never expose the Supabase service-role key in browser code.
- Deactivated members lose access immediately; their past work stays.
- Set up daily database backups and test a restore before launch.

## 13. Technical requirements

| Area | Choice |
|---|---|
| Framework | Next.js (App Router), TypeScript in strict mode |
| Styling | Tailwind CSS, shadcn/ui |
| Database, login, storage, live updates | Supabase |
| Validation | Zod, on both client and server |
| Tables and drag/drop | TanStack Table, dnd-kit |
| Excel | A maintained `.xlsx` library that can read cell hyperlinks |
| Daily job | Supabase Cron |
| Tests | Vitest and Playwright |

- **Files:** upload preview images up to 5 MB to private storage and use signed URLs. Keep videos and source files in Google Drive and save the link. Drive files must be shared as "anyone with the link" for clients to open them; show this reminder beside the field.
- **Speed:** main screens load within 2 seconds on a normal 4G connection with 50 clients and 10,000 posts.
- **Live updates:** a status change appears for other users within 5 seconds.
- **Screens:** works from 360 px wide. Tap targets are at least 44 px.
- **Accessibility:** status uses text as well as colour; all main actions work by keyboard.
- **Editing conflicts:** if someone else changed a post first, warn the user instead of silently overwriting.
- **Daily job (00:15 IST):** create draft cycles, activate confirmed cycles, complete ended ones and create date-based notifications. Running it twice must not create duplicates.
- **Formats:** Indian currency style (`₹1,25,000`) and dates such as `24 Dec 2026`.
- **Language:** simple English. Keep text in one place so Hindi can be added later.

## 14. Acceptance criteria

**Access**
- [ ] A manager calling the API directly cannot read any price or payment.
- [ ] A creator cannot open or change a post assigned to someone else.
- [ ] An approval link shows only the posts included in it.

**Clients and cycles**
- [ ] A client starting 12 Nov gets a cycle ending 12 Dec; a post on 12 Dec belongs to the next cycle.
- [ ] A day-30 client moves 30 Jan → 28 Feb → 30 Mar.
- [ ] A package of 8 posts, 4 reels and 1 carousel creates exactly 13 slots.
- [ ] Running the daily job twice creates only one draft cycle.

**Content**
- [ ] A status can be changed in one tap from the table, board and My Tasks.
- [ ] A post dated yesterday and not posted appears as late on the owner dashboard.
- [ ] `changes_needed` cannot be saved without a comment.
- [ ] Editing an approved caption returns the post to internal review.
- [ ] Every status change records who, when, old value and new value.

**Payments**
- [ ] Price ₹20,000 with ₹10,000 received shows **Part paid, ₹10,000 due** before the due date and **Overdue, ₹10,000 due** after it.
- [ ] A voided payment no longer reduces the balance but stays in history.
- [ ] A client with no price shows **Price not set**, never **Paid**.

**Import**
- [ ] Holiday and empty rows do not become posts.
- [ ] Hyperlinks behind text such as "1 Dec" are saved as real URLs.
- [ ] An import with an unresolved error saves nothing.

## 15. Build phases

Finish and test each phase before starting the next.

| Phase | Build | Done when |
|---|---|---|
| **1. Foundation** | Project, login, team, roles, database, security rules | Role tests pass, including direct API calls |
| **2. Clients** | Clients, packages, cycles, slot creation | A new client gets the right cycle and slots |
| **3. Content** | Posts, workflow, table, calendar, board, My Tasks | A post can go from idea to posted |
| **4. Payments** | Billing, payments, renewals, daily job | Balance and month-end criteria pass |
| **5. Owner dashboard** | Cards, attention list, client table | Owner sees all clients on one screen |
| **6. Approval** | WhatsApp share, approval links, versions | A client can respond from a phone |
| **7. Import and alerts** | Excel import, notifications, export | Existing sheets import correctly |
| **8. Rollout** | Trial with 2–3 clients, fixes, move everyone | Old sheets are read-only |

**Demo data:** use invented clients, people and amounts. Do not put real client or payment data in code or test files.

## 16. Questions for the owner

Development can start using the defaults.

| # | Question | Default |
|---|---|---|
| 1 | When is payment due? | On the cycle start date |
| 2 | Does a tick in the `UPDATE` column mean posted? | Yes |
| 3 | Can HR see and record all payments? | Yes |
| 4 | Can the social manager see any payment information? | No |
| 5 | Do unused posts carry into the next cycle? | Only if the manager moves them |
| 6 | Is Sunday always a holiday? | Yes, but posts can be placed there by hand |
| 7 | Who marks posts as posted? | Social manager |
| 8 | Do festival posts count toward the package? | Yes |

## 17. Later versions

- **Version 2:** WhatsApp/email reminders, festival calendar, monthly client PDF report, workload report, invoices
- **Version 3:** AI caption and topic ideas, Instagram/Facebook publishing, performance reports, support for multiple agencies

---

## Appendix: Starter prompt for your IDE

```text
Read PRD.md fully before writing code. Build only Phase 1 from section 15.

First, show me a short plan: folder structure, database migrations, security
rules and tests. Wait for my approval before coding.

Rules:
- Follow the roles in section 4 and security rules in section 12 exactly.
- Enforce permissions in the database, not only in the interface.
- Use invented demo data only.
- Do not add features listed as out of scope.
- If the PRD is unclear, ask me instead of guessing.
- When finished, run the tests, show the results, and list anything incomplete.
```

For each later phase, start a new chat and change the phase number.
