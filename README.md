# CN QuickShare

Personal Chrome Extension (Manifest V3) for Coding Ninjas counselling workflows on WhatsApp Web. Send predefined, ordered collections of individual PDFs to a learner chat with a single click.

## Features

- **One-Click WhatsApp Web Composer Integration**: Adds `FSD MERN`, `FSD SpringBOOT`, and `Data Analytics` buttons directly above the WhatsApp Web message composer.
- **Deterministic Package Sequences**:
  - **FSD MERN** (8 PDFs)
  - **FSD SpringBOOT** (8 PDFs)
  - **Data Analytics (DA)** (5 PDFs, including its own separate DA Terms and Conditions)
- **Shared Resource Deduplication**: 6 shared FSD PDFs are stored once in IndexedDB and referenced by both FSD packages (15 unique PDFs total).
- **Local IndexedDB PDF Library**: Stores PDF binaries locally in IndexedDB (never in `chrome.storage.local`) and preserves original filenames.
- **Sequential Sending Engine**: Uploads and sends one PDF at a time without captions, intro text, ZIPs, or merged files.
- **Honest Delivery Status**: Distinguishes between `uploading` (clock icon), `sent_confirmed` (single check), `delivered_confirmed` (double check), and `uncertain` (requires explicit user confirmation before retrying).
- **Safety Controls**: Duplicate-click protection, active-chat-change abort protection, Pause / Resume / Cancel, and full JSON Backup & Restore.

## Installation (Chrome Load Unpacked)

1. Open Chrome and go to `chrome://extensions/`.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked**.
4. Select this project folder (`x:\Extension_Send_Details`).
5. Click the **CN QuickShare** extension icon in Chrome's toolbar → **Open Resource Library** to upload your 15 PDFs.
6. Open [https://web.whatsapp.com/](https://web.whatsapp.com/), select a learner chat, and click any package button.

## Known WhatsApp Web Limitations

- WhatsApp Web's DOM is controlled by Meta and may change over time. Selectors in `content/dom-observer.js` use multi-selector fallbacks, but major WhatsApp Web updates could require updating those selectors.
- If WhatsApp Web does not render a check-mark icon (`msg-check` / `msg-dblcheck`) within the confirmation timeout, CN QuickShare marks the attachment as **Uncertain** and pauses for your confirmation rather than risking a duplicate send.
