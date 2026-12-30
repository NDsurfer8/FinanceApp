# Apple Pay tracking: building and shipping the shortcut

Budget Geek's Apple Pay tracking runs through one short Apple Shortcut that
calls the app's own action, **Add Apple Pay purchase**
(`native/ios/apple-pay`, built into the app by `plugins/withApplePayIntent.js`).
The action needs **no internet**: it keeps each tap on the phone and shows a
notification; the app adds the automatic ones when it next opens
(`src/hooks/useApplePayInbox.ts`). Nothing is sent to our server at the
checkout, and there is nothing to connect.

Apple only lets a person make an iCloud link to a shortcut on their own
device, so the shortcut is built once, by hand, by the app's owner, and its
link goes into the app (`SHORTCUT_URL` in `src/services/applePay.ts`). Until
then the setup screen says the shortcut is not available yet.

## Version 2 (no internet): build the shortcut

You need an iPhone on **iOS 27** with a build of the app that has the action
(any build made after this change; check that Shortcuts lists
**Budget Geek → Add Apple Pay purchase**).

1. Shortcuts → **Automation** → **+** → **Wallet** → **When Any Card is
   tapped** (or pick your payment cards; leave out transit cards, keys and
   IDs) → **Run Immediately** → Next.
2. **New Blank Automation** → add the action **Add Apple Pay purchase**
   (Budget Geek). Fill its fields from **Shortcut Input** (tap each field,
   choose Shortcut Input, then the property):
   - Amount = Shortcut Input → **Amount**
   - Merchant = Shortcut Input → **Merchant**
   - Card = Shortcut Input → **Card**
   - Name = Shortcut Input → **Name**
   Check the property names in the editor: Apple does not document them.
3. Name the shortcut **Budget Geek Apple Pay**.
4. In the app: Settings → Apple Pay → choose **Ask before adding**, open the
   app once more, then pay for something small with Apple Pay. A
   notification should offer to add it. Turn on airplane mode and try
   again: it should still appear. Then try **Automatically add** (Premium):
   the notification says the purchase was saved, and opening the app adds it.
5. Share → **Copy iCloud Link** (automations are included when shared;
   people who add it turn it on). Put the link in `SHORTCUT_URL` in
   `src/services/applePay.ts`.

What happens to one tap is decided on the phone, as the server decided it
for version 1 (`ApplePayPurchase.swift`, checked against
`functions/applePay.js` by `tests/applePayIntentSwift.test.mts`): no amount,
a card not yet set as debit or credit, no Premium, or the same purchase again
within two minutes, and it is asked about, never added on its own.

Getting the new shortcut in the app stops a version 1 shortcut still
connected to the account (its key is revoked), so one tap is never added
twice.

## Version 1 (internet, kept working for shortcuts already set up)

The steps below built the first shortcut. It is no longer offered in the
app, and the app no longer has **Connect** (steps 2 and 4), but the server
keeps taking the purchases of a shortcut already connected until its key is
stopped.

Apple does not document what a Wallet transaction gives a shortcut. Community
reports say **Amount, Merchant, Name and Card**. Check the names in the editor
when you build it (step 3); the server accepts `amount`, `merchant`, `card`,
`name` and `at`, and uses `name` when `merchant` is empty.

## 1. Deploy first (needs your approval)

```
cd money-pilot
firebase deploy --only functions:applePayKey,functions:applePayImport
firebase deploy --only database
```

The shortcut posts to:

```
https://us-central1-vectorfi-888.cloudfunctions.net/applePayImport
```

## 2. How the key gets into the shortcut (nobody copies anything)

In the app, **Connect** asks the server for a pairing code (works once, for 5
minutes) and opens `shortcuts://run-shortcut?name=Budget Geek Apple Pay&input=text&text=pair:<code>`.
The shortcut sends the code to the server with no key, gets its own key back,
and saves it in a file. Every later run reads the key from that file. The app
never sees the key.

