/**
 * Lumina EPUB Reader - Application Logic
 * High-convenience, offline, privacy-first open-source reader.
 * Ultra-resilient: Dual rendering engines (ePub.js + Direct Zip Chapter Extractor)
 * Handles massive web novels (500+ chapters) instantly without crashing or blocking.
 */

// ==========================================
// 1. Storage & State Management (IndexedDB)
// ==========================================

const DB_NAME = "LuminaReaderDB";
const DB_VERSION = 1;
let db = null;

function initDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (e) => {
      const dbInstance = e.target.result;
      if (!dbInstance.objectStoreNames.contains("books")) {
        const bookStore = dbInstance.createObjectStore("books", { keyPath: "id" });
        bookStore.createIndex("lastReadAt", "lastReadAt", { unique: false });
      }
      if (!dbInstance.objectStoreNames.contains("settings")) {
        dbInstance.createObjectStore("settings", { keyPath: "key" });
      }
    };
    request.onsuccess = (e) => {
      db = e.target.result;
      resolve(db);
    };
    request.onerror = (e) => reject(e);
  });
}

function dbSaveBook(bookObj) {
  return new Promise((resolve, reject) => {
    if (!db) return resolve();
    const tx = db.transaction(["books"], "readwrite");
    const store = tx.objectStore("books");
    store.put(bookObj);
    tx.oncomplete = () => resolve();
    tx.onerror = (e) => reject(e);
  });
}

function dbGetBook(id) {
  return new Promise((resolve, reject) => {
    if (!db) return resolve(null);
    const tx = db.transaction(["books"], "readonly");
    const store = tx.objectStore("books");
    const req = store.get(id);
    req.onsuccess = () => resolve(req.result);
    req.onerror = (e) => reject(e);
  });
}

function dbGetAllBooks() {
  return new Promise((resolve, reject) => {
    if (!db) return resolve([]);
    const tx = db.transaction(["books"], "readonly");
    const store = tx.objectStore("books");
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = (e) => reject(e);
  });
}

function dbDeleteBook(id) {
  return new Promise((resolve, reject) => {
    if (!db) return resolve();
    const tx = db.transaction(["books"], "readwrite");
    const store = tx.objectStore("books");
    store.delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = (e) => reject(e);
  });
}

function dbSaveSettings(settings) {
  return new Promise((resolve, reject) => {
    if (!db) return resolve();
    const tx = db.transaction(["settings"], "readwrite");
    const store = tx.objectStore("settings");
    store.put({ key: "user_prefs", ...settings });
    tx.oncomplete = () => resolve();
    tx.onerror = (e) => reject(e);
  });
}

