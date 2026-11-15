# Design System

## Purpose and boundaries

This is the Phase 02 visual and interaction foundation for the public marketplace, buyer workspace, farmer portal, and internal admin experience. It defines reusable standards only; it does not create application pages, connect APIs, or implement business workflows.

The system balances a premium, trustworthy buyer experience with an exceptionally simple, mobile-first farmer experience. All experiences use the same semantic tokens and verification vocabulary, while density and navigation adapt to the user and permission boundary.

## Design principles

1. **Farmer control is visible.** Any sale-related design makes the farmer's final approval unmistakable.
2. **Trust is specific.** Show what was verified, by whom, and when; never use a vague all-purpose verified badge.
3. **Clarity over visual novelty.** Amounts, quantity, quality, timing, and status are immediately understandable.
4. **Premium through restraint.** Buyer/public surfaces use generous whitespace, warm editorial imagery, and quiet hierarchy—not decorative clutter.
5. **Works on a low-end phone.** Farmer flows remain usable on 360px Android devices, poor connections, and with text enlarged.
6. **Language is a product feature.** Every component accommodates the 10 launch languages and locale-aware formatting.
7. **Permissions shape UI.** A screen never suggests that public, buyer, farmer, or admin users can access another audience's data or actions.

## Tokens

Tokens are semantic names. Components must consume semantic tokens, not raw colour values, so themes and future brand adjustments remain contained.

### Colour

| Semantic token | Value | Intended use |
| --- | --- | --- |
| `color.brand.deep` | `#102820` | Premium hero surfaces, high-emphasis buyer/admin navigation |
| `color.brand.primary` | `#163B2F` | Primary actions, selected states, trusted platform identity |
| `color.brand.support` | `#2E6B54` | Secondary brand emphasis and positive supporting surfaces |
| `color.accent.saffron` | `#D88A26` | Limited premium emphasis, auction attention, non-destructive highlights |
| `color.accent.grain` | `#E5B04E` | Organic/editorial accents, never the sole status indicator |
| `color.surface.canvas` | `#F8F7F2` | Default warm page background |
| `color.surface.default` | `#FFFFFF` | Cards, dialogs, elevated content |
| `color.surface.subtle` | `#EDF4EF` | Low-emphasis farmer guidance and selected filters |
| `color.text.strong` | `#14211C` | Primary text |
| `color.text.muted` | `#5F6E67` | Supporting text; never the only presentation of critical data |
| `color.border.default` | `#D9E0DB` | Quiet dividers and input boundaries |
| `color.status.success` | `#177245` | Completed/safe state paired with text/icon |
| `color.status.warning` | `#A9620A` | Pending/attention state paired with text/icon |
| `color.status.danger` | `#B42318` | Error/rejected/destructive state paired with text/icon |
| `color.status.info` | `#175CD3` | Informational/active state paired with text/icon |

Text/background combinations must meet WCAG 2.2 AA contrast. Saffron and grain are accents, not body text colours on light backgrounds.

### Typography

| Token | Desktop | Farmer mobile | Use |
| --- | ---: | ---: | --- |
| `type.display` | 48/56 | 32/40 | Editorial public/buyer hero only |
| `type.h1` | 36/44 | 28/36 | Page title |
| `type.h2` | 28/36 | 24/32 | Major section |
| `type.h3` | 20/28 | 20/28 | Card/section heading |
| `type.body` | 16/24 | 18/28 | Default body; farmer-facing default is larger |
| `type.bodyCompact` | 14/20 | 16/24 | Dense buyer/admin secondary text |
| `type.label` | 14/20, medium | 16/24, medium | Controls and statuses |
| `type.numeric` | 16/24, tabular | 18/28, tabular | Prices, quantities, countdowns |

Use a clean sans-serif interface family plus locale-specific Noto Sans fallbacks. The editorial display face is optional for Latin display text only; any Indian-script heading uses its matching Noto Serif or Noto Sans family without forced Latin styling. Never render critical information as an image.

### Shape, spacing, elevation, and motion

| Token group | Values | Standard |
| --- | --- | --- |
| Spacing | 4, 8, 12, 16, 24, 32, 48, 64, 96px | Use the scale only; farmer task groups favour 16–24px gaps |
| Radius | 8, 12, 16, 24px; full | Inputs/buttons 8; cards 12; feature/media 16–24; chips full |
| Elevation | `flat`, `raised`, `overlay` | Use a border first; reserve shadows for menus, dialogs, and auction action panels |
| Motion | 150–200ms | Functional transitions only; honour `prefers-reduced-motion` |
| Touch target | 44×44px minimum | Farmer critical actions target 48px or larger |

## Multilingual typography and localisation

All of the following locales are launch requirements. Typography loading must be subset by locale where possible, preserve a legible system fallback, and avoid blocking first contentful paint on low-bandwidth devices.

| Locale | Script | Interface/display fallback |
| --- | --- | --- |
| English (`en`) | Latin | Interface sans; optional Latin editorial display face |
| Hindi (`hi`) | Devanagari | Noto Sans Devanagari / Noto Serif Devanagari |
| Odia (`or`) | Odia | Noto Sans Oriya / Noto Serif Oriya |
| Kannada (`kn`) | Kannada | Noto Sans Kannada / Noto Serif Kannada |
| Marathi (`mr`) | Devanagari | Noto Sans Devanagari / Noto Serif Devanagari |
| Bengali (`bn`) | Bengali | Noto Sans Bengali / Noto Serif Bengali |
| Punjabi (`pa`) | Gurmukhi | Noto Sans Gurmukhi / Noto Serif Gurmukhi |
| Telugu (`te`) | Telugu | Noto Sans Telugu / Noto Serif Telugu |
| Tamil (`ta`) | Tamil | Noto Sans Tamil / Noto Serif Tamil |
| Gujarati (`gu`) | Gujarati | Noto Sans Gujarati / Noto Serif Gujarati |

