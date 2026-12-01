/**
 * Lumina EPUB Reader - Application Logic
 * Bookshelf-first desktop experience + Dual-engine EPUB reader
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

const THEMES = {
  "theme-light": { bg: "#ffffff", text: "#111827", accent: "#2563eb", muted: "#6b7280", border: "#e2e8f0", card: "#f8fafc" },
  "theme-sepia": { bg: "#f8f1e3", text: "#3b2d1f", accent: "#b45309", muted: "#6b5540", border: "#dccbb0", card: "#efe4ce" },
  "theme-sage":  { bg: "#edf3ed", text: "#1b2e1e", accent: "#15803d", muted: "#435c47", border: "#c8d7c8", card: "#e2ebe2" },
  "theme-slate": { bg: "#1e293b", text: "#f1f5f9", accent: "#38bdf8", muted: "#94a3b8", border: "#334155", card: "#162032" },
  "theme-midnight": { bg: "#000000", text: "#e4e4e7", accent: "#60a5fa", muted: "#a1a1aa", border: "#1f1f25", card: "#0a0a0d" }
};

const COVER_GRADIENTS = [
  "linear-gradient(145deg, #1e3a8a, #3b82f6)",
  "linear-gradient(145deg, #312e81, #6366f1)",
  "linear-gradient(145deg, #064e3b, #10b981)",
  "linear-gradient(145deg, #7c2d12, #ea580c)",
  "linear-gradient(145deg, #4c1d95, #8b5cf6)",
  "linear-gradient(145deg, #831843, #ec4899)"
];

const defaultSettings = {
  theme: "theme-slate",
  font: "'Literata', Georgia, serif",
  fontSize: 19,
  lineSpacing: 1.8,
  paraSpacing: "1.45em",
  contentWidth: "820px",
  sidePadding: 48,
  textAlign: "left",
  warmth: 0
};

let currentSettings = { ...defaultSettings };
let activeView = "bookshelf"; // "bookshelf" | "reader"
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
let fallbackChapterCache = {};
let fallbackCurrentChapterIndex = 0;

// Text-to-Speech State
let ttsUtterance = null;
let isTtsPlaying = false;
let isTtsPaused = false;
let ttsParagraphs = [];
let ttsCurrentIndex = 0;
let toastTimer = null;
let lastFocusedBeforeModal = null;
let dragDepth = 0;
let currentShelfFilter = "all";
let pendingSelectionText = "";
let pendingSearchJumpQuery = "";
let pendingRestoreScrollRatio = 0;
let scrollSaveTimer = null;
const parsedBookCache = new Map();
const plainTextCache = new Map();
let lastBookLoadMs = null;

// ==========================================
// 3. UI References
// ==========================================

// Views
const bookshelfView = document.getElementById("bookshelfView");
const readerView = document.getElementById("readerView");

// Bookshelf elements
const shelfSearchInput = document.getElementById("shelfSearchInput");
const btnShelfImport = document.getElementById("btnShelfImport");
const btnShelfSettings = document.getElementById("btnShelfSettings");
const btnMobileModal = document.getElementById("btnMobileModal");
const heroBookSection = document.getElementById("heroBookSection");
const heroAmbientBg = document.getElementById("heroAmbientBg");
const heroCoverWrap = document.getElementById("heroCoverWrap");
const heroEyebrow = document.getElementById("heroEyebrow");
const heroBookTitle = document.getElementById("heroBookTitle");
const heroBookAuthor = document.getElementById("heroBookAuthor");
const heroChapterLabel = document.getElementById("heroChapterLabel");
const heroProgressFill = document.getElementById("heroProgressFill");
const heroProgressText = document.getElementById("heroProgressText");
const btnHeroResume = document.getElementById("btnHeroResume");
const shelfCountBadge = document.getElementById("shelfCountBadge");
const shelfGrid = document.getElementById("shelfGrid");

// Reader elements
const currentBookTitle = document.getElementById("currentBookTitle");
const currentChapterTitle = document.getElementById("currentChapterTitle");
const footerChapterName = document.getElementById("footerChapterName");
const readingTimeEstimate = document.getElementById("readingTimeEstimate");
const progressPercentage = document.getElementById("progressPercentage");
const progressFill = document.getElementById("progressFill");
const progressTrack = document.getElementById("progressTrack");
const viewerEl = document.getElementById("viewer");

// Drawers & Modals
const tocDrawer = document.getElementById("tocDrawer");
const settingsDrawer = document.getElementById("settingsDrawer");
const shortcutsModal = document.getElementById("shortcutsModal");
const mobileModal = document.getElementById("mobileModal");
const btnCloseMobile = document.getElementById("btnCloseMobile");
const backdrop = document.getElementById("backdrop");
const dragOverlay = document.getElementById("dragOverlay");
const tocList = document.getElementById("tocList");
const tocSearchInput = document.getElementById("tocSearchInput");
const bookmarksList = document.getElementById("bookmarksList");
const toastBanner = document.getElementById("toastBanner");

// Buttons & Pro Controls
const btnBackToShelf = document.getElementById("btnBackToShelf");
const btnToc = document.getElementById("btnToc");
const btnBookSearch = document.getElementById("btnBookSearch");
const btnAppearance = document.getElementById("btnAppearance");
const btnTts = document.getElementById("btnTts");
const btnBookmark = document.getElementById("btnBookmark");
const btnFullscreen = document.getElementById("btnFullscreen");
const btnExitFullscreen = document.getElementById("btnExitFullscreen");
const btnPrevPage = document.getElementById("btnPrevPage");
const btnNextPage = document.getElementById("btnNextPage");
const btnMobilePrev = document.getElementById("btnMobilePrev");
const btnMobileNext = document.getElementById("btnMobileNext");
const btnCloseToc = document.getElementById("btnCloseToc");
const btnCloseSettings = document.getElementById("btnCloseSettings");
const btnCloseShortcuts = document.getElementById("btnCloseShortcuts");
const btnShowShortcuts = document.getElementById("btnShowShortcuts");
const fileUploadInput = document.getElementById("fileUploadInput");

// Settings Controls
const fontSizeSlider = document.getElementById("fontSizeSlider");
const fontSizeVal = document.getElementById("fontSizeVal");
const btnFontDec = document.getElementById("btnFontDec");
const btnFontInc = document.getElementById("btnFontInc");
const warmthOverlay = document.getElementById("warmthOverlay");
const warmthSlider = document.getElementById("warmthSlider");
const warmthVal = document.getElementById("warmthVal");

// Pro Features UI
const chapterScrollFill = document.getElementById("chapterScrollFill");
const selectionMenu = document.getElementById("selectionMenu");
const btnSelNote = document.getElementById("btnSelNote");
const btnSelCopy = document.getElementById("btnSelCopy");
const btnSelSpeak = document.getElementById("btnSelSpeak");
const bookSearchModal = document.getElementById("bookSearchModal");
const btnCloseBookSearch = document.getElementById("btnCloseBookSearch");
const bookSearchInput = document.getElementById("bookSearchInput");
const btnRunBookSearch = document.getElementById("btnRunBookSearch");
const bookSearchStatus = document.getElementById("bookSearchStatus");
const bookSearchResults = document.getElementById("bookSearchResults");
const notePromptModal = document.getElementById("notePromptModal");
const btnCloseNoteModal = document.getElementById("btnCloseNoteModal");
const btnCancelNote = document.getElementById("btnCancelNote");
const btnSaveNote = document.getElementById("btnSaveNote");
const noteQuotePreview = document.getElementById("noteQuotePreview");
const noteTextarea = document.getElementById("noteTextarea");
const highlightsList = document.getElementById("highlightsList");
const btnExportNotes = document.getElementById("btnExportNotes");

// TTS Bar
const ttsBar = document.getElementById("ttsBar");
const ttsStatusText = document.getElementById("ttsStatusText");
const ttsCurrentSentence = document.getElementById("ttsCurrentSentence");
const btnTtsTogglePlay = document.getElementById("btnTtsTogglePlay");
const btnTtsStop = document.getElementById("btnTtsStop");
const ttsRateSelect = document.getElementById("ttsRateSelect");

// ==========================================
// 4. Initialization (Always Opens to Bookshelf)
// ==========================================

window.addEventListener("DOMContentLoaded", async () => {
  try {
    await initDB();
    await loadUserSettings();
    applyVisualSettings();
    setupEventListeners();

    const books = await dbGetAllBooks();
    if (books.length === 0) {
      await seedInitialBooks();
    }

    // Open directly to the Bookshelf Home screen
    await showBookshelfView();
  } catch (err) {
    console.error("Initialization error:", err);
  }
});

async function seedInitialBooks() {
  const candidates = [
    { url: "omniscient-reader.epub", id: "book_primary", title: "Omniscient Reader's Viewpoint", author: "Sing-shong" },
    { url: "sample-book.epub", id: "book_sample_guide", title: "The Joy of Convenient Reading", author: "Lumina Open Reader" }
  ];

  let orderOffset = 100;
  for (const item of candidates) {
    try {
      const res = await fetch(item.url);
      if (!res.ok) continue;
      const buffer = await res.arrayBuffer();
      const meta = await extractEpubMetadata(buffer, item.title, item.author);
      const bookRecord = {
        id: item.id,
        title: meta.title,
        author: meta.author,
        cover: meta.cover,
        fileData: buffer,
        lastCfi: null,
        chapterIndex: 0,
        lastChapterTitle: "",
        percentage: 0,
        addedAt: Date.now(),
        lastReadAt: Date.now() + orderOffset
      };
      orderOffset -= 50;
      await dbSaveBook(bookRecord);
    } catch (_) {}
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
// 5. View Switching & Stunning Bookshelf UI
// ==========================================

async function showBookshelfView() {
  activeView = "bookshelf";
  stopTts();
  hideSelectionMenu();
  closeAllDrawers();
  closeAllModals();
  if (document.body.classList.contains("fullscreen-mode")) {
    toggleFullscreen();
  }

  readerView.style.display = "none";
  bookshelfView.style.display = "flex";
  document.title = "Lumina - Personal Library";

  renderSanctuaryStats();
  await renderBookshelf(shelfSearchInput.value);
}

function showReaderView() {
  activeView = "reader";
  bookshelfView.style.display = "none";
  readerView.style.display = "block";
}

function getCoverGradient(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash) + str.charCodeAt(i);
    hash |= 0;
  }
  return COVER_GRADIENTS[Math.abs(hash) % COVER_GRADIENTS.length];
}

function createCoverInnerHtml(book) {
  if (book.cover) {
    return `<img src="${book.cover}" alt="Cover of ${escapeHtml(book.title || "Book")}">`;
  }
  const grad = getCoverGradient(book.title || "Lumina");
  return `
    <div class="procedural-cover" style="background: ${grad};">
      <div>
        <div class="procedural-cover-crest"></div>
        <div class="procedural-cover-title">${escapeHtml(book.title || "Untitled Book")}</div>
      </div>
      <div class="procedural-cover-author">${escapeHtml(book.author || "Unknown Author")}</div>
    </div>
  `;
}

async function renderBookshelf(filterText = "") {
  const allBooks = await dbGetAllBooks();
  allBooks.sort((a, b) => (b.lastReadAt || 0) - (a.lastReadAt || 0));

  const query = filterText.trim().toLowerCase();
  const books = allBooks.filter((b) => {
    if (query) {
      const match = (b.title || "").toLowerCase().includes(query) || (b.author || "").toLowerCase().includes(query);
      if (!match) return false;
    }
    if (currentShelfFilter === "reading") return (b.percentage || 0) > 0 || (b.chapterIndex || 0) > 0;
    if (currentShelfFilter === "favorites") return !!b.isFavorite;
    if (currentShelfFilter === "unread") return (b.percentage || 0) === 0 && (b.chapterIndex || 0) === 0;
    return true;
  });

  // Render Hero Spotlight Card
  if (!query && currentShelfFilter === "all" && allBooks.length > 0) {
    const heroBook = allBooks[0];
    heroBookSection.style.display = "block";
    heroCoverWrap.innerHTML = createCoverInnerHtml(heroBook);

    if (heroBook.cover) {
      heroAmbientBg.style.backgroundImage = `url("${heroBook.cover}")`;
    } else {
      heroAmbientBg.style.backgroundImage = getCoverGradient(heroBook.title || "Lumina");
    }

    const started = (heroBook.percentage || 0) > 0 || (heroBook.chapterIndex || 0) > 0;
    heroEyebrow.textContent = started ? "CONTINUE READING" : "READY TO READ";
    heroBookTitle.textContent = heroBook.title || "Untitled Book";
    heroBookAuthor.textContent = heroBook.author || "Unknown Author";
    heroChapterLabel.textContent = heroBook.lastChapterTitle
      ? `Current: ${heroBook.lastChapterTitle}`
      : "Start from the beginning";
    heroProgressFill.style.width = `${heroBook.percentage || 0}%`;
    heroProgressText.textContent = started ? `${heroBook.percentage || 0}% complete` : "Not started yet";

    const btnTextSpan = btnHeroResume.querySelector("span");
    btnTextSpan.textContent = started ? "Resume Reading" : "Start Reading";

    const openHero = () => openBookFromRecord(heroBook);
    btnHeroResume.onclick = openHero;
    heroCoverWrap.onclick = openHero;
  } else {
    heroBookSection.style.display = "none";
  }

  shelfCountBadge.textContent = `${books.length} ${books.length === 1 ? "book" : "books"}`;
  shelfGrid.innerHTML = "";

  books.forEach((book, idx) => {
    const card = document.createElement("div");
    card.className = "book-card";
    card.style.animationDelay = `${Math.min(idx * 45, 360)}ms`;
    card.setAttribute("tabindex", "0");
    card.setAttribute("role", "button");
    card.setAttribute("aria-label", `Open ${book.title || "Untitled"}, ${book.percentage || 0}% read`);

    const isFav = !!book.isFavorite;
    const isStarted = (book.percentage || 0) > 0 || (book.chapterIndex || 0) > 0;

    card.innerHTML = `
      <button type="button" class="book-fav-btn ${isFav ? "is-fav" : ""}" title="${isFav ? "Remove from Favorites" : "Add to Favorites"}" aria-label="Favorite ${escapeHtml(book.title || "Book")}">
        &#9733;
      </button>
      <button type="button" class="book-delete-btn" title="Remove Book" aria-label="Remove ${escapeHtml(book.title || "Book")}">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
      </button>
      <div class="book-cover-3d">
        ${createCoverInnerHtml(book)}
        <span class="cover-hover-badge">${isStarted ? "Resume &rarr;" : "Read &rarr;"}</span>
        ${(book.percentage || 0) > 0 ? `<div class="cover-progress-strip"><div class="cover-progress-fill" style="width:${book.percentage}%"></div></div>` : ""}
      </div>
      <div class="book-card-meta">
        <div class="book-card-title">${escapeHtml(book.title || "Untitled")}</div>
        <div class="book-card-sub">
          <span class="book-card-author">${escapeHtml(book.author || "Unknown")}</span>
          <span class="book-card-pct">${book.percentage || 0}%</span>
        </div>
      </div>
    `;

    const openThisBook = () => openBookFromRecord(book);
    card.onclick = (e) => {
      if (e.target.closest(".book-delete-btn") || e.target.closest(".book-fav-btn")) return;
      openThisBook();
    };
    card.onkeydown = (e) => {
      if (e.key === "Enter" || e.key === " ") {
        if (e.target.closest(".book-delete-btn") || e.target.closest(".book-fav-btn")) return;
        e.preventDefault();
        openThisBook();
      }
    };

    const favBtn = card.querySelector(".book-fav-btn");
    favBtn.onclick = async (e) => {
      e.stopPropagation();
      book.isFavorite = !book.isFavorite;
      await dbSaveBook(book);
      await renderBookshelf(shelfSearchInput.value);
      showToast(book.isFavorite ? `Starred "${book.title}"` : `Unstarred "${book.title}"`);
    };

    const delBtn = card.querySelector(".book-delete-btn");
    delBtn.onclick = async (e) => {
      e.stopPropagation();
      await dbDeleteBook(book.id);
      if (currentBookId === book.id) {
        currentBookId = null;
        currentBookMeta = null;
      }
      await renderBookshelf(shelfSearchInput.value);
      showToast(`Removed "${book.title}"`);
    };

    shelfGrid.appendChild(card);
  });

  if (books.length === 0 && currentShelfFilter !== "all") {
    const emptyMsg = document.createElement("p");
    emptyMsg.className = "empty-hint";
    emptyMsg.style.gridColumn = "1 / -1";
    emptyMsg.textContent = `No books in "${currentShelfFilter}" yet.`;
    shelfGrid.appendChild(emptyMsg);
  }

  // Always show inviting "+ Add EPUB" card at the end of shelf
  const addCard = document.createElement("button");
  addCard.type = "button";
  addCard.className = "add-book-card";
  addCard.setAttribute("aria-label", "Import EPUB file");
  addCard.innerHTML = `
    <div class="add-book-plus">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
    </div>
    <span>Import .EPUB</span>
  `;
  addCard.onclick = () => fileUploadInput.click();
  shelfGrid.appendChild(addCard);
}

// ==========================================
// 6. Themes & Visual Accessibility
// ==========================================

function applyVisualSettings() {
  if (!THEMES[currentSettings.theme]) {
    currentSettings.theme = "theme-slate";
  }
  document.body.className = currentSettings.theme + (document.body.classList.contains("fullscreen-mode") ? " fullscreen-mode" : "");

  document.querySelectorAll(".theme-option").forEach((btn) => {
    const active = btn.dataset.theme === currentSettings.theme;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-checked", active ? "true" : "false");
  });

  document.querySelectorAll(".theme-dot").forEach((dot) => {
    dot.classList.toggle("active", dot.dataset.theme === currentSettings.theme);
  });

  document.querySelectorAll("#fontPills .pill").forEach((btn) => {
    const active = btn.dataset.font === currentSettings.font;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-checked", active ? "true" : "false");
  });

  fontSizeSlider.value = currentSettings.fontSize;
  fontSizeVal.textContent = currentSettings.fontSize + "px";

  const warmth = Math.max(0, Math.min(45, parseInt(currentSettings.warmth || 0, 10)));
  if (warmthSlider) warmthSlider.value = warmth;
  if (warmthVal) warmthVal.textContent = warmth + "%";
  if (warmthOverlay) warmthOverlay.style.background = `rgba(255, 148, 45, ${(warmth / 100).toFixed(2)})`;

  document.querySelectorAll("#lineSpacingPills .pill").forEach((btn) => {
    const active = parseFloat(btn.dataset.spacing) === currentSettings.lineSpacing;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-checked", active ? "true" : "false");
  });

  document.querySelectorAll("#paraSpacingPills .pill").forEach((btn) => {
    const active = btn.dataset.para === (currentSettings.paraSpacing || "1.45em");
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-checked", active ? "true" : "false");
  });

  document.querySelectorAll("#marginPills .pill").forEach((btn) => {
    const active = btn.dataset.width === currentSettings.contentWidth;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-checked", active ? "true" : "false");
  });
  viewerEl.style.maxWidth = currentSettings.contentWidth;

  document.querySelectorAll("#alignPills .pill").forEach((btn) => {
    const active = btn.dataset.align === currentSettings.textAlign;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-checked", active ? "true" : "false");
  });

  document.querySelectorAll("#sideMarginPills .pill").forEach((btn) => {
    const active = parseInt(btn.dataset.pad, 10) === (currentSettings.sidePadding || 48);
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-checked", active ? "true" : "false");
  });

  if (activeView === "reader") {
    if (isFallbackMode) {
      renderFallbackCurrentChapter();
    } else if (currentRendition) {
      applyRenditionThemes();
    }
  }
}

function applyRenditionThemes() {
  if (!currentRendition) return;
  const isMobile = window.innerWidth <= 768;
  const paraGap = currentSettings.paraSpacing || "1.45em";

  for (const [key, palette] of Object.entries(THEMES)) {
    currentRendition.themes.register(key, {
      "body": {
        "background": `${palette.bg} !important`,
        "color": `${palette.text} !important`,
        "font-family": `${currentSettings.font} !important`,
        "line-height": `${currentSettings.lineSpacing} !important`,
        "text-align": `${currentSettings.textAlign} !important`,
        "padding": isMobile ? "22px 22px 64px !important" : "32px 44px !important",
        "letter-spacing": "0.01em !important",
        "word-spacing": "0.03em !important"
      },
      "p": {
        "margin-top": "0 !important",
        "margin-bottom": `${paraGap} !important`,
        "line-height": `${currentSettings.lineSpacing} !important`
      },
      "p, span, li, a, h1, h2, h3, h4": {
        "color": `${palette.text} !important`,
        "font-family": `${currentSettings.font} !important`
      }
    });
  }

  currentRendition.themes.select(currentSettings.theme);
  currentRendition.themes.fontSize(`${currentSettings.fontSize}px`);
  currentRendition.resize();
}

// ==========================================
// 7. Fast EPUB Metadata Extractor & Reader Engine
// ==========================================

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

async function extractEpubMetadata(arrayBuffer, fallbackTitle, fallbackAuthor) {
  const result = { title: fallbackTitle, author: fallbackAuthor, cover: null };
  try {
    const zip = await JSZip.loadAsync(arrayBuffer.slice(0));
    let opfPath = null;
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

      const titleEl = doc.querySelector("title");
      const creatorEl = doc.querySelector("creator");
      if (titleEl && titleEl.textContent.trim()) result.title = titleEl.textContent.trim();
      if (creatorEl && creatorEl.textContent.trim()) result.author = creatorEl.textContent.trim();

      const manifest = {};
      doc.querySelectorAll("manifest > item, item").forEach((it) => {
        const id = it.getAttribute("id");
        const href = it.getAttribute("href");
        const mt = it.getAttribute("media-type") || "";
        if (id && href) manifest[id] = { href, mediaType: mt };
      });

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
      if (!coverHref) {
        const imgEntry = Object.values(manifest).find((m) => m.mediaType.startsWith("image/") && /cover/i.test(m.href));
        if (imgEntry) coverHref = imgEntry.href;
      }
      if (coverHref) {
        const covFile = findZipFile(zip, opfPath, coverHref);
        if (covFile) {
          const b64 = await covFile.async("base64");
          result.cover = `data:${getMimeType(coverHref)};base64,${b64}`;
        }
      }
    }
  } catch (_) {}
  return result;
}

async function openBookFromRecord(record) {
  if (!record || !record.fileData) return;
  showReaderView();
  stopTts();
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

  // Primary: Instant Direct Chapter Extractor (0.1s load, full mobile typography & images)
  const directOk = await openBookWithDirectZipExtractor(record, true);
  if (directOk) return;

  // Fallback: ePub.js
  try {
    const bufferClone = record.fileData.slice(0);
    currentBook = ePub(bufferClone);

    await Promise.race([
      currentBook.ready,
      new Promise((_, reject) => setTimeout(() => reject(new Error("Timeout")), 3000))
    ]);

    try {
      const navigation = await Promise.race([
        currentBook.loaded.navigation,
        new Promise((resolve) => setTimeout(() => resolve({ toc: [] }), 1200))
      ]);
      if (navigation && navigation.toc && navigation.toc.length > 0) {
        renderTableOfContents(navigation.toc);
      }
    } catch (_) {}

    try {
      const meta = await currentBook.loaded.metadata;
      if (meta && meta.title) {
        currentBookTitle.textContent = meta.title;
        document.title = `${meta.title} - Lumina Reader`;
      }
    } catch (_) {}

    const isMobileViewport = window.innerWidth <= 768;
    currentRendition = currentBook.renderTo("viewer", {
      width: "100%",
      height: "100%",
      flow: isMobileViewport ? "scrolled-doc" : "paginated",
      spread: isMobileViewport ? "none" : "auto"
    });

    applyRenditionThemes();

    try {
      await currentRendition.display(record.lastCfi || undefined);
    } catch (_) {
      await currentRendition.display();
    }

    currentRendition.on("relocated", (location) => {
      currentCfi = location.start.cfi;
      updateReadingPosition(location);
    });

    currentRendition.on("keyup", handleKeyboardNav);

    btnPrevPage.disabled = false;
    btnNextPage.disabled = false;
    if (btnMobilePrev) btnMobilePrev.disabled = false;
    if (btnMobileNext) btnMobileNext.disabled = false;
    renderBookmarksList();
    updateBookmarkButtonState();

    record.lastReadAt = Date.now();
    dbSaveBook(record);

  } catch (err) {
    console.error("Could not open EPUB:", err);
    showToast("Could not open this file. Please ensure it is a valid, unencrypted .epub.", 3500);
    await showBookshelfView();
  }
}

async function openBookWithDirectZipExtractor(record, silentOnFail = false) {
  const tStart = performance.now();
  try {
    viewerEl.innerHTML = "";

    let cached = parsedBookCache.get(record.id);
    let zip, chapterFiles, titlesMap;

    if (cached) {
      ({ zip, chapterFiles, titlesMap } = cached);
    } else {
      showLoadingBookState(record.title || "Opening Book...");
      zip = await JSZip.loadAsync(record.fileData);
      titlesMap = {};

      let opfPath = null;
      let spineChapters = [];
      let navHref = null;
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

          const manifest = {};
          doc.querySelectorAll("manifest > item, item").forEach((it) => {
            const id = it.getAttribute("id");
            const href = it.getAttribute("href");
            const mt = it.getAttribute("media-type") || "";
            const props = it.getAttribute("properties") || "";
            if (id && href) manifest[id] = { href, mediaType: mt };
            if (props.split(/\s+/).includes("nav") && href) {
              navHref = resolveZipPath(opfPath, href);
            }
          });

          doc.querySelectorAll("spine > itemref, itemref").forEach((ref) => {
            const idref = ref.getAttribute("idref");
            if (idref && manifest[idref]) {
              const fullHref = resolveZipPath(opfPath, manifest[idref].href);
              if (zip.file(fullHref)) {
                spineChapters.push(fullHref);
              }
            }
          });
        }
      } catch (_) {}

      try {
        const navKey = navHref || Object.keys(zip.files).find((k) => /(^|\/)nav\.x?html$/i.test(k));
        if (navKey && zip.file(navKey)) {
          const navText = await zip.file(navKey).async("string");
          const navDoc = new DOMParser().parseFromString(navText, "text/html");
          navDoc.querySelectorAll("nav a[href]").forEach((a) => {
            const title = a.textContent.trim();
            const src = a.getAttribute("href").split("#")[0].split("/").pop();
            if (title && src && !titlesMap[src]) titlesMap[src] = title;
          });
        }
      } catch (_) {}

      try {
        const ncxKey = Object.keys(zip.files).find((k) => k.toLowerCase().endsWith(".ncx"));
        if (ncxKey && zip.file(ncxKey)) {
          const ncxText = await zip.file(ncxKey).async("string");
          const navRegex = /<navPoint[^>]*>[\s\S]*?<text>([\s\S]*?)<\/text>[\s\S]*?<content\s+src=["']([^"']+)["']/gi;
          let m;
          while ((m = navRegex.exec(ncxText)) !== null) {
            const title = m[1].replace(/<[^>]+>/g, "").trim();
            const src = m[2].split("#")[0].split("/").pop();
            if (title && src) titlesMap[src] = title;
          }
        }
      } catch (_) {}

      chapterFiles = spineChapters;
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
      cached = { zip, chapterFiles, titlesMap, mediaCache: {}, chapterCache: {} };
      parsedBookCache.set(record.id, cached);
    }

    fallbackMediaCache = cached.mediaCache;
    fallbackChapterCache = cached.chapterCache;
    fallbackTitlesMap = titlesMap;
    isFallbackMode = true;
    fallbackZip = zip;
    fallbackChapters = chapterFiles;
    fallbackCurrentChapterIndex = Math.min(record.chapterIndex || 0, chapterFiles.length - 1);
    pendingRestoreScrollRatio = typeof record.chapterScrollRatio === "number" ? record.chapterScrollRatio : 0;

    tocSearchInput.value = "";
    renderFallbackTocList();
    renderHighlightsList();

    let frame = document.getElementById("directViewerFrame");
    if (!frame) {
      frame = document.createElement("iframe");
      frame.id = "directViewerFrame";
      frame.title = "Book Reading Area";
      frame.style.width = "100%";
      frame.style.height = "100%";
      frame.style.border = "none";
      viewerEl.appendChild(frame);
    }

    await loadFallbackChapter(fallbackCurrentChapterIndex);
    renderBookmarksList();

    lastBookLoadMs = Math.max(1, Math.round(performance.now() - tStart));
    currentBookTitle.textContent = record.title || "Untitled Book";
    document.title = `${record.title || "Reading"} - Lumina Reader`;

    record.lastReadAt = Date.now();
    dbSaveBook(record);
    return true;

  } catch (err) {
    console.warn("Direct extractor error:", err);
    if (!silentOnFail) {
      showToast("Could not open this file. Please ensure it is a valid, unencrypted .epub.", 3500);
      await showBookshelfView();
    }
    return false;
  }
}

function getFallbackChapterLabel(chPath) {
  const fileName = chPath.split("/").pop();
  return fallbackTitlesMap[fileName] || fileName.replace(/\.[^/.]+$/, "").replace(/^chap_0*/i, "Chapter ").replace(/[-_]/g, " ");
}

