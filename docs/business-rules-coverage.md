# Business rules → automated tests

Run everything with `npm test` (builds, then runs all suites).

| # | Rule | Where it is enforced | Test |
|---|---|---|---|
| 1 | No customer registration or password | No account routes; `customers` has no credential columns | Phase 5 sweep (10 routes 404, schema check, checkout has no password field) |
| 2 | Identify customers by normalized mobile | `normalizeMobile` + `customers.mobile` CHECK/UNIQUE | Phase 3 (`98765 43210`, `+91-9876543210`, `09876543210` → one customer) |
| 3 | One customer record per mobile | `UNIQUE(mobile)`, upsert in `createOrder` | Phase 3 (customer count = 1), Phase 5 (UNIQUE present) |
| 4 | Reuse the record on repeat orders | `createOrder` | Phase 3 (`repeatCustomer`, existing name kept) |
| 5 | Each purchase is a separate order | `orders` row per purchase | Phase 3 (two orders, same customer) |
| 6 | Delivery address snapshot per order | `orders.delivery_*`, `saveDelivery` | Phase 3 and 4 (editing one order leaves the other untouched) |
| 7 | Immutable order history | SQLite triggers; no edit UI for items/prices | Phase 1 (triggers), Phase 4 (no edit controls; delivered order locked), Phase 5 (triggers installed) |
| 8 | Frictionless checkout | Checkout asks name + mobile only | Phase 5 (exactly two visible inputs) |
| 9 | Delivery details after confirmation | Address form on `/order/[orderNumber]` | Phase 3 (order created without address), Phase 5 (form only on confirmation page) |

Security and privacy: admin access control, session integrity, uploads and login throttling are covered by Phase 4. Service-worker cache isolation (private routes never stored or served) is covered by Phase 5, with the worker run in a sandbox against hostile cases.
