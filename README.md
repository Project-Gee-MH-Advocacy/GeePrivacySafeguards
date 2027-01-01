# GeePrivacySafeguards

[ProjectGee.com](https://projectgee.com/) · [How Gee works](https://projectgee.com/rights/how-it-works) · [Technical documentation](https://github.com/Project-Gee-MH-Advocacy/GeeTechnicalDocumentation#readme) · [Data boundaries](https://github.com/Project-Gee-MH-Advocacy/GeeTechnicalDocumentation/blob/main/documentation/architecture/data-boundaries.md)

Review a selection in the browser, confirm it once and discard it on any edit. The JavaScript module
validates the four public fields and counts outcomes in memory. The caller decides what to do with the
approved selection. The module itself makes no network requests.

[What gets shared](#1-what-crosses-the-boundary) · [Run the checks](#2-run-the-checks) ·
[Connect a review](#3-connect-a-review) · [Count outcomes](#4-count-each-attempt) ·
[Review and recovery](#5-review-and-recovery)

> **Local verification** · Run `bash scripts/test.sh` with Node.js 24 for the nine privacy checks.
>
> GitHub Actions is paused. Record the revision, commands and results in your review.
> Keep Actions disabled until the owner explicitly resumes it.

## 1. What crosses the boundary

In the [source finder](https://github.com/Project-Gee-MH-Advocacy/GeeFrontendWebApplication),
**Show sources** confirms a ticket and filters four links locally. The diagram also shows
a separate simulated recipient. On [ProjectGee.com](https://projectgee.com/rights/how-it-works),
**Send** can use AI immediately for an eligible topic. Turning on **Customize topics and answer style before
sending** adds a review step.

```mermaid
flowchart TD
    accTitle: One ticket and two possible consumers
    accDescr: Approval releases only four fields. A local filter stays in the page. A simulated recipient validates the selection again.
    A["Preview a selection"] --> B["Hold one ticket in memory"]
    B -->|Edit or clear| C["Revoke ticket"]
    B -->|Confirm| D{"Same ticket and choices?"}
    D -->|No| E["Keep local help"]
    D -->|Yes| F["Copy four fields once"]
    F -->|Source finder| G["Filter four local links"]
    F -->|Simulation| H{"Recipient allows selection?"}
    H -->|No| E
    H -->|Yes| I["Simulate a lookup"]
```

[The module](src/privacy.mjs) validates choices and counts outcomes in memory.
The caller owns the screen, explicit confirmation, transport, response checks and clearing of local content.
A public topic can still reveal a sensitive interest. Explain what will be shared, with whom and why.
Keep the original question, search text, conversation history and identity outside the selection.

## 2. Run the checks

From the repository root with Node.js 24 and Bash, run the following.

```bash
bash scripts/test.sh
```

The [synthetic tests](test/privacy.test.mjs) exit zero on success. No installation, account or network is needed.
They exercise permission changes, rejected fields, replay, simulated lookups and late replies.
They do not test a deployed browser, service or authorization policy.

The browser loads a single native JavaScript module with no dependencies. To reproduce its file size,
run `wc -c < src/privacy.mjs` and `gzip -cn src/privacy.mjs | wc -c`.
The initial module measured 4,529 bytes before compression and 1,578 bytes with gzip.

## 3. Connect a review

In the browser, create a gate for the active catalogue. Use the module from the repository root
or run the complete example with Node.js. The example simulates an explicit Send action.

```bash
node --input-type=module <<'JS'
import { createReviewGate, validateSelection } from './src/privacy.mjs'
const policy = { intents: [7], topics: [18, 19], styles: ['plain', 'next'] }
const gate = createReviewGate(policy)
const choices = { intent: 7, topics: [18], style: 'next', tally: false }
const ticket = gate.preview(choices)
const approved = gate.confirm(ticket, choices)
if (!approved || !validateSelection(approved, policy)) throw new Error('Expected a public selection')
if (gate.confirm(ticket, choices) !== null) throw new Error('Reused ticket accepted')
JS
```

Expect a silent exit. The gate copies the policy on creation. Each list must be nonempty and contain
unique approved values. Use plain data records and dense arrays from the current JavaScript environment.

| Field  | Selection rule                                                        |
| ------ | --------------------------------------------------------------------- |
| intent | One integer from 0 through 8 in the intent list                       |
| topics | One to eight distinct approved integers from 0 through 9999, in order |
| style  | An approved choice among `next`, `plain`, `words` and `written`       |
| tally  | Boolean only. Present an unchecked preference by default              |

1. Call `preview(selection)` when the review opens. Opening a new review revokes the prior ticket, even if the new selection is invalid.
   An invalid review returns `null`. Keep a valid ticket in the view's memory.
2. On any edit, dismissal, history change, clear or expiry, call `clear()`. Require a fresh review even if the
   reader restores earlier values. Replace the gate on a catalogue change.
3. On Send, pass the ticket and the current visible choices to `confirm`. The matching ticket is consumed
   even if the choices changed. A mismatch, extra field, invalid ticket or repeated confirmation returns `null`.
   A valid result is a fresh frozen object with a frozen topics array. Never forward the ticket.
4. At a simulated recipient call `validateSelection(input, policy)` with the recipient's independent catalogue.
   An unexpected field such as `draft` must return `null` before lookup. The actual service must also limit request
   size, reject duplicate keys during decoding, validate combinations and enforce access independently.

If any check fails, keep local guidance and support links available. Never retry with the original question.

## 4. Count each attempt

Create one `createAttemptCounters()` instance per view lifetime. Call `start()` before local routing,
then again for a confirmed Send. A status check, selection review, duplicate click or internal retry adds no start.
Share one returned handle across callbacks for the same attempt.

The [source finder guide](https://github.com/Project-Gee-MH-Advocacy/GeeFrontendWebApplication/blob/main/src/guide.mjs)
illustrates the difference between a ticket and an attempt. **Form 7** opens a review. Cancel it before
seeing sources and the attempt ends as `cancelled`. **Form 7 or Form 11?** returns a useful clarification.
That attempt ends as `ready` when the choices appear. Closing the choices discards them without changing
the totals. The guide ignores a second click on the cleared field before it can start another attempt.
The caller handles duplicate submissions. The counter handles duplicate endings.

- `finish('ready')` marks an accepted answer or clarification. Use `unavailable` when no supported reply is available.
- Record `cancelled` on clearing or replacement, `timed_out` at the deadline and `interrupted` on connection loss
  or expiry. The first valid call returns true. Every later call returns false.
- Cancel transport and discard stale replies in the caller. Clearing cannot retract a prior transmission.
- Record a deliberate wording switch with `rephrase(true)` only after opt-in. This never closes an attempt.

`snapshot()` returns frozen cumulative totals. A start with no observed ending remains counted.
The module never writes to storage, logs events or sends metrics. Keep client and service totals separate.
An exporter must avoid counting the same cumulative snapshot twice.

## 5. Review and recovery

Follow the [privacy contract](https://github.com/Project-Gee-MH-Advocacy/GeeTechnicalDocumentation/blob/main/documentation/examples/GeePrivacySafeguards.md)
and [engineering standards](https://github.com/Project-Gee-MH-Advocacy/GeeTechnicalDocumentation/blob/main/documentation/standards/engineering.md).
Before adding a style or field, test valid requests, old consumers, extra fields, replay and consent withdrawal.
If legitimate selections fail, check the two catalogue editions first. Restore a compatible pair, invalidate
old tickets and rerun the synthetic tests. Report issues with synthetic inputs and the affected commit only.