function renderFallbackTocList(filterText = "") {
  tocList.innerHTML = "";
  const query = filterText.trim().toLowerCase();
  let matchCount = 0;

  fallbackChapters.forEach((chPath, idx) => {
    const cleanTitle = getFallbackChapterLabel(chPath);
    if (query && !cleanTitle.toLowerCase().includes(query)) return;
    matchCount++;

    const li = document.createElement("li");
    const a = document.createElement("a");
    a.href = "#";
    a.className = "toc-item" + (idx === fallbackCurrentChapterIndex ? " active" : "");
    a.textContent = cleanTitle;
    a.dataset.index = idx;

    a.onclick = (e) => {
      e.preventDefault();
      loadFallbackChapter(idx);
      closeAllDrawers();
    };
    li.appendChild(a);
    tocList.appendChild(li);
  });

  if (matchCount === 0) {
    tocList.innerHTML = '<li class="empty-hint">No chapters match your search.</li>';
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

async function loadFallbackChapter(index, preserveScroll = false) {
  if (!fallbackZip || !fallbackChapters[index]) return;
  if (isTtsPlaying) stopTts();
  hideSelectionMenu();
  if (!preserveScroll && index !== fallbackCurrentChapterIndex) {
    pendingRestoreScrollRatio = 0;
  }

  fallbackCurrentChapterIndex = index;

  const chPath = fallbackChapters[index];
  let content = fallbackChapterCache[chPath];
  if (!content) {
    const file = fallbackZip.file(chPath);
    if (!file) return;

    content = await file.async("string");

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
    fallbackChapterCache[chPath] = content;
  }

  const palette = THEMES[currentSettings.theme] || THEMES["theme-slate"];
  const hasPrev = index > 0;
  const hasNext = index < fallbackChapters.length - 1;
  const prevTitle = hasPrev ? escapeHtml(getFallbackChapterLabel(fallbackChapters[index - 1])) : "";
  const nextTitle = hasNext ? escapeHtml(getFallbackChapterLabel(fallbackChapters[index + 1])) : "";

  const paraGap = currentSettings.paraSpacing || "1.45em";
  const sidePad = currentSettings.sidePadding || 48;
  const mobileSidePad = Math.max(16, Math.round(sidePad * 0.45));
  const fUrl = (f) => new URL(`fonts/${f}`, location.href).href;
  const styleTag = `
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <style>
      @font-face { font-family: 'Literata'; src: url('${fUrl("literata.woff2")}') format('woff2'); font-weight: 400; font-style: normal; font-display: swap; }
      @font-face { font-family: 'Literata'; src: url('${fUrl("literata-italic.woff2")}') format('woff2'); font-weight: 400; font-style: italic; font-display: swap; }
      @font-face { font-family: 'Literata'; src: url('${fUrl("literata-bold.woff2")}') format('woff2'); font-weight: 700; font-style: normal; font-display: swap; }
      @font-face { font-family: 'OpenDyslexic'; src: url('${fUrl("opendyslexic.woff2")}') format('woff2'); font-weight: 400; font-style: normal; font-display: swap; }
      @font-face { font-family: 'OpenDyslexic'; src: url('${fUrl("opendyslexic-bold.woff2")}') format('woff2'); font-weight: 700; font-style: normal; font-display: swap; }
      html {
        scroll-behavior: smooth;
        -webkit-text-size-adjust: 100%;
        text-size-adjust: 100%;
      }
      html, body {
        background: ${palette.bg} !important;
        color: ${palette.text} !important;
        font-family: ${currentSettings.font} !important;
        font-size: ${currentSettings.fontSize}px !important;
        line-height: ${currentSettings.lineSpacing} !important;
        text-align: ${currentSettings.textAlign} !important;
        letter-spacing: 0.01em !important;
        word-spacing: 0.025em !important;
        padding: 40px ${sidePad}px 56px !important;
        margin: 0 auto !important;
        max-width: ${currentSettings.contentWidth} !important;
        box-sizing: border-box !important;
        overflow-wrap: break-word !important;
        word-break: break-word !important;
        transition: background 0.2s, color 0.2s !important;
      }
      body > div, body > section, body > article {
        padding-left: 0 !important;
        padding-right: 0 !important;
        margin-left: 0 !important;
        margin-right: 0 !important;
        max-width: 100% !important;
      }
      p, span, li, h1, h2, h3, h4, div {
        color: inherit !important;
        font-family: inherit !important;
      }
      a { color: ${palette.accent} !important; text-decoration: underline; }
      h1, h2, h3 {
        margin-top: 1.5em;
        margin-bottom: 0.8em;
        line-height: 1.32 !important;
        letter-spacing: -0.015em;
        text-align: left !important;
      }
      p {
        margin-top: 0 !important;
        margin-bottom: ${paraGap} !important;
        line-height: ${currentSettings.lineSpacing} !important;
      }
      img, svg {
        max-width: 100% !important;
        height: auto !important;
        border-radius: 10px;
        display: block;
        margin: 18px auto;
        box-shadow: 0 6px 20px rgba(0,0,0,0.16);
      }
      @media (max-width: 768px) {
        html, body {
          padding: 24px ${mobileSidePad}px 84px !important;
          max-width: 100% !important;
          letter-spacing: 0.014em !important;
          word-spacing: 0.035em !important;
        }
        .lumina-chapter-nav {
          flex-direction: column !important;
          gap: 10px !important;
        }
        .lumina-nav-btn {
          max-width: 100% !important;
          width: 100% !important;
        }
      }
      ::-webkit-scrollbar { width: 8px; }
      ::-webkit-scrollbar-track { background: transparent; }
      ::-webkit-scrollbar-thumb { background: ${palette.border}; border-radius: 99px; }
      .lumina-chapter-nav {
        margin-top: 48px;
        padding-top: 24px;
        border-top: 1px solid ${palette.border};
        display: flex;
        justify-content: space-between;
        gap: 14px;
        font-family: 'Segoe UI', system-ui, sans-serif !important;
      }
      .lumina-nav-btn {
        flex: 1;
        max-width: 48%;
        background: ${palette.card};
        border: 1px solid ${palette.border};
        color: ${palette.text} !important;
        border-radius: 12px;
        padding: 12px 16px;
        cursor: pointer;
        text-align: left;
        transition: border-color 0.15s, transform 0.15s;
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      .lumina-nav-btn:hover {
        border-color: ${palette.accent};
        transform: translateY(-2px);
      }
      .lumina-nav-btn.next { text-align: right; margin-left: auto; }
      .lumina-nav-dir {
        font-size: 12px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: ${palette.accent} !important;
      }
      .lumina-nav-label {
        font-size: 14px;
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      mark.lumina-hl {
        border-radius: 3px;
        padding: 0 2px;
        color: inherit !important;
      }
      mark.lumina-hl.hl-gold { background: rgba(250, 204, 21, 0.34) !important; }
      mark.lumina-hl.hl-sky { background: rgba(56, 189, 248, 0.32) !important; }
      mark.lumina-hl.hl-emerald { background: rgba(52, 211, 153, 0.32) !important; }
      mark.lumina-hl.hl-rose { background: rgba(251, 113, 133, 0.32) !important; }
      mark.lumina-search-hit {
        background: rgba(251, 191, 36, 0.55) !important;
        color: #111827 !important;
        border-radius: 4px;
        padding: 0 3px;
      }
    </style>
  `;

  const chapterNavHtml = `
    <div class="lumina-chapter-nav">
      ${hasPrev ? `<button type="button" class="lumina-nav-btn prev" onclick="window.parent.prevPage()">
        <span class="lumina-nav-dir">&larr; Previous</span>
        <span class="lumina-nav-label">${prevTitle}</span>
      </button>` : `<div></div>`}
      ${hasNext ? `<button type="button" class="lumina-nav-btn next" onclick="window.parent.nextPage()">
        <span class="lumina-nav-dir">Next &rarr;</span>
        <span class="lumina-nav-label">${nextTitle}</span>
      </button>` : ``}
    </div>
  `;

  if (content.includes("</head>")) {
    content = content.replace("</head>", `${styleTag}</head>`);
  } else {
    content = styleTag + content;
  }

  if (content.includes("</body>")) {
    content = content.replace("</body>", `${chapterNavHtml}</body>`);
  } else {
    content += chapterNavHtml;
  }

  const frame = document.getElementById("directViewerFrame");
  if (frame) {
    if (chapterScrollFill) chapterScrollFill.style.width = "0%";
    frame.srcdoc = content;
    frame.onload = () => {
      try {
        const doc = frame.contentDocument;
        const win = frame.contentWindow;
        win.addEventListener("keyup", handleKeyboardNav);
        win.addEventListener("keydown", handleGlobalShortcuts);

        // Apply persisted highlights & pending search hit jump
        applyHighlightsToDocument(doc, index);
        if (pendingSearchJumpQuery) {
          const hitEl = highlightAndScrollToQuery(doc, pendingSearchJumpQuery);
          pendingSearchJumpQuery = "";
          if (!hitEl) win.scrollTo(0, 0);
        } else if (pendingRestoreScrollRatio > 0.01) {
          const ratio = pendingRestoreScrollRatio;
          pendingRestoreScrollRatio = 0;
          setTimeout(() => {
            const maxScroll = Math.max(0, doc.documentElement.scrollHeight - win.innerHeight);
            win.scrollTo(0, Math.round(maxScroll * ratio));
          }, 50);
        } else {
          win.scrollTo(0, 0);
        }

        // Scroll hairline & mid-chapter position persistence
        win.addEventListener("scroll", () => {
          const maxScroll = Math.max(1, doc.documentElement.scrollHeight - win.innerHeight);
          const ratio = Math.max(0, Math.min(1, win.scrollY / maxScroll));
          if (chapterScrollFill) chapterScrollFill.style.width = `${Math.round(ratio * 100)}%`;
          if (currentBookMeta) {
            currentBookMeta.chapterScrollRatio = ratio;
            clearTimeout(scrollSaveTimer);
            scrollSaveTimer = setTimeout(() => dbSaveBook(currentBookMeta), 350);
          }
        }, { passive: true });

        // Passage selection toolbar (desktop + mobile)
        const checkSelection = () => {
          setTimeout(() => {
            try {
              const sel = doc.getSelection();
              const txt = sel ? sel.toString().replace(/\s+/g, " ").trim() : "";
              if (txt.length >= 3) {
                pendingSelectionText = txt;
                if (selectionMenu) selectionMenu.style.display = "flex";
              } else {
                hideSelectionMenu();
              }
            } catch (_) {}
          }, 90);
        };
        doc.addEventListener("mouseup", checkSelection);
        doc.addEventListener("touchend", checkSelection, { passive: true });
        doc.addEventListener("selectionchange", () => {
          const sel = doc.getSelection();
          if (!sel || !sel.toString().trim()) hideSelectionMenu();
        });

        // Mobile touch swipe navigation between chapters
        let touchStartX = 0;
        let touchStartY = 0;
        doc.addEventListener("touchstart", (e) => {
          if (e.changedTouches && e.changedTouches[0]) {
            touchStartX = e.changedTouches[0].screenX;
            touchStartY = e.changedTouches[0].screenY;
          }
        }, { passive: true });
        doc.addEventListener("touchend", (e) => {
          if (e.changedTouches && e.changedTouches[0]) {
            const dx = e.changedTouches[0].screenX - touchStartX;
            const dy = Math.abs(e.changedTouches[0].screenY - touchStartY);
            if (Math.abs(dx) > 70 && dy < 50) {
              if (dx < 0) nextPage();
              else prevPage();
            }
          }
        }, { passive: true });

        const text = (doc.body && doc.body.innerText) ? doc.body.innerText.trim() : "";
        const wordCount = text ? text.split(/\s+/).length : 0;
        const mins = Math.max(1, Math.round(wordCount / 220));
        readingTimeEstimate.textContent = wordCount > 30 ? `~${mins} min read` : "";

        doc.addEventListener("click", (e) => {
          const anchor = e.target.closest("a");
          if (!anchor) return;
          const href = anchor.getAttribute("href");
          if (!href) return;

          if (href.startsWith("#")) {
            e.preventDefault();
            const targetId = href.slice(1);
            const targetEl = doc.getElementById(targetId) || doc.getElementsByName(targetId)[0];
            if (targetEl) targetEl.scrollIntoView({ behavior: "smooth" });
          } else if (!href.startsWith("http")) {
            e.preventDefault();
            const targetPath = resolveZipPath(chPath, href).toLowerCase();
            const targetName = targetPath.split("/").pop();
            const targetIdx = fallbackChapters.findIndex(
              (c) => c.toLowerCase() === targetPath || c.split("/").pop().toLowerCase() === targetName
            );
            if (targetIdx !== -1) {
              loadFallbackChapter(targetIdx);
            }
          }
        });
      } catch (_) {}
    };
  }

  const cleanTitle = getFallbackChapterLabel(chPath);
  currentChapterLabel = cleanTitle;
  currentChapterTitle.textContent = "• " + currentChapterLabel;
  footerChapterName.textContent = currentChapterLabel;

  currentPercentage = Math.round(((index + 1) / fallbackChapters.length) * 100);
  progressPercentage.textContent = `${currentPercentage}% (${index + 1}/${fallbackChapters.length})`;
  progressFill.style.width = `${currentPercentage}%`;
  progressTrack.setAttribute("aria-valuenow", currentPercentage);

  btnPrevPage.disabled = index <= 0;
  btnNextPage.disabled = index >= fallbackChapters.length - 1;
  if (btnMobilePrev) btnMobilePrev.disabled = index <= 0;
  if (btnMobileNext) btnMobileNext.disabled = index >= fallbackChapters.length - 1;

  document.querySelectorAll(".toc-item").forEach((el) => {
    el.classList.toggle("active", parseInt(el.dataset.index, 10) === index);
  });

  updateBookmarkButtonState();

  if (currentBookMeta) {
    currentBookMeta.chapterIndex = index;
    currentBookMeta.lastChapterTitle = cleanTitle;
    currentBookMeta.percentage = currentPercentage;
    currentBookMeta.lastReadAt = Date.now();
    dbSaveBook(currentBookMeta);
  }
}

function renderFallbackCurrentChapter() {
  if (isFallbackMode && fallbackChapters.length > 0) {
    if (currentBookMeta && typeof currentBookMeta.chapterScrollRatio === "number") {
      pendingRestoreScrollRatio = currentBookMeta.chapterScrollRatio;
    }
    loadFallbackChapter(fallbackCurrentChapterIndex, true);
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

  updateBookmarkButtonState();

  if (currentBookId && currentBookMeta) {
    currentBookMeta.lastCfi = location.start.cfi;
    currentBookMeta.lastChapterTitle = currentChapterLabel;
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
    progressTrack.setAttribute("aria-valuenow", currentPercentage);
  } catch (_) {}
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
      a.href = "#";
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

function showLoadingBookState(title) {
  currentBookTitle.textContent = title;
  currentChapterTitle.textContent = "Opening...";
}

// ==========================================
// 8. Navigation & Keyboard Controls
// ==========================================

function nextPage() {
  if (activeView !== "reader") return;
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
  if (activeView !== "reader") return;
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

window.nextPage = nextPage;
window.prevPage = prevPage;

function handleKeyboardNav(e) {
  if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "SELECT" || e.target.tagName === "TEXTAREA")) {
    if (e.key === "Escape") {
      closeAllDrawers();
      closeAllModals();
    }
    return;
  }

  switch (e.key) {
    case "ArrowRight":
    case "j":
    case "J":
      nextPage();
      break;
    case "ArrowLeft":
    case "k":
    case "K":
      prevPage();
      break;
    case "t":
    case "T":
      if (activeView === "reader") toggleDrawer(tocDrawer);
      break;
    case "b":
    case "B":
      if (activeView === "reader") showBookshelfView();
      break;
    case "s":
    case "S":
      toggleDrawer(settingsDrawer);
      break;
    case "f":
    case "F":
      if (activeView === "reader") toggleFullscreen();
      break;
    case "r":
    case "R":
      if (activeView === "reader") toggleTtsNarration();
      break;
    case "d":
    case "D":
      if (activeView === "reader") addCurrentBookmark();
      break;
    case "?":
      closeAllDrawers();
      openModal(shortcutsModal);
      break;
    case "+":
    case "=":
      if (currentSettings.fontSize < 34) {
        currentSettings.fontSize += 1;
        applyVisualSettings();
        saveUserSettings();
      }
      break;
    case "-":
    case "_":
      if (currentSettings.fontSize > 13) {
        currentSettings.fontSize -= 1;
        applyVisualSettings();
        saveUserSettings();
      }
      break;
    case "Escape":
      if (selectionMenu && selectionMenu.style.display !== "none") {
        hideSelectionMenu();
      } else if (tocDrawer.classList.contains("open") || settingsDrawer.classList.contains("open")) {
        closeAllDrawers();
      } else if (
        (bookSearchModal && bookSearchModal.classList.contains("open")) ||
        (notePromptModal && notePromptModal.classList.contains("open")) ||
        (document.getElementById("smartInsightModal") && document.getElementById("smartInsightModal").classList.contains("open")) ||
        (document.getElementById("syncModal") && document.getElementById("syncModal").classList.contains("open")) ||
        shortcutsModal.classList.contains("open") ||
        mobileModal.classList.contains("open")
      ) {
        closeAllModals();
      } else if (document.body.classList.contains("fullscreen-mode")) {
        toggleFullscreen();
      }
      break;
    case "/":
      if (activeView === "reader") openBookSearchModal();
      break;
    case "c":
    case "C":
      if (activeView === "reader") openStoryRecap();
      break;
  }
}

function handleGlobalShortcuts(e) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f" && activeView === "reader") {
    e.preventDefault();
    openBookSearchModal();
  }
}
window.addEventListener("keydown", handleGlobalShortcuts);

window.addEventListener("keyup", handleKeyboardNav);

// ==========================================
// 9. Text-to-Speech (Read Aloud)
// ==========================================

function toggleTtsNarration() {
  if (!("speechSynthesis" in window)) {
    showToast("Speech Synthesis is not available on this system.");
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
      const clone = frame.contentDocument.body.cloneNode(true);
      const nav = clone.querySelector(".lumina-chapter-nav");
      if (nav) nav.remove();
      rawText = clone.innerText || "";
    }
  } else if (currentRendition) {
    const contents = currentRendition.getContents();
    if (contents && contents.length > 0) {
      rawText = contents[0].document.body.innerText || "";
    }
  }

  if (!rawText.trim()) {
    showToast("No readable text found on this page.");
    return;
  }

  ttsParagraphs = rawText
    .split(/\n+|(?<=[.?!])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 2);

  if (ttsParagraphs.length === 0) return;

  ttsCurrentIndex = 0;
  isTtsPlaying = true;
  isTtsPaused = false;
  ttsBar.style.display = "flex";
  btnTts.classList.add("active");
  btnTts.setAttribute("aria-pressed", "true");
  ttsStatusText.textContent = "Listening";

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
    if (!isTtsPlaying) return;
    ttsCurrentIndex++;
    speakNextSentence();
  };

  ttsUtterance.onerror = () => {
    if (!isTtsPlaying) return;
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
    btnTtsTogglePlay.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect></svg>`;
  } else {
    window.speechSynthesis.pause();
    isTtsPaused = true;
    btnTtsTogglePlay.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>`;
  }
}

