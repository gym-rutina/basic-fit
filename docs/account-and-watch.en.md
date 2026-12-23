# Your account and your watch

[Español](account-and-watch.es.md) · English · [Беларуская](account-and-watch.be.md)

The account is optional. Workouts, routines and backups work without it.

## What does not work yet

- **Most builds have no account at all.** It appears only in a build configured with a backend. The default build does not have it, and no backend is deployed yet.
- **The app does not upload your training.** Sync is only a switch: it backs up and transfers nothing. To keep or move your data, use **Settings → Backup**.
- **The current backend does not implement sync.** Turning it on shows **Sync isn’t available yet.** Without sync you cannot link a watch.
- **Watch support is a draft, on a staging (test) server only.** This project has no watch app, and a linked watch has nothing to load from the cloud. The sections on watches describe how the screens behave where the backend supports them.
- **Plus cannot be bought in the app.**

## Sign in with an emailed code

1. Open **Settings → Account**.
2. Enter your email and tap **Send code**.
3. Enter the six-digit code from the email. If it takes a while, check your spam folder.
4. Tap **Verify**.

There are no passwords. If there is no account for that email yet, one is created. **Change email** takes you back a step. **Sign out** ends the sign-in on this device; your training data stays.

## If a code does not work

A code can fail because it is **wrong**, has **expired**, or was **replaced by a newer one**. Use only the latest email.

- A code stops working after **five wrong tries**; the app warns you from the third. Then ask for a new one.
- **Resend code** has a countdown (**Resend code in …**). The server sets its length.
- After too many attempts you see **Too many attempts. Try again in …**. Wait that long. For waits over 15 minutes the app says **Try again later.**
- You need a connection to sign in.

## Delete and restore your account

Tap **Delete account** and confirm. The account and its data on the server are deleted in **15 days**. Data on this device is not affected.

To keep the account, within those 15 days:

1. Sign in, if you are not signed in.
2. Tap **Restore account**. A new code is emailed to you.
3. Enter it and tap **Verify**.

If you have just been sent a code, you may have to wait before asking again (**You can ask for a new code in …**).

After the deletion date the account cannot be restored. Signing in with the same email creates a new, empty account.

**Your watch:** while deletion is pending, linked watches pause and keep what they recorded. If you do not restore the account, workouts on a watch that have not synced yet are **lost**.

## Turn sync on or off

Sync is a Plus feature. In **Account**, use **Turn on** or **Turn off** in the **Sync** row. Without Plus it stays off.

**It does not upload your training yet.**

Turning it off asks you to confirm (**Turn off sync**). Then:

- the copy of your data stored in the cloud for this account is deleted;
- linked watches stay linked, but cannot start new sessions until sync is on again; they keep what they recorded;
- data on this device is not affected.

## Link a watch

Linking needs Plus and sync turned on.

1. Open Gym Rutina on your Zepp OS watch; it shows a six-digit code.
2. In **Account → Devices**, tap **Add**.
3. Enter the watch’s code and tap **Link**.

If the code is wrong or has expired, check the watch for a new one. If there is no **Devices** section, the backend does not support watches.

## Unlink a watch

Tap the bin icon next to the watch and confirm with **Unlink**. This needs neither Plus nor sync.

The watch is signed out and **erases its local data the next time it connects**. Sessions on the watch that have not synced yet are lost. Data in this app is not affected.

## What is and is not stored

| Where | What |
|---|---|
| On the server | Your email, the watches you link, and whether sync is on. |
| On this device | Your training, and your sign-in. The sign-in is not included in backups. |
| Nowhere | Passwords: there are none. |

The app does not send your training to the server.
