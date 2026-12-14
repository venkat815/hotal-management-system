# Hotel Thavasi Firestore Security Specification

## 1. Data Invariants

1. **Authentication & Verification**: All database reads and writes require Firebase Authentication (`request.auth != null`). All operational writes and admin privileges strictly enforce `request.auth.token.email_verified == true`.
2. **PII Isolation**: User profiles (`/users/{userId}`) and employee contact details (`/employees/{employeeDocId}` containing mobile numbers and addresses) are strictly isolated to the owning user (`ownerId == request.auth.uid`) or verified bootstrapped admin (`venkatpradeep993@gmail.com`). Blanket `isSignedIn()` reads are forbidden.
3. **Deterministic Uniqueness**: Attendance records (`/attendance/{ownerId}_{employeeCode}_{YYYY-MM-DD}`) and incentive records (`/incentives/{ownerId}_{employeeCode}_{YYYY-MM-DD}`) use deterministic IDs matching `^[a-zA-Z0-9_\-]+$` (<= 128 chars), preventing duplicate attendance or duplicate ₹10 incentives for the same employee and date.
4. **Relational & Atomic Integrity**:
   - Creating an employee requires its parent department document to exist (`existsAfter`).
   - Creating an attendance record requires its parent employee document to exist (`existsAfter`), and enforces `incentiveAmount == 0` whenever `status != 'PRESENT'`.
   - Creating or updating an incentive record requires the corresponding attendance document to exist (`existsAfter`) with `status == 'PRESENT'`.
5. **Strict Schema & Immutability**: Every entity uses a standalone `isValid[Entity](data)` helper checking `keys().hasAll(...)`, `keys().hasOnly(...)`, types, `.size()` caps on every string, regex patterns, `createdAt == request.time` on create, `updatedAt == request.time` on update, and immutable `ownerId` / `createdAt` / `role` (non-admin).

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Be Denied)

1. **Unauthenticated Read/Write**: Reading `/employees` or writing `/attendance` with `request.auth == null`.
2. **Unverified Admin Email Spoof**: Request with `request.auth.token.email == 'venkatpradeep993@gmail.com'` and `email_verified == false` attempting to read `/admins` or another user's `/employees`.
3. **Self-Assigned Admin Escalation**: Regular user creating `/users/{uid}` with `{ role: 'admin' }` or updating their own `role` to `'admin'`.
4. **Cross-Tenant PII Leak**: Authenticated User B attempting `get` or `list` on User A's `/employees/{docId}` or `/users/{userA}`.
5. **Unfiltered Collection Scrape**: Authenticated user executing `list` on `/employees`, `/attendance`, or `/incentives` without scoping to `ownerId == request.auth.uid`.
6. **Shadow / Ghost Field Injection**: Creating or updating `/employees/{docId}` with an extra undocumented field `{ isVerified: true, bonusOverride: 9999 }`.
7. **ID Poisoning / Resource Exhaustion**: Attempting a write to `/employees/{200-char-junk-id}` or injecting a 50KB string into `notes` or `address`.
8. **Owner Hijack on Update**: Updating an existing `/employees/{docId}` or `/attendance/{docId}` to change `ownerId` or `createdAt`.
9. **Client Timestamp Forgery**: Creating a document with a backdated client timestamp (`createdAt != request.time`) or updating with forged `updatedAt`.
10. **Orphaned Employee Write**: Creating `/employees/{docId}` referencing a non-existent `departmentCode`.
11. **Fraudulent Incentive for Absent Employee**: Creating `/incentives/{docId}` when the linked attendance record has `status == 'ABSENT'` or does not exist.
12. **Value Poisoning on Allowed Update Key**: Updating `status` on `/attendance/{docId}` to `'SUPER_PRESENT'` or setting `incentiveAmount` to `10` while `status == 'ABSENT'`.
