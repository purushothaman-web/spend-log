# Compose design and screen register

Design reference. Actual release behavior and current limits are in the [app guide](README.md).

## Frame, brand and motion

- Light Material 3, dynamic color off. Use the [04A ribbon](../../client/public/assets/SpendLog-04-Ribbon-Emerald.svg) for adaptive icon and launch artwork. Prepare a separate monochrome notification silhouette. Bundle [Manrope](../../client/public/assets/fonts) regular, medium, semibold and bold with license. Translate the Lucide outlines to vector assets with applicable notices. Pair icon controls with accessible names.
- Canvas #F6F8F5, white surfaces, ink #12392F, secondary #61756F, action #00745B. Use the illustrated contour hero from #063A31 to #00664D with #76EFB7 highlights and #DFF5E8 soft fills. Amber for attention, rose for losses and indigo for comparisons. Include signs, labels and text equivalents. Validate contrast in the actual background.
- Start with 17 dp gutters, 19–26 dp card radii, 8 dp spacing rhythm, 48 dp minimum touch targets and 20–24 dp icons. Suggested type in sp is 12 caption, 14 supporting, 16 body, 20 section, 32–36 balance. Allow wrapping and vertical growth before truncating numbers. Respect system bars, cutouts, gesture area and keyboard. Omit the browser phone frame and mock status bar.
- Cold launch uses the [system splash](https://developer.android.com/develop/ui/views/launch/splash-screen) and a matched Compose handoff. Animate the ribbon strokes and green glow, bring the wordmark up around 670 ms and fade/scale away over 360 ms at about 2.1 s for full replay. Tap skips. Never delay a ready return, show two logos in sequence or show private content before unlock. Warm resume goes directly to lock or prior screen. Replay from More returns there.
- Use 180–240 ms fade/slide for navigation, 240–320 ms sheet motion, subtle press scale, progress sweep and amount interpolation after committed changes. Interrupt safely. Reduced motion and disabled system animations show final values immediately. Avoid repeating motion on recomposition or TalkBack announcements every frame.

## Navigation contract

Phone bottom bar uses five equal-width slots within safe insets. **Home · Activity · + · Plan · More**. The raised filled circular + sits at 50% of available width, has the label “Add transaction”, never becomes selected and never covers list actions. Preserve the current tab, list offset, selected date and filters through Add. On wide windows use a rail with the same order and optional list/detail panes. Accounts opens from the balance or first row of More.

Use a single activity with typed routes and separate saved tab stacks. Back dismisses keyboard, sheet, child and root in order. Prompt to retain or discard dirty drafts. Restore focus to the invoking control. Deep links resolve identity, lock and workspace before navigation. Support predictive back. Never carry a draft across owners.

## Screen inventory and exit checks

| ID | Required content and outcome | Phase |
|---|---|---|
| home | Workspace, greeting, profile, inbox, mask, balance, payday countdown, daily allowance breakdown and monthly spend. Scan, Voice, Transfer, Ask, pending payments, pinned/recent repeats, activity, budget and evening review open their targets. | 10–12 |
| activity | Group by date with signed amounts, merchant, category and method. Combine search and filters, clear, paginate and drill into edit, repeat, delete, restore or history. | 10 |
| plan | Open budgets, goals, salary, cycle close, commitments, calendar, what-if, people, liabilities, wealth and challenges. Totals refresh after each change. | 10 |
| more | Accounts first. Group insights, tools, sync, preferences and device controls. Include profile, sign-out and replay splash. Return without losing scroll. | 08–12 |
| accounts | List balances, add bank or other account, inspect entries, reconcile discrepancy and archive with guards. | 10 |
| budgets | Create and edit period and limits. Show allocations, consumption and exceeded state. Drill into contributing transactions. | 10 |
| goals | Create, prioritize, contribute, protect savings and show milestone and remaining target. | 10 |
| salary | Edit payday and cycle, income sources, allocations and unallocated balance. Preview rollover. | 10 |
| cycle | Review income, spending, closing balance, blocked items and statement version. Close, reopen, correct and close again. | 10 |
| bills | Create recurring commitments, manage occurrence actions, due states, price changes and paused series. | 10 |
| calendar | Browse months, select a day and open its transaction, payday or bill. Handle empty days. | 10 |
| forecast | Switch 30/60/90 days, explore low point and date, simulate purchase, compare and manage saved scenarios and snapshots. | 10 |
| people | Show both debt directions, split bill, inspect person and settle partially or fully. | 10 |
| loans | Inspect card usage, repayment source and statement. Change principal, rate and tenure to inspect EMI and schedule. | 10 |
| worth | Inspect assets and liabilities, add dated valuations and show net change. | 10 |
| challenges | Create a spending cap or no-spend challenge and show current status, finish and history. | 10 |
| insights | Switch weekly/monthly comparison, investigate categories, merchants, recurring increases and outliers. | 12 |
| health | Explain score, component values, runway, saving rate and debt pressure with source records. | 12 |
| replay | Select month, move through highlights, compare prior month and open source activity. | 12 |
| assistant | Prompt chips, typed questions, follow-ups, evidence, optional explanation and reviewable action drafts. | 12 |
| rules | Preview alias/category correction against matches. Save, inspect and remove without silent backfill. | 11 |
| imports | Pick CSV/XLSX/PDF, map, preview, exclude duplicates, commit, inspect batch, roll back and export CSV. | 11 |
| evening | Review today's total, pending entries, upcoming bills and tomorrow's allowance. Snooze or finish. | 11 |
| history | Inspect revision values, actor/source and date. Restore eligible deletions with an impact preview. | 10 |
| sync | Show mode, last successful pull, pending count, errors, retry, migration and three-way conflict resolution. | 09 |
| detection | Explain notification access, enable selected apps, test examples, pause or revoke. | 11 |
| security | Mask, lock now, device credential, biometric, immediate/1/5 minute timeout, previews, screenshots, encryption status, motion, linked sign-in, 2FA, recovery and active devices. | 09 |
| widgets | Preview masked or revealed data, select widget contents and try launcher, tile, share and notification entry. | 11 |
| reminders | Toggle each reminder, timing and quiet hours. Show system denial and settings recovery. | 11 |
| welcome | Choose Google, email, register, verify, recover, demo or local setup. Complete second factor when challenged. | 09 |
| profile | Edit identity, switch workspace, manage sessions, log out or review deletion consequences. | 09 |
| setup | Persona, locale, account, cycle and reserves. Resume incomplete setup and edit later. | 09–10 |
| backup | Export, schedule weekly, preview, unlock, restore, verify and select data for deletion. | 11 |
| updates | Show current and latest builds, notes, download progress, verification and installation consent. | 14 |

## Sheets and cross-screen states

- **+** opens Expense, Income and Transfer first, then more types, shortcuts and repeats. Use an amount-first decimal field, independent account and payment method, target when relevant, category, merchant, date, notes, tags and receipt. Keep confirm visible above the keyboard. Validate inline, prevent double submit, report saved state and update originating totals. A transfer needs both accounts.
- **Review** opens candidates individually. Show app, extracted values, confidence, matched rule, duplicate evidence and account. Accept, edit, link existing, ignore or defer. Reopen a deferred item. The two sample payments are Google Pay · Saravana Bhavan ₹180 and PhonePe · Indian Oil ₹1,200. Only the approved entry affects Home.
- **Scan, share, voice and text** show source preview, corrections, multiple selectable entries, retry and manual fallback. **Simulate** shows before/after and alternative dates. **Conflict** shows all versions and consequences before choosing. **Lock** masks sheet content too.
- Every destination needs loading, empty with next action, populated, offline cached with timestamp, recoverable failure and permission/locked states where applicable. Distinguish saved locally, pending sync, synced and needs review. Announce validation and completion once. Charts need readable summaries and equivalent lists. Mask amounts in accessibility nodes as well as pixels.
