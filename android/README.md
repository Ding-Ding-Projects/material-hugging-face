# Android app

A small native app around the page of the web app that the desktop app hosts ("Web control"). It runs on Android 10 and newer.
Signing in, computers, chat, coding agents, models and settings are the web app's own page, so there is one interface to look after.
What belongs to the phone is native, in Google's Material 3:

- **Connecting:** paste the link, compare one code, done. More than one web app is remembered.
- **The certificate:** a web app at home makes its own. The app shows a code of six short groups; the desktop app shows the same. After that it takes certificates of this key and no other, and nothing is sent before the comparison. Another key stops everything until it is compared again. Links without encryption work only on the phone itself.
- **Alerts:** the phone keeps one line open to the web app, with no push company in between. That works while the app is closed, needs Android's quiet notice, and can be late when the phone is in deep sleep.
- **The lock:** finger, face or the phone's own code. The sign-in is kept under a key of the Android Keystore, the password is never kept.
- **Files:** saved over the same checked connection into Downloads. The page can reach its own web app and nothing else; other links open in the browser after a question.
- **Menus and lists** have a search bar with regular expressions. There is a plain mode, English, Cantonese or both, and the phone's own colours.

## Install

Take `Material-Hugging-Face-0.1.N.apk` from the [releases](https://github.com/Ding-Ding-Projects/material-hugging-face/releases) and open it on the phone. Android asks once whether your browser may install apps. It is not in a store.

## The signing key

Android takes an update only when it is signed with the same key as the version before. So one key serves for the whole life of the app and is not changed on a schedule.

- **As long as the repository holds no key**, the workflow makes one for each release. Such an APK installs, but the version before has to be removed first. The release page says so.
- **To keep one key:** run `scripts/keep-one-key.ps1` (Windows) or `scripts/keep-one-key.sh` once, on your own computer. It makes the key, puts it into the repository's secrets `ANDROID_KEY` and `ANDROID_KEY_PASSWORD`, and leaves a backup with you. Keep that backup: without it and the secret, no update can ever go over an installed version again.
- **If the key ever gets out:** make a second one with `scripts/next-key.sh`. The old key signs a proof that the new one follows it (APK Signature Scheme v3), and every Android this app runs on takes the change without removing anything. Afterwards the old key alone is refused on phones that have the update. A phone that has not updated yet still trusts the old key, so this is a way out and not a habit.

The key is never in the repository, a log, an artifact, a release or the Actions cache.

## Build and test

`./gradlew assembleRelease` with an Android SDK, or let the workflow "Android app" do it. It builds the app, runs the plain tests, and presses through the finished APK on emulators with Android 10 and 16 against `stand-in/`, a made-up web app that can also do what a real one never should (`test/emulator.mjs`), and on Android 14 against the real one of `../remote/` with made-up computers behind it (`test/real.mjs`).

Fonts: Google Sans Flex and Google Sans Code, SIL Open Font License 1.1 (texts in `../site/fonts/`). Icons: Material Symbols, Apache License 2.0.