function dbGetSettings() {
  return new Promise((resolve) => {
    if (!db) return resolve(null);
    const tx = db.transaction(["settings"], "readonly");
    const store = tx.objectStore("settings");
    const req = store.get("user_prefs");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

// ==========================================
// 2. Default Configuration & State
// ==========================================

const defaultSettings = {
  theme: "theme-light",
  font: "Georgia, 'Times New Roman', serif",
  fontSize: 18,
  lineSpacing: 1.6,
  contentWidth: "840px",
  flow: "paginated"
};

let currentSettings = { ...defaultSettings };
let currentBook = null;
let currentRendition = null;
let currentBookId = null;
let currentBookMeta = null;
let currentCfi = null;
let currentPercentage = 0;
let currentChapterLabel = "";

// Direct Zip Fallback Engine State
let isFallbackMode = false;
let fallbackZip = null;
let fallbackChapters = [];
let fallbackTitlesMap = {};
let fallbackMediaCache = {};
let fallbackCurrentChapterIndex = 0;

// Text-to-Speech State
let ttsUtterance = null;
let isTtsPlaying = false;
let isTtsPaused = false;
let ttsParagraphs = [];
let ttsCurrentIndex = 0;

// ==========================================
// 3. UI References
// ==========================================

const appHeader = document.getElementById("appHeader");
const appFooter = document.getElementById("appFooter");
const currentBookTitle = document.getElementById("currentBookTitle");
const currentChapterTitle = document.getElementById("currentChapterTitle");
const footerChapterName = document.getElementById("footerChapterName");
const progressPercentage = document.getElementById("progressPercentage");
const progressFill = document.getElementById("progressFill");
const progressTrack = document.getElementById("progressTrack");
const viewerEl = document.getElementById("viewer");
const emptyStateEl = document.getElementById("emptyState");
const readerContainerEl = document.getElementById("readerContainer");

// Drawers & Modals
const tocDrawer = document.getElementById("tocDrawer");
const settingsDrawer = document.getElementById("settingsDrawer");
const libraryModal = document.getElementById("libraryModal");
const shortcutsModal = document.getElementById("shortcutsModal");
const backdrop = document.getElementById("backdrop");
const tocList = document.getElementById("tocList");
const bookmarksList = document.getElementById("bookmarksList");
const libraryGrid = document.getElementById("libraryGrid");

// Buttons
const btnLibrary = document.getElementById("btnLibrary");
const btnToc = document.getElementById("btnToc");
const btnAppearance = document.getElementById("btnAppearance");
const btnTts = document.getElementById("btnTts");
const btnBookmark = document.getElementById("btnBookmark");
const btnFullscreen = document.getElementById("btnFullscreen");
const btnPrevPage = document.getElementById("btnPrevPage");
const btnNextPage = document.getElementById("btnNextPage");
const btnCloseToc = document.getElementById("btnCloseToc");
const btnCloseSettings = document.getElementById("btnCloseSettings");
const btnCloseLibrary = document.getElementById("btnCloseLibrary");
const btnCloseShortcuts = document.getElementById("btnCloseShortcuts");
const btnShowShortcuts = document.getElementById("btnShowShortcuts");
const btnLoadSampleGuide = document.getElementById("btnLoadSampleGuide");
const btnEmptySampleGuide = document.getElementById("btnEmptySampleGuide");

// Inputs
const fileUploadInput = document.getElementById("fileUploadInput");
const directUploadInput = document.getElementById("directUploadInput");
const dropZone = document.getElementById("dropZone");
const fontSizeSlider = document.getElementById("fontSizeSlider");
const fontSizeVal = document.getElementById("fontSizeVal");
const btnFontDec = document.getElementById("btnFontDec");
const btnFontInc = document.getElementById("btnFontInc");

// TTS Bar
const ttsBar = document.getElementById("ttsBar");
const ttsStatusText = document.getElementById("ttsStatusText");
const ttsCurrentSentence = document.getElementById("ttsCurrentSentence");
const btnTtsTogglePlay = document.getElementById("btnTtsTogglePlay");
const btnTtsStop = document.getElementById("btnTtsStop");
const ttsRateSelect = document.getElementById("ttsRateSelect");

// ==========================================
// 4. Initialization
// ==========================================

window.addEventListener("DOMContentLoaded", async () => {
  try {
    await initDB();
    await loadUserSettings();
    applyVisualSettings();
    setupEventListeners();

    // Check existing books in IndexedDB
    const books = await dbGetAllBooks();
    if (books.length > 0) {
      books.sort((a, b) => (b.lastReadAt || 0) - (a.lastReadAt || 0));
      await openBookFromRecord(books[0]);
    } else {
      // Automatically load Omniscient Reader if present, or sample guide
      await autoLoadInitialBook();
    }
  } catch (err) {
    console.error("Initialization error:", err);
  }
});

async function autoLoadInitialBook() {
  try {
    // Try to load omniscient-reader.epub first
    let res = await fetch("omniscient-reader.epub");
    let title = "Omniscient Reader's Viewpoint";
    let author = "Sing-shong";

    if (!res.ok) {
      res = await fetch("sample-book.epub");
      title = "The Joy of Convenient Reading";
      author = "Lumina Open Reader";
    }

    if (res.ok) {
      const buffer = await res.arrayBuffer();
      const bookRecord = {
        id: "book_primary",
        title: title,
        author: author,
        cover: null,
        fileData: buffer,
        lastCfi: null,
        percentage: 0,
        addedAt: Date.now(),
        lastReadAt: Date.now()
      };
      await dbSaveBook(bookRecord);
      await openBookFromRecord(bookRecord);
    } else {
      showEmptyState();
    }
  } catch (e) {
    showEmptyState();
  }
}

async function loadUserSettings() {
  const saved = await dbGetSettings();
  if (saved) {
    currentSettings = { ...defaultSettings, ...saved };
  }
}

function saveUserSettings() {
  dbSaveSettings(currentSettings);
}

// ==========================================
// 5. Themes & Appearance
// ==========================================

function applyVisualSettings() {
  document.body.className = currentSettings.theme;

  document.querySelectorAll(".theme-option").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.theme === currentSettings.theme);
  });

  document.querySelectorAll("#fontPills .pill").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.font === currentSettings.font);
  });

  fontSizeSlider.value = currentSettings.fontSize;
  fontSizeVal.textContent = currentSettings.fontSize + "px";

  document.querySelectorAll("#lineSpacingPills .pill").forEach((btn) => {
    btn.classList.toggle("active", parseFloat(btn.dataset.spacing) === currentSettings.lineSpacing);
  });

  document.querySelectorAll("#marginPills .pill").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.width === currentSettings.contentWidth);
  });
  viewerEl.style.maxWidth = currentSettings.contentWidth;

  document.querySelectorAll("#flowPills .pill").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.flow === currentSettings.flow);
  });

  if (isFallbackMode) {
    renderFallbackCurrentChapter();
  } else if (currentRendition) {
    applyRenditionThemes();
  }
}

function applyRenditionThemes() {
  if (!currentRendition) return;

  const themesDef = {
    "theme-light": {
      "body": {
        "background": "#ffffff !important",
        "color": "#1e293b !important",
        "font-family": `${currentSettings.font} !important`,
        "line-height": `${currentSettings.lineSpacing} !important`
      },
      "p, span, li, a, h1, h2, h3, h4": {
        "color": "#1e293b !important",
        "font-family": `${currentSettings.font} !important`
      }
    },
    "theme-sepia": {
      "body": {
        "background": "#f7f1e5 !important",
        "color": "#423223 !important",
        "font-family": `${currentSettings.font} !important`,
        "line-height": `${currentSettings.lineSpacing} !important`
      },
      "p, span, li, a, h1, h2, h3, h4": {
        "color": "#423223 !important",
        "font-family": `${currentSettings.font} !important`
      }
    },
    "theme-slate": {
      "body": {
        "background": "#1e293b !important",
        "color": "#f1f5f9 !important",
        "font-family": `${currentSettings.font} !important`,
        "line-height": `${currentSettings.lineSpacing} !important`
      },
      "p, span, li, a, h1, h2, h3, h4": {
        "color": "#f1f5f9 !important",
        "font-family": `${currentSettings.font} !important`
      }
    },
    "theme-midnight": {
      "body": {
        "background": "#000000 !important",
        "color": "#e5e7eb !important",
        "font-family": `${currentSettings.font} !important`,
        "line-height": `${currentSettings.lineSpacing} !important`
      },
      "p, span, li, a, h1, h2, h3, h4": {
        "color": "#e5e7eb !important",
        "font-family": `${currentSettings.font} !important`
      }
    }
  };

  for (const [key, rules] of Object.entries(themesDef)) {
    currentRendition.themes.register(key, rules);
  }

  currentRendition.themes.select(currentSettings.theme);
  currentRendition.themes.fontSize(`${currentSettings.fontSize}px`);
  currentRendition.resize();
}

