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

## Engineering notes

Proposed stack is Next.js, TypeScript, PostgreSQL and Prisma with a background worker. Keep Evolution and checkout credentials server-side. Verify webhook authenticity, deduplicate events and reconcile uncertain sends before retrying. Restrict staff access by role and audit handoffs. Use synthetic records in tests and examples.

Before live testing, confirm the [Evolution API connection](https://github.com/evolution-foundation/evolution-api#connection-types), checkout provider, approved product information and outreach settings. With the first runnable component, add shared formatting and linting settings and verify README setup, test and build instructions from a clean checkout.
