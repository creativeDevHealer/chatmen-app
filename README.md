# Chatmen

Chatmen is an Expo Router app with custom native keyboard integrations for iOS and Android. The app combines Supabase-backed chat history, Gemini-powered reply generation, persona selection, screenshot-based chat analysis, and a native keyboard setup flow.

## What is in this repo

- Chat threads backed by Supabase
- Persona-based reply styling
- Screenshot-driven chat analysis flows
- A custom iOS keyboard extension in `ios/ChatmenKeyboardExtension`
- A custom Android keyboard service in `android/app/src/main/java/com/anonymous/chatmen`

Because of the native keyboard work, this project should be treated as a native Expo app, not an Expo Go-only app.

## Tech stack

- Expo 54
- React Native 0.81
- Expo Router
- Supabase
- Gemini API
- Native iOS and Android keyboard modules

## Requirements

- Node.js and npm
- Xcode and CocoaPods for iOS development
- Android Studio for Android development
- A Supabase project
- A Gemini API key

## Environment setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create a local env file:

   ```bash
   cp .env.example .env
   ```

3. Fill in the values in `.env`:

   - `EXPO_PUBLIC_SUPABASE_URL`: Supabase project URL
   - `EXPO_PUBLIC_SUPABASE_KEY`: Supabase publishable key
   - `EXPO_PUBLIC_GEMINI_MODEL`: Gemini model name, for example `gemini-3.1-pro-preview`
   - `SUPABASE_DB_URL`: Postgres connection string used by the schema script

   The Gemini API key lives as a Supabase Edge Function secret, not in `.env`:
   `supabase secrets set GEMINI_API_KEY=your-gemini-api-key`

## Running the app

Use native builds for keyboard-related work. Expo Go will not cover the custom keyboard integration.

### iOS

```bash
npm run ios
```

### Android

On macOS/Linux, use:

```bash
npm run android:expo
```

The `npm run android` script is a PowerShell helper intended for Windows.

### Metro / web

```bash
npm start
```

```bash
npm run web
```

## Keyboard setup notes

### iOS

1. Install and launch the app with `npm run ios`.
2. Open iPhone Settings.
3. Go to `General > Keyboard > Keyboards > Add New Keyboard`.
4. Add `Chatmen Keyboard`.
5. Enable `Allow Full Access` if you want AI suggestions to work inside the keyboard.

### Android

1. Install and launch the app with `npm run android:expo`.
2. Open the system keyboard settings from the app or device settings.
3. Enable `Chatmen`.
4. Switch to it from the system keyboard picker.

## Useful scripts

- `npm start`: start the Expo dev server
- `npm run ios`: build and run the iOS app
- `npm run android:expo`: build and run the Android app with Expo
- `npm run android`: Windows PowerShell Android helper
- `npm run web`: run the web target
- `npm run lint`: run Expo linting
- `npm run supabase:schema`: apply the local Supabase schema script
- `npm run reset-project`: reset the starter app structure

## Project structure

- `app/`: Expo Router screens and navigation
- `components/`: shared UI, auth, persona, session, and keyboard status components
- `utils/`: Supabase access, Gemini calls, screenshot picking, and analysis helpers
- `scripts/`: repo maintenance and schema utilities
- `ios/ChatmenKeyboardExtension/`: iOS custom keyboard extension
- `android/app/src/main/java/com/anonymous/chatmen/`: Android keyboard and native modules

## Development notes

- Native folders are checked into the repo and include project-specific keyboard code.
- If you change environment variables used by the keyboard, relaunch the native app so runtime config is refreshed.
- `SUPABASE_DB_URL` is not a client runtime secret for the app UI. It is used by the schema helper script.