// ==========================================
// 6. Resilient Dual-Engine EPUB Reader
// ==========================================

async function openBookFromRecord(record) {
  if (!record || !record.fileData) return;
  showLoadingBookState(record.title || "Loading Book...");

  currentBookId = record.id;
  currentBookMeta = record;
  isFallbackMode = false;

  if (currentBook) {
    try { currentBook.destroy(); } catch (_) {}
    currentBook = null;
    currentRendition = null;
  }

  viewerEl.innerHTML = "";

  let success = false;

  // Try Engine 1: Standard ePub.js
  try {
    const bufferClone = record.fileData.slice(0);
    currentBook = ePub(bufferClone);

    // Timeout after 3.5s if ePub.js hangs on massive 500+ chapter manifests
    await Promise.race([
      currentBook.ready,
      new Promise((_, reject) => setTimeout(() => reject(new Error("Timeout")), 3500))
    ]);

    // Safe TOC
    try {
      const navigation = await Promise.race([
        currentBook.loaded.navigation,
        new Promise((resolve) => setTimeout(() => resolve({ toc: [] }), 1500))
      ]);
      if (navigation && navigation.toc && navigation.toc.length > 0) {
        renderTableOfContents(navigation.toc);
      }
    } catch (_) {}

    // Safe metadata
    try {
      const meta = await currentBook.loaded.metadata;
      if (meta && meta.title) {
        currentBookTitle.textContent = meta.title;
        document.title = `${meta.title} - Lumina Reader`;
      }
    } catch (_) {}

    // Render to viewer
    currentRendition = currentBook.renderTo("viewer", {
      width: "100%",
      height: "100%",
      flow: currentSettings.flow,
      spread: "auto"
    });

    applyRenditionThemes();

    // Display page (never fail if saved CFI is invalid)
    try {
      if (record.lastCfi) {
        await currentRendition.display(record.lastCfi);
      } else {
        await currentRendition.display();
      }
    } catch (_) {
      await currentRendition.display();
    }

    currentRendition.on("relocated", (location) => {
      currentCfi = location.start.cfi;
      updateReadingPosition(location);
    });

    currentRendition.on("keyup", handleKeyboardNav);

    emptyStateEl.style.display = "none";
    readerContainerEl.style.display = "flex";
    renderBookmarksList();

    record.lastReadAt = Date.now();
    dbSaveBook(record);
    success = true;

  } catch (err) {
    console.warn("Engine 1 (ePub.js) skipped, activating Engine 2 (Direct Chapter Extractor):", err);
  }

  // Engine 2: Ultra-Fast Direct Zip Chapter Extractor (Guaranteed zero-fail)
  if (!success) {
    await openBookWithDirectZipExtractor(record);
  }
}

function resolveZipPath(baseFilePath, relativeRef) {
  let cleanRef = relativeRef.split("#")[0].split("?")[0].trim();
  try { cleanRef = decodeURIComponent(cleanRef); } catch (_) {}
  if (cleanRef.startsWith("/")) {
    return cleanRef.replace(/^\/+/, "");
  }
  const baseParts = baseFilePath.includes("/") ? baseFilePath.split("/").slice(0, -1) : [];
  const relParts = cleanRef.split("/");
  for (const part of relParts) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (baseParts.length > 0) baseParts.pop();
    } else {
      baseParts.push(part);
    }
  }
  return baseParts.join("/");
}

function findZipFile(zip, baseFilePath, rawRef) {
  const resolved = resolveZipPath(baseFilePath, rawRef);
  let f = zip.file(resolved) || zip.file(rawRef);
  if (f) return f;

  // Case-insensitive & basename fallback
  const lowerResolved = resolved.toLowerCase();
  const baseName = resolved.split("/").pop().toLowerCase();
  let basenameMatch = null;
  for (const key of Object.keys(zip.files)) {
    if (zip.files[key].dir) continue;
    const lowerKey = key.toLowerCase();
    if (lowerKey === lowerResolved) return zip.files[key];
    if (!basenameMatch && lowerKey.split("/").pop() === baseName) {
      basenameMatch = zip.files[key];
    }
  }
  return basenameMatch;
}

function getMimeType(filePath) {
  const ext = filePath.split("?")[0].split("#")[0].split(".").pop().toLowerCase();
  const map = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    svg: "image/svg+xml",
    bmp: "image/bmp"
  };
  return map[ext] || "image/jpeg";
}

