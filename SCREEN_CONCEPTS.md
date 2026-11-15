# Representative Screen Concepts

## Permission boundary

| Experience | Can see | Must never see or do |
| --- | --- | --- |
| Public | Published listings, permitted quality/certification summaries, public marketplace content | Private farmer details, reserve prices, buyer data, internal verification evidence, financial calculations |
| Buyer | Eligible listings, permitted verification summaries, transparent buyer charges/logistics terms, own bids/orders | Farmer reserve price, farmer net-realisation breakdown, other buyers' identity/private data, internal reviews |
| Farmer | Own profile/farm/lots, own offers/orders, farmer net-receipt breakdown, support | Other farmers' records, buyer KYC evidence, admin-only risk/review data |
| Admin | Role-scoped operations queues and documented evidence | Unrelated records or high-risk actions without permission, reason, and audit trail |

## 1. Public marketplace

**Purpose:** establish trust and help visitors discover available produce without exposing transactional private data.

```text
┌─────────────────────────────────────────────────────────────────┐
│ Brand   Explore produce   Organic marketplace   For farmers Help │
│                                      Sign in / Create account    │
├─────────────────────────────────────────────────────────────────┤
│ Fresh produce, traded with confidence                            │
│ Search crop / region / availability        [Explore lots]       │
│ Editorial farm image; low-bandwidth alternative always supplied │
├─────────────────────────────────────────────────────────────────┤
│ Live auctions        Verified produce        Certified organic   │
│ [listing cards with quantity, location, verification type]      │
├─────────────────────────────────────────────────────────────────┤
│ How it works: inspection → bidding → farmer approval → delivery │
└─────────────────────────────────────────────────────────────────┘
```

Organic cards use a premium grain/saffron editorial treatment only when the organic label is precise. `Certified organic`, `Farmer-claimed organic`, and `Naturally grown` remain visibly different labels.

## 2. Buyer marketplace and auction detail

**Purpose:** make an informed bid with trusted produce information and clear buyer costs, without revealing the farmer's confidential economics.

```text
┌ Buyer navigation ───────────────────────────────────────────────┐
│ Marketplace | Auctions | Orders | Saved | Verification           │
├────────────────────────────┬────────────────────────────────────┤
│ Produce images / video     │ Live auction                       │
│ Crop, grade, origin        │ Current bid / minimum next bid    │
│ Verified quantity          │ Server-authoritative countdown     │
│ Farm inspected             │ [Place bid]                       │
│ Produce assessed           │ Buyer eligibility status           │
│ Organic status             │                                    │
├────────────────────────────┴────────────────────────────────────┤
│ Buyer charges | logistics terms | delivery terms | refund policy │
│ Farmer approval required before final transaction                │
└─────────────────────────────────────────────────────────────────┘
```

The buyer page never displays the reserve price, farmer commission, farmer logistics deductions, farmer net receipt, private farm documents, or the AI's farmer-facing recommendation. Bid events show only permitted auction state and anonymised/authorised activity.

## 3. Farmer mobile home and offer approval

**Purpose:** make the farmer's four core actions and final selling decision effortless on a low-end Android phone.

```text
┌──────────────────────────────────────┐
│ Good morning, [farmer name]   भाषा ▾ │
│ 2 offers need your review            │
│ [WhatsApp help]  [Voice assistance]  │
├──────────────────────────────────────┤
│ Your summary                          │
│ Active auctions  2 | Orders  1        │
│ [Sell Produce]                        │
├──────────────────────────────────────┤
│ Bottom navigation                     │
│ Sell Produce | My Auctions | My Orders│
│ Get Help                              │
└──────────────────────────────────────┘
```

The home dashboard provides summary and quick access only; the four actions are retained exactly as `Sell Produce`, `My Auctions`, `My Orders`, and `Get Help`. WhatsApp and voice assistance are prominent on home, listing, offer, and help contexts.

### Farmer offer approval (critical screen)

```text
┌ Offer for Grade A tomatoes                         [Help / voice]┐
│ Buyer offer               ₹ [amount]                             │
│ Verified quantity         [quantity] [unit]                      │
│ Gross transaction value   ₹ [amount]                             │
│ Platform commission       − ₹ [amount]                           │
│ Logistics charges         − ₹ [amount]                           │
│ Other deductions          − ₹ [amount]   [View details]          │
│ ───────────────────────────────────────────────                 │
│ Estimated amount to you   ₹ [amount]                             │
│                                                                     │
│ AI suggestion: [simple-language explanation of reasoning]        │
│ Why: buyer reliability, verified quantity, logistics, net amount │
│ You decide. AI cannot accept this offer for you.                  │
│ [Accept offer]                 [Decline]                         │
└─────────────────────────────────────────────────────────────────┘
```

All rows use the farmer's locale, plain-language labels, and explicit `estimated` wording where a value can change. The accept action opens a final confirmation that restates the estimated net receipt and the fact that the farmer is authorising the sale. A failure/retry state preserves the decision context and never claims success before server confirmation.

## 4. Admin operations

**Purpose:** enable authorised staff to resolve queues accurately while retaining accountability and minimising sensitive-data exposure.

```text
┌ Admin rail ────────┬ Verification queue ───────┬ Review panel ──┐
│ Overview           │ Priority / assignment     │ Evidence scope  │
│ Verification       │ Mobile / identity / farm  │ Decision        │
│ Listings           │ / produce filters         │ Reason code     │
│ Auctions           │                            │ Audit context   │
│ Payments           │ Selected record           │ [Approve/return]│
│ Logistics          │                            │                  │
│ Support            │                            │                  │
└────────────────────┴────────────────────────────┴────────────────┘
```

Admin verification UI always shows the exact verification type and scope. High-risk actions require the minimum necessary permission, a reason code, confirmation, and an audit record. Payment, reserve-price, and identity-document views are separate role-gated contexts rather than default queue columns.

## Cross-experience states

- **Verification:** present independent mobile, identity, farm, produce, and buyer-eligibility badges with status/scope/date.
- **Connection:** every action capable of failing shows a plain retry option and honest saved/pending/failed status.
- **Privacy:** public and buyer interfaces use intentionally limited data models; hiding a panel is not treated as permission control.
- **Support:** AI assistance identifies itself, offers a human handoff, and preserves the selected language.
