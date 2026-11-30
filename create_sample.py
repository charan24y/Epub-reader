import zipfile
import os

epub_path = r"C:\Users\charan reddy\.gemini\antigravity\scratch\personal-epub-reader\sample-book.epub"

mimetype = b"application/epub+zip"

container_xml = """<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>"""

content_opf = """<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="BookID" version="3.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>The Joy of Convenient Reading</dc:title>
    <dc:creator>Lumina Open Reader</dc:creator>
    <dc:language>en</dc:language>
    <dc:identifier id="BookID">urn:uuid:12345-67890-lumina</dc:identifier>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="chapter1" href="chapter1.xhtml" media-type="application/xhtml+xml"/>
    <item id="chapter2" href="chapter2.xhtml" media-type="application/xhtml+xml"/>
    <item id="chapter3" href="chapter3.xhtml" media-type="application/xhtml+xml"/>
    <item id="style" href="style.css" media-type="text/css"/>
  </manifest>
  <spine>
    <itemref idref="chapter1"/>
    <itemref idref="chapter2"/>
    <itemref idref="chapter3"/>
  </spine>
</package>"""

nav_xhtml = """<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><title>Table of Contents</title></head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Table of Contents</h1>
    <ol>
      <li><a href="chapter1.xhtml">Chapter 1: Welcome to Your Reader</a></li>
      <li><a href="chapter2.xhtml">Chapter 2: Ergonomics &amp; Comfort</a></li>
      <li><a href="chapter3.xhtml">Chapter 3: Keyboard Shortcuts &amp; Tips</a></li>
    </ol>
  </nav>
</body>
</html>"""

chapter1_xhtml = """<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
  <title>Chapter 1: Welcome to Your Reader</title>
  <link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
  <h1>Chapter 1: Welcome to Your Reader</h1>
  <p class="lead">Reading should be an effortless delight, not a wrestle with complex software or clunky settings.</p>
  <p>Welcome to <strong>Lumina EPUB Reader</strong>, a personal, open-source reading companion engineered specifically for comfort, simplicity, and convenience.</p>
  <p>Whether you enjoy classical literature, technical manuals, science fiction, or non-fiction essays, this reader is crafted to get completely out of your way and let the words take center stage.</p>
  <h2>Why Convenience Matters</h2>
  <p>Most desktop software forces you through tedious installation processes, confusing library configurations, and slow loading. Lumina operates on zero-friction principles:</p>
  <ul>
    <li><strong>Zero Installation:</strong> Runs straight in your browser with complete privacy. No cloud account or telemetry required.</li>
    <li><strong>Drag &amp; Drop:</strong> Simply drag any <code>.epub</code> file onto the window and reading begins instantly.</li>
    <li><strong>Local Bookshelf:</strong> Automatically saves imported books inside your browser's persistent storage so you don't need to re-upload.</li>
    <li><strong>Persistent Memory:</strong> Remembers your exact reading position across browser sessions.</li>
  </ul>
</body>
</html>"""

chapter2_xhtml = """<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
  <title>Chapter 2: Ergonomics &amp; Comfort</title>
  <link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
  <h1>Chapter 2: Ergonomics &amp; Eye Comfort</h1>
  <p>Reading comfortably for hours requires visual ergonomics tailored to your environment and lighting.</p>
  <h2>Customizable Visual Themes</h2>
  <p>Lumina comes equipped with four distinct reading palettes:</p>
  <ul>
    <li><strong>Day White:</strong> Crisp high contrast for daytime and brightly lit rooms.</li>
    <li><strong>Warm Sepia:</strong> Soft amber tone simulating aged book paper, gentle on tired eyes.</li>
    <li><strong>Slate Nord:</strong> Modern cool dark theme for low-light environments.</li>
    <li><strong>Midnight OLED:</strong> Pure pitch-black contrast for night reading with zero screen glare.</li>
  </ul>
  <h2>Fluid Typography</h2>
  <p>Customise font family (Serif, Clean Sans, Monospace, Dyslexic), line spacing, and margin widths with instantaneous feedback.</p>
  <h2>Built-in Audio Narration (TTS)</h2>
  <p>Give your eyes a break! Turn on the <em>Read Aloud</em> feature anytime to hear natural speech narration of your chapter.</p>
</body>
</html>"""

chapter3_xhtml = """<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
  <title>Chapter 3: Keyboard Shortcuts &amp; Tips</title>
  <link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
  <h1>Chapter 3: Keyboard Shortcuts &amp; Tips</h1>
  <p>Here are the key combinations for navigating like a pro:</p>
  <table border="1" cellpadding="8" style="border-collapse: collapse; width: 100%;">
    <thead>
      <tr style="background: rgba(128,128,128,0.2);">
        <th>Action</th>
        <th>Key</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>Next Page</td>
        <td><code>&rarr;</code> (Right Arrow), <code>Space</code>, or <code>J</code></td>
      </tr>
      <tr>
        <td>Previous Page</td>
        <td><code>&larr;</code> (Left Arrow), <code>Shift+Space</code>, or <code>K</code></td>
      </tr>
      <tr>
        <td>Toggle Table of Contents</td>
        <td><code>T</code></td>
      </tr>
      <tr>
        <td>Open Bookshelf / Library</td>
        <td><code>B</code></td>
      </tr>
      <tr>
        <td>Immersive Fullscreen</td>
        <td><code>F</code></td>
      </tr>
      <tr>
        <td>Close Popups / Menus</td>
        <td><code>Esc</code></td>
      </tr>
    </tbody>
  </table>
  <p>Happy reading!</p>
</body>
</html>"""

style_css = """
body {
  font-family: serif;
  line-height: 1.6;
  padding: 1rem 1.5rem;
  max-width: 48rem;
  margin: 0 auto;
}
h1, h2 {
  font-family: sans-serif;
  margin-top: 1.5rem;
}
.lead {
  font-size: 1.15em;
  font-style: italic;
  opacity: 0.9;
}
code {
  background: rgba(128,128,128,0.2);
  padding: 0.15rem 0.35rem;
  border-radius: 4px;
  font-family: monospace;
}
"""

with zipfile.ZipFile(epub_path, "w") as zf:
    zf.writestr("mimetype", mimetype, compress_type=zipfile.ZIP_STORED)
    zf.writestr("META-INF/container.xml", container_xml)
    zf.writestr("OEBPS/content.opf", content_opf)
    zf.writestr("OEBPS/nav.xhtml", nav_xhtml)
    zf.writestr("OEBPS/chapter1.xhtml", chapter1_xhtml)
    zf.writestr("OEBPS/chapter2.xhtml", chapter2_xhtml)
    zf.writestr("OEBPS/chapter3.xhtml", chapter3_xhtml)
    zf.writestr("OEBPS/style.css", style_css)

print("Created sample-book.epub successfully at:", epub_path)
