<p align="center">
  <img src="public/logos/krave-logo.png" width="96" alt="Krave logo">
</p>

<h1 align="center">Krave</h1>

<p align="center">
  A dine-in ordering system for a restaurant. Guests join their table from their phones, order together, split the bill, and follow their order live.<br>
  Staff run the kitchen display, floor board, cashier desk, and admin console from the same system.
</p>

<p align="center">
  <a href="https://krave.ahmedhesham.workers.dev">Live site</a>
</p>

## The problem

Dine-in service in a busy restaurant tends to break down in the same places:

- **No table when you arrive.** Guests show up not knowing whether a table is free, and wait at the door.
- **Waiting to order.** Guests wait for a waiter to bring the menu, take the order, and come back for changes.
- **Ordering as a group.** Each person orders separately, so the waiter takes the same table's order again and again.
- **Lost or misheard orders.** Handwritten tickets and spoken orders reach the kitchen late, incomplete, or wrong, and allergies get missed.
- **Splitting the bill.** A group ends the meal doing math at the table, and the cashier settles several partial payments by hand.
- **Waiting for the bill.** At the end of the meal, guests wait again for the check, then for the card machine or change.
- **No visibility.** Guests don't know where their food is, and the kitchen, cashier, and manager each see a different picture of the floor.
- **A floor run on memory.** The host juggles free tables, seated parties, and which bookings have arrived by memory, so a booked party waits at the door while a table sits empty.
- **One-language menus.** Many menus come in one language only, while guests in Egypt may prefer English or Arabic.

## How Krave solves it

| Problem | What Krave does |
| --- | --- |
| No table when you arrive | The floor plan shows which tables are open right now, and guests can book a table ahead of time — online, or by phone with the cashier. |
| Waiting to order | Guests pick their table on the floor plan from their own phones and join with the table's four-digit PIN. Anyone already seated can share a QR invite, on screen or printed as a card, so friends join with one scan. |
| Ordering as a group | Everyone at the table adds to one shared table bag, so the order goes in once, together. |
| Lost or misheard orders | Paid orders go straight to the kitchen display with every option and allergy note. Prices are calculated on the server. |
| Splitting the bill | At checkout the group chooses: one person pays for the table, each pays for their own items, or the bill is split evenly. |
| Waiting for the bill | Each guest pays their share from their own phone, by card or at the cashier desk, whenever they are ready. |
| No visibility | Guests follow their order live, from received to ready. The kitchen, cashier, and admin screens update in real time. |
| A floor run on memory | The floor board (`/floor`) follows every table live, alerts on incoming bookings, and lets floor staff move a party to another table or mark a table cleared. |
| One-language menus | The site works in English and Egyptian Arabic, with a right-to-left layout in Arabic. |

## Who uses it

| Role | Screen | What they do |
| --- | --- | --- |
| Guest | Menu, table, tracking | Browse the menu, join a table with just a name, order, pay a share, track the order, and book a table. No account needed. |
| Signed-in guest | The same, plus Account (`/account`) | Everything above, plus saved favorites, order history and receipts, their bookings, a profile photo, and reviews of dishes they paid for |
| Kitchen | Kitchen display (`/kds`) | See paid tickets as they arrive, each with a timer since it landed, filter by station, fire them, bump them when ready, recall the last bump, and mark dishes sold out; if a tap is refused (already served, cancelled, unpaid), the screen says why |
| Floor | Floor board (`/floor`) | Follow live tables and incoming booking alerts, move a seated party to another table, mark tables cleared, and see arriving booking names (without guest phone numbers or emails) |
| Cashier | Cashier desk (`/cashier`) | Confirm payments made at the counter (cash or card), take phone bookings and look them up when the guest arrives, check in guests with a booking, search orders, and view receipts |
| Admin | Admin console (`/admin`) | Manage the menu (including uploading dish photos) and sold-out items, change staff roles and sign a staff member out of all devices, manage reservations, retry a refund that failed, review the audit log, and see today's orders and revenue |

Signing in is optional for guests. Staff sign in and are sent to the screens for their role, and each role can use only its own screens; the server checks this on every request.

Krave is the restaurant. **FlameLink** is the name of the ordering platform behind it, which is why the staff portal and kitchen display carry the FlameLink name.

## How it works

Here is one full visit, from opening the website to leaving the table. The notes under it add what the diagram leaves out.

