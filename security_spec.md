# Security Specification - YouTube Clone

## 1. Data Invariants
- **User Integrity**: Users can only create and modify their own profiles. Usernames must be unique (enforced via document ID or unique index if applicable, but here document ID is UID).
- **Video Integrity**: Only the uploader can modify video metadata (title, description). Any user can increment view counts (within rate limits/logic).
- **Relational Integrity**: 
  - Comments must belong to a valid Video.
  - History entries must belong to the user.
  - Subscriptions must point to an existing user/channel.
- **Timestamp Integrity**: All `createdAt` and `updatedAt` fields must use server-side timestamps to prevent client-side spoofing.

## 2. The "Dirty Dozen" Payloads
1. **Identity Spoofing**: Attempt to create a user profile with a different UID.
2. **Privilege Escalation**: Attempt to set `isAdmin` or `isVerified` on a user profile (even if not explicitly in schema, checking for ghost fields).
3. **Ghost Field Write**: Adding `isPromoted: true` to a Video document.
4. **Metadata Hijacking**: A user attempting to update the `uploaderId` of someone else's video.
5. **View Count Manipulation**: Attempting to increment `views` by 100 in a single write.
6. **Orphaned Comment**: Creating a comment for a non-existent `videoId`.
7. **Cross-User History**: Attempting to write a watch history entry into another user's `history` subcollection.
8. **Subscription Spoofing**: Subscribing to a non-existent channel or a channel owned by oneself (if forbidden).
9. **Timestamp Spoofing**: Providing a `createdAt` date from 2001.
10. **Resource Poisoning**: Sending a 1MB string for a `username` field.
11. **Outcome Locking Bypass**: Attempting to change a video status from 'moderated' to 'ready' after it has been flagged (terminal state).
12. **Blanket Read Attack**: Attempting to fetch all user subscriptions without a filtered query for own UID.

## 3. Test Runner (Draft Logic)
The `firestore.rules.test.ts` will verify these payloads are rejected.
Current focus is patching the rules and the implementation to use `serverTimestamp()`.