function stopTts() {
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
  isTtsPlaying = false;
  isTtsPaused = false;
  ttsBar.style.display = "none";
  btnTts.classList.remove("active");
  btnTts.setAttribute("aria-pressed", "false");
  ttsStatusText.textContent = "Read Aloud";
  btnTtsTogglePlay.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect></svg>`;
}

// ==========================================
// 10. Bookmarks System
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
  updateBookmarkButtonState();
}

function getCurrentBookmarkKey() {
  return isFallbackMode ? `ch_${fallbackCurrentChapterIndex}` : currentCfi;
}

function updateBookmarkButtonState() {
  const key = getCurrentBookmarkKey();
  const isBookmarked = key ? getBookmarks().some((b) => b.key === key) : false;
  btnBookmark.classList.toggle("active", isBookmarked);
  btnBookmark.setAttribute("aria-pressed", isBookmarked ? "true" : "false");
}

function addCurrentBookmark() {
  if (!currentBookId) return;

  const bookmarks = getBookmarks();
  const currentKey = getCurrentBookmarkKey();
  if (!currentKey) return;

  const exists = bookmarks.some((b) => b.key === currentKey);
  if (exists) {
    const updated = bookmarks.filter((b) => b.key !== currentKey);
    saveBookmarks(updated);
    showToast("Bookmark removed");
  } else {
    const newBookmark = {
      key: currentKey,
      title: currentChapterLabel || `Page at ${currentPercentage}%`,
      percentage: currentPercentage,
      createdAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    };
    bookmarks.push(newBookmark);
    saveBookmarks(bookmarks);
    showToast("Bookmark saved");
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
    li.setAttribute("tabindex", "0");
    li.setAttribute("role", "button");
    li.innerHTML = `
      <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;"><strong>${escapeHtml(bm.title)}</strong> (${bm.percentage}%)</span>
      <span style="color: var(--text-muted); font-size: 0.74rem; flex-shrink:0;">${escapeHtml(bm.createdAt)}</span>
    `;
    const jump = () => {
      if (isFallbackMode && bm.key.startsWith("ch_")) {
        const idx = parseInt(bm.key.replace("ch_", ""), 10);
        loadFallbackChapter(idx);
      } else if (currentRendition && bm.key) {
        currentRendition.display(bm.key);
      }
      closeAllDrawers();
    };
    li.onclick = jump;
    li.onkeydown = (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        jump();
      }
    };
    bookmarksList.appendChild(li);
  });
}

// ==========================================
// 11. Multi-File Importer
// ==========================================

async function handleEpubFilesUpload(fileList) {
  const files = [...fileList].filter((f) => f.name.toLowerCase().endsWith(".epub"));
  if (files.length === 0) {
    showToast("Please choose a valid .epub file.");
    return;
  }

  let lastRecord = null;
  for (const file of files) {
    const arrayBuffer = await file.arrayBuffer();
    const fallbackTitle = file.name.replace(/\.epub$/i, "").replace(/[-_]/g, " ");
    const meta = await extractEpubMetadata(arrayBuffer, fallbackTitle, "Unknown Author");

    const bookRecord = {
      id: "book_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      title: meta.title,
      author: meta.author,
      cover: meta.cover,
      fileData: arrayBuffer,
      lastCfi: null,
      chapterIndex: 0,
      lastChapterTitle: "",
      percentage: 0,
      addedAt: Date.now(),
      lastReadAt: Date.now()
    };

    try {
      await dbSaveBook(bookRecord);
    } catch (_) {}
    lastRecord = bookRecord;
  }

  if (activeView === "bookshelf") {
    await renderBookshelf(shelfSearchInput.value);
    showToast(files.length === 1 ? `Added "${lastRecord.title}" to your bookshelf` : `Added ${files.length} books to your bookshelf`);
  } else if (lastRecord) {
    await openBookFromRecord(lastRecord);
    showToast(`Opened "${lastRecord.title}"`);
  }
}

// ==========================================
// 12. Event Listeners Setup
// ==========================================

function setupEventListeners() {
  btnBackToShelf.onclick = showBookshelfView;
  btnPrevPage.onclick = prevPage;
  btnNextPage.onclick = nextPage;
  if (btnMobilePrev) btnMobilePrev.onclick = prevPage;
  if (btnMobileNext) btnMobileNext.onclick = nextPage;

  btnToc.onclick = () => toggleDrawer(tocDrawer);
  if (btnBookSearch) btnBookSearch.onclick = openBookSearchModal;
  btnAppearance.onclick = () => toggleDrawer(settingsDrawer);
  btnShelfSettings.onclick = () => toggleDrawer(settingsDrawer);
  btnBookmark.onclick = addCurrentBookmark;
  btnFullscreen.onclick = toggleFullscreen;
  btnExitFullscreen.onclick = toggleFullscreen;
  btnTts.onclick = toggleTtsNarration;

  setupProFeatureListeners();

  btnCloseToc.onclick = closeAllDrawers;
  btnCloseSettings.onclick = closeAllDrawers;
  btnCloseShortcuts.onclick = closeAllModals;
  if (btnMobileModal) {
    btnMobileModal.onclick = () => {
      closeAllDrawers();
      openModal(mobileModal);
    };
  }
  if (btnCloseMobile) btnCloseMobile.onclick = closeAllModals;
  btnShowShortcuts.onclick = () => {
    closeAllDrawers();
    openModal(shortcutsModal);
  };

  // Shelf Filter Tabs
  document.querySelectorAll("#shelfFilterTabs .filter-tab").forEach((tab) => {
    tab.onclick = () => {
      currentShelfFilter = tab.dataset.filter;
      document.querySelectorAll("#shelfFilterTabs .filter-tab").forEach((t) => {
        const active = t === tab;
        t.classList.toggle("active", active);
        t.setAttribute("aria-selected", active ? "true" : "false");
      });
      renderBookshelf(shelfSearchInput.value);
    };
  });

  backdrop.onclick = () => {
    closeAllDrawers();
    closeAllModals();
  };

  btnShelfImport.onclick = () => fileUploadInput.click();
  fileUploadInput.onchange = (e) => {
    if (e.target.files.length > 0) {
      handleEpubFilesUpload(e.target.files);
      fileUploadInput.value = "";
    }
  };

  btnTtsTogglePlay.onclick = pauseOrResumeTts;
  btnTtsStop.onclick = stopTts;
  ttsRateSelect.onchange = () => {
    if (isTtsPlaying) startTts();
  };

  // Search inputs
  shelfSearchInput.oninput = (e) => renderBookshelf(e.target.value);

  tocSearchInput.oninput = (e) => {
    if (isFallbackMode) {
      renderFallbackTocList(e.target.value);
    } else {
      const q = e.target.value.trim().toLowerCase();
      document.querySelectorAll("#tocList .toc-item").forEach((el) => {
        el.parentElement.style.display = (!q || el.textContent.toLowerCase().includes(q)) ? "" : "none";
      });
    }
  };

  // Global Drag & Drop with clean overlay
  window.addEventListener("dragenter", (e) => {
    e.preventDefault();
    dragDepth++;
    dragOverlay.classList.add("active");
  });
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("dragleave", (e) => {
    e.preventDefault();
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dragOverlay.classList.remove("active");
  });
  window.addEventListener("drop", (e) => {
    e.preventDefault();
    dragDepth = 0;
    dragOverlay.classList.remove("active");
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleEpubFilesUpload(e.dataTransfer.files);
    }
  });

  // Quick theme dots + drawer theme buttons
  document.querySelectorAll(".theme-option, .theme-dot").forEach((btn) => {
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
    currentSettings.fontSize = parseInt(e.target.value, 10);
    fontSizeVal.textContent = currentSettings.fontSize + "px";
    if (activeView === "reader") {
      if (isFallbackMode) renderFallbackCurrentChapter();
      else if (currentRendition) currentRendition.themes.fontSize(`${currentSettings.fontSize}px`);
    }
    saveUserSettings();
  };
  btnFontDec.onclick = () => {
    if (currentSettings.fontSize > 13) {
      currentSettings.fontSize -= 1;
      applyVisualSettings();
      saveUserSettings();
    }
  };
  btnFontInc.onclick = () => {
    if (currentSettings.fontSize < 34) {
      currentSettings.fontSize += 1;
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

  document.querySelectorAll("#paraSpacingPills .pill").forEach((btn) => {
    btn.onclick = () => {
      currentSettings.paraSpacing = btn.dataset.para;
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

  document.querySelectorAll("#alignPills .pill").forEach((btn) => {
    btn.onclick = () => {
      currentSettings.textAlign = btn.dataset.align;
      applyVisualSettings();
      saveUserSettings();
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
// 13. UI & Accessibility Utility Helpers
// ==========================================

function toggleDrawer(drawer) {
  const isOpen = drawer.classList.contains("open");
  closeAllDrawers();
  if (!isOpen) {
    lastFocusedBeforeModal = document.activeElement;
    drawer.classList.add("open");
    drawer.setAttribute("aria-hidden", "false");
    backdrop.classList.add("active");

    if (drawer === tocDrawer) {
      btnToc.setAttribute("aria-expanded", "true");
      const activeItem = tocList.querySelector(".toc-item.active");
      if (activeItem) {
        setTimeout(() => activeItem.scrollIntoView({ block: "center", behavior: "smooth" }), 80);
      }
      setTimeout(() => tocSearchInput.focus(), 100);
    } else if (drawer === settingsDrawer) {
      btnAppearance.setAttribute("aria-expanded", "true");
    }
  }
}

function closeAllDrawers() {
  tocDrawer.classList.remove("open");
  tocDrawer.setAttribute("aria-hidden", "true");
  settingsDrawer.classList.remove("open");
  settingsDrawer.setAttribute("aria-hidden", "true");
  btnToc.setAttribute("aria-expanded", "false");
  btnAppearance.setAttribute("aria-expanded", "false");
  backdrop.classList.remove("active");
}

function openModal(modal) {
  lastFocusedBeforeModal = document.activeElement;
  modal.classList.add("open");
  modal.setAttribute("aria-hidden", "false");
  backdrop.classList.add("active");
  const closeBtn = modal.querySelector(".close-btn");
  if (closeBtn) setTimeout(() => closeBtn.focus(), 50);
}

function closeAllModals() {
  shortcutsModal.classList.remove("open");
  shortcutsModal.setAttribute("aria-hidden", "true");
  if (mobileModal) {
    mobileModal.classList.remove("open");
    mobileModal.setAttribute("aria-hidden", "true");
  }
  if (bookSearchModal) {
    bookSearchModal.classList.remove("open");
    bookSearchModal.setAttribute("aria-hidden", "true");
  }
  if (notePromptModal) {
    notePromptModal.classList.remove("open");
    notePromptModal.setAttribute("aria-hidden", "true");
  }
  const smartModal = document.getElementById("smartInsightModal");
  if (smartModal) {
    smartModal.classList.remove("open");
    smartModal.setAttribute("aria-hidden", "true");
  }
  const syncModal = document.getElementById("syncModal");
  if (syncModal) {
    syncModal.classList.remove("open");
    syncModal.setAttribute("aria-hidden", "true");
  }
  backdrop.classList.remove("active");
  if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === "function") {
    lastFocusedBeforeModal.focus();
    lastFocusedBeforeModal = null;
  }
}

function toggleFullscreen() {
  const active = document.body.classList.toggle("fullscreen-mode");
  btnFullscreen.classList.toggle("active", active);
  btnFullscreen.setAttribute("aria-pressed", active ? "true" : "false");
}

function showToast(message, duration = 2200) {
  if (!toastBanner) return;
  toastBanner.textContent = message;
  toastBanner.classList.add("visible");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastBanner.classList.remove("visible");
  }, duration);
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

// Service Worker: Unregister locally to avoid stale caches; enable on HTTPS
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

// ==========================================
// 14. Pro Features (Highlights, Search, Notes Export, Warmth & Stats)
// ==========================================

function setupProFeatureListeners() {
  // Night Warmth Slider
  if (warmthSlider) {
    warmthSlider.oninput = (e) => {
      currentSettings.warmth = parseInt(e.target.value, 10) || 0;
      if (warmthVal) warmthVal.textContent = currentSettings.warmth + "%";
      if (warmthOverlay) warmthOverlay.style.background = `rgba(255, 148, 45, ${(currentSettings.warmth / 100).toFixed(2)})`;
      saveUserSettings();
    };
  }

  // Book Hub 3-tab switcher (Contents / Bookmarks / Notes)
  document.querySelectorAll("#drawerTabs .drawer-tab").forEach((tab) => {
    tab.onclick = () => {
      const target = tab.dataset.tab;
      document.querySelectorAll("#drawerTabs .drawer-tab").forEach((t) => {
        const active = t === tab;
        t.classList.toggle("active", active);
        t.setAttribute("aria-selected", active ? "true" : "false");
      });
      const tocWrap = document.getElementById("tocSearchWrap");
      const pToc = document.getElementById("tabPanelToc");
      const pBm = document.getElementById("tabPanelBookmarks");
      const pHl = document.getElementById("tabPanelHighlights");
      if (tocWrap) tocWrap.style.display = target === "toc" ? "flex" : "none";
      if (pToc) pToc.style.display = target === "toc" ? "block" : "none";
      if (pBm) pBm.style.display = target === "bookmarks" ? "block" : "none";
      if (pHl) pHl.style.display = target === "highlights" ? "block" : "none";
      if (target === "highlights") renderHighlightsList();
    };
  });

  // Selection Floating Menu actions
  document.querySelectorAll("#selectionMenu .hl-dot").forEach((dot) => {
    dot.onclick = () => {
      if (!pendingSelectionText) return;
      addHighlight(pendingSelectionText, dot.dataset.color || "gold", "");
      hideSelectionMenu();
    };
  });

  if (btnSelNote) {
    btnSelNote.onclick = () => {
      if (!pendingSelectionText) return;
      if (noteQuotePreview) noteQuotePreview.textContent = `"${pendingSelectionText}"`;
      if (noteTextarea) noteTextarea.value = "";
      openModal(notePromptModal);
      if (noteTextarea) setTimeout(() => noteTextarea.focus(), 60);
    };
  }

  if (btnSelCopy) {
    btnSelCopy.onclick = async () => {
      if (!pendingSelectionText) return;
      try {
        await navigator.clipboard.writeText(pendingSelectionText);
        showToast("Quote copied to clipboard");
      } catch (_) {
        showToast("Unable to copy in this view");
      }
      hideSelectionMenu();
    };
  }

  if (btnSelSpeak) {
    btnSelSpeak.onclick = () => {
      if (!pendingSelectionText || !("speechSynthesis" in window)) return;
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(pendingSelectionText);
      u.rate = parseFloat(ttsRateSelect ? ttsRateSelect.value : 1.0) || 1.0;
      window.speechSynthesis.speak(u);
      showToast("Reading selected passage aloud");
      hideSelectionMenu();
    };
  }

  if (btnCloseNoteModal) btnCloseNoteModal.onclick = closeAllModals;
  if (btnCancelNote) btnCancelNote.onclick = closeAllModals;
  if (btnSaveNote) {
    btnSaveNote.onclick = () => {
      const note = noteTextarea ? noteTextarea.value.trim() : "";
      if (pendingSelectionText) {
        addHighlight(pendingSelectionText, "gold", note);
      }
      hideSelectionMenu();
      closeAllModals();
    };
  }

  if (btnExportNotes) btnExportNotes.onclick = exportHighlightsMarkdown;
  const btnCopyNotion = document.getElementById("btnCopyNotion");
  if (btnCopyNotion) btnCopyNotion.onclick = copyNotesForNotion;

  // Side Margins Padding
  document.querySelectorAll("#sideMarginPills .pill").forEach((btn) => {
    btn.onclick = () => {
      currentSettings.sidePadding = parseInt(btn.dataset.pad, 10) || 48;
      applyVisualSettings();
      saveUserSettings();
    };
  });

  // Smart Reader Intelligence (Recap, Character Lookup, Explain Term)
  const btnStoryRecap = document.getElementById("btnStoryRecap");
  if (btnStoryRecap) btnStoryRecap.onclick = openStoryRecap;
  const btnCloseSmartInsight = document.getElementById("btnCloseSmartInsight");
  if (btnCloseSmartInsight) btnCloseSmartInsight.onclick = closeAllModals;
  const btnSelWho = document.getElementById("btnSelWho");
  if (btnSelWho) {
    btnSelWho.onclick = () => {
      const q = pendingSelectionText;
      hideSelectionMenu();
      if (q) openCharacterLookup(q);
    };
  }
  const btnSelExplain = document.getElementById("btnSelExplain");
  if (btnSelExplain) {
    btnSelExplain.onclick = () => {
      const q = pendingSelectionText;
      hideSelectionMenu();
      if (q) openTermExplain(q);
    };
  }

  // Cross-Device Offline Sync Bundle
  const btnSyncModal = document.getElementById("btnSyncModal");
  const syncModal = document.getElementById("syncModal");
  const btnCloseSyncModal = document.getElementById("btnCloseSyncModal");
  const btnExportSync = document.getElementById("btnExportSync");
  const btnImportSync = document.getElementById("btnImportSync");
  const syncImportInput = document.getElementById("syncImportInput");
  if (btnSyncModal && syncModal) btnSyncModal.onclick = () => openModal(syncModal);
  if (btnCloseSyncModal) btnCloseSyncModal.onclick = closeAllModals;
  if (btnExportSync) btnExportSync.onclick = exportSyncBundle;
  if (btnImportSync && syncImportInput) btnImportSync.onclick = () => syncImportInput.click();
  if (syncImportInput) {
    syncImportInput.onchange = (e) => {
      if (e.target.files && e.target.files[0]) {
        importSyncBundle(e.target.files[0]);
        syncImportInput.value = "";
      }
    };
  }

  // Optional Gemini Key (strictly optional, reader is 100% offline-first)
  const geminiKeyInput = document.getElementById("geminiKeyInput");
  const btnSaveGeminiKey = document.getElementById("btnSaveGeminiKey");
  if (geminiKeyInput) geminiKeyInput.value = localStorage.getItem("lumina_gemini_key") || "";
  if (btnSaveGeminiKey && geminiKeyInput) {
    btnSaveGeminiKey.onclick = () => {
      const val = geminiKeyInput.value.trim();
      if (val) localStorage.setItem("lumina_gemini_key", val);
      else localStorage.removeItem("lumina_gemini_key");
      showToast(val ? "Optional AI key saved locally" : "Optional AI key cleared");
    };
  }

  // Full-Book Search Modal
  if (btnCloseBookSearch) btnCloseBookSearch.onclick = closeAllModals;
  if (btnRunBookSearch) btnRunBookSearch.onclick = runFullBookSearch;
  if (bookSearchInput) {
    bookSearchInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        runFullBookSearch();
      }
    });
  }

  // Track active reading minutes every 30s
  setInterval(() => {
    if (activeView === "reader" && !document.hidden) {
      recordReadingTimeTick(0.5);
    }
  }, 30000);
}

function hideSelectionMenu() {
  if (selectionMenu) selectionMenu.style.display = "none";
}

function getHighlights() {
  if (!currentBookId) return [];
  try {
    const raw = localStorage.getItem(`lumina_highlights_${currentBookId}`);
    return raw ? JSON.parse(raw) : [];
  } catch (_) {
    return [];
  }
}

function saveHighlights(list) {
  if (!currentBookId) return;
  localStorage.setItem(`lumina_highlights_${currentBookId}`, JSON.stringify(list));
  renderHighlightsList();
  renderSanctuaryStats();
}

function addHighlight(text, color, note) {
  if (!currentBookId || !text) return;
  const list = getHighlights();
  list.unshift({
    id: "hl_" + Date.now(),
    text,
    color: color || "gold",
    note: note || "",
    chapterIndex: fallbackCurrentChapterIndex,
    chapterTitle: currentChapterLabel || `Chapter ${fallbackCurrentChapterIndex + 1}`,
    createdAt: new Date().toLocaleDateString()
  });
  saveHighlights(list);

  const frame = document.getElementById("directViewerFrame");
  if (frame && frame.contentDocument) {
    applyHighlightsToDocument(frame.contentDocument, fallbackCurrentChapterIndex);
    try { frame.contentDocument.getSelection().removeAllRanges(); } catch (_) {}
  }
  showToast(note ? "Highlight & note saved" : "Passage highlighted");
}

function wrapMatchingTextInDoc(doc, queryText, className, onlyFirst = false) {
  if (!doc || !doc.body || !queryText || queryText.length < 3) return null;
  const normalizedTarget = queryText.toLowerCase();
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT, null);
  const nodes = [];
  let n;
  while ((n = walker.nextNode())) {
    if (n.parentElement && (n.parentElement.closest(".lumina-chapter-nav") || n.parentElement.tagName === "MARK")) continue;
    if (n.nodeValue && n.nodeValue.toLowerCase().includes(normalizedTarget)) {
      nodes.push(n);
      if (onlyFirst) break;
    }
  }
  let firstMark = null;
  for (const textNode of nodes) {
    const val = textNode.nodeValue;
    const idx = val.toLowerCase().indexOf(normalizedTarget);
    if (idx === -1) continue;
    const before = doc.createTextNode(val.slice(0, idx));
    const mark = doc.createElement("mark");
    mark.className = className;
    mark.textContent = val.slice(idx, idx + queryText.length);
    const after = doc.createTextNode(val.slice(idx + queryText.length));
    const frag = doc.createDocumentFragment();
    frag.append(before, mark, after);
    textNode.parentNode.replaceChild(frag, textNode);
    if (!firstMark) firstMark = mark;
  }
  return firstMark;
}

function applyHighlightsToDocument(doc, chapterIdx) {
  const list = getHighlights().filter((h) => h.chapterIndex === chapterIdx);
  for (const h of list) {
    const snippet = h.text.length > 90 ? h.text.slice(0, 90) : h.text;
    wrapMatchingTextInDoc(doc, snippet, `lumina-hl hl-${h.color || "gold"}`, true);
  }
}

function highlightAndScrollToQuery(doc, query) {
  const mark = wrapMatchingTextInDoc(doc, query, "lumina-search-hit", true);
  if (mark) {
    setTimeout(() => mark.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
  }
  return mark;
}

function renderHighlightsList() {
  if (!highlightsList) return;
  const list = getHighlights();
  highlightsList.innerHTML = "";
  if (list.length === 0) {
    highlightsList.innerHTML = '<li class="empty-hint">Select any text while reading to highlight or save notes.</li>';
    return;
  }
  list.forEach((item) => {
    const li = document.createElement("li");
    li.className = `highlight-item hl-c-${item.color || "gold"}`;
    li.innerHTML = `
      <div class="hl-quote">"${escapeHtml(item.text)}"</div>
      ${item.note ? `<div class="hl-note-text">${escapeHtml(item.note)}</div>` : ""}
      <div class="hl-meta-row">
        <span>${escapeHtml(item.chapterTitle || "Chapter")}</span>
        <button type="button" class="hl-del-btn" aria-label="Delete highlight">Delete</button>
      </div>
    `;
    li.onclick = (e) => {
      if (e.target.closest(".hl-del-btn")) {
        e.stopPropagation();
        saveHighlights(getHighlights().filter((h) => h.id !== item.id));
        renderFallbackCurrentChapter();
        return;
      }
      if (isFallbackMode && typeof item.chapterIndex === "number") {
        pendingSearchJumpQuery = item.text.slice(0, 60);
        loadFallbackChapter(item.chapterIndex);
        closeAllDrawers();
      }
    };
    highlightsList.appendChild(li);
  });
}

function buildHighlightsMarkdown(notionReady = false) {
  const list = getHighlights();
  if (list.length === 0) return null;
  const bookTitle = (currentBookMeta && currentBookMeta.title) || "Lumina Book";
  const author = (currentBookMeta && currentBookMeta.author) || "";
  const lines = [
    `# ${bookTitle}${author ? ` — ${author}` : ""}`,
    notionReady ? `> Exported from Lumina Reader (${list.length} highlights)` : `*${list.length} highlights exported from Lumina Reader*`,
    ""
  ];
  list.forEach((h, i) => {
    lines.push(notionReady ? `### ${h.chapterTitle || "Passage"}` : `## ${i + 1}. ${h.chapterTitle || "Passage"}`);
    lines.push(`> ${h.text}`);
    if (h.note) lines.push(`- **Note:** ${h.note}`);
    lines.push("");
  });
  return lines.join("\n");
}

