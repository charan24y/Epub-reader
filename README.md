<div align="center">
  <img src="icons/icon-512.png" alt="Lumina EPUB Reader" width="140" />
  <h1>Lumina EPUB Reader</h1>
  <p><strong>A sleek, distraction-free, offline-first personal EPUB reader with a 3D bookshelf &amp; native desktop window.</strong></p>

  <p>
    <img src="https://img.shields.io/badge/Desktop-Python%20WebView2-blue?style=flat-square" alt="Desktop" />
    <img src="https://img.shields.io/badge/Offline-100%25%20Local-purple?style=flat-square" alt="Offline" />
    <img src="https://img.shields.io/badge/License-MIT-emerald?style=flat-square" alt="License" />
  </p>
</div>

---

## ⚡ Quick Start

```bash
git clone https://github.com/charan24y/Epub-reader.git
cd Epub-reader
pip install -r requirements.txt
python Lumina.pyw
```

- **Windows 1-Click Launcher:** Double-click **`Lumina.pyw`** (opens the native desktop window with zero console box).
- **Web & Mobile Website:** Open **`website.html`** (or enable GitHub Pages) to use the reader on Android/iOS browsers or install it to your phone's Home Screen.
- **Android APK:** Trigger the **Build Android APK** workflow under the repository's **Actions** tab (or push a `v*` tag to auto-publish an APK under **Releases**).

---

## ✨ Key Features

- 📚 **3D Bookshelf Home Screen:** Opens straight to your personal library with a **Continue Reading** spotlight card, real extracted cover art, procedural hardcover covers, and instant search.
- 📖 **Handles Any Size Book:** Dual reading engine (`ePub.js` + fast direct ZIP chapter extractor) effortlessly opens everything from short guides to 550+ chapter web novels with inline images & cover art.
- 🎨 **5 Calibrated Themes:** **Day**, **Sepia**, **Sage**, **Slate**, and **Midnight OLED** — switchable from both the bookshelf and the reader.
- ♿ **Accessible Typography:** Choose **Serif**, **Sans**, **Accessible** (`Verdana/Tahoma`), or **Mono**, adjust font size (`+`/`-`), line spacing, page width, text alignment, and use full keyboard navigation.
- 🔊 **Built-in Read Aloud (TTS):** Hands-free chapter narration with adjustable speed (`0.8x`–`1.8x`).
- 💾 **100% Private & Persistent:** Books, covers, reading progress, and bookmarks stay locally on your device.

---

## ⌨️ Keyboard Shortcuts

| Key | Action |
| :--- | :--- |
| `→` / `J` | Next Chapter / Page |
| `←` / `K` | Previous Chapter / Page |
| `Space` / `Shift+Space` | Scroll Down / Up |
| `B` | Back to Bookshelf |
| `T` | Toggle Contents &amp; Chapter Search |
| `S` | Toggle Appearance &amp; Accessibility |
| `F` | Focus Mode (Fullscreen) |
| `R` | Read Aloud (Text-to-Speech) |
| `D` | Bookmark Current Spot |
| `+` / `-` | Increase / Decrease Font Size |
| `Esc` | Close Drawer / Exit Focus Mode |

---

## 📁 Clean Project Structure

```text
├── Lumina.pyw          # 1-click native desktop launcher
├── requirements.txt    # Python dependency (pywebview)
├── index.html          # Bookshelf Home + Reader UI
├── website.html        # Official landing & APK download page
├── style.css           # 5 themes, 3D bookshelf & layout styles
├── app.js              # EPUB parser, IndexedDB library & TTS
├── sample-book.epub    # Built-in starter EPUB
├── vercel.json         # Static deployment config for Vercel
├── manifest.json       # PWA manifest (for mobile/web install)
├── sw.js               # Service Worker (offline web cache)
├── lib/                # Bundled epub.min.js & jszip.min.js
└── icons/              # App icons (.ico, .png)
```

---

## 📄 License
MIT License — Free & Open Source.