// Engine 2: Unpacks and displays chapters directly from the ZIP
async function openBookWithDirectZipExtractor(record) {
  try {
    showLoadingBookState(record.title || "Opening Book...");
    viewerEl.innerHTML = "";

    const zip = await JSZip.loadAsync(record.fileData.slice(0));
    fallbackMediaCache = {};
    fallbackTitlesMap = {};

    // Try to parse OPF for spine order, metadata, and cover
    let opfPath = null;
    let spineChapters = [];
    try {
      const containerFile = zip.file("META-INF/container.xml");
      if (containerFile) {
        const containerXml = await containerFile.async("string");
        const m = containerXml.match(/full-path=["']([^"']+)["']/i);
        if (m) opfPath = m[1];
      }
      if (!opfPath) {
        opfPath = Object.keys(zip.files).find((k) => k.toLowerCase().endsWith(".opf"));
      }
      if (opfPath && zip.file(opfPath)) {
        const opfText = await zip.file(opfPath).async("string");
        const doc = new DOMParser().parseFromString(opfText, "application/xml");

        // Manifest map: id -> { href, mediaType }
        const manifest = {};
        const items = doc.querySelectorAll("manifest > item, item");
        items.forEach((it) => {
          const id = it.getAttribute("id");
          const href = it.getAttribute("href");
          const mt = it.getAttribute("media-type") || "";
          if (id && href) manifest[id] = { href, mediaType: mt };
        });

        // Extract spine chapter order
        const itemrefs = doc.querySelectorAll("spine > itemref, itemref");
        itemrefs.forEach((ref) => {
          const idref = ref.getAttribute("idref");
          if (idref && manifest[idref]) {
            const fullHref = resolveZipPath(opfPath, manifest[idref].href);
            if (zip.file(fullHref)) {
              spineChapters.push(fullHref);
            }
          }
        });

        // Extract cover image for library card if missing
        if (!record.cover) {
          let coverHref = null;
          const coverMeta = doc.querySelector('meta[name="cover"]');
          if (coverMeta) {
            const coverId = coverMeta.getAttribute("content");
            if (coverId && manifest[coverId] && manifest[coverId].mediaType.startsWith("image/")) {
              coverHref = manifest[coverId].href;
            }
          }
          if (!coverHref) {
            const covItem = doc.querySelector('item[properties*="cover-image"]');
            if (covItem) coverHref = covItem.getAttribute("href");
          }
          if (coverHref) {
            const covFile = findZipFile(zip, opfPath, coverHref);
            if (covFile) {
              const b64 = await covFile.async("base64");
              record.cover = `data:${getMimeType(coverHref)};base64,${b64}`;
            }
          }
        }
      }
    } catch (_) {}

    // Try to extract real chapter titles from toc.ncx or nav.xhtml
    try {
      const ncxKey = Object.keys(zip.files).find((k) => k.toLowerCase().endsWith(".ncx"));
      if (ncxKey && zip.file(ncxKey)) {
        const ncxText = await zip.file(ncxKey).async("string");
        const navRegex = /<navPoint[^>]*>[\s\S]*?<text>([\s\S]*?)<\/text>[\s\S]*?<content\s+src=["']([^"']+)["']/gi;
        let m;
        while ((m = navRegex.exec(ncxText)) !== null) {
          const title = m[1].replace(/<[^>]+>/g, "").trim();
          const src = m[2].split("#")[0].split("/").pop();
          if (title && src) fallbackTitlesMap[src] = title;
        }
      }
    } catch (_) {}

    // Use spine order if valid; otherwise discover and naturally sort HTML files
    let chapterFiles = spineChapters;
    if (chapterFiles.length === 0) {
      zip.forEach((path, file) => {
        if (!file.dir && /\.(x?html?)$/i.test(path) && !path.includes("META-INF") && !path.includes("toc.") && !path.includes("nav.")) {
          chapterFiles.push(path);
        }
      });
      chapterFiles.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
    }

    if (chapterFiles.length === 0) {
      throw new Error("No readable chapters found.");
    }

    isFallbackMode = true;
    fallbackZip = zip;
    fallbackChapters = chapterFiles;
    fallbackCurrentChapterIndex = Math.min(record.chapterIndex || 0, chapterFiles.length - 1);

    // Build Table of Contents list
    tocList.innerHTML = "";
    fallbackChapters.forEach((chPath, idx) => {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.className = "toc-item" + (idx === fallbackCurrentChapterIndex ? " active" : "");
      
      const fileName = chPath.split("/").pop();
      const cleanTitle = fallbackTitlesMap[fileName] || fileName.replace(/\.[^/.]+$/, "").replace(/^chap_0*/i, "Chapter ").replace(/[-_]/g, " ");
      a.textContent = cleanTitle;
      
      a.onclick = (e) => {
        e.preventDefault();
        loadFallbackChapter(idx);
        closeAllDrawers();
      };
      li.appendChild(a);
      tocList.appendChild(li);
    });

    // Create container frame
    let frame = document.getElementById("directViewerFrame");
    if (!frame) {
      frame = document.createElement("iframe");
      frame.id = "directViewerFrame";
      frame.style.width = "100%";
      frame.style.height = "100%";
      frame.style.border = "none";
      viewerEl.appendChild(frame);
    }

    await loadFallbackChapter(fallbackCurrentChapterIndex);

    emptyStateEl.style.display = "none";
    readerContainerEl.style.display = "flex";
    renderBookmarksList();

    currentBookTitle.textContent = record.title || "Omniscient Reader's Viewpoint";
    document.title = `${record.title || "Reading"} - Lumina Reader`;

    record.lastReadAt = Date.now();
    dbSaveBook(record);

  } catch (err) {
    console.error("Direct extractor failed:", err);
    alert("Could not read this file. It may be an incomplete download or password-locked.");
    showEmptyState();
  }
}

async function getZipMediaDataUrl(chPath, rawRef) {
  const resolved = resolveZipPath(chPath, rawRef);
  if (fallbackMediaCache[resolved]) return fallbackMediaCache[resolved];

  const imgFile = findZipFile(fallbackZip, chPath, rawRef);
  if (!imgFile) return null;

  const b64 = await imgFile.async("base64");
  const dataUrl = `data:${getMimeType(imgFile.name)};base64,${b64}`;
  fallbackMediaCache[resolved] = dataUrl;
  return dataUrl;
}