async function exportHighlightsMarkdown() {
  const md = buildHighlightsMarkdown(false);
  if (!md) {
    showToast("Save a highlight or note first to export!");
    return;
  }
  const bookTitle = (currentBookMeta && currentBookMeta.title) || "Lumina Book";
  try {
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${bookTitle.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-notes.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast("Exported Markdown notes!");
  } catch (_) {
    await copyNotesForNotion();
  }
}

async function copyNotesForNotion() {
  const md = buildHighlightsMarkdown(true);
  if (!md) {
    showToast("Save a highlight or note first to copy!");
    return;
  }
  try {
    await navigator.clipboard.writeText(md);
    showToast("Copied Notion-ready notes to clipboard!");
  } catch (_) {
    showToast("Copy unavailable in this view");
  }
}

async function getChapterPlainText(chapterIdx) {
  if (!fallbackZip || !fallbackChapters[chapterIdx]) return "";
  const bookKey = `${currentBookId || "book"}_${chapterIdx}`;
  if (plainTextCache.has(bookKey)) return plainTextCache.get(bookKey);
  const file = fallbackZip.file(fallbackChapters[chapterIdx]);
  if (!file) return "";
  const html = await file.async("string");
  const plain = html
    .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  plainTextCache.set(bookKey, plain);
  return plain;
}

function openBookSearchModal() {
  closeAllDrawers();
  if (!bookSearchModal) return;
  openModal(bookSearchModal);
  if (bookSearchInput) setTimeout(() => bookSearchInput.focus(), 60);
}

async function runFullBookSearch() {
  const q = bookSearchInput ? bookSearchInput.value.trim() : "";
  if (!bookSearchResults || !bookSearchStatus) return;
  bookSearchResults.innerHTML = "";

  if (q.length < 2) {
    bookSearchStatus.textContent = "Enter at least 2 characters to search.";
    return;
  }

  if (!isFallbackMode || !fallbackZip || fallbackChapters.length === 0) {
    bookSearchStatus.textContent = "Open a book first to search its chapters.";
    return;
  }

  bookSearchStatus.textContent = `Searching ${fallbackChapters.length} chapters for "${q}"...`;
  const qLower = q.toLowerCase();
  const hits = [];

  for (let i = 0; i < fallbackChapters.length; i++) {
    const plain = await getChapterPlainText(i);
    if (!plain) continue;
    const idx = plain.toLowerCase().indexOf(qLower);
    if (idx !== -1) {
      const start = Math.max(0, idx - 48);
      const end = Math.min(plain.length, idx + q.length + 72);
      hits.push({
        chapterIndex: i,
        chapterLabel: getFallbackChapterLabel(fallbackChapters[i]),
        before: plain.slice(start, idx),
        match: plain.slice(idx, idx + q.length),
        after: plain.slice(idx + q.length, end)
      });
      if (hits.length >= 60) break;
    }
  }

  bookSearchStatus.textContent = hits.length > 0
    ? `Found matches in ${hits.length}${hits.length >= 60 ? "+" : ""} chapters:`
    : `No matches found for "${q}".`;

  hits.forEach((hit) => {
    const li = document.createElement("li");
    li.className = "book-search-hit";
    li.innerHTML = `
      <div class="book-search-ch">${escapeHtml(hit.chapterLabel)}</div>
      <div class="book-search-snippet">...${escapeHtml(hit.before)}<mark>${escapeHtml(hit.match)}</mark>${escapeHtml(hit.after)}...</div>
    `;
    li.onclick = () => {
      pendingSearchJumpQuery = q;
      loadFallbackChapter(hit.chapterIndex);
      closeAllModals();
    };
    bookSearchResults.appendChild(li);
  });
}

function getTodayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function recordReadingTimeTick(minsDelta) {
  try {
    const raw = localStorage.getItem("lumina_stats_v1");
    const today = getTodayKey();
    let stats = raw ? JSON.parse(raw) : { todayDate: today, todayMinutes: 0, streak: 1, lastActiveDate: today };
    if (stats.todayDate !== today) {
      stats.streak = stats.lastActiveDate ? stats.streak + 1 : 1;
      stats.todayDate = today;
      stats.todayMinutes = 0;
    }
    stats.todayMinutes = +(stats.todayMinutes + minsDelta).toFixed(1);
    stats.lastActiveDate = today;
    localStorage.setItem("lumina_stats_v1", JSON.stringify(stats));
  } catch (_) {}
}

function renderSanctuaryStats() {
  const minsEl = document.getElementById("statTodayMins");
  const streakEl = document.getElementById("statStreakDays");
  const notesEl = document.getElementById("statNotesCount");
  if (!minsEl || !streakEl || !notesEl) return;

  try {
    const raw = localStorage.getItem("lumina_stats_v1");
    const today = getTodayKey();
    const stats = raw ? JSON.parse(raw) : { todayDate: today, todayMinutes: 0, streak: 1 };
    const mins = stats.todayDate === today ? Math.round(stats.todayMinutes || 0) : 0;
    minsEl.textContent = `${mins} min`;
    const streak = stats.streak || 1;
    streakEl.textContent = `${streak} ${streak === 1 ? "day" : "days"}`;

    let totalHl = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith("lumina_highlights_")) {
        const arr = JSON.parse(localStorage.getItem(k) || "[]");
        totalHl += arr.length;
      }
    }
    notesEl.textContent = `${totalHl} saved`;
    const speedEl = document.getElementById("statEngineSpeed");
    if (speedEl && lastBookLoadMs !== null) {
      speedEl.textContent = `${lastBookLoadMs} ms load`;
    }
  } catch (_) {}
}

