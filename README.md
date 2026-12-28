# Shop Till

Offline sales and stock app for phones, with camera barcode scanning. All shop data stays in the phone's browser; nothing is sent to a server.

- `src/` is the app. `npm install && npm run build` writes the finished site to `dist/`.
- It needs an https address for the camera and offline use.
- When you change any file in `src/`, also change `VERSION` in `src/sw.js`, or phones keep the old version.
