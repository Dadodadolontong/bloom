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

## Engineering notes

Proposed stack is Next.js, TypeScript, PostgreSQL and Prisma with a background worker. Keep Evolution and checkout credentials server-side. Verify webhook authenticity, deduplicate events and reconcile uncertain sends before retrying. Restrict staff access by role and audit handoffs. Use synthetic records in tests and examples.

Before live testing, confirm the [Evolution API connection](https://github.com/evolution-foundation/evolution-api#connection-types), checkout provider, approved product information and outreach settings. With the first runnable component, add shared formatting and linting settings and verify README setup, test and build instructions from a clean checkout.