// ==========================================
// 15. Smart Spoiler-Free AI & Reader Intelligence + Cross-Device Sync
// ==========================================

const COMMON_CAP_WORDS = new Set(["The","And","But","For","Not","With","From","This","That","They","There","Then","When","Where","What","Which","While","After","Before","Into","Over","Under","Chapter","Prologue","Epilogue","Part","Book","One","Two","Three","You","Your","She","Her","His","Him","Its","Was","Were","Had","Have","Has","Are","Could","Would","Should","Will","Just","Like","Only","Even","Still","Back","Down","Here","Now","Well","How","Why","All","Some","Many","More","Most"]);

function extractTopProperNames(texts, limit = 8) {
  const counts = new Map();
  for (const txt of texts) {
    const matches = txt.match(/\b[A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})?\b/g) || [];
    for (const raw of matches) {
      const token = raw.trim();
      if (COMMON_CAP_WORDS.has(token) || COMMON_CAP_WORDS.has(token.split(" ")[0])) continue;
      counts.set(token, (counts.get(token) || 0) + 1);
    }
  }
  return [...counts.entries()]
    .filter(([, c]) => c >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([name, count]) => ({ name, count }));
}

function summarizeSentencesOffline(plainText, maxSentences = 4) {
  const sents = (plainText || "")
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 35 && s.length <= 240);
  if (sents.length <= maxSentences) return sents;
  const step = Math.max(1, Math.floor((sents.length - 1) / maxSentences));
  const picked = [sents[0]];
  for (let i = step; i < sents.length - 1 && picked.length < maxSentences - 1; i += step) {
    picked.push(sents[i]);
  }
  if (picked.length < maxSentences) picked.push(sents[sents.length - 1]);
  return picked;
}

