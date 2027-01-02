# Shop Till

Offline sales and stock app for phones, with camera barcode scanning. All shop data stays in the phone's browser; nothing is sent to a server.

- `src/` is the app. `npm install && npm run build` writes the finished site to `dist/`.
- It needs an https address for the camera and offline use.
- When you change any file in `src/`, also change `VERSION` in `src/sw.js`, or phones keep the old version.

## Android app

`.github/workflows/android.yml` builds `ShopTill.apk` on every push to `main` and publishes it under Releases. The app in `android/` shows the same web app from files inside the APK and adds Bluetooth printing, saving, sharing and notifications. It goes online only to ask GitHub whether a newer version exists.

Publishing needs one repository secret, `SIGNING_PASSWORD`, which unlocks `android/signing.p12`. Keep that password safe: without it, no future version can install over the current one.
