# Your account and your watch

<!-- app:omit -->
[Español](account-and-watch.es.md) · English · [Беларуская](account-and-watch.be.md)
<!-- /app:omit -->

The account is optional. Workouts, routines and backups work without it.

## What does not work yet

- **Watch support is not released yet.** The watch app for Zepp OS is a separate project, still in testing. The sections on watches describe how things work where the server supports them.
- **Plus is not sold.** Sync needs Plus, and the app has no way to buy it.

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

Tap **Delete account** and confirm. The account and its data on the server, including the cloud copy, are deleted in **15 days**. Data on this device is not affected. With sync on, the app first tries to copy what is in the cloud to this phone.

To keep the account, within those 15 days:

1. Sign in, if you are not signed in.
2. Tap **Restore account**. A new code is emailed to you.
3. Enter it and tap **Verify**.

If you have just been sent a code, you may have to wait before asking again (**You can ask for a new code in …**).

After the deletion date the account cannot be restored. Signing in with the same email creates a new, empty account.

**Your watch:** while deletion is pending, linked watches pause and keep what they recorded. If you do not restore the account, workouts on a watch that have not synced yet are **lost**.

## Sync your data

Sync is a Plus feature. It keeps a copy of your training in the cloud and combines it with your watch and other phones. Without Plus it stays off.

### What is uploaded

- your routines and workout history, and which routine is current;
- suggested weights;
- settings: language, club choice, your prompt answers and which introductions you have seen;
- watch workouts, including **heart rate**;
- records of what you deleted or restored.

**Your club access link is never uploaded.** On a new phone, paste it again. The list of equipment you marked as missing at your club is not synced either.

### Turn it on

1. Open **Settings → Account** and tap **Turn on** in the **Sync** row.
2. Read what will be stored and tap **I agree, turn on sync**. Without this nothing is uploaded.
3. If you see **Combine your data?**, check the counts for **This phone** and **Cloud**, then tap **Combine**.

Combining puts both sides together and deletes nothing, except what you had already deleted on a synced phone. The routine you use on this phone stays current. A routine you loaded twice separately appears twice; delete one. The question also appears if this phone’s data was synced with another account: continuing copies it into this one, heart rate included.

If you cancel, nothing is uploaded. The row then says **This phone hasn’t synced yet**; tap **Set up on this phone** when you are ready. Each new phone, and each account you switch to, is set up this way.

### When it syncs

Automatically:

- when you open the app or return to it (at most once every 5 minutes);
- when the connection comes back;
- after you finish, abandon or discard a workout;
- after you add, activate or delete a routine, or delete a workout;
- when you turn sync on.

It does not upload after every exercise, and not while the app is closed. To sync at once, tap **Sync now**. The row shows **Last synced**.

**Offline:** the app works as usual. Changes stay on the phone and are uploaded at the next sync.

### When phones and watch differ

- Workouts from both sides are kept; a finished workout never goes back to in progress.
- A workout in progress on the watch appears in History once it is finished.
- If two phones changed the current routine, the phone that is syncing wins. Its settings win too.

### Deleting

A workout or routine you delete is also removed from the cloud and your other phones at their next sync. If it was the workout open on another phone, that phone says it was deleted. Which change is later is decided by the phones’ clocks, so keep them set automatically.

### Restoring a backup while sync is on

The file replaces this phone’s data, then it is combined with the cloud, so **anything newer in the cloud comes back**. Items from the file return even if you had deleted them; the file’s current routine and settings win. Restoring does not roll the cloud back: to remove something, delete it. Tap **Restore and combine**.

### Size limit

The cloud copy holds up to **1.5 MB**. When it is full you see **The cloud copy is full and wasn’t updated**. Your data is safe on the phone. Delete old workouts or routines to free space.

### Turn sync off

1. Tap **Turn off**, then **Turn off sync**.
2. The app copies anything new from the cloud to this phone, then **deletes the cloud copy**.

Data on the phone stays. Linked watches stay linked but cannot start workouts until sync is on again; they keep what they recorded.

If the copying fails, you can cancel, retry, or tap **Turn off anyway**: watch or other-phone workouts not yet on this phone are then **lost**.

**Known risk:** a watch workout that reaches the cloud in the short moment between the copy and the deletion is **lost**. Before turning sync off, finish and sync your watch, then tap **Sync now**. Something another phone uploads in that moment stays on that phone only.

### Other messages

| Message | What to do |
|---|---|
| Couldn’t sync | Nothing; the app tries again. |
| The cloud copy is from a newer version | Update the app. |
| Sync was turned off on another device | Turn it on again if you want it. |
| Sync is available with Plus | Sync stays off without Plus. |

## Link a watch

**Not open to everyone:** adding a watch needs sync turned on, and sync needs Plus. Plus is not sold, so this works only where the server operator has enabled Open Plus.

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
| On the server | Your email, the watches you link, whether sync is on and, while it is on, the copy of your training described above. Also anonymous equipment reports: with a club selected, marking a machine as not at your club, including it again, or completing a catalog exercise on a machine you have not excluded (sent silently) reports the club, the machine, the signal, the method and the time. They identify no one and need neither an account nor sync. |
| On this device | Your training, and your sign-in. The sign-in is not included in backups. |
| Nowhere | Passwords: there are none. |

With sync off, the app does not send your training to the server, but it still sends the anonymous equipment reports described above, with or without an account.