function openSmartModal(title, badgeText, bodyHtml) {
  const modal = document.getElementById("smartInsightModal");
  const titleEl = document.getElementById("smartInsightTitle");
  const badgeEl = document.getElementById("smartInsightBadge");
  const bodyEl = document.getElementById("smartInsightBody");
  if (!modal || !bodyEl) return;
  if (titleEl) titleEl.textContent = title;
  if (badgeEl) badgeEl.textContent = badgeText;
  bodyEl.innerHTML = bodyHtml;
  openModal(modal);
  return bodyEl;
}

async function queryOptionalGemini(prompt) {
  const key = localStorage.getItem("lumina_gemini_key");
  if (!key) return null;
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.candidates?.[0]?.content?.parts?.[0]?.text || null;
  } catch (_) {
    return null;
  }
}

async function openStoryRecap() {
  if (!isFallbackMode || fallbackChapters.length === 0) {
    showToast("Open an EPUB book first to view Story Recap.");
    return;
  }
  const safeMaxIdx = Math.max(0, Math.min(fallbackCurrentChapterIndex, fallbackChapters.length - 1));
  const startScan = Math.max(0, safeMaxIdx - 12);
  const recentTexts = [];
  for (let i = startScan; i <= safeMaxIdx; i++) {
    recentTexts.push(await getChapterPlainText(i));
  }

  const prevText = safeMaxIdx > 0 ? recentTexts[recentTexts.length - 2] : recentTexts[0];
  const curText = recentTexts[recentTexts.length - 1] || "";
  const keyBeats = summarizeSentencesOffline(prevText || curText, 4);
  const cast = extractTopProperNames(recentTexts, 8);
  const curLabel = getFallbackChapterLabel(fallbackChapters[safeMaxIdx]);
  const prevLabel = safeMaxIdx > 0 ? getFallbackChapterLabel(fallbackChapters[safeMaxIdx - 1]) : curLabel;
  const hasKey = !!localStorage.getItem("lumina_gemini_key");

  const bodyHtml = `
    <div class="insight-block">
      <h4>Where You Left Off (Chapters 1 – ${safeMaxIdx + 1})</h4>
      <p>Currently at <strong>${escapeHtml(curLabel)}</strong> (${currentPercentage}% of book). Nothing past your current chapter was scanned.</p>
    </div>
    <div class="insight-block">
      <h4>Key Story Beats (${escapeHtml(prevLabel)})</h4>
      <ul class="insight-list">${keyBeats.map((s) => `<li>${escapeHtml(s)}</li>`).join("") || "<li>Ready to begin this chapter.</li>"}</ul>
    </div>
    <div class="insight-block">
      <h4>Active Cast So Far — Tap Any Name</h4>
      <div class="cast-chips">
        ${cast.map((c) => `<button type="button" class="cast-chip" data-char="${escapeHtml(c.name)}">${escapeHtml(c.name)} (${c.count})</button>`).join("") || "<span class=\"empty-hint\">No recurring names extracted yet.</span>"}
      </div>
    </div>
    ${hasKey ? `<div id="aiRecapArea"><button type="button" class="btn btn-primary full-width" id="btnAiDeepRecap">Generate AI Catch-Up Summary (Spoiler-Free)</button></div>` : `<p class="empty-hint">Works 100% offline. Optional: add a Gemini API key in Appearance Settings for generative AI recaps.</p>`}
  `;

  const bodyEl = openSmartModal("Spoiler-Free Catch-Up", `Ch. 1–${safeMaxIdx + 1} Only`, bodyHtml);
  if (!bodyEl) return;

  bodyEl.querySelectorAll(".cast-chip").forEach((chip) => {
    chip.onclick = () => openCharacterLookup(chip.dataset.char);
  });

  const aiBtn = document.getElementById("btnAiDeepRecap");
  if (aiBtn) {
    aiBtn.onclick = async () => {
      aiBtn.disabled = true;
      aiBtn.textContent = "Synthesizing spoiler-free recap...";
      const contextSlice = recentTexts.slice(-2).join("\n").slice(0, 8000);
      const reply = await queryOptionalGemini(`Give a concise, 4-bullet spoiler-free "Previously in the story" recap based ONLY on this text up to the reader's current chapter:\n\n${contextSlice}`);
      const area = document.getElementById("aiRecapArea");
      if (area) {
        area.innerHTML = reply
          ? `<div class="insight-block"><h4>AI Catch-Up</h4><p style="white-space:pre-line;">${escapeHtml(reply)}</p></div>`
          : `<p class="empty-hint">AI request failed or offline — offline beats above remain accurate.</p>`;
      }
    };
  }
}

