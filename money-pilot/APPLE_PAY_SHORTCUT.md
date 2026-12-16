# Apple Pay tracking: building and shipping the shortcut

Budget Geek's Apple Pay tracking runs through one Apple Shortcut. Apple only lets a
person make an iCloud link to a shortcut on their own device, so it is built once,
by hand, by the app's owner, and its link goes into the app
(`SHORTCUT_URL` in `src/services/applePay.ts`). Until then the setup screen says
the shortcut is not available yet.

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
- **iOS 17–26**: Shortcuts → **Automation** → **+** → **Wallet** (Transaction) →
  choose cards → **Run Immediately**, Notify off → choose **Budget Geek Apple Pay**.
  Recipients on these versions make this themselves (the app's last setup step says how).

## 4. Test it, then share it

- In the app: Settings → Apple Pay → choose a mode → **Connect**. Shortcuts opens
  for a moment and "Connected" appears in the app.
- Make a small real Apple Pay purchase and check the alert (Ask) or notification
  (Automatically add).
- Share → **Copy iCloud Link**. Put it in `SHORTCUT_URL` in
  `src/services/applePay.ts`.

## 5. Before release

- App Store privacy label: add **Financial Info → Purchase History** (collected,
  linked to the user, used for app functionality).
- Privacy policy (website `privacy.html` and `src/content/legalText.ts` via
  `scripts/legal-from-website.py`): say that Apple Pay tracking, when turned on,
  sends each tap's amount, merchant and card name to our server, and, with
  automatic adding, the merchant and amount to our AI provider to pick a
  category.
