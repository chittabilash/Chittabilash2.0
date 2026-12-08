# Security Specification (Phase 0)

## 1. Data Invariants
1. No unauthenticated caller (`request.auth == null` or `email_verified != true`) may read or write any shop, staff, product, category, customer due, or ledger document.
2. Only authorized shop members (`/shops/{shopId}/members/{uid}` or bootstrapped owners `champakdal@gmail.com` / `chittabilash@gmail.com`) may access shop operational collections (`categories`, `products`, `customerDues`, `ledgerEntries`).
3. Only the shop Admin (`champakdal@gmail.com`, `chittabilash@gmail.com`, or `members/{uid}.role == 'admin'`) can create, update, or delete operator accounts (`staffProfiles`, `staffCredentials`) or authorize new Google emails (`allowedEmails`).
4. Non-admin shop members cannot list `staffCredentials` and cannot self-escalate their `members/{uid}.role` to `'admin'`.
5. Every document creation and update enforces strict `keys().hasAll(...)` + `keys().hasOnly(...)` / `affectedKeys().hasOnly(...)` allowlists, bounded string sizes (including optional `expiryDate` strictly matching `YYYY-MM-DD`), valid numeric ranges (`>= 0`), regex-guarded document IDs, and server-verified timestamps (`request.time`).

## 2. Dirty Dozen Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated read of `/shops/roop-o-lekhoni/products/prd-1`.
2. Unverified-email user attempting to create a product or category.
3. Non-member signed-in user attempting to list `/shops/roop-o-lekhoni/customerDues`.
4. Non-admin staff member attempting to `list` `/shops/roop-o-lekhoni/staffCredentials`.
5. Non-admin user creating `/shops/roop-o-lekhoni/members/{uid}` with `role: 'admin'`.
6. Non-admin user updating `/shops/roop-o-lekhoni/staffCredentials/champak` to reset the admin password.
7. Shadow update on `/shops/roop-o-lekhoni/products/prd-1` injecting an extra field `isVerified: true`.
8. Value poisoning on `/shops/roop-o-lekhoni/products/prd-1` setting `sellingPrice: -50` or `stock: "ten"`.
9. Resource poisoning creating a document with a 500-character ID or invalid characters (`../admin`).
10. Client-forged timestamp (`createdAt` or `updatedAt` != `request.time`).
11. Deleting or overwriting `/shops/roop-o-lekhoni` root doc by a non-admin.
12. Unbounded `history` array (> 100 items) written to `/shops/roop-o-lekhoni/customerDues/{dueId}`.