async function openCharacterLookup(rawQuery) {
  const query = (rawQuery || "").replace(/[^a-zA-Z0-9\s'-]/g, "").trim();
  if (!query || !isFallbackMode) {
    showToast("Select a character name while reading a book.");
    return;
  }
  const safeMaxIdx = Math.max(0, fallbackCurrentChapterIndex);
  const qLower = query.toLowerCase();
  let firstCh = -1;
  let firstSnippet = "";
  let totalMentions = 0;
  const recentSnippets = [];

  for (let i = 0; i <= safeMaxIdx; i++) {
    const plain = await getChapterPlainText(i);
    if (!plain) continue;
    const lower = plain.toLowerCase();
    let pos = lower.indexOf(qLower);
    while (pos !== -1) {
      totalMentions++;
      const sStart = Math.max(0, plain.lastIndexOf(".", pos) + 1);
      const sEnd = plain.indexOf(".", pos + query.length);
      const sent = plain.slice(sStart, sEnd === -1 ? pos + 160 : sEnd + 1).trim();
      if (firstCh === -1) {
        firstCh = i;
        firstSnippet = sent;
      }
      if (recentSnippets.length < 3 || i >= safeMaxIdx - 1) {
        recentSnippets.push({ ch: getFallbackChapterLabel(fallbackChapters[i]), chIdx: i, sent });
        if (recentSnippets.length > 3) recentSnippets.shift();
      }
      pos = lower.indexOf(qLower, pos + qLower.length);
    }
  }

  const bodyHtml = totalMentions === 0
    ? `<div class="insight-block"><p>No prior mentions of <strong>${escapeHtml(query)}</strong> found in Chapters 1–${safeMaxIdx + 1}.</p></div>`
    : `
      <div class="insight-block">
        <h4>Spoiler-Free Profile (Ch. 1 – ${safeMaxIdx + 1})</h4>
        <p><strong>First Appeared:</strong> ${escapeHtml(getFallbackChapterLabel(fallbackChapters[firstCh]))} &bull; <strong>Mentions so far:</strong> ${totalMentions}</p>
        <p style="margin-top:8px; opacity:0.9;">"${escapeHtml(firstSnippet)}"</p>
      </div>
      <div class="insight-block">
        <h4>Recent Scenes Before Your Spot</h4>
        <ul class="insight-list">${recentSnippets.map((r) => `<li><strong>${escapeHtml(r.ch)}:</strong> ${escapeHtml(r.sent)}</li>`).join("")}</ul>
      </div>
    `;

  openSmartModal(`Who is "${query}"?`, "Spoiler-Free", bodyHtml);
}

async function openTermExplain(rawSelection) {
  const term = (rawSelection || "").trim();
  if (!term) return;
  const word = term.split(/\s+/)[0].replace(/[^a-zA-Z-]/g, "");
  const safeMaxIdx = Math.max(0, fallbackCurrentChapterIndex);
  const curPlain = isFallbackMode ? await getChapterPlainText(safeMaxIdx) : "";
  const idx = curPlain.toLowerCase().indexOf(term.toLowerCase());
  const bookCtx = idx !== -1
    ? curPlain.slice(Math.max(0, idx - 60), Math.min(curPlain.length, idx + term.length + 100)).trim()
    : "";

  const bodyEl = openSmartModal(`Explain: "${term.slice(0, 42)}"`, "Context & Lookup", `
    ${bookCtx ? `<div class="insight-block"><h4>In This Chapter</h4><p>"...${escapeHtml(bookCtx)}..."</p></div>` : ""}
    <div class="insight-block" id="explainDefBlock"><h4>Definition &amp; Context</h4><p>Checking dictionary...</p></div>
  `);
  if (!bodyEl) return;

  const defEl = document.getElementById("explainDefBlock");
  let defHtml = "";
  if (word && word.length >= 2) {
    try {
      const res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word.toLowerCase())}`);
      if (res.ok) {
        const data = await res.json();
        const entry = data && data[0];
        if (entry && entry.meanings && entry.meanings.length > 0) {
          const m = entry.meanings[0];
          const defs = (m.definitions || []).slice(0, 2).map((d) => `<li>${escapeHtml(d.definition)}</li>`).join("");
          defHtml = `<h4>Dictionary (${escapeHtml(m.partOfSpeech || "word")})</h4>${entry.phonetic ? `<div class="explain-phonetic">${escapeHtml(entry.phonetic)}</div>` : ""}<ul class="insight-list">${defs}</ul>`;
        }
      }
    } catch (_) {}
  }

  if (!defHtml) {
    const aiReply = await queryOptionalGemini(`Explain "${term}" concisely for a reader in 2 sentences based on this context: "${bookCtx}"`);
    if (aiReply) {
      defHtml = `<h4>AI Explanation</h4><p>${escapeHtml(aiReply)}</p>`;
    } else {
      defHtml = `<h4>Offline Context</h4><p>Offline dictionary lookup had no network match for <strong>${escapeHtml(term)}</strong>. Use <strong>Who?</strong> if this is a character name, or <strong>Find</strong> to see all prior appearances.</p>`;
    }
  }
  if (defEl) defEl.innerHTML = defHtml;
}

async function exportSyncBundle() {
  const books = await dbGetAllBooks();
  const payload = {
    luminaSyncVersion: 1,
    exportedAt: new Date().toISOString(),
    settings: currentSettings,
    stats: localStorage.getItem("lumina_stats_v1") ? JSON.parse(localStorage.getItem("lumina_stats_v1")) : null,
    books: books.map((b) => ({
      title: b.title,
      author: b.author,
      chapterIndex: b.chapterIndex || 0,
      chapterScrollRatio: b.chapterScrollRatio || 0,
      percentage: b.percentage || 0,
      lastChapterTitle: b.lastChapterTitle || "",
      isFavorite: !!b.isFavorite,
      bookmarks: JSON.parse(localStorage.getItem(`lumina_bookmarks_${b.id}`) || "[]"),
      highlights: JSON.parse(localStorage.getItem(`lumina_highlights_${b.id}`) || "[]")
    }))
  };
  const json = JSON.stringify(payload, null, 2);
  try {
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `lumina-sync-${getTodayKey()}.lumina-sync.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast("Exported sync bundle (.lumina-sync.json)");
  } catch (_) {
    await navigator.clipboard.writeText(json).catch(() => {});
    showToast("Sync JSON copied to clipboard");
  }
}

async function importSyncBundle(file) {
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    if (!data || !Array.isArray(data.books)) throw new Error("Invalid bundle");
    if (data.settings) {
      currentSettings = { ...defaultSettings, ...data.settings };
      applyVisualSettings();
      saveUserSettings();
    }
    if (data.stats) localStorage.setItem("lumina_stats_v1", JSON.stringify(data.stats));

    const existing = await dbGetAllBooks();
    let updatedCount = 0;
    for (const remote of data.books) {
      const localMatch = existing.find((b) => (b.title || "").toLowerCase() === (remote.title || "").toLowerCase());
      if (localMatch) {
        localMatch.chapterIndex = remote.chapterIndex || 0;
        localMatch.chapterScrollRatio = remote.chapterScrollRatio || 0;
        localMatch.percentage = remote.percentage || 0;
        localMatch.lastChapterTitle = remote.lastChapterTitle || "";
        localMatch.isFavorite = !!remote.isFavorite;
        await dbSaveBook(localMatch);
        if (Array.isArray(remote.bookmarks)) localStorage.setItem(`lumina_bookmarks_${localMatch.id}`, JSON.stringify(remote.bookmarks));
        if (Array.isArray(remote.highlights)) localStorage.setItem(`lumina_highlights_${localMatch.id}`, JSON.stringify(remote.highlights));
        updatedCount++;
      }
    }
    closeAllModals();
    renderSanctuaryStats();
    await renderBookshelf(shelfSearchInput.value);
    showToast(`Synced settings & ${updatedCount} matching book(s)!`);
  } catch (_) {
    showToast("Invalid sync file — choose a .lumina-sync.json file");
  }
}
