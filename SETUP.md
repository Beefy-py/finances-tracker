# Kenny Money: setup

The app saves every entry on your phone first, so it works with no signal.
When you are online it sends waiting entries to a Google Sheet by itself.
Entries have an id, so a retry never creates duplicates.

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
If sync ever fails, Settings > Share waiting entries gives you the entries as text.
