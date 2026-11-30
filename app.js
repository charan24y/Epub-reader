/**
 * Lumina EPUB Reader - Application Logic
 * High-convenience, offline, privacy-first open-source reader.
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
    const tx = db.transaction(["books"], "readwrite");
    const store = tx.objectStore("books");
    store.put(bookObj);
    tx.oncomplete = () => resolve();
    tx.onerror = (e) => reject(e);
  });
}

function dbGetBook(id) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["books"], "readonly");
    const store = tx.objectStore("books");
    const req = store.get(id);
    req.onsuccess = () => resolve(req.result);
    req.onerror = (e) => reject(e);
  });
}

function dbGetAllBooks() {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["books"], "readonly");
    const store = tx.objectStore("books");
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = (e) => reject(e);
  });
}

function dbDeleteBook(id) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["books"], "readwrite");
    const store = tx.objectStore("books");
    store.delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = (e) => reject(e);
  });
}

function dbSaveSettings(settings) {
  return new Promise((resolve, reject) => {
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

    // Check if there are any existing books
    const books = await dbGetAllBooks();
    if (books.length > 0) {
      // Find most recently read book
      books.sort((a, b) => (b.lastReadAt || 0) - (a.lastReadAt || 0));
      const latestBook = books[0];
      await openBookFromRecord(latestBook);
    } else {
      showEmptyState();
    }
  } catch (err) {
    console.error("Initialization error:", err);
  }
});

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
  // 1. Update Body Theme Class
  document.body.className = currentSettings.theme;

  // 2. Update Theme Pills
  document.querySelectorAll(".theme-option").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.theme === currentSettings.theme);
  });

  // 3. Update Font Family Pills
  document.querySelectorAll("#fontPills .pill").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.font === currentSettings.font);
  });

  // 4. Update Font Size Slider
  fontSizeSlider.value = currentSettings.fontSize;
  fontSizeVal.textContent = currentSettings.fontSize + "px";

  // 5. Update Line Spacing Pills
  document.querySelectorAll("#lineSpacingPills .pill").forEach((btn) => {
    btn.classList.toggle("active", parseFloat(btn.dataset.spacing) === currentSettings.lineSpacing);
  });

  // 6. Update Width
  document.querySelectorAll("#marginPills .pill").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.width === currentSettings.contentWidth);
  });
  viewerEl.style.maxWidth = currentSettings.contentWidth;

  // 7. Update Flow Pills
  document.querySelectorAll("#flowPills .pill").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.flow === currentSettings.flow);
  });

  // 8. Apply directly to Rendition if active
  if (currentRendition) {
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

  // Register themes
  for (const [key, rules] of Object.entries(themesDef)) {
    currentRendition.themes.register(key, rules);
  }

  currentRendition.themes.select(currentSettings.theme);
  currentRendition.themes.fontSize(`${currentSettings.fontSize}px`);
  currentRendition.resize();
}

// ==========================================
// 6. EPUB Rendering Engine
// ==========================================

async function openBookFromRecord(record) {
  if (!record || !record.fileData) return;
  showLoadingBookState(record.title || "Loading Book...");

  try {
    currentBookId = record.id;
    currentBookMeta = record;

    if (currentBook) {
      currentBook.destroy();
      currentBook = null;
      currentRendition = null;
    }

    viewerEl.innerHTML = "";

    // Initialize ePub instance
    currentBook = ePub(record.fileData);

    await currentBook.ready;

    // Load navigation (TOC)
    const navigation = await currentBook.loaded.navigation;
    renderTableOfContents(navigation.toc);

    // Book metadata
    const metadata = await currentBook.loaded.metadata;
    const bookTitle = metadata.title || record.title || "Untitled Book";
    currentBookTitle.textContent = bookTitle;
    document.title = `${bookTitle} - Lumina Reader`;

    // Render to DOM
    currentRendition = currentBook.renderTo("viewer", {
      width: "100%",
      height: "100%",
      flow: currentSettings.flow,
      spread: "auto"
    });

    applyRenditionThemes();

    // Display at saved location or start
    const startLoc = record.lastCfi || undefined;
    await currentRendition.display(startLoc);

    // Generate locations in background for percentage calculations
    currentBook.locations.generate(1000).then(() => {
      if (currentCfi) {
        updateProgressFromCfi(currentCfi);
      }
    });

    // Relocated event
    currentRendition.on("relocated", (location) => {
      currentCfi = location.start.cfi;
      updateReadingPosition(location);
    });

    // Keyboard navigation within the iframe
    currentRendition.on("keyup", handleKeyboardNav);
    currentRendition.on("selected", (cfiRange, contents) => {
      // Highlight/selection hook if needed
    });

    // Show reader UI
    emptyStateEl.style.display = "none";
    readerContainerEl.style.display = "flex";
    renderBookmarksList();

    // Update last read timestamp in DB
    record.lastReadAt = Date.now();
    dbSaveBook(record);

  } catch (err) {
    console.error("Failed to load book:", err);
    alert("Could not render this EPUB book. Please check that the file is not corrupted.");
    showEmptyState();
  }
}

function updateReadingPosition(location) {
  if (!location) return;

  // Chapter title detection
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

  // Calculate percentage
  if (currentBook && currentBook.locations && currentBook.locations.total > 0) {
    updateProgressFromCfi(location.start.cfi);
  }

  // Save to DB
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
  } catch (e) {
    // Location not ready yet
  }
}

function findChapterByHref(toc, href) {
  for (const item of toc) {
    if (item.href && href.includes(item.href.split("#")[0])) {
      return item;
    }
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
        currentRendition.display(item.href);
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
  if (currentRendition) {
    currentRendition.next();
  }
}

function prevPage() {
  if (currentRendition) {
    currentRendition.prev();
  }
}

function handleKeyboardNav(e) {
  // If typing in input, ignore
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
  if (!currentRendition) return;

  const contents = currentRendition.getContents();
  if (!contents || contents.length === 0) return;

  const bodyEl = contents[0].document.body;
  const rawText = bodyEl.innerText || "";
  if (!rawText.trim()) return;

  // Split into clean sentence-like segments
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
  if (!currentCfi || !currentBookId) return;

  const bookmarks = getBookmarks();
  const exists = bookmarks.some((b) => b.cfi === currentCfi);
  if (exists) {
    // Remove if already bookmarked
    const updated = bookmarks.filter((b) => b.cfi !== currentCfi);
    saveBookmarks(updated);
    btnBookmark.classList.remove("active");
  } else {
    const newBookmark = {
      cfi: currentCfi,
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

  bookmarks.forEach((bm, idx) => {
    const li = document.createElement("li");
    li.className = "bookmark-item";
    li.innerHTML = `
      <span><strong>${bm.title}</strong> (${bm.percentage}%)</span>
      <span style="color: var(--text-muted); font-size: 0.75rem;">${bm.createdAt}</span>
    `;
    li.onclick = () => {
      currentRendition.display(bm.cfi);
      closeAllDrawers();
    };
    bookmarksList.appendChild(li);
  });
}

// ==========================================
// 10. Library / Bookshelf Manager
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
    libraryGrid.innerHTML = '<p class="empty-hint" style="grid-column: 1/-1; text-align: center;">No books in library. Import one above or open the sample guide!</p>';
    return;
  }

  books.sort((a, b) => (b.lastReadAt || 0) - (a.lastReadAt || 0));

  books.forEach((book) => {
    const card = document.createElement("div");
    card.className = "book-card";
    card.innerHTML = `
      <div class="book-cover-placeholder">
        ${book.cover ? `<img src="${book.cover}" alt="cover">` : `<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path></svg>`}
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

    // Click card to open book
    card.onclick = (e) => {
      if (e.target.closest(".book-delete-btn")) return;
      closeAllModals();
      openBookFromRecord(book);
    };

    // Delete handler
    const deleteBtn = card.querySelector(".book-delete-btn");
    deleteBtn.onclick = async (e) => {
      e.stopPropagation();
      if (confirm(`Remove "${book.title}" from your personal bookshelf?`)) {
        await dbDeleteBook(book.id);
        if (currentBookId === book.id) {
          showEmptyState();
        }
        await renderLibraryGrid();
      }
    };

    libraryGrid.appendChild(card);
  });
}

async function handleEpubFileUpload(file) {
  if (!file) return;

  const reader = new FileReader();
  reader.onload = async (e) => {
    const arrayBuffer = e.target.result;
    try {
      // Parse basic metadata using ePub.js
      const tempBook = ePub(arrayBuffer);
      await tempBook.ready;
      const meta = await tempBook.loaded.metadata;

      // Extract cover image if present
      let coverUrl = null;
      try {
        const coverPath = await tempBook.coverUrl();
        if (coverPath) coverUrl = coverPath;
      } catch (covErr) {}

      const bookRecord = {
        id: "book_" + Date.now(),
        title: meta.title || file.name.replace(/\.epub$/i, ""),
        author: meta.creator || "Unknown Author",
        cover: coverUrl,
        fileData: arrayBuffer,
        lastCfi: null,
        percentage: 0,
        addedAt: Date.now(),
        lastReadAt: Date.now()
      };

      await dbSaveBook(bookRecord);
      closeAllModals();
      await openBookFromRecord(bookRecord);
    } catch (err) {
      console.error("Error importing EPUB:", err);
      alert("Failed to parse this EPUB file. It might be corrupt or DRM-protected.");
    }
  };
  reader.readAsArrayBuffer(file);
}

async function loadSampleBook() {
  try {
    const res = await fetch("sample-book.epub");
    if (!res.ok) throw new Error("Sample file not accessible via fetch");
    const arrayBuffer = await res.arrayBuffer();

    const bookRecord = {
      id: "sample_guide",
      title: "The Joy of Convenient Reading",
      author: "Lumina Open Reader",
      cover: null,
      fileData: arrayBuffer,
      lastCfi: null,
      percentage: 0,
      addedAt: Date.now(),
      lastReadAt: Date.now()
    };

    await dbSaveBook(bookRecord);
    closeAllModals();
    await openBookFromRecord(bookRecord);
  } catch (err) {
    console.error("Failed to load sample book:", err);
    alert("Sample book could not be loaded automatically. You can import any .epub file using the 'Import' button.");
  }
}

// ==========================================
// 11. Event Listeners Setup
// ==========================================

function setupEventListeners() {
  // Navigation Buttons
  btnPrevPage.onclick = prevPage;
  btnNextPage.onclick = nextPage;

  // Header Buttons
  btnLibrary.onclick = openLibraryModal;
  btnToc.onclick = () => toggleDrawer(tocDrawer);
  btnAppearance.onclick = () => toggleDrawer(settingsDrawer);
  btnBookmark.onclick = addCurrentBookmark;
  btnFullscreen.onclick = toggleFullscreen;
  btnTts.onclick = toggleTtsNarration;

  // Drawer Close Buttons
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

  // TTS Controls
  btnTtsTogglePlay.onclick = pauseOrResumeTts;
  btnTtsStop.onclick = stopTts;
  ttsRateSelect.onchange = () => {
    if (isTtsPlaying) {
      // Re-trigger with new rate
      startTts();
    }
  };

  // File Upload Handlers
  fileUploadInput.onchange = (e) => {
    if (e.target.files.length > 0) handleEpubFileUpload(e.target.files[0]);
  };
  directUploadInput.onchange = (e) => {
    if (e.target.files.length > 0) handleEpubFileUpload(e.target.files[0]);
  };
  btnLoadSampleGuide.onclick = loadSampleBook;
  btnEmptySampleGuide.onclick = loadSampleBook;

  // Drag & Drop
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("drop", (e) => e.preventDefault());

  dropZone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropZone.classList.add("dragover");
  });
  dropZone.addEventListener("dragleave", () => {
    dropZone.classList.remove("dragover");
  });
  dropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropZone.classList.remove("dragover");
    if (e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      if (file.name.toLowerCase().endsWith(".epub")) {
        handleEpubFileUpload(file);
      } else {
        alert("Please drop a valid .epub file.");
      }
    }
  });

  // Settings: Theme
  document.querySelectorAll(".theme-option").forEach((btn) => {
    btn.onclick = () => {
      currentSettings.theme = btn.dataset.theme;
      applyVisualSettings();
      saveUserSettings();
    };
  });

  // Settings: Font Family
  document.querySelectorAll("#fontPills .pill").forEach((btn) => {
    btn.onclick = () => {
      currentSettings.font = btn.dataset.font;
      applyVisualSettings();
      saveUserSettings();
    };
  });

  // Settings: Font Size
  fontSizeSlider.oninput = (e) => {
    currentSettings.fontSize = parseInt(e.target.value);
    fontSizeVal.textContent = currentSettings.fontSize + "px";
    if (currentRendition) {
      currentRendition.themes.fontSize(`${currentSettings.fontSize}px`);
    }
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

  // Settings: Line Spacing
  document.querySelectorAll("#lineSpacingPills .pill").forEach((btn) => {
    btn.onclick = () => {
      currentSettings.lineSpacing = parseFloat(btn.dataset.spacing);
      applyVisualSettings();
      saveUserSettings();
    };
  });

  // Settings: Margin / Width
  document.querySelectorAll("#marginPills .pill").forEach((btn) => {
    btn.onclick = () => {
      currentSettings.contentWidth = btn.dataset.width;
      applyVisualSettings();
      saveUserSettings();
    };
  });

  // Settings: Flow
  document.querySelectorAll("#flowPills .pill").forEach((btn) => {
    btn.onclick = () => {
      currentSettings.flow = btn.dataset.flow;
      applyVisualSettings();
      saveUserSettings();
      // Flow change requires re-rendering
      if (currentBookMeta) {
        openBookFromRecord(currentBookMeta);
      }
    };
  });

  // Progress Bar Seek
  progressTrack.onclick = (e) => {
    if (!currentBook || !currentBook.locations || currentBook.locations.total === 0) return;
    const rect = progressTrack.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const targetPercent = Math.max(0, Math.min(1, clickX / rect.width));
    const targetCfi = currentBook.locations.cfiFromPercentage(targetPercent);
    if (targetCfi && currentRendition) {
      currentRendition.display(targetCfi);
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

// Service Worker Registration for PWA Installation & Offline Support
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      console.log('Lumina ServiceWorker registered:', reg.scope);
    }).catch((err) => {
      console.log('Lumina ServiceWorker registration skipped:', err);
    });
  });
}
