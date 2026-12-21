# Jeyam Marachekku Oils — Design System (Phase 1)

> **Current look (redesign):** caramel `#93581e` headings and buttons, white cards on cream `#fcf8f2`, Inter (Hind Madurai for Tamil). Where the older notes below differ (green values, Young Serif), `src/styles/global.css` is correct.

Tokens live in `src/styles/global.css` (`@theme`). Never use raw hex in components.

## Concept
A village oil mill, not a SaaS shop. Warm, tactile, honest. The one memorable device is the
**wood-grain rule** (`.grain-rule`): growth rings of the marachekku (wooden press) used as the
section divider. Everything else stays quiet.

## Palette
| Role | Token | Hex | Use |
|---|---|---|---|
| dark wood | `wood-800` / `900` | #1f4430 / #163223 | Headers, primary CTAs, purity badges, theme-color |
| Oil Gold | `gold-500` / `600` | #c9962b / #a87614 | Highlights, price badges, active pack size, focus ring |
| Cream | `cream-100` / `50` | #f6efdd / #fbf7ec | Page background / card surfaces |
| Earthy Brown | `earth-700` / `900` | #5a3a22 / #2e1d10 | Body text, borders, dividers |

Contrast: body text earth-900 on cream-100 ≈ 14:1; cream-50 on wood-800 ≈ 10:1. Gold-500 is
decorative or on wood-900 only; use gold-600 for text on cream (≥ 4.5:1 for large/bold text only,
verify before small text use).

## Type
- Display: **Young Serif** (+ Noto Serif Tamil fallback) for headings and prices of note.
- UI/body: **Hind Madurai** (covers Latin + Tamil) for pack sizes, forms, checkout.
- Sentence case, no all-caps labels; body 16px/1.6; line length < 70ch.

## Layout & UX rules
- Mobile-first; min 44×44px targets; no horizontal overflow; SVG icons only.
- Left-aligned editorial layout; product photography in warm-framed crops, reserved aspect ratios (no CLS).
- Motion: one page-load moment at most; all else responds to user action; honours `prefers-reduced-motion`.
- Visible gold focus ring on every interactive element.

## Known follow-ups
- Fonts load from Google Fonts for now. Phase 5 should self-host them so the offline shell keeps its type.
- Seed prices are sample values; the owner sets real prices in the admin panel (Phase 4).
