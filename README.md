# Bloom Sales CRM

## Installed WhatsApp stack on Windows

Open [Bloom connected workspace](http://127.0.0.1:4318). The separate demo on 4317 cannot send WhatsApp messages. Docker Desktop must be running. The connected workspace uses a dedicated SQLite volume, Evolution API v2.3.8, PostgreSQL 16 and Redis 7. Only Bloom is published, on Windows loopback. Evolution, PostgreSQL and Redis stay inside the Compose network.

1. Sign in with the value of ADMIN_PASSWORD from the private .env.bloom file. To copy only the password in PowerShell, run the following from the project directory.

   ```powershell
   ((Get-Content .env.bloom | Where-Object { $_ -like 'ADMIN_PASSWORD=*' }) -split '=',2)[1] | Set-Clipboard
   ```

2. In Settings choose Link WhatsApp. On a dedicated test phone open WhatsApp, Linked devices, Link a device. Scan the QR directly on the screen. Request a new one if it expires. Never share the QR, session files, credentials or raw Docker logs.
3. Click Check connection. Wait for WhatsApp connected. This setup uses the Baileys linked-device connection, not a Meta Cloud API account. Linking allows the service to receive and store messages and send as that number.
4. Send a short greeting from a separate test phone. New live conversations default to Autopilot and can reply immediately. Verify one reply on the other phone. Choose Take over to pause automatic replies or Copilot for drafts. The selected mode persists for that conversation. Demo contacts start in Copilot.
5. To disconnect, revoke the linked session on the phone. Stop the stack if needed. The connected catalog starts empty. Add approved products before testing product replies. External checkout and model keys are optional settings in .env.bloom. Live automated reminders default to off.

### Operations

Run in PowerShell from the repository root. Only generate secrets on a new installation. The generator refuses to overwrite the existing file. Keep it backed up securely with the corresponding data volumes. The bootstrap command configures the dedicated bloom instance and replaces its webhook settings.

```powershell
if (-not (Test-Path .env.bloom)) { node src/configure.mjs }
docker compose --env-file .env.bloom up -d
docker compose --env-file .env.bloom ps
# After Evolution finishes database migrations
docker compose --env-file .env.bloom exec -T crm node src/provision.mjs
```

Use `docker compose --env-file .env.bloom stop` to pause the stack and `docker compose --env-file .env.bloom start` to resume. Use `up -d` to apply changed environment values. Do not delete volumes. The source directories are mounted read-only. Restart the crm service after server code edits. Changes to the admin password require recreating the crm container with the updated environment.

For an expired QR, use Link WhatsApp again. If Evolution is unavailable, check container status and allow startup migrations to finish. If inbound messages are missing, verify the connection and rerun provisioning. The webhook is internal and expects direct text messages with a phone JID or a phone alternate for a linked identity. Groups, status updates, outbound echoes and identities without a resolved number are ignored.

## Products and selling units

Use Products → Add product or Edit details. Each unit has a unique label within its product, an IDR price, independent stock, a replenishment interval and an optional photo. A box sale deducts one box. It does not automatically convert bottles to boxes. Existing products migrate to Bottle. Add a second option with Add unit. Enter Sachets for each pack, or use a label such as Value pack @10 sachet. Leave blank for other units. The best-value recommendation requires counts for every offered unit and compares exact prices before rounding for display. Click the image to replace it or Clear to remove it. JPEG, PNG and WebP uploads up to 12 MB are resized to at most 1024 pixels and saved as JPEG in SQLite. The selected image is sent to WhatsApp through Evolution as a JPEG with a caption. Image bytes are never included in model prompts. A missing image falls back to text. Prior sent images remain in chat history.

Approved information is shared across the product. Use bold, italic, underline and lists. Paste inserts plain text. Autopilot uses the full plain text of the selected product. Identify pack-specific differences. Copilot and manual prompts include the full approved information across the catalog. Review the selected unit before checkout. Orders retain the unit label, price and interval at purchase. The checkout adapter receives unit, unitId and unitPrice in addition to the other order fields. Test independently with `node --test tests/catalog.test.mjs`.

## Sales assistant

Settings → Global Autopilot pauses automatic WhatsApp replies and scheduled reminders across all conversations. It starts on. Switching it off leaves manual sends and Copilot drafts available. Re-enabling it applies to future messages and eligible reminders. Messages received during the pause are not replayed. Human takeovers remain in effect.

Open AI Agent and choose a provider. The default is local scripts. With an API provider, enter the exact model ID from that provider and a key, then save. The authenticated workspace stores saved API keys encrypted in SQLite using the operator password. Re-enter keys after a password change. Remove saved credentials in the provider panel. Server environment keys remain available until removed from the environment. Keep keys out of the tone and model fields.

| Provider | Access |
| --- | --- |
| OpenAI | Responses API with OPENAI_API_KEY or a saved API key |
| Claude | Messages API with ANTHROPIC_API_KEY or a saved API key |
| OpenRouter | Chat completions with OPENROUTER_API_KEY or a saved API key |
| Hugging Face | Inference Providers with HF_TOKEN or a saved token. Subscription credits may cover requests. Check quotas and billing before enabling automatic use. |
| Custom | Configure MODEL_URL and MODEL_KEY server-side, then choose the model in Bloom. Use a trusted HTTPS chat completions endpoint. |
| Manual subscription | Review and copy a prompt into ChatGPT or Claude and paste the answer back. No subscription credentials go to Bloom. |

Start with a synthetic question and no customer history in Playground. API previews can incur charges. Add approved products first. Test the model in your preferred language. Use Suggest reply on a conversation for a one-off draft. Copilot automation generates drafts for review. Autopilot product answers use up to three provider requests for selection, writing and review. Bloom inserts prices from stock records, then sends the answer in Autopilot threads. A general pack inquiry sends each relevant in-stock unit in ascending total price order, 850 ms apart. Each caption includes the pack price and, where available, the price per sachet. A specific pack request uses only its own photo and price. Missing photos fall back to text. New incoming messages, takeover or switching off global Autopilot cancel remaining sends. Try Autopilot preview in the playground without sending a WhatsApp message. Both options start off. Local rules handle carts, confirmations, opt-outs and recognized sensitive questions. A missing or invalid model response during automatic processing hands the thread to staff.

Each model request can include the latest customer message, up to six previous messages, four paid purchases and up to 60 available products. Contact fields are omitted and common identifiers are masked in chat text. Free text can still identify customers or contain health information. Check privacy requirements before using real records. Review manual prompts before copying. Test with `node --test tests/agent.test.mjs` and `node --test tests/integration.test.mjs`.

## Standalone demo

Local single-operator pilot for supplement reorders. Requires Node.js 22.22.2 with npm. Node's built-in SQLite driver emits an experimental warning. No compilation or separate release build is needed. The browser test requires Microsoft Edge.

## Start in PowerShell

```powershell
npm.cmd ci
npm.cmd start
```

Visit http://127.0.0.1:4317 using the numeric address. Stop with Ctrl+C. The runtime uses only Node built-ins. Use one process per database. Demo records persist in bloom-demo.sqlite. Do not put customer data in the demo.

## Try the workflow

1. Open Rina Putri from Dashboard and select Autopilot. Demo customers have simulated consent.
2. In Automations enable Reorder reminder and click Run now. The scheduler also checks every minute.
3. In Inbox select Rina. Simulate REORDER followed by CONFIRM as separate inbound messages.
4. Open the link in the thread, simulate payment, then open Orders and simulate Packed, Shipped and Delivered. The next estimated reorder follows the catalog interval times the quantity.
5. Take over in Inbox. Simulate another message and verify there is no automatic response. Return to Copilot for drafts or Autopilot for automatic replies. STOP disables outreach and LATER pauses it for seven days.

The dashboard shows all-time buyers with at least two paid orders divided by all buyers. The period selector affects revenue and order counts. Bar labels mark the end of each interval. Each checkout contains one product. Replenishment is tracked separately for every product.

### Customer profiles and replenishment

In Customers, select a buyer type, due status or Inactive. Inactivity starts 90 days after the last qualifying purchase by default. Administrators can change this threshold. Open the buyer type beside a name or use Customer profile in Inbox. Spending, frequency and average intervals use paid orders excluding cancellations and recorded full refunds. Administrators can record completed partial and full refunds in Orders. Revenue uses the remaining balance.

Each fulfillment adds the purchased unit's interval times quantity to the later of fulfillment or prior estimated depletion. A replacement checkout pauses that product's refill prompts. Staff can record a requested local reminder time on a fulfilled product without changing depletion. An override replaces the normal sequence with a single reorder reminder for that cycle. Eligible simultaneous refills share one message. Consent and takeover rules still apply. Consent history starts with changes recorded after this upgrade.

Run the scheduling regressions with `node --test tests/replenishment.test.mjs` and the profile workflow with `npm run browser`.

## Development checks

```powershell
npm.cmd test
node --test tests/core.test.mjs
node --test tests/integration.test.mjs
npm.cmd run browser
npm.cmd run lint
npm.cmd run format
```

Tests use synthetic records, in-memory databases, loopback mock services and ports 44178 and 44179. The browser test runs headless.

## Connecting a staging instance

Use a private .env file in the project root. Restart after changes. Never commit tokens or SQLite files. Set ADMIN_PASSWORD even in demo if the machine is shared. Live mode starts with an empty live.sqlite and requires a password. The operator UI accepts local requests and the configured HTTPS origin.

| Variable | Meaning |
| --- | --- |
| LIVE | Set to 1 only for a connected environment. Sends can reach real numbers. |
| ADMIN_PASSWORD | Strong unique operator password |
| EVOLUTION_URL, EVOLUTION_KEY, INSTANCE | Evolution API base URL without trailing slash, API key and instance name |
| HOOK_SECRET | Long random bearer token for trusted callback gateways |
| CHECKOUT_URL, CHECKOUT_KEY | HTTPS checkout adapter endpoint and bearer token |
| MODEL_URL, MODEL_KEY | Optional custom chat completions endpoint and token. Select a provider and enter the model ID in AI Agent. |
| ALLOW_REMINDERS | Live proactive sends disabled unless set to 1. Only enable after validating outreach permissions, timing and provider template requirements. |
| PORT, DB_FILE | Optional local port and database overrides |

Configure Evolution or a gateway to POST JSON to /evolution with Authorization set to Bearer followed by HOOK_SECRET. Expect instance, event messages.upsert, data.key.id, data.key.remoteJid and data.message.conversation or extendedTextMessage.text. Only direct s.whatsapp.net chats are handled. Outbound requests use POST /message/sendText/{instance} for text and /message/sendMedia/{instance} for image captions. Verify the exact schema with the installed version. Include data.messageTimestamp in Unix seconds to establish the reminder session window. Missing or stale timestamps require a template. Delivery receipts are not tracked.

### Automation controls

In Automations, save timing and limits before enabling stages. Existing stage switches are retained. New switches default to off. The scheduler checks each minute even if the browser is closed. Run now uses the same eligibility checks and can send real messages. When a stage is missed, only the latest applicable enabled stage runs. A recent checkout or paid order supersedes the preceding schedule for that product. A requested date uses the reorder reminder switch.

| Template setting | Stage | Default timing |
| --- | --- | --- |
| REMINDER_TEMPLATE_2 | Unpaid checkout | 24 hours after creation |
| REMINDER_TEMPLATE_0 | Satisfaction | 3 days after fulfillment |
| REMINDER_TEMPLATE_1 | Reorder reminder | 7 days before depletion |
| REMINDER_TEMPLATE_3 | Reorder due | On estimated depletion |
| REMINDER_TEMPLATE_4 | Final follow-up | 7 days after depletion |

Defaults suppress attempts from 21:00 to 07:00 Jakarta time and cap reminders at one per rolling day and three per rolling week. Equal quiet-hour values disable quiet hours. Submitted, failed and unconfirmed attempts all count. Staff takeover blocks queued sends. A provider request already submitted cannot be recalled. Inspect Delivery history and check the provider before retrying an uncertain send.

Live reminders require ALLOW_REMINDERS=1, consent, Autopilot and available inventory. Within 24 hours of a timestamped inbound message Bloom can send session text. Otherwise it skips delivery unless the stage has an approved template identifier, an HTTPS TEMPLATE_URL and a server-side TEMPLATE_KEY. The template adapter receives a bearer-authenticated POST with template, number, stage, requestId and orders containing id, product and optionally the checkout url. It must validate the approved template, opt-out wording and applicable provider rules, deduplicate requestId and return JSON with accepted set to true on submission. No free-text fallback is used. The preview shows intended content for session messages and product context for templates. Configure and test the adapter before enabling live outreach.

### Payments and fulfillment

The checkout adapter receives a bearer-authenticated POST with id, total, currency (IDR), product, quantity, unit, unitId, unitPrice and expiresAt (Unix milliseconds). It must enforce the deadline and return an HTTPS url, optionally with an earlier expiresAt. New links default to 48 hours. Old live links without a known deadline remain reserved for manual review. Verify cancellation at the provider before cancelling in Bloom. Local cancellation and expiry release reserved units once. Replace link creates and sends a fresh checkout after checking stock, price and newer orders.

Verify provider signatures in the adapter. POST verified transactions to /payment using the HOOK_SECRET bearer token. Supply id, currency, original total, status and a unique transaction reference. Use status paid for payments (legacy callbacks can omit reference). Use status refund with a unique reference and incremental amount in whole IDR for each refund. Use restock true only when the final refund returns all shipped units. Full refunds release unshipped units automatically. Late payments on closed orders require admin review and available stock before verification.

Admins can record a verified transaction in Orders using the same reference as the gateway. History records actor, time, amount and reference. Recording a transaction does not initiate a payment or refund. A provider account and adapters are external dependencies.

Run focused tests with `node --test tests/automation.test.mjs tests/dispatch.test.mjs tests/integration.test.mjs`. The dispatch test uses synthetic records and local mock endpoints.

## Pilot report

Open Dashboard → Pilot report as admin. The overview retains the all-time repeat rate. The pilot report counts first-time buyers whose entire measurement window has elapsed. Choose the window using expected product lifetimes before starting. The defaults are 60 days and 80% treatment. The period filter only affects the sales and service section.

- Start pilot locks these settings for one prospective pilot. Each consenting first-time buyer is randomly assigned on verified payment. Existing buyers and buyers without consent at first payment are outside the experiment. Their normal service settings continue. Enrollment does not enable messaging.
- Treatment follows normal automation eligibility. Control gets inbound service with all scheduled reminders held. Close enrollment stops new assignments permanently and preserves each control hold until its window has elapsed. Leave the pilot open until the intended enrollment target is reached.
- A distinct second qualifying order paid by the end of the window counts as a conversion. Repeat revenue sums subsequent payments in the window less refunds. Per-buyer values include zero-repeat buyers. Cancelled and fully refunded orders are ignored. If the assigned first purchase is invalidated the member is excluded without reassignment. Group differences use mature buyers only. Treat small-sample results as descriptive.
- Checkout conversion uses links created during the selected period. Reminder conversion uses submitted or simulated messages with tracked products whose seven-day window ended in that period. Each order credits at most the latest matching reminder. Old messages without product tracking are excluded. Opt-out rate counts recipients who disabled reminders after a reminder in the period. Mark complaints on inbound messages in Inbox. Complaint counts use distinct customers and the original message date. Open handoffs reflect current waiting state.

Automations → Operations summarizes delivery attempts, suppression reasons, unpaid orders and handoffs outstanding at least 30 minutes. A suppression is recorded when the reason changes for a due stage. Repeated identical minute checks are deduplicated. The database retains the latest 1,000 suppression events and 1,000 sensitive actions. The UI lists the most recent 100 of each. Use Settings → Backups and access to review account, payment, automation, handoff and pilot actions. Only admins can operate the pilot or create snapshots.

## Backup and restore

The running live server checks daily backup eligibility each minute and keeps seven scheduled SQLite snapshots in a private directory named after DB_FILE with the suffix .backups. Manual snapshots created in Settings are retained separately. The demo supports manual snapshots with a file-backed database. An in-memory test instance has no backups. Snapshots include customer data, staff password hashes, encrypted provider keys and images. Restrict directory access and keep protected copies off the application volume. Environment variables and the original administrator password must be retained separately.

Verify a snapshot and restore to an unused file with Node.js 22.22.2 or later. Replace the example filename with the verified snapshot name shown in Settings.

```powershell
node src/backup.mjs verify ./live.sqlite.backups/SNAPSHOT.sqlite
node src/backup.mjs restore ./live.sqlite.backups/SNAPSHOT.sqlite ./restored.sqlite
```

Restore verifies integrity and expected tables before and after copying and refuses existing destinations. Stop the original server before switching DB_FILE to the restored file. Keep live outreach disabled and webhook traffic disconnected until staff have reconciled payments, provider submissions and changes since the backup. For Compose use the mounted data directory and update the service database path. A local snapshot alone does not protect against loss of the volume.

Use `node --test tests/pilot.test.mjs` for cohort math and assignment, `node --test tests/dispatch.test.mjs` for the local provider and restore drill, and `node --test tests/integration.test.mjs` for gateway and role checks. Run `npm run browser` and `node tests/staff-browser.mjs` on Windows with Edge. Before starting a live pilot verify inbound service, template approval, opt-out, takeover and payment callbacks with controlled staging accounts.

## Pilot limits

Model drafts can be inaccurate and keyword escalation is incomplete. Review catalog claims and supervise conversations in Copilot first. Only the CRM's takeover button pauses the agent. Sending from a separate phone does not switch modes.

Before production, validate staff access and provider-specific consent, test approved templates with controlled staging accounts, exercise snapshot recovery and reconcile uncertain deliveries. The app serializes requests and stores one SQLite state document for small pilots. The product plan in PLAN.md includes future work.

## Sales agent configuration

Under AI Agent, save each section before switching sections. Playbooks match literal phrases across global, category and product scopes. A matching restriction or human review takes priority. Product claims and restrictions are model context. Put mandatory escalation phrases in Guardrails. Identity, tone guidance and examples affect generated language. Catalog prices and exact-match replies use deterministic templates. Store prices are IDR.

Use Playground with synthetic lines to compare the published and draft rules offline. It simulates catalog decisions with empty purchase history and stops on handoff. Use Preview reply to check a single model response with the selected instructions. Provider calls may incur charges. Publishing snapshots the saved policy. Restoring a revision creates another revision and replaces the draft. Product edits, provider settings and Autopilot switches apply separately.

Run policy regression tests with `node --test tests/policy.test.mjs` and browser checks with `node tests/browser.mjs`.

Run the focused benefits follow-up regression with `node --test --test-name-pattern='general benefits' tests/agent.test.mjs`.

### Inventory-aware playbooks

Use AI Agent → Sales playbooks to choose a scope, availability (any, one or several in-stock priced units), trigger phrases and action. The guide action generates a preference question for multiple packs or explains the sole option. The budget action uses the lowest total catalog price. Both use a second model review and insert any quoted price from the catalog. The fixed clarification action remains available for approved verbatim messages. OpenRouter requests allow 1,500 output tokens including reasoning. Test saved changes before publishing.

Run `node --test tests/agent.test.mjs tests/policy.test.mjs` to check guidance, stock changes, escalation and provider settings.

### HTTPS reverse proxy

Set `PUBLIC_ORIGIN=https://crm.example.test` in the ignored `.env.bloom` using your exact public hostname. Preserve the Host header and forward to `http://ban-bloom:4318` on the external `cloudflare-net` network. Recreate the CRM with `docker compose --env-file .env.bloom up -d --no-deps crm`. Local login stays available. Run `node --test tests/integration.test.mjs` to check proxy login and rejection of mismatched origins.

## Customer service accounts and response times

Use username `admin` with the existing operator password. In Settings → CS staff, add each team member with a unique username, password and international WhatsApp number. Verify numbers before enabling alerts. Editing or disabling an account ends its sessions. Sessions expire after 12 hours or a CRM restart. CS accounts can work in the Inbox, manage customers, create checkout links, mark orders fulfilled and view team response times. Only the administrator can change store settings, catalog, automation and staff accounts.

Enabled staff with WhatsApp alerts receive an Indonesian message for each escalation with work waiting and each new customer message in Human mode. The sending customer's own number is excluded. Configure PUBLIC_ORIGIN for a direct chat link. The alert omits customer text. The Response times page lists the most recent notification status per waiting chat. Submitted means accepted by Evolution. Failed alerts are not automatically resent. The in-app banner polls every four seconds while signed in.

Response tracking starts after deployment. The first unanswered inbound webhook starts the customer clock. The first accepted AI or staff reply ends it. A handoff starts a separate CS clock. New messages while waiting do not reset either clock. Only the first part of an AI gallery counts. Drafts, reminders and failed sends do not count. Copilot replies sent by staff are attributed to their signed-in account. Reply through Bloom for attribution. Direct replies from the linked phone do not appear in the report. History uses the reply time for the rolling 7, 30 or 90 day filter.

Run `node --test tests/responses.test.mjs tests/integration.test.mjs` for timer, login and alert coverage and `node tests/browser.mjs` for the queue UI.

### Product AI rules

Expand Product AI rules on a saved product card to edit its additional escalation phrases, required review, media limits and sales playbooks. Product scope follows the stored product ID across renames. Blank delivery settings inherit the shared settings. The lowest media cap and longest cooldown and delay apply. AI Agent contains common guardrails and global or category playbooks. Save each section and choose **Publish product rules** on the product card to publish only its guardrails, playbooks and escalation rules. Other drafts, including product facts, stay untouched. AI Agent → Publish saved draft still publishes the combined draft. Run `node --test tests/policy.test.mjs` to check isolation. Restoring a policy revision restores its product rules too.

Run `node --test tests/policy.test.mjs` and `node tests/browser.mjs` to verify scope isolation.

## Product knowledge

Install dependencies with npm ci before starting Compose. In Products → Product knowledge, administrators can create one rich-text draft per product, insert an Indonesian outline, and add private review notes. Save draft keeps the live catalog unchanged. Test draft uses an isolated sample conversation with the current policy and configured provider. It may send product data to that provider. No WhatsApp message is sent. Publish product knowledge switches that product to the reviewed text and retires imported descriptions, FAQ and testimonial answers. Existing sources remain accessible under Previous sources. Aliases, restrictions, AI rules and selling units stay separate. Restore as draft copies an earlier text for review before republishing. Run `node --test tests/brief.test.mjs tests/knowledge.test.mjs` for focused regression tests.

## Brand, FAQ and testimonial review

Link a product to a brand under AI Agent → Brand profiles. Set brand-wide rules in Sales playbooks. Under Product knowledge, add an Alias, FAQ or Testimonial with a page reference. Separate FAQ trigger phrases with commas. Reviewed FAQ text is served verbatim on a single unambiguous match. Missing approval or conflicting answers require staff review. Anonymous testimonial summaries also require explicit permission. Bloom does not send source videos or raw PDFs. Editing and publishing remain separate.

## Escalation priorities

Use AI Agent for shared triggers and CS business hours, or Product AI rules for product triggers. Enter local service days, timezone, opening and closing times and explicit holiday dates. Alerts are independent of working hours. The highest matching priority wins. When active Autopilot hands an incoming question to staff, it submits the open, closed or urgent message first. Failed delivery still alerts staff. This notice leaves the conversation in the queue and does not count as a staff response. Copilot keeps the message as a draft. Maintain the holiday list manually. Test with `node --test tests/escalation.test.mjs`.

## Evaluation

Open Evaluation as admin to add a JSON suite and choose a product, saved draft or published revision. Each numbered case starts with only the selected product in focus. Add a synthetic message in text, an expected route (reply, review, urgent, order, hold, stop) and CS grading criteria. Optional fields include source, unit (selling unit ID), contains, ISO time, availability and requires. A nonempty requires marks a case blocked by an external dependency. No order, payment, notification or WhatsApp operation is executed.

Offline runs are the default. Unresolved generation is marked Not run. Selecting Use model sends synthetic prompts, selected policy instructions and relevant store context to the configured provider, which can incur costs. Use only with authorization. Each run captures the suite, results and configuration fingerprint. Interrupted runs must be restarted. Staff can grade completed replies as OK, REVISI or SALAH. Automated route matches do not imply approval. The 80% CS target uses the first 30 items, requires all graded and zero SALAH. It is an advisory review indicator, not automatic publication. Run `node --test tests/evaluation.test.mjs` and `node tests/browser.mjs`.

For direct Indonesian BPOM registration questions, publish a single standalone line such as `Terdaftar di BPOM TR123456789` in product knowledge (synthetic example). Verify the number before publishing. Explicit review rules take priority. Missing, ambiguous or unrecognized registration lines require staff review. Test with `node --test tests/escalation.test.mjs tests/agent.test.mjs tests/integration.test.mjs tests/recovery-clock.test.mjs`.

Staff-only handoff notes are kept in the Inbox timeline and response history from the time this feature is enabled. The reason and priority are included in staff WhatsApp alerts. Use non-sensitive internal reason labels when configuring escalation rules. The customer does not receive these notes. Run `node --test tests/integration.test.mjs` to verify the alert and history.

### Human handoff and recovery

Admins can change live timers and switches in **AI Agent → Human Handoff & Recovery**. Choose an enabled CS account with WhatsApp alerts for supervisor notifications. Until then, supervisor alerts appear in Bloom only. The default reminder and supervisor thresholds are 10 and 30 minutes from the first outstanding assignment. New inbound messages do not postpone them. These operational alerts continue during an Autopilot pause.

Global and product escalation rules support inherited recovery, inactivity only, staff confirmation or a human lock. Save and publish these in the policy editor. Urgent, medical and complaint cases always need staff confirmation. Existing Human conversations stay manual until reviewed. Copilot handoffs cannot automatically activate Autopilot.

For eligible new handoffs, a delivered staff reply starts a 30-minute inactivity period. A clear customer acknowledgement shortens this to five minutes. A fresh product buying inquiry after resolution can resume immediately. Pending work, unanswered questions and failed or uncertain model assessments stay with CS. AI assessment sends recent conversation excerpts and the handoff reason to the configured automatic model. Context carryover uses limited staff excerpts including commitments. Staff can extend, lock, unlock or confirm resolution in Inbox. The scheduler checks every 15 seconds. Recovery adds a staff-only note with no customer greeting. A failed model request may retry the original unanswered turn once after one minute. Failed WhatsApp deliveries require staff review.

Response times tracks completed handoff duration, automatic recovery, overdue and unresolved chats, repeat escalation within 24 hours and paid conversions within seven days before the next handoff. History starts with tracked handoffs.

Run focused tests with `node --test tests/recovery.test.mjs tests/recovery-clock.test.mjs tests/integration.test.mjs`. The accelerated scheduler and provider tests use synthetic data and simulated endpoints.

### Dummy checkout rehearsal

Use the standalone demo with synthetic buyers. In checkout try Decline then Simulate payment and Replay payment. Wrong total must fail. On a separate link choose Expire or Cancel and use Orders → Replace link, or simulate late payment to trigger review. In Orders use Record refund with a unique reference per incremental amount. Retry the same reference and amount to verify idempotence. Run `node --test tests/automation.test.mjs`.

### Dummy logistics

In demo Orders choose Simulate Packed → Shipped → Delivered. Orders and Inbox show the SIM tracking history. Failed and Returned lock the conversation for staff. For a failed attempt choose Retry → Shipped before delivery. Review and release the handoff separately. A return holds replenishment until staff resolve it. Record physical restocking explicitly for shipped goods. Delivery is the demo fulfillment milestone. Live manual fulfillment is unchanged. Run `node --test tests/automation.test.mjs`.

### Repeat purchase rehearsal

Run `npm ci` on Node 22.22.2 with Microsoft Edge installed. Run `npm test`, `npm run lint`, `npm run browser` and `node tests/staff-browser.mjs`. The browser suite starts an additional in-memory demo on loopback port 44185. Its private test clock advances server time to 10:00 Jakarta time and synchronizes the browser for each jump. Closing the test process discards the fixture. Rerun to reset. No saved demo or live data is needed.

- A new consenting buyer pays, experiences a failed delivery, stays locked to staff, receives a retry and delivery, and is explicitly released. A snooze suppresses the due reminder. After it expires the buyer receives a reminder, raises a price objection, confirms a reorder, pays again and opts out.
- Run `node --test tests/pilot.test.mjs` for the separate controlled fixture. Two mature buyers per group, one IDR 120,000 repeat purchase in treatment and none in control yield 50% versus 0% and IDR 60,000 versus zero per buyer. A replay leaves the result unchanged and a full refund clears it.
- Run `node --test tests/rehearsal.test.mjs` for the 30 offline response checks. Initial review identified a missing single-box price lookup and English checkout instructions for Indonesian orders (cases 6, 9 and 11). The test records Codex review grades only after exact response and route assertions pass. This fixture does not measure model quality or constitute CS sign-off. Have staff grade a fresh evaluation before rollout.
- Run `node --test tests/integration.test.mjs` to verify live-mode rejection of simulated checkout and shipment requests against synthetic services.

Future adapters should map checkout ID, unit, quantity, price, IDR total and deadline to the checkout contract above. Map verified payments and incremental refunds to the payment contract using stable transaction references. For logistics map the provider tracking ID, order ID, event ID, event time and sequence to the shipment history. Deduplicate provider event IDs before applying transitions. The dummy uses order ID plus expected history length as its version and rejects stale updates. Packed → Shipped → Delivered starts one cycle. Failed → Retry → Shipped permits redelivery. Returned requires staff review. Validate provider authentication, timestamps and event ordering in staging before enabling real traffic.

### Iteration 4 sales review

In demo Evaluation choose Run 100 sales cases as admin. The fixed Sample catalog runs offline. Cases 1–85 cover sales, knowledge, escalation and consent. The remaining 15 cover tracking, returns and exchanges. The offline v2 run includes paid reorders, pack switches and changed prices. Automated matches never grant CS approval. For independent grading, start the demo with ADMIN_PASSWORD configured, create a CS account in Settings and sign in as that reviewer. Review every output in one run. The target is 90 OK out of 100 with zero SALAH. Older custom runs retain their first-30 indicator. Reruns preserve earlier results. Run `node --test tests/iteration4.test.mjs` for price and review checks.

### Rehearsal workspace

In the standalone demo, open Rehearsal. Choose Repeat sale, Delivery retry or Controlled pilot. The workspace generates one buyer or a four-person cohort for each staff account. Time starts at 10:00 WIB on 1 January 2026. The real Inbox, stock, server clock and main pilot report are independent. The guided steps use the local catalog and no external services.

1. Choose Controlled pilot → Request a quote → Confirm checkout → Pay first orders → Confirm delivery. Advance past 48 hours before paying to test expiry instead.
2. Choose Next event to reach day 22, snooze Ayu, then choose Next event twice. Inspect the control and snooze holds in Activity log. Confirm and pay the reorder, replay payment, then advance 32 days.
3. Expect 50% and Rp60,000 per treatment buyer versus zero in control. Replay steps to reproduce the same history. Refund the repeat order to return both figures to zero.
4. Save for review sends a copy to local Evaluation. Reset scenario clears only this staff account's selected scenario after confirmation. In Delivery retry, advance past the supervisor alert, retry and explicitly release the conversation.

Run `node --test tests/rehearsal-clock.test.mjs` and `npm run browser` for the clock and same-cohort walkthrough.

### Delivery support and return decisions

New demo orders receive a synthetic address snapshot. In Orders choose Correct address before dispatch. Expand Ship to for the change history. In Inbox simulate “Cek resi” or “Track parcel” in Autopilot. With several shipments, provide the SIM reference. The reply uses the current buyer's records only. Live tracking requests go to staff while logistics integration is pending.

Simulate Returned on a shipped or delivered order. An admin can choose Resolve return and enter a reason. Select restocking only when all returned units are sellable. Resolving a return does not release the conversation lock.

- Refund records the remaining balance once.
- Replace reserves stock for a new shipment on the same paid order. Simulate Packed → Shipped → Delivered for the replacement to start its new cycle.
- Close without refund requires a reminder decision. Skip removes this cycle. Resume uses the existing confirmed delivery if one exists.

Dashboard → Pilot report shows the buyer funnel for the selected period. Rehearsal shows the same calculation for its own trailing 90 simulated days. Each stage counts distinct buyers with links created in that period. Paid orders and fulfillment dates must also be in the window. Cancelled and fully refunded orders do not qualify for payment or delivery. Drop-offs compare checkout to payment, payment to delivery and delivery to another paid order. Reminder recipients are a separate branch. A buyer's first repeat following delivery is attributed if it follows a matching product reminder within seven days. The remainder includes inbound orders and control buyers. Holds count distinct buyers per recorded reason. These period counts differ from the mature pilot cohort and do not establish causal lift.

Run `node --test tests/returns.test.mjs tests/iteration4.test.mjs tests/rehearsal-clock.test.mjs` for the focused checks. The browser suites exercise all three return decisions, tracking isolation, review permissions and replay.

## AI quality review

In Evaluation create 30 core cases separately for FitMe and Nutro. Check each expected route against approved product information before running Published. Reconcile unresolved cases from earlier reports manually using synthetic examples. Offline results are not model approval. Use model requires a configured provider and can incur charges.

In Inbox sign in as CS and choose Grade AI reply or expand Generated drafts. OK means ready, REVISI needs editing and SALAH is incorrect or unsafe. Select an issue and enter a reason for negative grades. Mark critical issues SALAH. Regrading keeps history. Evaluation shows selective Inbox coverage separately from test runs. Run `node --test tests/quality.test.mjs` for focused checks.

### From correction to draft

Open Evaluation → Feedback queue. Create a regression with a fresh synthetic question, expected action and criteria. Review for sensitive details before confirming. An administrator can select Suggest fix, assign an owner and route factual issues to Knowledge, pricing or stock to Catalog and routing bugs to Engineering. For Tone or Sales approach select Playbook and enter a trigger from the synthetic question. The default suggestion uses local templates. Optional model generation sends only the issue category and approved synthetic example and criteria, and may incur charges. Review the proposed additional instruction, then reject or apply it to the saved product draft. A stale suggestion must be regenerated. No proposal automatically publishes.

After the assigned fix, rerun its frozen regression. CS must mark the matched output OK. An administrator records the resolution with Close after CS retest on that run.

### Compare and publish product rules

Creating a core suite or saving a regression makes that product's rule changes subject to review. Existing products without either retain direct publication. Create a core suite per product before using this workflow. In Evaluation → Product releases, Compare product rules runs all core and frozen regression cases first on published rules and then with only the selected product's saved rule changes. Review the side-by-side actions and answers. Offline comparisons cannot publish. Opt in to model use for the pair only when provider costs are approved. Historical runs retain case inputs, outputs and revisions. The server keeps the paired catalog, agent settings and policy snapshots.

CS grades the candidate independently. Every case needs a grade, 90% or more must be OK, none may be SALAH, all mandatory actions must match and critical issues must be resolved. A changed suite, catalog, model configuration, published revision or candidate requires another comparison. The admin uses Publish reviewed rules. Roll back product restores the previous product rules for the current release while keeping drafts. Shared instructions, knowledge and catalog updates have their own controls. Compare selective Inbox results across policy revisions and monitor checkout, complaints, handoffs and opt-outs in Operations and pilot reports. Use the controlled pilot for lift.

Run `node tests/staff-browser.mjs` for an isolated, in-memory workflow with a local mock provider and synthetic grades. Those results do not constitute human approval. Run `npm test`, `npm run lint` and `npm run browser` for the remaining checks.