async function loadFallbackChapter(index) {
  if (!fallbackZip || !fallbackChapters[index]) return;
  fallbackCurrentChapterIndex = index;

  const chPath = fallbackChapters[index];
  const file = fallbackZip.file(chPath);
  if (!file) return;

  let content = await file.async("string");

  // Resolve and inline local images in src="", xlink:href="", and href="" on <image>
  const attrRegex = /(src|xlink:href|href)=["']([^"']+\.(?:png|jpe?g|gif|webp|svg|bmp)(?:\?[^"']*)?)["']/gi;
  const matches = [...content.matchAll(attrRegex)];
  for (const m of matches) {
    const attrName = m[1];
    const rawSrc = m[2];
    if (!rawSrc.startsWith("data:") && !rawSrc.startsWith("http")) {
      const dataUrl = await getZipMediaDataUrl(chPath, rawSrc);
      if (dataUrl) {
        content = content.replaceAll(m[0], `${attrName}="${dataUrl}"`);
      }
    }
  }

  // Also resolve CSS url(...) images if any
  const cssUrlRegex = /url\(["']?([^"')]+\.(?:png|jpe?g|gif|webp|svg|bmp))["']?\)/gi;
  const cssMatches = [...content.matchAll(cssUrlRegex)];
  for (const m of cssMatches) {
    const rawSrc = m[1];
    if (!rawSrc.startsWith("data:") && !rawSrc.startsWith("http")) {
      const dataUrl = await getZipMediaDataUrl(chPath, rawSrc);
      if (dataUrl) {
        content = content.replaceAll(m[0], `url("${dataUrl}")`);
      }
    }
  }

  // Inject current theme, font, and spacing directly into the chapter
  const themeBg = currentSettings.theme === 'theme-sepia' ? '#f7f1e5' : currentSettings.theme === 'theme-slate' ? '#1e293b' : currentSettings.theme === 'theme-midnight' ? '#000000' : '#ffffff';
  const themeText = currentSettings.theme === 'theme-sepia' ? '#423223' : currentSettings.theme === 'theme-slate' ? '#f1f5f9' : currentSettings.theme === 'theme-midnight' ? '#e5e7eb' : '#1e293b';

  const styleTag = `
    <style>
      html, body {
        background: ${themeBg} !important;
        color: ${themeText} !important;
        font-family: ${currentSettings.font} !important;
        font-size: ${currentSettings.fontSize}px !important;
        line-height: ${currentSettings.lineSpacing} !important;
        padding: 40px 56px !important;
        margin: 0 auto !important;
        max-width: ${currentSettings.contentWidth} !important;
        box-sizing: border-box !important;
        transition: background 0.2s, color 0.2s !important;
      }
      p, span, li, a, h1, h2, h3, h4, div {
        color: inherit !important;
        font-family: inherit !important;
      }
      h1, h2, h3 { margin-top: 1.5em; margin-bottom: 0.8em; }
      p { margin-bottom: 1.2em; }
      img { max-width: 100% !important; height: auto !important; border-radius: 8px; }
    </style>
  `;

  if (content.includes("</head>")) {
    content = content.replace("</head>", `${styleTag}</head>`);
  } else {
    content = styleTag + content;
  }

  const frame = document.getElementById("directViewerFrame");
  if (frame) {
    frame.srcdoc = content;
    frame.onload = () => {
      try {
        frame.contentWindow.addEventListener("keyup", handleKeyboardNav);
      } catch (_) {}
    };
  }

  // Update header and footer
  const fileName = chPath.split("/").pop();
  const cleanTitle = fallbackTitlesMap[fileName] || fileName.replace(/\.[^/.]+$/, "").replace(/^chap_0*/i, "Chapter ").replace(/[-_]/g, " ");
  currentChapterLabel = cleanTitle;
  currentChapterTitle.textContent = "• " + currentChapterLabel;
  footerChapterName.textContent = currentChapterLabel;

  // Update progress
  currentPercentage = Math.round(((index + 1) / fallbackChapters.length) * 100);
  progressPercentage.textContent = `${currentPercentage}% (${index + 1}/${fallbackChapters.length})`;
  progressFill.style.width = `${currentPercentage}%`;

  // Highlight active item in TOC
  document.querySelectorAll(".toc-item").forEach((el, idx) => {
    el.classList.toggle("active", idx === index);
  });

  // Save progress to DB
  if (currentBookMeta) {
    currentBookMeta.chapterIndex = index;
    currentBookMeta.percentage = currentPercentage;
    currentBookMeta.lastReadAt = Date.now();
    dbSaveBook(currentBookMeta);
  }
}

function renderFallbackCurrentChapter() {
  if (isFallbackMode && fallbackChapters.length > 0) {
    loadFallbackChapter(fallbackCurrentChapterIndex);
  }
}

function updateReadingPosition(location) {
  if (!location) return;

  if (currentBook && currentBook.navigation && currentBook.navigation.toc) {
    const href = location.start.href;
    const chapter = findChapterByHref(currentBook.navigation.toc, href);
    if (chapter) {
      currentChapterLabel = chapter.label.trim();
      currentChapterTitle.textContent = "• " + currentChapterLabel;
      footerChapterName.textContent = currentChapterLabel;
      highlightActiveTocItem(chapter.href);
    }
  }

  if (currentBook && currentBook.locations && currentBook.locations.total > 0) {
    updateProgressFromCfi(location.start.cfi);
  }

  if (currentBookId && currentBookMeta) {
    currentBookMeta.lastCfi = location.start.cfi;
    currentBookMeta.percentage = currentPercentage;
    currentBookMeta.lastReadAt = Date.now();
    dbSaveBook(currentBookMeta);
  }
}

function updateProgressFromCfi(cfi) {
  try {
    const percent = currentBook.locations.percentageFromCfi(cfi);
    currentPercentage = Math.round(percent * 100);
    progressPercentage.textContent = `${currentPercentage}%`;
    progressFill.style.width = `${currentPercentage}%`;
  } catch (e) {}
}

function findChapterByHref(toc, href) {
  for (const item of toc) {
    if (item.href && href.includes(item.href.split("#")[0])) return item;
    if (item.subitems && item.subitems.length > 0) {
      const sub = findChapterByHref(item.subitems, href);
      if (sub) return sub;
    }
  }
  return null;
}