```mermaid
sequenceDiagram
    autonumber
    participant G as Guests' phones
    participant CF as Cloudflare
    participant CX as Convex
    participant S as Stripe
    participant C as Cashier
    participant K as Kitchen

    G->>CF: Open the website
    CF-->>G: Send the app
    G->>CX: Load the menu and floor plan
    G->>CX: First guest opens a table
    CX-->>G: Table PIN (4 digits)
    Note over G: Friends join with the PIN or a QR invite
    G->>CX: Everyone adds dishes to one bag
    CX-->>G: Bag updates live on every phone
    G->>CX: Check out and pick a split
    Note over CX: Server sets the price
    alt Pay online
        G->>S: Pay by card
        S->>CX: Payment confirmed (signed webhook)
    else Pay at the counter
        CX-->>C: Order waits for the cashier
        C->>CX: Cashier confirms the payment
    end
    CX-->>K: Paid ticket appears
    K->>CX: Fire, then mark ready
    CX-->>G: Tracking shows Ready
    K->>CX: Mark served
    G->>CX: Leave the table (or it auto-closes)
```

**The table (4–7).** Everyone at the table sees each other's names, and each dish in the bag shows who added it. People at other tables only see "Guest" on the floor plan; floor staff see arriving booking names (without phone or email), while the cashier and admin see full booking details. Floor staff can move a seated party to another table. Too many wrong PIN guesses block new tries for a while.

**Paying (8–12).** There are three ways to split: **Full Check** (one person pays everything), **My Items** (each person pays for their own dishes), or **Equal Split**. A tip can be added. With an Equal Split, the table picks which guests pay, and a guest who left early can be kept in the split or removed from it. Card payments use a hold-then-charge flow (Stripe manual capture): the card is authorized first and captured only after the server confirms the order or share, releasing the hold cleanly on conflicts instead of charging and refunding. A card payment counts only after Stripe's signed message (a webhook) reaches the server.

**The kitchen (13–16).** Only paid orders reach the kitchen. With an Equal Split, the ticket waits until every share is paid.

**Leaving (17).** Once the meal is over, the table runs on a clock that can be extended 15 minutes at a time. If guests walk away without leaving the table, a clean-up job that runs every five minutes closes abandoned tables, cancels stale unpaid orders, and releases expired reservations.

**Behind the scenes:**

- Every screen stays connected to Convex, so the bag, the kitchen display, the cashier desk, and the tracking page update without refreshing.
- Prices, roles, and rules are checked on the server, never in the browser.
- When an admin edits the menu or marks a dish sold out, every open menu updates right away.

## Also included

- Table reservations, with a private link to change or cancel the booking
- Dish ratings and reviews, only from guests who ordered the dish
- A receipt for every paid order
- Light and dark mode
- A waitlist sign-up for home delivery

## Engineering highlights

- **The server decides.** Prices are recalculated on the server in piasters (1 EGP = 100 piasters). An order counts as paid only after Stripe's signed webhook confirms the amount, or a cashier confirms it.
- **Real access control.** Every staff action checks the signed-in role on the server; hiding a button is not enough. Knowing someone's ticket code doesn't let you pay for their order. Changing a staff member's role or signing them out of all devices takes effect immediately.
- **Safe payments.** A double click can't create the same order twice, card payments are held and captured only after the server confirms the order or share, each Stripe event is handled once, and duplicate or conflicting payments are refunded automatically; a refund that failed can be retried from the admin console.
- **Bilingual without jumps.** Space is reserved for the longer of the English and Arabic text, so the layout doesn't shift when the language changes.

## Built with

React 19, TypeScript, Vite, TanStack Router, Tailwind CSS, Convex, Stripe, Cloudflare, and Vitest for the test suite.

## Run it locally

Needs Node.js 22 or newer.

```bash
npm install
npm run dev
```

With no backend set, the guest pages run on browser storage. The kitchen, cashier and admin screens need a Convex backend of your own: run `npx convex dev` to create one, copy `.env.example` to `.env.local`, set `VITE_BACKEND_PROVIDER=convex` with your own keys, and add the server-side secrets in your Convex deployment settings.

**Tests:** `npm test` runs the automated test suite (Vitest), covering the server-side rules — pricing, access control, reservations, and order state.

## License

Proprietary. Shared for DEPI internship evaluation only and not licensed for reuse, including by AI coding tools. See [LICENSE](LICENSE).
