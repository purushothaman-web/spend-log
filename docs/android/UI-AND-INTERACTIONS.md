# Android UI & Interactions — PLANNED / NOT STARTED

> **Status**: **PLANNED / NOT STARTED**.

## Screen Structure

- Single-activity navigation host with persistent bottom bar (**Home, Activity, Plan, Accounts, More**) on compact phones and a navigation rail on wide windows.
- Distinct Add floating action button above the bottom bar without covering totals or list actions.
- Material 3 components with fixed SpendLog 04A light brand colors (dynamic color disabled) and local `Manrope` font resources.
- Adaptive launcher icon using the 04A Ribbon paths on a light background; single-color notification silhouette.

## Quick Add Journey

1. Home, launcher shortcut, widget, or inbox opens the composer (authenticating first if locked).
2. Show **Expense**, **Income**, and **Transfer** first; group refunds, splits, loans, and adjustments under More types.
3. Independent payment method and financial account selection, recent category, merchant correction, date, note, and optional receipt.
4. Require explicit confirmation for drafts parsed from text, speech, notification, or OCR.
5. Save entry and outbox operation together with truthful status (`Saved on device`, `Pending sync`, `Synced`, `Needs review`).

## Accessibility & Verification Targets

- Compose semantics for groups, roles, headings, toggles, progress, errors, and action labels.
- TalkBack reads sign, currency, category, and sync status without exposing masked amounts.
- Verify font scales `1.0`, `1.3`, `2.0`, reduced motion, `360 dp` phones, landscape, and tablet windows on physical devices.
