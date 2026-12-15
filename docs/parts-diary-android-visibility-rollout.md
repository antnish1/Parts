# Parts Diary Android visibility investigation and rollout

## Verified source causes (15 December 2026)

- Work-menu source already included Parts Diary for branch, admin, manager, viewer and developer; it was not present for super and the Android UserRole type did not recognize director.
- The existing OTA workflow uses `eas update --channel preview --platform android`, and EAS has distinct preview and production channels. A production-channel installed app **cannot receive** preview-only OTA updates.
- The native diary route exists at `mobile/app/parts/diary.tsx`; this is not a missing-screen build issue.

## Fix in this PR

- Add Parts Diary to authorized super and director Work menus; include director in the typed role map.
- Add a prominent Parts Diary shortcut under More / My Profile for every role that has access.
- Display real installed channel, runtime version and update-enabled state in More > Check for updates.
- Allow admin, developer and director read-only all-branch diary access, while keeping conversion permissions controlled.
- Include the entry creator on mobile cards.
- No Parts Diary menu is added for accounts or HQ: the current database RLS does not grant those roles diary access. Revisit only with explicit permission approval.

## Production release plan (not automatically executed)

1. On a representative installed user device open **My Profile > Check for updates**, note the runtime and installed channel once this diagnostic is in the installed bundle. On old bundles without diagnostic, inspect the build's EAS channel/runtime metadata in Expo.
2. For users on **preview**, verify OTA update ID and reopen app; check Work and More both offer Parts Diary.
3. For users on **production**, validate that installed runtime matches the JS bundle version (mobile/app.json currently uses appVersion runtime policy, version 0.2.0). If it matches, publish a separate **production-channel OTA** using the same commit and repeat app-role acceptance tests. Do not assume preview publication reaches them.
4. If installed runtime differs, OTA alone cannot update them: prepare a production EAS AAB with the correct compatible runtime, request approval and release via the relevant store/test track.
5. Test branch, manager, admin, developer, viewer, super and director roles. Ensure HQ and accounts do not gain access accidentally; verify Jabalpur diary scope and audit before a general rollout.
6. Retain previous update group for rollback; do not overwrite historical diary data.

No production OTA, APK or AAB is initiated by this PR.
