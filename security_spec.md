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

## 2. The "Dirty Dozen" Attack Payloads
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
