# Kenny Money: setup

The app saves every entry on your phone first, so it works with no signal.
When you are online it sends waiting entries to a Google Sheet by itself.
Entries have an id, so a retry never creates duplicates, and edits and deletes reach the right row.

## Part 1: the Google Sheet (5 minutes, once)

1. Go to sheets.google.com and make a new empty spreadsheet. Call it "Money inbox".
2. Extensions > Apps Script. Delete what is there and paste the whole of `google/Code.gs`.
3. Change `CHANGE-THIS-SECRET-WORD` to a word of your own (remember it).
4. Press Deploy > New deployment > gear icon > Web app.
   Execute as: Me. Who has access: Anyone. Press Deploy and allow the permissions.
   (Google may say the app is unverified: Advanced > Go to project. It is your own script.)
5. Copy the Web app URL (ends in `/exec`).

## Part 2: put the app on your phone

### Android (installs like a normal app, works offline)
On your laptop, in this folder:

    npm install
    npm install -g eas-cli
    eas login            (free Expo account)
    eas build -p android --profile preview

When the build finishes (about 10 to 20 minutes) open the link it prints on your phone,
download the .apk and install it (allow "install unknown apps" if asked).

### iPhone
A standalone iPhone app needs a paid Apple developer account. Without one you can still try it:
install Expo Go from the App Store, run `npm install` and `npx expo start` on the laptop and scan the QR code.
That only works while the laptop is running, so it is for testing, not for daily use.

## Part 3: connect them

Open the app > Settings. Paste the Web app URL and your secret word. Press Save, then Test connection.
You should see "Connected". Waiting entries now send by themselves.

## Using it

Type the amount, type what, tap where it came from (it remembers your last choice), tap Save.
The category is optional. "More" lets you change the date, the type (Expense, Income, Lent...) and add a note.
Recent: tap an entry to edit it (Save changes updates the phone and its Inbox row), hold it to delete it
(it leaves the Inbox tab too). Edits and deletes wait offline like new entries do.
Rows you already copied into Transactions by hand are not changed.
If sync ever fails, Settings > Share waiting entries gives you the entries as text.

## Stats

The Stats tab reads summaries from the Sheet: this month against last month, spending by category,
income against spending over the last 12 months, and money still owed (from the Lend & Borrow tab).
SRD and USD stay separate. The app keeps the last copy, so Stats also works offline.

It counts Expense and Income rows from the Transactions and Inbox tabs. An Inbox row with the same date,
amount, currency and description as a Transactions row is counted once. Type anything in column L of an
Inbox row to leave it out.

## Updating the Google script

After a change to `google/Code.gs`: open Extensions > Apps Script, paste the new code over the old (keep your
own secret word), save, then Deploy > Manage deployments > pencil icon > Version: New version > Deploy.
This keeps the same `/exec` URL, so the app needs no change.
If the app says "Edits and deletes wait until the Google script is updated", this step is still to do;
nothing is lost, they wait on the phone until then.

## Updating the app

There are two kinds of changes.

**Code-only changes** (screens, text, logic in `App.tsx` or `src/`) go out as an over-the-air update.
No new APK is needed:

    eas update --channel production --message "what changed"

On the phone: Settings > Check for updates > Restart. (The app also downloads updates by itself
when it starts, and uses them the next time it is opened.)

**Native changes** need a new APK: adding or upgrading a package with native code, an Expo SDK upgrade,
or changing the app name, icon, package or permissions in `app.json`. Build and install it like the first time:

    eas build -p android --profile production

When you make a native change, also raise `version` in `app.json` (for example 1.0.0 to 1.1.0).
Updates only go to installed apps with the same version, so an old APK never gets code it cannot run.
