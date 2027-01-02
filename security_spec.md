# Nagri Resale — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default Deny**: All paths not explicitly matched deny all reads and writes.
2. **User Profile Isolation (`/users/{userId}`)**:
   - Contains PII (`email`). Only the owning UID or a verified admin may `get` a profile. Only verified admins may `list` profiles.
   - Users cannot self-assign `role: 'super_admin'` or `'master_super_admin'` on create or modify `role`, `uid`, `email`, or `createdAt` on update.
   - Timestamps (`createdAt`, `lastLoginAt`) must equal `request.time`.
3. **Authorized Admins Allowlist (`/authorized_admins/{adminEmail}`)**:
   - Document ID must match a valid lowercase email regex and equal `incoming().email`.
   - Only the verified **Master Super Admin – Owner** (`sarvagyamishra70@gmail.com` with `email_verified == true`) can list, add, or remove additional Super Admins.
   - Master Super Admin – Owner cannot be added or deleted via client requests.
   - Any verified user may only `get` their own allowlist entry to verify their own role.
4. **Dynamic Categories (`/categories/{categoryId}`)**:
   - Publicly readable catalog records (zero PII).
   - Only verified admins (Master Super Admin – Owner, bootstrapped owner email `nagrimart@gmail.com`, or emails in `/authorized_admins`) may create, update, or delete categories.
   - Every `image_url` must start with `https://` and stay within 1024 characters.
   - `id`, `created_by`, and `created_at` are immutable after creation; `updated_at` must equal `request.time`.
5. **Product Listings (`/products/{productId}`)**:
   - Publicly readable real-time catalog items (`allow get`, `allow list: if true;`, zero PII).
   - Only verified Super Admins may create, update (SOLD/AVAILABLE toggle, images, or full edit), or permanently delete products.
   - `photo` must be empty, `https://...`, or strictly inside `/assets/products/...`. `photos` array is bounded to max 8 entries.
   - `status` (`"available" | "sold"`) is required on create and must always match `sold ? "sold" : "available"` when present.
   - `id`, `createdBy`, and `createdAt` are immutable after creation; `updatedBy` must equal `request.auth.uid` and `updatedAt` must equal `request.time`.
6. **Deleted Product Tombstones (`/deleted_products/{productId}`)**:
   - Publicly readable minimal tombstones (`id`, `deletedBy`, `deletedAt`) preventing deleted seed listings from reappearing from local cache or static bundle.
   - Only verified Super Admins may create or remove tombstones; updates are forbidden.
7. **Deletion Jobs (`/deletion_jobs/{jobId}`)**:
   - Admin-only workflow log tracking pending, completed, partial_failed, failed, and not_needed GitHub image deletions.
   - Ordinary visitors and non-admin signed-in users cannot read, list, create, update, or delete deletion jobs.
8. **Homepage Sections (`/homepage_sections/{sectionId}`)**:
   - Publicly readable dynamic marketplace sections (`allow get`, `allow list: if true;`, zero PII).
   - Stores only section configuration and bounded `productIds` array (max 50), never duplicated product data.
   - Only verified Super Admins may create, edit, reorder, enable/disable, or delete custom sections; built-in sections (`featured`, `fresh_arrivals`, `top_picks`) cannot be deleted.
   - `id`, `sectionType`, `createdBy`, and `createdAt` are immutable after creation; `imageUrl` must be empty, `https://...`, or strictly inside `/assets/products/...`.

## 2. The "Dirty Dozen" + Product Management Attack Payloads
1. Unauthenticated read of `/users/uid123` → `PERMISSION_DENIED`.
2. Non-owner verified user read of `/users/victimUid` → `PERMISSION_DENIED`.
3. Non-admin `list` query on `/users` → `PERMISSION_DENIED`.
4. Self-assigned privilege escalation on `/users/u1` create (`role: "master_super_admin"`) → `PERMISSION_DENIED`.
5. Shadow field injection on `/users/u1` create (`isVerified: true`) → `PERMISSION_DENIED`.
6. Spoofed client timestamp on `/users/u1` create (`createdAt: "2020-01-01T00:00:00Z"`) → `PERMISSION_DENIED`.
7. Email spoofing on `/authorized_admins/evil@gmail.com` with `email_verified: false` claiming admin email → `PERMISSION_DENIED`.
8. Non-owner Super Admin trying to authorize another admin → `PERMISSION_DENIED`.
9. Deleting protected Master Super Admin entry `/authorized_admins/sarvagyamishra70@gmail.com` → `PERMISSION_DENIED`.
10. Non-admin creating a category `/categories/cat1` → `PERMISSION_DENIED`.
11. Admin creating a category with `image_url: "javascript:alert(1)"` or > 1024 chars → `PERMISSION_DENIED`.
12. Poisoned 1.5KB document ID on `/categories/<1500 chars>` → `PERMISSION_DENIED`.
13. Non-admin toggling `sold: true` on `/products/hatchback-swift` → `PERMISSION_DENIED`.
14. Non-admin deleting `/products/hatchback-swift` → `PERMISSION_DENIED`.
15. Non-admin creating tombstone `/deleted_products/hatchback-swift` → `PERMISSION_DENIED`.
16. Non-admin reading/listing `/deletion_jobs` → `PERMISSION_DENIED`.
17. Admin injecting shadow field `secret: "x"` or > 8 photos on `/products/p1` → `PERMISSION_DENIED`.
18. Admin storing `photo: "javascript:alert(1)"` or path traversal `/assets/products/../../etc/passwd` → `PERMISSION_DENIED`.
19. Non-admin creating/updating/deleting `/homepage_sections/featured` or custom section → `PERMISSION_DENIED`.
20. Deleting built-in homepage section `/homepage_sections/featured` even as admin → `PERMISSION_DENIED`.
21. Admin creating `/homepage_sections/s1` with >50 `productIds` or invalid `imageUrl: "javascript:alert(1)"` → `PERMISSION_DENIED`.
