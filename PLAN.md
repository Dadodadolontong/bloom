# Sales CRM for repeat supplement purchases

## Product goal

Increase the share of first-time customers who make a second paid purchase. Give our own supplement business a WhatsApp sales agent that knows the catalog, remembers purchases, proactively offers timely reorders and generates checkout links. Staff can take over at any time.

The CRM is the source of truth for purchase history. Evolution API connects WhatsApp. The checkout provider remains open.

## How we measure success

Use the percentage of first-time buyers who place another distinct paid order within a fixed window. Count only buyers whose full window has elapsed. Exclude canceled and fully refunded orders. Choose the window based on typical replenishment cycles before starting the pilot.

Compare proactive reminders with a randomly selected group of eligible customers receiving normal inbound service only. Track repeat revenue per customer, checkout completion, opt-outs, complaints and unanswered handoffs. Set a lift target after establishing a baseline.

## First release

1. **Record purchases.** Store customer identity, order items, quantity, payment status, fulfillment date and outreach preferences. Support first purchases and reorders. Reconcile checkout events by order ID so duplicate notifications never count as extra sales.
2. **Identify a good time to follow up.** Use a merchant-defined interval per product, adjusted for order quantity or a customer-requested date. Let customers snooze or stop reminders. Check consent, recent orders, contact limits, stock, human ownership and applicable WhatsApp messaging rules again at send time.
3. **Sell through conversation.** Ask whether the customer wants the same item, a different option or more time. Answer questions from approved labels and catalog content. Compare pack sizes, explain cost per serving and address price objections using current offers. Never invent benefits, prescribe a dose or recommend a supplement for a medical condition. Route medical questions to a qualified professional.
4. **Generate checkout.** Confirm product, quantity and current price. Generate a checkout link for the agreed cart. Treat the order as paid only after verified payment confirmation. Cancel obsolete reminders and schedule the next cycle after fulfillment.
5. **Keep humans in control.** A staff member can claim any thread. A customer request, complaint, safety concern or missing information pauses automation and alerts staff with history, cart and a summary. Block queued replies and reminders during handoff. Resume only when staff explicitly return control.

## Delivery and acceptance checks

| Phase | Demonstration |
| --- | --- |
| Orders and catalog | A test checkout updates the customer timeline once even when payment events repeat. |
| Evolution API inbox and handoff | A rep takes over while a reply is queued. No automated message goes out until release. |
| Product-aware selling | The agent handles a price objection, creates the correct checkout link and escalates an unsupported claim. |
| Proactive replenishment | Simulate a due reminder, snooze, opt-out and intervening purchase. Only eligible customers receive a reminder. |
| Pilot reporting | Synthetic orders reproduce the expected repeat rate and revenue for both groups. |

Defer a full deal pipeline, bulk campaigns and multi-business administration. Start with one shared number as a pilot assumption.

## Iteration 3 — Rehearse a complete repeat purchase

Checkout, payment and logistics providers are still being selected. Use local dummy providers and synthetic customers throughout this iteration. Keep live integrations, credentials, real shipments and customer outreach out of scope. Provider selection does not block this work.

The current demo already creates a local checkout link, simulates successful payment and lets staff mark an order fulfilled. Extend that flow in three steps. Keep the existing one-product checkout.

### 1. Exercise checkout and payment failures

- Reuse the local checkout page. Show the agreed unit, quantity, IDR total and expiry. Let testers cancel, expire or replace a link and simulate a declined payment followed by a retry.
- Route simulated payment events through the same order and transaction checks as verified provider events. Support replay, late payment, mismatched totals, partial refunds and full refunds. Keep simulated actions confined to the demo database and visibly labelled.
- **Pass when** a decline leaves the order unpaid, replay creates one sale, mismatches and late payments cannot silently mark an order paid, and cancellation or expiry releases the reservation exactly once. Replaying a refund must leave revenue and stock unchanged.

### 2. Add simulated logistics to Orders and Inbox

- Create a dummy shipment for a paid order with a synthetic tracking reference. Show a dated history for packed, shipped, delivered, failed delivery, retry and return. Keep shipment status separate from payment status.
- For the rehearsal, treat confirmed delivery as fulfillment. Reuse the existing fulfillment calculation and preserve historical dates. Block duplicate or stale events from restarting the cycle. Route failures and returns to staff and hold affected reminders until resolved. A return alone must never issue a refund.
- **Pass when** an unpaid order cannot ship, a failed delivery creates one actionable staff alert, and successful retry starts exactly one replenishment cycle. A returned order stays out of automated replenishment pending review.

### 3. Rehearse the sale and verify reporting

- Use a controllable demo clock to exercise a first purchase, delivery, due reminder, price objection, confirmed reorder and second payment. Include a control buyer, snooze, opt-out and staff takeover. Require explicit staff release in this rehearsal per the first-release plan. Verify that recovery timers cannot override a human lock.
- Run the same synthetic cohort through the pilot report. With two mature buyers per group, one treatment buyer repeating for IDR 120,000 and no control repeats, expect 50% versus 0% repeat rate and IDR 60,000 versus IDR 0 repeat revenue per buyer. Replay the payment, then fully refund it and verify both groups return to zero. Keep these results separate from business performance.
- Grade 30 synthetic sales conversations using the existing evaluation workflow. Target at least 24 OK and zero SALAH. Record failed cases and add regression tests for corrections.

### Exit criteria

