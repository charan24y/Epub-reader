<div align="center">
  <img src="icons/icon-512.png" alt="Lumina EPUB Reader" width="160" style="border-radius: 36px; box-shadow: 0 12px 32px rgba(30, 58, 138, 0.45);" />
  <h1>Lumina EPUB Reader</h1>
  <p><strong>A lightweight, distraction-free, privacy-first personal EPUB reader designed for maximum reading comfort and convenience.</strong></p>

  <p>
    <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20Web%20%7C%20PWA-blue?style=flat-square" alt="Platform" />
    <img src="https://img.shields.io/badge/Offline-100%25%20Local-purple?style=flat-square" alt="Offline" />
    <img src="https://img.shields.io/badge/License-MIT-emerald?style=flat-square" alt="License" />
  </p>
</div>

---

## ⚡ 3 Ways to Run as an App

### 1. 🪟 Instant Native Desktop Mode (Windows)
Double-click **`Lumina-App.bat`** (or the **Lumina EPUB Reader** desktop shortcut).
It starts the local reader and launches it in a **clean, borderless standalone desktop window** (no browser address bar, no tabs, native taskbar presence).

### 2. 📱 Install as a Native PWA (Progressive Web App)
1. Open `http://localhost:8085/index.html` in Microsoft Edge, Google Chrome, or Brave.
2. Click the **"Install Lumina"** icon in the address bar (or Menu > *Apps* > *Install Lumina EPUB Reader*).
3. It installs directly to your **Windows Start Menu, Desktop, and Taskbar** as a standalone app!

### 3. 🌐 GitHub Pages (Zero-Server Cloud Host)
Since Lumina is 100% client-side, enabling **GitHub Pages** (Settings > Pages > Deploy from branch `main`) lets you access your personal reader from any phone, tablet, or PC worldwide!

---

## ✨ Convenience Features

- 📁 **Zero-Friction Import**: Drag & drop any `.epub` file onto the window, or click **"Choose EPUB File"**.
- 📚 **Persistent Bookshelf (IndexedDB)**: Your imported books are stored directly in your browser's private offline storage. No re-uploading needed when you return.
- ⏱️ **Auto-Resume & Reading Progress**: Remembers your exact sentence/reading location, percentage, and active chapter across sessions.
- 🎨 **4 Calibrated Visual Themes**:
  - **Day:** High-contrast crisp white for daylight reading.
  - **Sepia:** Warm amber paper tone that minimizes blue light strain.
  - **Slate:** Elegant dark theme with muted contrast.
  - **Midnight:** 100% true pitch black contrast for OLED screens and nighttime reading.
- 🔤 **Fluid Typography**:
  - Fonts: Serif (Georgia/Merriweather), Modern Sans (Segoe UI/Inter), Monospace.
  - Font size step controls (`A-` and `A+`) and precision slider.
  - Line spacing: Compact (1.3), Normal (1.6), and Relaxed (2.0).
  - Content width: Narrow (640px), Comfort (840px), and Wide (1100px).
  - Page flow: Paginated (book spread) or Continuous vertical scroll.
- 🔊 **Text-to-Speech (Read Aloud)**: Hands-free listening using the browser's native Speech Synthesis API, with speed control (0.8x to 1.5x) and sentence tracking.
- 📑 **Interactive Table of Contents**: Collapsible sidebar with instant chapter jumping and active chapter highlighting.
- 🔖 **Bookmark System**: Press `D` or click the bookmark ribbon to save notable passages.
- ⌨️ **Keyboard Controls**: Complete keyboard accessibility for distraction-free reading without touching a mouse.

---

## ⌨️ Keyboard Shortcuts Reference

| Key | Action |
| :--- | :--- |
| `→` or `Space` or `J` | Next Page / Advance |
| `←` or `Shift+Space` or `K` | Previous Page |
| `T` | Toggle Table of Contents |
| `B` | Open Bookshelf / Library |
| `S` | Toggle Reading Settings (Theme, Font, Size) |
| `F` | Immersive Fullscreen (hides all headers/footers) |
| `R` | Toggle Read Aloud (Text-to-Speech) |
| `D` | Bookmark / Unbookmark Current Page |
| `Esc` | Close any open drawer or modal |

---

## 🛠️ Project Structure

```text
├── index.html          # Main application interface
├── app.js              # Reader logic, IndexedDB & TTS
├── style.css           # Modern CSS styling & 4 color themes
├── sw.js               # Service Worker for offline PWA installation
├── manifest.json       # PWA Application manifest
├── Lumina-App.bat      # Native desktop app launcher
├── start-reader.bat    # Local server launcher
├── server.py           # Lightweight Python static server
├── main.js             # Electron desktop wrapper
├── package.json        # NPM package config & metadata
├── sample-book.epub    # Offline starter guide
├── lib/
│   ├── epub.min.js     # ePub.js rendering engine
│   └── jszip.min.js    # In-memory ZIP extractor
└── icons/
    ├── app.ico         # Windows desktop icon
    ├── logo.png        # High-res master icon
    ├── icon-512.png    # 512x512 PWA & GitHub icon
    ├── icon-192.png    # 192x192 UI & mobile icon
    └── favicon.png     # Browser tab favicon
```

---

## 📄 License
MIT License - Open Source & Free for Personal Use.
