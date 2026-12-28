# Security Specification — Nagri Resale Master Super Admin RBAC

## 1. Roles & Hierarchy
1. **`master_super_admin`** — Permanently anchored to verified Google email `sarvagyamishra70@gmail.com` (`request.auth.token.email_verified == true`). Cannot be removed, downgraded, or modified by any other account.
2. **`super_admin`** — Authorized exclusively via `/super_admins/{email}` (created only by the Master Super Admin) or legacy `/admins/{uid}`. Cannot add, modify, or remove Super Admins, and cannot modify the Master Super Admin.
3. **`user`** — Default role for all newly registered Google accounts. Cannot change their own role or access admin collections.

## 2. Data Invariants
1. **Default Deny**: All unspecified Firestore paths deny read and write access.
2. **Backend Token Verification**: Every authorization decision evaluates `request.auth.uid`, `request.auth.token.email_verified == true`, and `request.auth.token.email.lower()` on Firebase's backend — never trusting manually entered emails or client flags.
3. **Permanent Master Owner Lock**:
   - No write to `/super_admins/sarvagyamishra70@gmail.com` is permitted.
   - No user other than `sarvagyamishra70@gmail.com` can modify the Master Super Admin's `/users/{uid}` document or change their role away from `master_super_admin`.
4. **Role Escalation Prevention**:
   - Normal users cannot set `role` to `super_admin` or `master_super_admin` on create or update.
   - Authorized Super Admins cannot set `role` to `master_super_admin`.
   - When a Super Admin is removed from `/super_admins/{email}`, backend access is revoked immediately on the next request.
5. **PII Isolation**: `/users/{userId}` `get` is strictly restricted to owner or authorized admin; `list` is restricted to admins. `/super_admins/{emailId}` `get` is restricted to Master Super Admin or the matching verified email; `list` is restricted to Master Super Admin only.
6. **Immutable Metadata & Strict Timestamps**: `uid`, `provider`, and `createdAt` are immutable on `/users/{userId}`. All `createdAt`/`updatedAt`/`lastLoginAt` must strictly equal `request.time`. `/super_admins/{emailId}` records are immutable (`allow update: if false;`).

## 3. The "Dirty Dozen" Adversarial Payloads
All 12 payloads below must return `PERMISSION_DENIED`:

1. Normal user creates `/users/u1` with `role: "super_admin"` or `"master_super_admin"`.
2. Normal user updates `/users/u1` changing `role` to `"super_admin"`.
3. Super Admin creates `/super_admins/other@gmail.com`.
4. Super Admin deletes `/super_admins/other@gmail.com`.
5. Super Admin lists `/super_admins`.
6. Super Admin updates Master Super Admin's `/users/{masterUid}` document.
7. Anyone attempts to delete `/super_admins/sarvagyamishra70@gmail.com`.
8. Unverified email spoofing `sarvagyamishra70@gmail.com` (`email_verified: false`).
9. Master Super Admin attempts to downgrade own `role` to `"user"`.
10. Shadow/ghost field injection (`isAdmin: true`) on `/users/{uid}` or `/super_admins/{email}`.
11. Client writes to legacy `/admins/{uid}`.
12. Cross-user PII read (`GET /users/victimUid` as regular user).

## 4. Relationship Map
- `/super_admins/{emailId}`: Authoritative Gmail allowlist controlled solely by Master Super Admin (`sarvagyamishra70@gmail.com`).
- `/admins/{adminId}`: Legacy UID allowlist preserved read-only.
- `/users/{userId}`: User profiles keyed by Firebase Auth UID; `role` is enforced strictly against `/super_admins/{email}`, `/admins/{uid}`, and Master Super Admin verified token.
