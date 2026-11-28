# Firestore Security Specification — 澄盈淨值 (WealthLedger)

## 1. Data Invariants

1. **Strict Tenant Isolation**: Every document under `/users/{userId}` and its subcollections (`stocks`, `funds`, `cashAccounts`, `dailySnapshots`) can ONLY be read, listed, created, updated, or deleted by the verified authenticated owner (`request.auth.uid == userId && request.auth.token.email_verified == true`).
2. **Master Gate Parent Existence**: No subcollection document (`stocks`, `funds`, `cashAccounts`, `dailySnapshots`) may be created or updated unless the parent `/users/{userId}` document exists.
3. **Immutable Ownership & Timestamps**: `uid` and `createdAt` are immutable after document creation. `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
4. **Strict Schema & Volumetric Bounds**: No unknown/shadow fields are permitted (`hasOnly`). Every string field has explicit `.size()` bounds. `constituents` on `FundHolding` is strictly bounded (`size() <= 20`) with first-element structural validation.
5. **Path Variable Hardening**: Every single-document operation validates `isValidId(...)` (and `^[0-9]{4}-[0-9]{2}-[0-9]{2}$` for `dateKey`).
6. **Secure List Enforcement**: Every `allow list` validates `resource.data.uid == request.auth.uid` without calling `get()` or `exists()`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)

1. **Cross-Tenant Read/Write**: User B attempts `get` or `create` on `/users/userA/stocks/s1`.
2. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to create a `StockHolding`.
3. **Shadow Field Injection (Create)**: User A creates a stock with extra field `{ "isAdmin": true }`.
4. **Shadow Field Injection (Update)**: User A updates a stock with `{ "shares": 100, "role": "admin", "updatedAt": request.time }`.
5. **Owner UID Spoofing**: User A creates `/users/userA/stocks/s1` with `{ "uid": "userB", ... }`.
6. **Immutable `createdAt` Tampering**: User A updates a stock changing `createdAt` to a backdated timestamp.
7. **Forged `updatedAt` Timestamp**: User A updates a cash account with a client-forged timestamp instead of `request.time`.
8. **ID Poisoning**: User A attempts to create `/users/userA/stocks/invalid..id$$$` or a >128-char ID.
9. **Resource Exhaustion String**: User A creates a fund with a 10KB `note` field (`> 200` chars).
10. **Unbounded Constituents Array**: User A creates a fund with 25 entries in `constituents` (`> 20`).
11. **Value Poisoning on Update**: User A updates `balance` on `cashAccounts` to a negative number (`-500`) or string (`"1000"`).
12. **Orphaned Subcollection Write**: User A creates a stock under `/users/userA/stocks/s1` before `/users/userA` exists.
