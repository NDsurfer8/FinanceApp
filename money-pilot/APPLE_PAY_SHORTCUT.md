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

## 2. Get a key for yourself

In the app (a development or TestFlight build): Settings → Apple Pay → choose
**Ask before adding** → **Copy key** → Copy.

## 3. Build the shortcut (on the iPhone, in Shortcuts)

New shortcut, named exactly **Budget Geek Apple Pay** (the app's Test button
runs it by this name). Actions, in order:

1. **Text**: paste your key. Then in the shortcut's settings (ⓘ → Setup, or
   "Import Questions" on older iOS) add an import question for this Text:
   *"Paste your Budget Geek key (Settings → Apple Pay → Copy key)"*. The key is
   cleared from the shared copy and each person pastes their own.
2. **Set Variable** `Key` to the Text.
3. **If** `Shortcut Input` **is** `test`:
   - **Get Contents of URL**: the address above. Method **POST**. Headers:
     `Authorization` = `Bearer ` followed by the `Key` variable (one space after
     Bearer). Request Body **JSON**: `test` (Boolean) = true.
4. **Otherwise**:
   - **Format Date**: `Current Date`, ISO 8601, include time. Set Variable `At`.
   - **Get Contents of URL**: same address, method, header. Request Body JSON:
     - `amount` (Text) = Shortcut Input → **Amount**
     - `merchant` (Text) = Shortcut Input → **Merchant**
     - `card` (Text) = Shortcut Input → **Card** (the card's Wallet name)
     - `name` (Text) = Shortcut Input → **Name**
     - `at` (Text) = `At`
5. **End If**. Set Variable `Reply` to the If result.
6. **Get Dictionary Value** `action` from `Reply` → Set Variable `Action`.
   Same for `message` → `Message`, and `url` → `Link`.
7. **If** `Action` **is** `ask`:
   - **Show Alert** `Message`, with Cancel shown.
   - **Open URLs** `Link`.
8. **Otherwise**: **Show Notification** `Message`.
9. **End If**.

Shortcut settings (ⓘ): turn on **Allow Running When Locked** if offered. The first
run asks to allow sending to `cloudfunctions.net`: choose **Always Allow**.

### The automation

- **iOS 27**: in the shortcut's details, add an automation: **Wallet** → **When
  Any Card is tapped** (or pick your payment cards; leave out transit cards, keys
  and IDs) → Automation on. Automations are included when the shortcut is shared
  (recipients get it switched off and turn it on).
- **iOS 17–26**: Shortcuts → **Automation** → **+** → **Wallet** (Transaction) →
  choose cards → **Run Immediately**, Notify off → choose **Budget Geek Apple Pay**.
  Recipients on these versions make this themselves (the app's step 3 says how).

## 4. Test it, then share it

- In the app: Settings → Apple Pay → **Run test**. "Test received" should appear
  within a few seconds.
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
