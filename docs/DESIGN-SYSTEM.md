# SpendLog Design System

## Identity & Typography

- **Product Name**: SpendLog
- **Logo**: Approved `04A` Ribbon Emerald SVG (`client/public/assets/SpendLog-04-Ribbon-Emerald.svg`)
- **Typography**: Local `Manrope` font family (`400`, `500`, `600`, `700` in `client/public/assets/fonts/`, `Manrope-OFL.txt` license preserved)
- **Theme**: **Light theme only** — no dark mode toggle or alternative theme selector.

## UI & Accessibility Standards

- Responsive desktop sidebar rail (`Shell.tsx`) + mobile-friendly navigation.
- Consistent loading, empty, error, and recovery states across all ledger, planning, forecast, and settings views.
- Balance privacy toggle masks sensitive amounts across overview and detail views.
- Keyboard navigation, semantic landmarks, and WCAG-aligned contrast on light surfaces (`#F4F9F6` canvas, emerald primary accents, crisp tabular numerals).