## 3. Build the shortcut (on the iPhone, in Shortcuts)

New shortcut, named exactly **Budget Geek Apple Pay** (the app opens it by this
name). Actions, in order:

1. **If** `Shortcut Input` **begins with** `pair:` (connecting):
   - **Replace Text**: `pair:` with nothing, in `Shortcut Input`. Set Variable `Code`.
   - **Get Contents of URL**: the address above. Method **POST**. Request Body
     **JSON**: `pair` (Text) = `Code`. (No Authorization header.)
   - **Get Dictionary Value** `key` from it → **Save File** to
     `Shortcuts/Budget Geek/key.txt`, *Ask Where to Save* off, *Overwrite If
     File Exists* on.
   - **Get Dictionary Value** `message` → **Show Notification**.
   - **Stop This Shortcut**.
2. **End If**.
3. **Get File** `Shortcuts/Budget Geek/key.txt` (Error If Not Found off).
   Set Variable `Key`. If it's empty, **Show Notification** *"Open Budget
   Geek → Settings → Apple Pay → Connect"* and **Stop This Shortcut**.
4. **Format Date**: `Current Date`, ISO 8601, include time. Set Variable `At`.
5. **Get Contents of URL**: the address above. Method **POST**. No headers.
   Request Body **Form** (not JSON: a run with no purchase can send a broken
   JSON body). The key goes in the body, not an `Authorization` header: a key
   read from the file can end in a line break, and Google's front end refuses
   any header holding one ("400. Your client has issued a malformed or
   illegal request"). The server drops spaces and line breaks from `key`.
   - `key` (Text) = `Key`
   - `amount` (Text) = Shortcut Input → **Amount**
   - `merchant` (Text) = Shortcut Input → **Merchant**
   - `card` (Text) = Shortcut Input → **Card** (the card's Wallet name)
   - `name` (Text) = Shortcut Input → **Name**
   - `at` (Text) = `At`
6. Set Variable `Reply`. **Get Dictionary Value** `action` → `Action`,
   `message` → `Message`, `url` → `Link`.
7. **If** `Action` **is** `ask`: **Show Alert** `Message` (with Cancel), then
   **Open URLs** `Link`. **Otherwise**: **Show Notification** `Message`.
   **End If**.

Shortcut settings (ⓘ): turn on **Allow Running When Locked** if offered. The first
run asks to allow sending to `cloudfunctions.net`: choose **Always Allow**.

### The automation

- **iOS 27**: in the shortcut's details, add an automation: **Wallet** → **When
  Any Card is tapped** (or pick your payment cards; leave out transit cards, keys
  and IDs) → Automation on. Automations are included when the shortcut is shared
  (recipients get it switched off and turn it on).
- **iOS 26 and earlier are not supported**: the shortcut reads Amount, Merchant
  and Card from its own trigger, which only iOS 27 has. The app shows Apple Pay
  tracking only on iOS 27 and later (`applePaySupported`).

## 4. Test it, then share it

- In the app: Settings → Apple Pay → choose a mode → **Connect**. Shortcuts opens
  for a moment and "Connected" appears in the app.
- Make a small real Apple Pay purchase and check the alert (Ask) or notification
  (Automatically add).
- Share → **Copy iCloud Link**. Put it in `SHORTCUT_URL` in
  `src/services/applePay.ts`.

## 5. Before release

- App Store privacy label: **Financial Info → Purchase History** (collected,
  linked to the user, used for app functionality): purchases still reach the
  budget in the database once added.
- Privacy policy (website `privacy.html` and `src/content/legalText.ts` via
  `scripts/legal-from-website.py`): with version 2, a tap's amount, merchant
  and card name stay on the phone until the app adds the purchase to the
  budget; with automatic adding, the merchant and amount go to our AI
  provider to pick a category. Version 1 shortcuts still send each tap to our
  server.
