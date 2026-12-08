# Apex Rush Racing — Firestore Security Specification

## 1. Data Invariants & Collections
1. **`/users/{userId}` (`RacingUserProfile`)**:
   - Strictly private, owner-only document (`request.auth.uid == userId && request.auth.token.email_verified == true`) holding PII (`email`, `displayName`, `photoURL`), progression, and car setups. Directory `list` and `delete` denied.
2. **`/trackRecords/{recordId}` (`TrackRecord`)**:
   - PII-free public global leaderboard entries (`${trackId}_${userId}`), verified signed-in reads, owner-only writes.
3. **`/publicDrivers/{driverId}` (`PublicDriver`)**:
   - PII-free public driver card (`ownerId`, `driverName`, `friendCode`, `photoURL`, `selectedCar`, `activeRoomCode`, `activeTrack`, `status`) allowing verified signed-in players to look up friends by Friend Code or driver list without exposing user email addresses. Only the verified owner can write their card.
4. **`/friendRequests/{requestId}` (`FriendRequest`)**:
   - Participant-isolated relationship document keyed deterministically by sorted UIDs (`uidA_uidB`). Only `fromUid` or `toUid` may read, list, accept (`toUid` only while `status == 'pending'`), or delete (`unfriend`/`decline`). Once `accepted`, `status` is terminal until deleted.
5. **`/raceInvites/{inviteId}` (`RaceInvite`)**:
   - Keyed by `${fromUid}_${toUid}`. Master gate verifies an `accepted` `/friendRequests/{friendPairId}` document links both users so strangers cannot spam invites.

## 2. Adversarial "Dirty Dozen" Payloads (All Must Return PERMISSION_DENIED)
1. Unauthenticated read or write on any collection.
2. Unverified account (`email_verified == false`) attempting to write `/users`, `/publicDrivers`, `/friendRequests`, or `/raceInvites`.
3. Cross-user `get` on `/users/{otherUid}` or `list` query on `/users` (PII scraping attempt).
4. Spoofed `fromUid != request.auth.uid` on `/friendRequests` create or `/raceInvites` write.
5. Self-friending (`fromUid == toUid`) or bypassing `'pending'` by creating a `/friendRequests` doc with `status: 'accepted'`.
6. Sender (`fromUid`) attempting to accept their own `/friendRequests` document (`toUid != request.auth.uid`).
7. Non-participant reading or deleting someone else's `/friendRequests/{id}` or `/raceInvites/{id}`.
8. Sending a `/raceInvites` document to a non-friend without an `accepted` `/friendRequests/{friendPairId}` link.
9. Shadow field injection (`isAdmin: true`, `email: "..."`) on `/publicDrivers`, `/friendRequests`, or `/raceInvites`.
10. Path poisoning with invalid IDs or forged non-deterministic `requestId`/`inviteId`.
11. Timestamp spoofing (`createdAt != request.time` or mutating `createdAt`/`fromUid`/`toUid` on update).
12. `list` query on `/friendRequests` or `/raceInvites` without participant UID constraint (`resource.data.fromUid == uid || resource.data.toUid == uid`).