function renderTableOfContents(toc) {
  tocList.innerHTML = "";
  if (!toc || toc.length === 0) {
    tocList.innerHTML = '<li class="empty-hint">No chapters detected.</li>';
    return;
  }

  function appendItems(items, container) {
    items.forEach((item) => {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.className = "toc-item";
      a.textContent = item.label ? item.label.trim() : "Chapter";
      a.dataset.href = item.href;
      a.onclick = (e) => {
        e.preventDefault();
        if (currentRendition) currentRendition.display(item.href);
        closeAllDrawers();
      };
      li.appendChild(a);

      if (item.subitems && item.subitems.length > 0) {
        const subUl = document.createElement("ul");
        subUl.style.paddingLeft = "16px";
        appendItems(item.subitems, subUl);
        li.appendChild(subUl);
      }
      container.appendChild(li);
    });
  }

  appendItems(toc, tocList);
}

function highlightActiveTocItem(href) {
  document.querySelectorAll(".toc-item").forEach((el) => {
    const isMatch = el.dataset.href && href && href.includes(el.dataset.href.split("#")[0]);
    el.classList.toggle("active", !!isMatch);
  });
}

function showEmptyState() {
  emptyStateEl.style.display = "flex";
  readerContainerEl.style.display = "none";
  currentBookTitle.textContent = "No book loaded";
  currentChapterTitle.textContent = "";
  footerChapterName.textContent = "Empty Library";
  progressPercentage.textContent = "0%";
  progressFill.style.width = "0%";
  document.title = "Lumina - Personal Open-Source EPUB Reader";
}

function showLoadingBookState(title) {
  currentBookTitle.textContent = title;
  currentChapterTitle.textContent = "Loading...";
}

// ==========================================
// 7. Navigation & Keyboard Controls
// ==========================================

function nextPage() {
  if (isFallbackMode) {
    if (fallbackCurrentChapterIndex < fallbackChapters.length - 1) {
      loadFallbackChapter(fallbackCurrentChapterIndex + 1);
    }
    return;
  }
  if (currentRendition) {
    currentRendition.next();
  }
}

function prevPage() {
  if (isFallbackMode) {
    if (fallbackCurrentChapterIndex > 0) {
      loadFallbackChapter(fallbackCurrentChapterIndex - 1);
    }
    return;
  }
  if (currentRendition) {
    currentRendition.prev();
  }
}

function handleKeyboardNav(e) {
  if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;

  switch (e.key) {
    case "ArrowRight":
    case "PageDown":
    case "j":
    case "J":
      nextPage();
      break;
    case "ArrowLeft":
    case "PageUp":
    case "k":
    case "K":
      prevPage();
      break;
    case " ":
      if (e.shiftKey) prevPage();
      else nextPage();
      e.preventDefault();
      break;
    case "t":
    case "T":
      toggleDrawer(tocDrawer);
      break;
    case "b":
    case "B":
      openLibraryModal();
      break;
    case "s":
    case "S":
      toggleDrawer(settingsDrawer);
      break;
    case "f":
    case "F":
      toggleFullscreen();
      break;
    case "r":
    case "R":
      toggleTtsNarration();
      break;
    case "d":
    case "D":
      addCurrentBookmark();
      break;
    case "Escape":
      closeAllDrawers();
      closeAllModals();
      break;
  }
}

window.addEventListener("keyup", handleKeyboardNav);

// ==========================================
// 8. Text-to-Speech (Read Aloud)
// ==========================================

function toggleTtsNarration() {
  if (!("speechSynthesis" in window)) {
    alert("Speech Synthesis is not supported in this browser.");
    return;
  }

  if (isTtsPlaying) {
    stopTts();
  } else {
    startTts();
  }
}

function startTts() {
  let rawText = "";

  if (isFallbackMode) {
    const frame = document.getElementById("directViewerFrame");
    if (frame && frame.contentDocument && frame.contentDocument.body) {
      rawText = frame.contentDocument.body.innerText || "";
    }
  } else if (currentRendition) {
    const contents = currentRendition.getContents();
    if (contents && contents.length > 0) {
      rawText = contents[0].document.body.innerText || "";
    }
  }

  if (!rawText.trim()) return;

  ttsParagraphs = rawText
    .split(/\n+|\. |\? |\! /)
    .map((s) => s.trim())
    .filter((s) => s.length > 5);

  if (ttsParagraphs.length === 0) return;

  ttsCurrentIndex = 0;
  isTtsPlaying = true;
  isTtsPaused = false;
  ttsBar.style.display = "flex";
  ttsStatusText.textContent = "Narrating...";

  speakNextSentence();
}

function speakNextSentence() {
  if (!isTtsPlaying || ttsCurrentIndex >= ttsParagraphs.length) {
    stopTts();
    return;
  }

  const textToRead = ttsParagraphs[ttsCurrentIndex];
  ttsCurrentSentence.textContent = textToRead;

  window.speechSynthesis.cancel();
  ttsUtterance = new SpeechSynthesisUtterance(textToRead);
  ttsUtterance.rate = parseFloat(ttsRateSelect.value) || 1.0;

  ttsUtterance.onend = () => {
    ttsCurrentIndex++;
    speakNextSentence();
  };

  ttsUtterance.onerror = () => {
    ttsCurrentIndex++;
    speakNextSentence();
  };

  window.speechSynthesis.speak(ttsUtterance);
}

function pauseOrResumeTts() {
  if (!isTtsPlaying) return;

  if (isTtsPaused) {
    window.speechSynthesis.resume();
    isTtsPaused = false;
    btnTtsTogglePlay.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect></svg>`;
  } else {
    window.speechSynthesis.pause();
    isTtsPaused = true;
    btnTtsTogglePlay.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>`;
  }
}