Run `npm test`, `npm run lint`, `npm run browser` and `node tests/staff-browser.mjs`. Include a browser walkthrough from checkout through delivery and repeat payment, plus tests proving dummy controls are unavailable in live mode. Document demo setup, reset and expected results in README.md. Record the event fields, status mappings and replay rules future providers must support.

After provider selection, validate each adapter in staging against the same scenarios. Confirm the fulfillment milestone, outreach settings, measurement window and baseline before enrolling real buyers.

## Iteration 4 — Improve sales conversations and let staff run the pilot rehearsal

**Goal.** A CS lead can rehearse a complete sale, resolve a delivery problem and verify the resulting repeat-purchase report without using developer tools. Use synthetic buyers and dummy checkout, payment and logistics throughout. Keep the single-product cart. Real provider selection, live enrollment and infrastructure migration remain outside this iteration.

### Sprint 1 — Improve sales replies and prepare independent review

- When price is the objection, distinguish lowest total from best comparable unit price. Offer an affordable in-stock pack of the same product when available. Explain the trade-off using current prices. When no cheaper pack exists, acknowledge that and offer a snooze. Never invent discounts.
- Use paid purchase history to suggest a reorder. Clarify ambiguous products or packs, reconfirm changed prices and require explicit confirmation before generating a link. Cover Indonesian, English and mixed-language messages, including interrupted conversations.
- Prepare 100 synthetic cases covering price and value (25), reorders and cart changes (25), product knowledge and safety (20), handoffs and consent (15), and delivery or returns (15). Reserve the last group for Sprint 3. Record the expected action, grading criteria, actual output and policy revision. Retain the original 30-case regression suite.
- Add a separate 100-case review summary. Keep the existing 30-case indicator for older runs. Show automated matches, blocked cases, missing outputs and independent CS grades separately. Start staff review when outputs are available.

**Pass when** the first 85 cases have automated checks, incorrect price and unavailable stock cannot produce checkout, and the browser demonstrates both a cheaper-pack purchase and a no-alternative snooze. A route match must never assign a CS grade.

### Sprint 2 — Give staff an interactive demo

- Add a demo-only scenario launcher with synthetic buyers, a visible simulated date and controls to advance to the next event or by a chosen interval. Use the same time for checkout expiry, delivery, reminders, handoff timers and analytics. Show what ran and why any reminder was suppressed.
- Offer a guided repeat purchase, failed delivery with retry, and controlled pilot. Require explicit staff release for rehearsal handoffs. Keep the existing live recovery configuration unchanged. Extend review tooling to capture multi-turn actions alongside replies.
- Isolate each run. Reset only the selected rehearsal after confirmation and allow replay with the same inputs and group assignments. Reject simulation controls on the live server. Never send external messages or provider requests from a rehearsal.

**Pass when** a staff tester can complete the journey in the browser without scripts. Use one four-buyer cohort for both checkout and reporting. Advance through snooze, control suppression and maturity. One IDR 120,000 treatment repeat must produce 50% versus 0% repeat rates and IDR 60,000 versus zero per buyer. Replay leaves results unchanged, full refund clears them, and a reset reproduces them with no duplicate sends or stock changes.

### Sprint 3 — Resolve exceptions and measure the funnel

- Store a synthetic shipping address snapshot per order. Let staff correct it before dispatch and audit changes. Answer tracking questions from the buyer's own shipment history. Ask for clarification when several shipments match. Never guess arrival dates or expose another buyer's details.
- Support a returned order resolved by refund, replacement or documented closure without refund. Keep financial, inventory and shipment events separate. Count a replacement as no new sale. Restart the cycle once on replacement delivery. Close without refund only after staff record the reason and next reminder decision.
- Show distinct buyers at checkout, payment, delivery, reminder and repeat payment, with drop-offs and suppression reasons. Define denominators and time windows. Separate inbound repeats from reminder-attributed repeats so control buyers remain visible. Reconcile totals against Sprint 2's cohort.
- Finish the 15 service scenarios. Have CS independently grade all 100 recorded results against a fixed revision. Record corrections and rerun affected cases with regression coverage. Keep earlier grades linked to their original outputs.

**Pass when** duplicate return events cannot issue a second refund, restock twice or restart reminders twice. A browser test must cover each resolution and cross-customer tracking isolation. The dashboard must reconcile with order history after replay and refund.

### Iteration 4 release checks

- **Engineering.** After each sprint run `npm test`, `npm run lint`, `npm run browser` and `node tests/staff-browser.mjs`. Document the walkthrough and expected results in README.md. Require zero unauthorized sends, duplicate transactions, incorrect stock adjustments or incorrect reminder dates in the tested scenarios.
- **Independent CS review.** Require 100 graded cases, at least 90 OK and zero SALAH. Missing, blocked or ungraded cases keep this gate pending. Automated assertions and assistant-assigned grades do not count. Report engineering completion and CS approval separately.
- **Pilot decision.** Report rehearsal results as synthetic. Before real enrollment, separately verify providers in staging, confirm the handoff and fulfillment policies, and agree on a baseline, measurement window and lift target.

## Engineering notes

Proposed stack is Next.js, TypeScript, PostgreSQL and Prisma with a background worker. Keep Evolution and checkout credentials server-side. Verify webhook authenticity, deduplicate events and reconcile uncertain sends before retrying. Restrict staff access by role and audit handoffs. Use synthetic records in tests and examples.

Before live testing, confirm the [Evolution API connection](https://github.com/evolution-foundation/evolution-api#connection-types), checkout provider, approved product information and outreach settings. With the first runnable component, add shared formatting and linting settings and verify README setup, test and build instructions from a clean checkout.
