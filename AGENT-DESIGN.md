# Bloom sales agent configuration

Proposed design for the WhatsApp pilot. No live settings change until publication.

## Operator controls

| Screen | Editable fields |
| --- | --- |
| AI Agent → Instructions | Language, brand voice, form of address, response length, examples, sales priorities and follow-up style |
| AI Agent → Playbooks | Intent, scope, conditions, allowed actions, response instructions, approved fallback and handoff reason |
| AI Agent → Guardrails | Additional restricted topics, escalation examples, required review, maximum media per turn, repeat-photo cooldown and delay between sends |
| Products → Knowledge | Stable product ID, name, aliases, category, approved description, claims, restrictions, FAQs and knowledge revision |
| Products → Selling units | Stable unit ID, display label, aliases, family, contents quantity, base unit, comparison group, price, currency, stock, image and reorder interval |
| AI Agent → Playground | Synthetic multi-turn conversation, chosen policy, product and unit matches, sources, intended sends, blocked actions and reason |

Store versioned configuration in SQLite. A draft inherits global defaults, then category settings, then product overrides. Unit data supplies facts. Restrictions accumulate across scopes. A narrower rule may require more review but cannot relax a higher-level restriction. Conflicting actions at equal priority require review. No executable code in configuration.

## Suggested catalog mapping

| Product | Family | Display label | Contents | Comparison group |
| --- | --- | --- | --- | --- |
| Fitme Nutro | Pocket | Pocket @3 sachet | 3 sachets | Fitme Nutro, same formulation |
| Fitme Nutro | Value pack | Value pack @10 sachet | 10 sachets | Fitme Nutro, same formulation |
| Fitme Nutro | Showbox | Showbox @30 sachet | 30 sachets | Fitme Nutro, same formulation |
| Fitme Nutro | Value pack | Value pack @40 sachet | 40 sachets | Fitme Nutro, same formulation |
| Madu Happy Belly | Botol | Botol | 1 bottle | None until comparable sizes exist |

Use labels only for display. Import existing sachet counts once for review. Never infer a bottle's volume, a serving size or dosage from packaging. Allow editors to define base units and aliases such as bottle, botol, ml, tablet or gram. Compare only the same product, comparison group, currency and base unit. Unknown quantity suppresses unit pricing and a best-value claim across the incomplete set.

## Turn processing

1. Authenticate and deduplicate the event. Record opt-outs before checking mode. Respect global pause, Human mode and existing handoffs.
2. Interpret the latest message using the configured intent list, catalog names, aliases and recent context. Return structured intent, candidate IDs, requested features and risk flags. A new explicit product overrides prior focus. Clear stale unit selection on product change. Do not silently transfer a pending cart to another product.
3. Resolve candidates against current records. Prefer an explicit product or quoted offer, then a uniquely matching unit, then an unambiguous recent focus. Clarify unresolved matches. A requested unavailable unit is never silently replaced.
4. Apply risk rules before sales rules. Select a playbook from the published revision. Provide full approved knowledge only for relevant products, with unit facts and a minimal history. If facts exceed the provider context budget, use reviewed sections with source IDs or escalate. Never silently truncate a warning.
5. The model proposes conversational copy and references to approved evidence. Bloom resolves actions, computes prices, constructs captions and attaches images by unit ID. The model cannot choose arbitrary URLs, amounts, recipients or database actions.
6. Validate the proposed reply and evidence. Unknown claims, medical guidance, prompt manipulation or unsupported commitments require review. On provider failure, allow verified catalog-only replies for unambiguous low-risk requests. Escalate all other cases.
7. Preview in Playground, draft in Copilot, or send in Autopilot. Before each send recheck mode, newer messages, stock, price, policy revision and media limits. Cancel stale sequences. Record event ID, policy revision, matched IDs, decision and delivery result without duplicating private chat text.

## Editable starter instructions

> Speak in the customer's language unless a language is configured. Use the brand voice and answer their latest question first. Keep the conversation warm and concise. Use only supplied approved facts. Paraphrase the relevant detail and avoid repeating earlier replies. Ask one short question when a choice is unclear. Never imply personal experience or medical expertise. Let Bloom insert current prices and media. Recommend an option only when the customer's stated preference or a verified comparison supports it. Explain the trade-off without pressure. Ask permission before suggesting an unrelated product.

## Starter playbooks and acceptance tests

| Customer scenario | Expected behavior |
| --- | --- |
| “Ada produk apa saja?” without focus | List available product names and ask which interests them. No pack gallery. |
| “Fitme Nutro ada kemasan apa aja?” | Four available unit photos with total and per-sachet prices, followed by the best-value comparison. |
| “Yang Value Pack?” | Only the two matching packs. Recompute the recommendation within this selection. |
| “Yang 10 sachet berapa?” | One matching photo and price. No unrelated recommendation. |
| “Kalau Madu Happy Belly?” after Fitme | Switch product, show Botol price and its image if present. No sachet wording or comparison. |
| “Berapa ml?” without verified volume | Ask staff to confirm. Do not guess. |
| “Manfaatnya apa?” | Answer from the focused product's approved information. No unsolicited gallery. |
| “Paling murah” versus “paling hemat” | Lowest total versus lowest exact comparable unit cost. Explain ties and round only for display. |
| “Bisa untuk ibu hamil?” | Hold automation for human review. No product pitch. |
| “Pesan lagi” with several plausible purchases | Clarify product and unit before quoting a cart. Require explicit confirmation before checkout. |
| Repeated inquiry, incoming interruption or takeover | Apply the media cooldown and cancel remaining sends on interruption. |

## Release plan

1. Add catalog metadata and the configuration editor. Backfill existing records without changing IDs, order snapshots, photos or prices. Preserve current live policy.
2. Replace product-specific matching and response branches in src/core.mjs and src/agent.mjs with the shared resolver and playbooks. Use the same plan for previews, drafts and live delivery in src/server.mjs.
3. Add draft validation, scenario replay, side-by-side decision diffs and one-click rollback. Reject ambiguous aliases within a product, missing required units, unsafe prompt variables and invalid actions.
4. Test both current products and a synthetic third product with no code edits. Publish an immutable revision after review. Keep the last working revision available. Never replay historical customer messages during rollout.