Rules:

- Design containers for at least 35% text expansion versus English; do not hard-code control widths around English labels.
- Use locale-aware formatting for Indian rupees, dates, times, quantities, units, decimal separators, plural forms, and number grouping.
- Keep important numeric values paired with a written label and unit (for example, `₹ 52,000 total`, `500 kg verified quantity`).
- Persist the user's preferred locale and render every portal, WhatsApp template, notification, voice/video option, and support context in that locale when available.
- English is the documented content fallback. Fallback must never silently alter commercial values, legal content version, or verification state.
- Test line height, clipping, wrap, and input readability using every launch script before component release.

## Component inventory

| Component family | Required variants/behaviour |
| --- | --- |
| Buttons | Primary, secondary, tertiary, destructive, icon-only, loading, disabled; one primary decision per action group |
| Navigation | Public header, buyer sidebar/mobile tabs, farmer four-action mobile navigation, admin rail; current location and permission-aware visibility |
| Inputs | Text, phone/OTP, select, date, quantity/unit, currency, file upload, textarea, search; visible label, help, error, success, disabled and offline/retry states |
| Cards | Produce, auction, order, verification, settlement, support, organic, admin queue; cards never hide the key status/action |
| Data display | Price, quantity, grade, auction countdown, timeline, status label, empty state, error state, skeleton, table-to-stack mobile transformation |
| Feedback | Toast, inline validation, alert, confirmation dialog, irreversible-action dialog, progress/retry state |
| Media | Responsive image/video/document evidence, loading placeholder, upload progress, failed-upload retry, access-restricted state |
| Help | WhatsApp entry, voice-assistance entry, help shortcut, AI/human handoff disclosure |

### Verification badge system

Badges are independently composable, text-first, and link to an explanation where permitted. They never collapse into a generic `Verified` label.

| Badge | Meaning | Audience rule |
| --- | --- | --- |
| `Mobile confirmed` | OTP-confirmed contact method | Farmer/account context only unless necessary for support |
| `Identity checked` | Approved identity process completed | Do not expose identity documents or provider details publicly |
| `Farm inspected` | Farm verification/inspection completed | Listing/buyer context may show this status |
| `Produce assessed` | Lot-specific quality/quantity process completed | Show scope/date; never imply future lots are verified |
| `Buyer eligible` | Buyer may participate in the specified auction | Buyer/admin context only; not a public endorsement |

Each badge shows `status + verification type + scope/date` when space permits. A pending, expired, rejected, or unavailable state uses equally explicit language.

### Organic presentation

Organic presentation uses premium editorial cards, grain/saffron accents, certification provenance, and a dedicated discovery filter. It must distinguish the following labels exactly:

- `Certified organic` — approved certificate evidence is current and applicable.
- `Farmer-claimed organic` — farmer assertion; certification is absent, pending, expired, or not applicable.
- `Naturally grown` — descriptive cultivation claim, not an organic certification.

No label substitutes for another. Certification expiry, scope, and evidence availability are surfaced only to the audience allowed to see them.

## Responsive and low-bandwidth rules

| Range | Layout rule |
| --- | --- |
| 360–479px | One-column farmer-first layouts; persistent primary action; no horizontal data-table dependency |
| 480–767px | Two-column only for short summary cards; navigation remains touch-first |
| 768–1023px | Buyer/public content may use two columns; admin data begins compact table mode |
| 1024–1279px | Buyer/admin side navigation; auction detail can use content + action panel |
| 1280px+ | Max-width editorial public layouts; buyer/admin operational density increases without shrinking essential text |

Low-end Android and low-bandwidth requirements:

- Progressive image loading, compressed responsive assets, and no auto-playing high-bitrate video.
- Preserve text/content before nonessential media and defer noncritical UI enhancement.
- Show explicit `Loading`, `Could not load`, `Try again`, `Saved locally`, and `Connection restored` states.
- Never lose a typed listing, bid-intent form, or support message without a clear status. Actual bid submission remains server-authoritative and must not promise an offline submission.
- Avoid hover-only interactions, heavy animation, hidden gestures, and large client-side bundles for farmer flows.

## Accessibility baseline

- WCAG 2.2 AA contrast, keyboard access, semantic landmarks, labelled controls, and visible focus.
- Touch targets meet 44×44px minimum; editable text is at least 16px to prevent unintended mobile zoom.
- Announce meaningful auction status changes through a polite live region without reading every transient update.
- Pair colour with text/icon/shape for every status. Countdown urgency never relies on animation alone.
- Dialogs manage focus, describe consequences, and require explicit confirmation for irreversible actions.
- Support text zoom to 200% and reflow without horizontal loss of critical controls.
- All media has useful alt text/captions or an accessible equivalent. Do not use colour-dependent quality charts without textual values.
- Test with keyboard, screen reader, touch, low bandwidth, 360px width, and all 10 locale scripts.
