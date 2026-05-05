# Chatmen — Photo & Video Permissions Declaration

For: Google Play Console → App content → Sensitive app permissions → Photo and video permissions declaration

Permission requested: `READ_MEDIA_IMAGES` (and legacy `READ_EXTERNAL_STORAGE` on API ≤ 32)

---

## 1. Core functionality that requires the permission

Chatmen is an Input Method Editor (IME / on-screen keyboard) that helps users compose replies in dating-app conversations. The keyboard's primary feature is contextual reply suggestions: when a user takes a screenshot of an in-app conversation (e.g. WhatsApp, Tinder, Bumble) and then switches to a text input field to type a reply, the Chatmen keyboard analyses the screenshot and offers tone-aware suggestions inside the keyboard surface.

Concretely, while the keyboard's input view is visible, `ChatmenKeyboardService` registers a `ContentObserver` on `MediaStore.Images.Media.EXTERNAL_CONTENT_URI`. When a new image is added to MediaStore, the observer queries the latest record and — only if it is flagged as a screenshot (`is_pending = 0` and either `BUCKET_DISPLAY_NAME = "Screenshots"` or `RELATIVE_PATH` contains the screenshots folder) — shows a brand button inside the keyboard inviting the user to generate suggestions.

This means the permission is used:

- **Persistently** — the observer must remain registered for the lifetime of an input session in order for the screenshot-to-reply flow to work. The latency requirement is sub-second; periodic polling is not viable.
- **In a user-initiated context** — the observer is registered only when the keyboard is shown to the user (`onStartInputView`) and is unregistered as soon as the keyboard is hidden (`onFinishInputView`). It does not run in the background outside user input.
- **Read-only** — Chatmen never writes, modifies, or deletes media. It reads only the metadata fields needed to identify screenshots (`_ID`, `DISPLAY_NAME`, `BUCKET_DISPLAY_NAME`, `DATE_ADDED`, `RELATIVE_PATH`).

Without persistent media access, the keyboard cannot fulfil its core advertised function (contextual reply suggestions while typing) because there is no other API surface that lets an IME observe the screenshot folder in real time.

## 2. Why less-restrictive alternatives are insufficient

We considered each Google-recommended alternative and none of them is technically compatible with our use case:

### a. Android Photo Picker (`ACTION_PICK_IMAGES`)
The Photo Picker requires launching an Activity from a host context that supports `startActivityForResult`. Input Method Services in Android do **not** have an Activity context and cannot receive the picker's result back into the IME surface. Even if a workaround Activity is launched from the IME, it tears the user away from the underlying chat field (losing the IME connection and the input session), which makes contextual in-keyboard suggestion impossible. The Photo Picker is also user-driven and one-shot, whereas our flow is reactive (the keyboard reacts to screenshots taken while typing).

### b. Storage Access Framework (`ACTION_OPEN_DOCUMENT`)
Same Activity-launch limitation as Photo Picker. Additionally requires a manual file-picker tap for every screenshot, which destroys the value of an in-keyboard assistant whose entire pitch is zero-friction reply generation.

### c. `MediaStore.ACTION_PICK_IMAGES_SETTINGS` (Selected Photos Access)
Limited library access still requires user re-selection and is not observable; the keyboard cannot detect *new* screenshots arriving in the selected set.

### d. Share Sheet integration (`Intent.ACTION_SEND`)
Requires the user to leave the chat app, open the system share sheet, and target Chatmen — completely defeating the in-line keyboard UX. It also doesn't apply to the screenshot taken via the system screenshot key, which lands directly in MediaStore without going through the share sheet.

### e. App-private storage
Not applicable — screenshots are taken by the system screenshot facility into shared MediaStore, not into Chatmen's private directory.

## 3. Permission scope, frequency and revocability

- **Scope**: Read-only access to image metadata sufficient to identify screenshots.
- **Frequency**: Active only while the keyboard is shown to the user. The `ContentObserver` is registered in `registerScreenshotObserverIfNeeded()` and torn down in `unregisterScreenshotObserver()`.
- **User control**: The permission is requested in-app via a clear consent screen ([app/keyboard-setup.tsx](app/keyboard-setup.tsx)) that explains the screenshot use case before the system dialog appears. The keyboard works as a normal text-entry IME without the permission; only the screenshot-suggestion feature is gated.
- **Revocability**: Users can revoke at any time via Android Settings → Apps → Chatmen → Permissions, with no other functionality affected.

## 4. Privacy posture

- Screenshots identified by the observer are only forwarded to our analysis backend with the user's explicit per-screenshot consent (the user must tap the brand button to invoke analysis; we do not auto-upload).
- We do not store the user's media in Chatmen-owned storage beyond the in-memory window needed to render and submit a single analysis request.
- We do not share screenshots with advertising or analytics partners.
- Privacy policy: https://chatmen-info.vercel.app/he/privacy.html

## 5. Demo

A 30-second screen recording demonstrating the screenshot → keyboard suggestion flow is attached to this submission. It shows:

1. User takes a screenshot of a conversation in another app
2. User taps into a text field, opening the Chatmen keyboard
3. The keyboard's brand banner appears within ~1 second of the screenshot landing
4. User taps the banner; suggestions appear inside the keyboard

This flow is impossible to deliver without persistent `READ_MEDIA_IMAGES` access for the keyboard service.
