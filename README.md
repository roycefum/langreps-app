<h1 align="center">LangReps</h1>

<p align="center"><strong>Flex your language muscles.</strong><br>
A mobile app for serious language learners: AI-written quizzes on curated lists, and feedback that reads your actual mistakes.</p>

<p align="center">
  <img src="docs/screenshots/01-welcome.png" width="23%" alt="Welcome screen">
  <img src="docs/screenshots/02-essentials.png" width="23%" alt="Essentials: curated lists, no account needed">
  <img src="docs/screenshots/03-generate-quiz.png" width="23%" alt="Quiz setup: tense and CEFR level">
  <img src="docs/screenshots/04-quiz-feedback.png" width="23%" alt="Fill-in-the-blank question with correction">
</p>

## What it does

- **Curated Essentials lists** for each language: everyday vocabulary (common words, food, regular and irregular verbs) and hand-written grammar lists (pronouns, articles, demonstratives, possessives, question words, negatives, prepositions, conjunctions and more). No account needed to start quizzing.
- **Your own lists.** Sign up to save lists and keep a history of every quiz.
- **AI-generated quizzes.** Fill-in-the-blank questions written fresh each time, at the CEFR level (A1 to C2) and, for verbs, the tense you choose. Questions arrive in batches of five with a progress bar.
- **Feedback on your mistakes.** After a quiz, the app looks at what you actually got wrong, works out what the errors have in common, and says so with real "typed → correct" examples. **Target My Mistakes** then generates a follow-up quiz built around that pattern.
- **Careful grading.** Answers are graded on the device. Accents are ignored unless the language pair requires them, and an answer accepted only because of an ignored accent is never counted against you.
- **Pronunciation.** Tap the speaker to hear a word read aloud.
- **English, Spanish, French and Portuguese** (European), in any direction. The interface follows the device language.

## Design decisions

- **Prompts know nothing about any one language.** There are no per-language rules or word lists in the prompts or checks. Language-specific material (tense names, regional variety such as Spain Spanish, curated lists) lives in data tables, so adding a language is a data change.
- **Question quality is the product.** The backend checks generated questions mechanically and regenerates the ones that fail, and a developer harness ([in the API repo](https://github.com/roycefum/language-tutor-api)) renders fixed word sets into review pages so prompt and model changes can be compared on identical input.
- **Feedback is evidence-based.** The analysis only claims a pattern as specific as the mistakes support, and needs a minimum number of wrong answers before it says anything.
- **A guest can quiz immediately.** Essentials are served without login; only saving and history need an account.
- **One source of truth for UI text.** Every string lives in `localization/ui_strings.csv`, and the translation files are generated from it.

## Tech

| | |
|---|---|
| App | React Native, Expo SDK 58, TypeScript, [expo-router](https://docs.expo.dev/router/introduction) |
| UI | `react-native-reanimated` animations (React Compiler on), haptics, reduced-motion support |
| Native | `expo-speech`, `expo-secure-store`, `expo-localization`, deep links for password reset |
| Backend | [language-tutor-api](https://github.com/roycefum/language-tutor-api): FastAPI, Supabase (Postgres + Auth, row-level security), Google Gemini, deployed on Railway |
| Builds | EAS Build, shipped to TestFlight (iOS) and as an APK (Android) |

## Getting started

Requires Node 20+ (developed on Node 23).

```bash
npm install
cp .env.example .env
npx expo start
```

### Pointing at the backend

`.env` needs one variable:

```
EXPO_PUBLIC_API_BASE_URL=https://web-production-662f9b.up.railway.app
```

- **Deployed backend:** the URL above, which is the default in `.env.example`.
- **Backend on your machine:** use your computer's LAN IP, not `localhost`, so a physical device can reach it, for example `http://192.168.1.80:8000`. Find it with `ipconfig getifaddr en0`. The iOS simulator can use `localhost`.

### Running on a device or simulator

The app uses native modules, so use a development build rather than Expo Go:

```bash
npx expo run:ios       # iOS simulator or device
npx expo run:android   # Android emulator or device
```

Notes from experience:

- `ios/` and `android/` are generated and gitignored; `expo prebuild` recreates them.
- A Debug build loads JavaScript from Metro over your network. If it launches to "No script URL provided", start `npx expo start` first and put the device on the same network. For a build that doesn't need Metro, add `--configuration Release` (iOS) or `--variant release` (Android).
- If `pod install` crashes with a Unicode error, run it with `LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8`.
- Android needs `ANDROID_HOME` set and JDK 21; newer JDKs can be rejected by Gradle.
- If iOS signing fails with "No profiles for com.roycefum.langreps", run the build with `xcodebuild -allowProvisioningUpdates` once.
- Always add Expo packages with `npx expo install`, which picks the version matching the SDK. A mismatched native module crashes at launch.

### Scripts

| Command | What it does |
|---|---|
| `npm start` | Start Metro |
| `npm run ios` / `npm run android` | Build and run a dev build |
| `npm run lint` | Lint (`expo lint`) |
| `npx tsc --noEmit` | Typecheck |

## Project layout

```
src/
  app/          Screens (file-based routes)
  components/   Shared UI: buttons, dropdowns, progress bar, confetti, cards
  constants/    Colors and shared style blocks
  lib/          API client, auth, quiz and list state, i18n, settings storage
    translations/   en.ts, es.ts, fr.ts (generated; see below)
localization/   UI strings source of truth + generator
docs/           README screenshots
```

Main screens: Welcome, Onboarding, Home, Lists (My Lists and Essentials), List Details, Generate Quiz, Quiz, Quiz Complete, My Quizzes, Quiz Results, Settings, and login / password reset.

## How it works

- **Auth:** email and password against the backend; the session is kept in `expo-secure-store`. Password reset emails a link that opens the app through a `langrepsapp://` deep link.
- **Languages:** each user picks the language pairs they study. Per-pair settings (CEFR level, whether accents are required) are stored on the device.
- **Quizzes:** the backend writes questions in batches of five; the app grades answers locally and records each attempt.
- **Feedback:** the last completed quiz on a list is analysed for what the mistakes have in common, and "Target My Mistakes" generates a quiz around that pattern.

## Localization

`localization/ui_strings.csv` is the **source of truth** for every UI string. The files in `src/lib/translations/` are generated, so never edit them by hand.

After changing the CSV:

```bash
python3 localization/generate_translations.py
```

`localization/ui_strings.xlsx` is a spreadsheet copy for translators; keep it in step with the CSV. Add rows with a CSV library rather than by hand, because the text contains commas and quotes.

## Building for release

Builds go through [EAS](https://docs.expo.dev/build/introduction/) (`eas.json`). Both profiles point at the deployed backend.

```bash
npx eas-cli build --platform ios --profile production      # App Store / TestFlight
npx eas-cli build --platform android --profile preview     # installable APK
```

## Developer tools

In development builds (`__DEV__`) only, Home shows a **Test data** link. It seeds a finished quiz with realistic mistakes on a throwaway "[TEST] Spanish verbs" list, so the tailored-feedback flow can be tried without failing a quiz on purpose. It never appears in release builds.