function stopTts() {
  window.speechSynthesis.cancel();
  isTtsPlaying = false;
  isTtsPaused = false;
  ttsBar.style.display = "none";
  ttsStatusText.textContent = "Read Aloud";
  btnTtsTogglePlay.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect></svg>`;
}

// ==========================================
// 9. Bookmarks System
// ==========================================

function getBookmarks() {
  if (!currentBookId) return [];
  const raw = localStorage.getItem(`lumina_bookmarks_${currentBookId}`);
  return raw ? JSON.parse(raw) : [];
}

function saveBookmarks(bookmarks) {
  if (!currentBookId) return;
  localStorage.setItem(`lumina_bookmarks_${currentBookId}`, JSON.stringify(bookmarks));
  renderBookmarksList();
}

function addCurrentBookmark() {
  if (!currentBookId) return;

  const bookmarks = getBookmarks();
  const currentKey = isFallbackMode ? `ch_${fallbackCurrentChapterIndex}` : currentCfi;
  if (!currentKey) return;

  const exists = bookmarks.some((b) => b.key === currentKey);
  if (exists) {
    const updated = bookmarks.filter((b) => b.key !== currentKey);
    saveBookmarks(updated);
    btnBookmark.classList.remove("active");
  } else {
    const newBookmark = {
      key: currentKey,
      title: currentChapterLabel || `Page at ${currentPercentage}%`,
      percentage: currentPercentage,
      createdAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    };
    bookmarks.push(newBookmark);
    saveBookmarks(bookmarks);
    btnBookmark.classList.add("active");
  }
}

function renderBookmarksList() {
  const bookmarks = getBookmarks();
  bookmarksList.innerHTML = "";

  if (bookmarks.length === 0) {
    bookmarksList.innerHTML = '<li class="empty-hint">No bookmarks yet. Press (D) to bookmark.</li>';
    return;
  }

  bookmarks.forEach((bm) => {
    const li = document.createElement("li");
    li.className = "bookmark-item";
    li.innerHTML = `
      <span><strong>${bm.title}</strong> (${bm.percentage}%)</span>
      <span style="color: var(--text-muted); font-size: 0.75rem;">${bm.createdAt}</span>
    `;
    li.onclick = () => {
      if (isFallbackMode && bm.key.startsWith("ch_")) {
        const idx = parseInt(bm.key.replace("ch_", ""));
        loadFallbackChapter(idx);
      } else if (currentRendition && bm.key) {
        currentRendition.display(bm.key);
      }
      closeAllDrawers();
    };
    bookmarksList.appendChild(li);
  });
}

// ==========================================
// 10. Resilient File Import & Bookshelf
// ==========================================

async function openLibraryModal() {
  closeAllDrawers();
  libraryModal.classList.add("open");
  backdrop.classList.add("active");
  await renderLibraryGrid();
}

async function renderLibraryGrid() {
  libraryGrid.innerHTML = "";
  const books = await dbGetAllBooks();

  if (books.length === 0) {
    libraryGrid.innerHTML = '<p class="empty-hint" style="grid-column: 1/-1; text-align: center;">No books in library. Import one above!</p>';
    return;
  }

  books.sort((a, b) => (b.lastReadAt || 0) - (a.lastReadAt || 0));

  books.forEach((book) => {
    const card = document.createElement("div");
    card.className = "book-card";
    card.innerHTML = `
      <div class="book-cover-placeholder">
        ${book.cover ? `<img src="${book.cover}" alt="cover">` : `<img src="icons/icon-192.png" style="width: 54px; height: 54px; border-radius: 12px;" alt="Lumina">`}
      </div>
      <div class="book-card-title">${escapeHtml(book.title || "Untitled")}</div>
      <div class="book-card-author">${escapeHtml(book.author || "Unknown Author")}</div>
      <div class="book-card-footer">
        <span class="book-card-progress">${book.percentage || 0}%</span>
        <button class="book-delete-btn" title="Remove Book" data-id="${book.id}">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
        </button>
      </div>
    `;

    card.onclick = (e) => {
      if (e.target.closest(".book-delete-btn")) return;
      closeAllModals();
      openBookFromRecord(book);
    };

    const deleteBtn = card.querySelector(".book-delete-btn");
    deleteBtn.onclick = async (e) => {
      e.stopPropagation();
      if (confirm(`Remove "${book.title}" from your bookshelf?`)) {
        await dbDeleteBook(book.id);
        if (currentBookId === book.id) showEmptyState();
        await renderLibraryGrid();
      }
    };

    libraryGrid.appendChild(card);
  });
}

// Zero-fail file importer: never blocks on metadata validation
function handleEpubFileUpload(file) {
  if (!file) return;

  const reader = new FileReader();
  reader.onload = async (e) => {
    const arrayBuffer = e.target.result;
    
    // Default title from clean filename
    const cleanTitle = file.name.replace(/\.epub$/i, "").replace(/[-_]/g, " ");
    
    const bookRecord = {
      id: "book_" + Date.now(),
      title: cleanTitle,
      author: "EPUB Book",
      cover: null,
      fileData: arrayBuffer,
      lastCfi: null,
      chapterIndex: 0,
      percentage: 0,
      addedAt: Date.now(),
      lastReadAt: Date.now()
    };

    try {
      await dbSaveBook(bookRecord);
    } catch (_) {}

    closeAllModals();
    await openBookFromRecord(bookRecord);
  };
  reader.readAsArrayBuffer(file);
}

async function loadSampleBook() {
  await autoLoadInitialBook();
  closeAllModals();
}

// ==========================================
// 11. Event Listeners Setup
// ==========================================

function setupEventListeners() {
  btnPrevPage.onclick = prevPage;
  btnNextPage.onclick = nextPage;

  btnLibrary.onclick = openLibraryModal;
  btnToc.onclick = () => toggleDrawer(tocDrawer);
  btnAppearance.onclick = () => toggleDrawer(settingsDrawer);
  btnBookmark.onclick = addCurrentBookmark;
  btnFullscreen.onclick = toggleFullscreen;
  btnTts.onclick = toggleTtsNarration;

  btnCloseToc.onclick = closeAllDrawers;
  btnCloseSettings.onclick = closeAllDrawers;
  btnCloseLibrary.onclick = closeAllModals;
  btnCloseShortcuts.onclick = closeAllModals;
  btnShowShortcuts.onclick = () => {
    closeAllDrawers();
    shortcutsModal.classList.add("open");
    backdrop.classList.add("active");
  };

  backdrop.onclick = () => {
    closeAllDrawers();
    closeAllModals();
  };

  btnTtsTogglePlay.onclick = pauseOrResumeTts;
  btnTtsStop.onclick = stopTts;
  ttsRateSelect.onchange = () => {
    if (isTtsPlaying) startTts();
  };

  fileUploadInput.onchange = (e) => {
    if (e.target.files.length > 0) handleEpubFileUpload(e.target.files[0]);
  };
  directUploadInput.onchange = (e) => {
    if (e.target.files.length > 0) handleEpubFileUpload(e.target.files[0]);
  };
  btnLoadSampleGuide.onclick = loadSampleBook;
  btnEmptySampleGuide.onclick = loadSampleBook;

  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("drop", (e) => {
    e.preventDefault();
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const f = e.dataTransfer.files[0];
      if (f.name.toLowerCase().endsWith(".epub")) {
        handleEpubFileUpload(f);
      }
    }
  });

  dropZone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropZone.classList.add("dragover");
  });
  dropZone.addEventListener("dragleave", () => {
    dropZone.classList.remove("dragover");
  });
  dropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    e.stopPropagation();
    dropZone.classList.remove("dragover");
    if (e.dataTransfer.files.length > 0) {
      handleEpubFileUpload(e.dataTransfer.files[0]);
    }
  });

  document.querySelectorAll(".theme-option").forEach((btn) => {
    btn.onclick = () => {
      currentSettings.theme = btn.dataset.theme;
      applyVisualSettings();
      saveUserSettings();
    };
  });

  document.querySelectorAll("#fontPills .pill").forEach((btn) => {
    btn.onclick = () => {
      currentSettings.font = btn.dataset.font;
      applyVisualSettings();
      saveUserSettings();
    };
  });

  fontSizeSlider.oninput = (e) => {
    currentSettings.fontSize = parseInt(e.target.value);
    fontSizeVal.textContent = currentSettings.fontSize + "px";
    if (isFallbackMode) renderFallbackCurrentChapter();
    else if (currentRendition) currentRendition.themes.fontSize(`${currentSettings.fontSize}px`);
    saveUserSettings();
  };
  btnFontDec.onclick = () => {
    if (currentSettings.fontSize > 12) {
      currentSettings.fontSize -= 2;
      applyVisualSettings();
      saveUserSettings();
    }
  };
  btnFontInc.onclick = () => {
    if (currentSettings.fontSize < 36) {
      currentSettings.fontSize += 2;
      applyVisualSettings();
      saveUserSettings();
    }
  };

  document.querySelectorAll("#lineSpacingPills .pill").forEach((btn) => {
    btn.onclick = () => {
      currentSettings.lineSpacing = parseFloat(btn.dataset.spacing);
      applyVisualSettings();
      saveUserSettings();
    };
  });

  document.querySelectorAll("#marginPills .pill").forEach((btn) => {
    btn.onclick = () => {
      currentSettings.contentWidth = btn.dataset.width;
      applyVisualSettings();
      saveUserSettings();
    };
  });

  document.querySelectorAll("#flowPills .pill").forEach((btn) => {
    btn.onclick = () => {
      currentSettings.flow = btn.dataset.flow;
      applyVisualSettings();
      saveUserSettings();
      if (currentBookMeta && !isFallbackMode) openBookFromRecord(currentBookMeta);
    };
  });

  progressTrack.onclick = (e) => {
    const rect = progressTrack.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const targetPercent = Math.max(0, Math.min(1, clickX / rect.width));

    if (isFallbackMode && fallbackChapters.length > 0) {
      const targetIdx = Math.min(fallbackChapters.length - 1, Math.floor(targetPercent * fallbackChapters.length));
      loadFallbackChapter(targetIdx);
    } else if (currentBook && currentBook.locations && currentBook.locations.total > 0) {
      const targetCfi = currentBook.locations.cfiFromPercentage(targetPercent);
      if (targetCfi && currentRendition) currentRendition.display(targetCfi);
    }
  };
}

// ==========================================
// 12. UI Utility Helpers
// ==========================================

function toggleDrawer(drawer) {
  const isOpen = drawer.classList.contains("open");
  closeAllDrawers();
  if (!isOpen) {
    drawer.classList.add("open");
    backdrop.classList.add("active");
  }
}

function closeAllDrawers() {
  tocDrawer.classList.remove("open");
  settingsDrawer.classList.remove("open");
  backdrop.classList.remove("active");
}

function closeAllModals() {
  libraryModal.classList.remove("open");
  shortcutsModal.classList.remove("open");
  backdrop.classList.remove("active");
}

function toggleFullscreen() {
  document.body.classList.toggle("fullscreen-mode");
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

// Service Worker: Disable/unregister in local desktop app to avoid stale caches; enable on HTTPS
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const isLocal = location.hostname === '127.0.0.1' || location.hostname === 'localhost';
    if (isLocal) {
      navigator.serviceWorker.getRegistrations().then((regs) => {
        regs.forEach((r) => r.unregister());
      }).catch(() => {});
    } else {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  });
}
