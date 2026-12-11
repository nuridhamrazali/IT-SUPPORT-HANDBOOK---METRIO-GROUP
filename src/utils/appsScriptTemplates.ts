import {NormalizedArrow, NormalizedMarker, NormalizedShape} from '../components/StepCanvasStage';

export interface GuideStep {
  id: string;
  title: string;
  instructions: string;
  imageSrc: string | null;
  imageName: string;
  imgWidth: number;
  imgHeight: number;
  arrows: NormalizedArrow[];
  markers: NormalizedMarker[];
  shapes?: NormalizedShape[];
}

export interface SavedGuide {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  steps: GuideStep[];
}

export function getCodeGsSource(): string {
  return `/**
 * ============================================================================
 * Metrio Group IT — Knowledge Base & Guide Creator (Google Apps Script Backend)
 * ============================================================================
 *
 * HOW TO DEPLOY THIS GOOGLE APPS SCRIPT WEB APP:
 *
 * 1. CREATE THE GOOGLE SHEET:
 *    - Create a new Google Sheet in Google Drive.
 *    - Rename Tab 1 to: Credentials
 *      Row 1 headers: Username | Password
 *      Row 2 example: admin    | admin123
 *    - Create Tab 2 named: Guides
 *      Row 1 headers: ID | Title | JSON_Data | Date
 *
 * 2. CREATE A GOOGLE DRIVE FOLDER FOR SCREENSHOTS:
 *    - Create a folder in Google Drive (e.g. "Metrio IT Guide Screenshots").
 *    - Copy its Folder ID from the URL and paste into DRIVE_FOLDER_ID below.
 *
 * 3. PASTE FILES INTO APPS SCRIPT:
 *    - In your Google Sheet, go to Extensions > Apps Script.
 *    - Paste this code into Code.gs.
 *    - Click "+" next to Files > HTML, name it "Index" (creates Index.html),
 *      and paste the complete Index.html frontend code into it.
 *
 * 4. DEPLOY AS A WEB APP:
 *    - Click Deploy > New deployment > Web app.
 *    - Execute as: Me
 *    - Who has access: Anyone (or your Google Workspace domain)
 *    - Open the generated Web App URL! Because Index.html is served by doGet(),
 *      google.script.run connects directly to every function below.
 * ============================================================================
 */

var SPREADSHEET_ID = '';
var DRIVE_FOLDER_ID = 'PASTE_YOUR_GOOGLE_DRIVE_FOLDER_ID_HERE';

var CREDENTIALS_TAB = 'Credentials';
var GUIDES_TAB = 'Guides';

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Metrio Group IT — Knowledge Base & Guide Editor')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function getSheet_(tabName) {
  var ss = SPREADSHEET_ID
    ? SpreadsheetApp.openById(SPREADSHEET_ID)
    : SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(tabName);
  if (!sheet) {
    throw new Error('Sheet tab "' + tabName + '" was not found.');
  }
  return sheet;
}

function checkLogin(username, password) {
  var sheet = getSheet_(CREDENTIALS_TAB);
  var rows = sheet.getDataRange().getValues();
  var targetUser = String(username || '').trim();
  var targetPass = String(password || '');
  if (!targetUser || !targetPass) return false;

  for (var i = 1; i < rows.length; i++) {
    var rowUser = String(rows[i][0] || '').trim();
    var rowPass = String(rows[i][1] || '');
    if (rowUser === targetUser && rowPass === targetPass) {
      return true;
    }
  }
  return false;
}

function getGuides() {
  var sheet = getSheet_(GUIDES_TAB);
  var rows = sheet.getDataRange().getValues();
  var guides = [];

  for (var i = 1; i < rows.length; i++) {
    var id = String(rows[i][0] || '').trim();
    var title = String(rows[i][1] || '').trim();
    var jsonData = String(rows[i][2] || '').trim();
    var dateVal = rows[i][3];
    if (!id && !title) continue;

    var isoDate = dateVal instanceof Date
      ? dateVal.toISOString()
      : String(dateVal || new Date().toISOString());

    guides.push({
      id: id,
      title: title || 'Untitled Guide',
      jsonData: jsonData || '[]',
      date: isoDate
    });
  }

  guides.reverse();
  return guides;
}

function saveGuide(guideId, title, jsonData) {
  var sheet = getSheet_(GUIDES_TAB);
  var rows = sheet.getDataRange().getValues();
  var finalId = String(guideId || '').trim() || 'guide-' + new Date().getTime();
  var cleanTitle = String(title || '').trim() || 'Untitled Guide';
  var cleanJson = typeof jsonData === 'string' ? jsonData : JSON.stringify(jsonData || []);
  var nowIso = new Date().toISOString();

  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === finalId) {
      sheet.getRange(i + 1, 1, 1, 4).setValues([[finalId, cleanTitle, cleanJson, nowIso]]);
      return { success: true, id: finalId, title: cleanTitle, date: nowIso };
    }
  }

  sheet.appendRow([finalId, cleanTitle, cleanJson, nowIso]);
  return { success: true, id: finalId, title: cleanTitle, date: nowIso };
}

function deleteGuide(guideId) {
  var sheet = getSheet_(GUIDES_TAB);
  var rows = sheet.getDataRange().getValues();
  var targetId = String(guideId || '').trim();

  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === targetId) {
      sheet.deleteRow(i + 1);
      return { success: true, id: targetId };
    }
  }
  return { success: false, id: targetId };
}

function uploadImageToDrive(base64Data, fileName) {
  if (!base64Data) throw new Error('No image data provided.');
  var mimeType = 'image/png';
  var rawBase64 = String(base64Data);
  var match = rawBase64.match(/^data:([^;]+);base64,(.+)$/);
  if (match) {
    mimeType = match[1];
    rawBase64 = match[2];
  }

  var bytes = Utilities.base64Decode(rawBase64);
  var safeName = String(fileName || 'screenshot-' + new Date().getTime() + '.png');
  var blob = Utilities.newBlob(bytes, mimeType, safeName);
  var folder = (DRIVE_FOLDER_ID && DRIVE_FOLDER_ID !== 'PASTE_YOUR_GOOGLE_DRIVE_FOLDER_ID_HERE')
    ? DriveApp.getFolderById(DRIVE_FOLDER_ID)
    : DriveApp.getRootFolder();

  var file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w2000';
}`;
}

export function getIndexHtmlSource(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Metrio Group IT — Knowledge Base &amp; Guide Editor</title>
  <!--
    LINKING TO CODE.GS:
    Because this file is saved as "Index.html" inside Google Apps Script and served by
    doGet() in Code.gs via HtmlService.createHtmlOutputFromFile('Index'), the global
    google.script.run API automatically invokes functions in Code.gs on the server.
  -->
  <style>
    :root {
      /* --- SURFACES & BACKGROUNDS --- */
      --bg-base: #0d1e16;
      --glass-bg: rgba(20, 43, 32, 0.65);
      --glass-border: rgba(255, 255, 255, 0.08);

      /* --- TEXT COLORS --- */
      --text-main: #f8faf9;
      --text-muted: #a3b8ac;

      /* --- ACCENTS & BRAND --- */
      --brand-green: #1b7a3e;
      --brand-green-hover: #239c50;
      --accent-gold: #e2c78d;
      --input-bg: rgba(0, 0, 0, 0.2);

      /* --- SHAPES & EFFECTS --- */
      --radius-lg: 24px;
      --radius-md: 8px;
      --blur-amount: 16px;
      --arrow-red: #ef4444;
    }

    * { box-sizing: border-box; margin: 0; padding: 0; }

    body {
      min-height: 100vh;
      background-color: var(--bg-base);
      background-image:
        radial-gradient(ellipse 80% 50% at 75% 0%, var(--glass-bg), transparent 70%),
        linear-gradient(180deg, var(--bg-base) 0%, var(--bg-base) 100%);
      /* background-image: url('your-forestscape-wallpaper.jpg'); background-size: cover; background-position: center; background-attachment: fixed; */
      color: var(--text-main);
      font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
      line-height: 1.6;
    }

    .corp-header {
      width: 100%;
      background: var(--glass-bg);
      backdrop-filter: blur(var(--blur-amount));
      -webkit-backdrop-filter: blur(var(--blur-amount));
      border-bottom: 1px solid var(--glass-border);
      color: var(--text-main);
    }

    .corp-header-inner {
      max-width: 1360px;
      margin: 0 auto;
      padding: 14px 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 20px;
    }

    .brand-group { display: flex; align-items: center; gap: 14px; cursor: pointer; background: none; border: none; color: inherit; font: inherit; }
    .company-logo {
      width: 58px; height: 58px; border-radius: 9999px;
      background: var(--text-main); border: 2px solid var(--accent-gold);
      box-shadow: 0 0 0 3px var(--glass-border), 0 8px 20px color-mix(in srgb, var(--bg-base) 55%, transparent);
      display: grid; place-items: center; padding: 7px; flex-shrink: 0;
    }
    .company-name { font-size: 1.35rem; font-weight: 700; color: var(--accent-gold); letter-spacing: -0.01em; white-space: nowrap; }
    .header-actions { display: flex; align-items: center; gap: 12px; }
    .btn-header-muted {
      background: transparent; border: 1px solid var(--glass-border); border-radius: var(--radius-md);
      color: var(--text-muted); padding: 8px 14px; font: inherit; font-size: 0.85rem; font-weight: 500;
      cursor: pointer; white-space: nowrap;
    }
    .btn-header-muted:hover { color: var(--text-main); border-color: var(--accent-gold); }

    .app-shell { max-width: 1360px; margin: 0 auto; padding: 32px 24px 72px; }
    .label-kicker {
      display: block; color: var(--accent-gold); font-size: 0.75rem; font-weight: 700;
      letter-spacing: 1.2px; text-transform: uppercase; margin-bottom: 8px;
    }

    .glass-panel {
      background: var(--glass-bg);
      backdrop-filter: blur(var(--blur-amount));
      -webkit-backdrop-filter: blur(var(--blur-amount));
      border: 1px solid var(--glass-border);
      border-radius: var(--radius-lg);
      padding: 28px;
    }

    .field-label { display: block; font-size: 0.85rem; font-weight: 600; color: var(--text-main); margin-bottom: 6px; }
    .input-control, .textarea-control {
      width: 100%; padding: 10px 12px; background: var(--input-bg); color: var(--text-main);
      border: 1px solid var(--glass-border); border-radius: var(--radius-md); font: inherit; font-size: 0.92rem;
    }
    .textarea-control { min-height: 92px; resize: vertical; }
    .input-control:focus, .textarea-control:focus { outline: none; border-color: var(--accent-gold); }

    .btn-primary {
      padding: 10px 16px; background: var(--brand-green); color: var(--text-main);
      border: 1px solid var(--glass-border); border-radius: var(--radius-md);
      font: inherit; font-size: 0.88rem; font-weight: 600; cursor: pointer; white-space: nowrap;
    }
    .btn-primary:hover { background: var(--brand-green-hover); }
    .btn-primary.active-toggle { border-color: var(--accent-gold); }
    .btn-primary:disabled { opacity: 0.5; cursor: not-allowed; }

    .btn-subtle {
      padding: 9px 14px; background: var(--input-bg); color: var(--text-main);
      border: 1px solid var(--glass-border); border-radius: var(--radius-md);
      font: inherit; font-size: 0.84rem; font-weight: 500; cursor: pointer; white-space: nowrap;
    }
    .btn-subtle:hover { border-color: var(--accent-gold); }
    .btn-subtle:disabled { opacity: 0.45; cursor: not-allowed; }

    /* Forescape Radio Tool Selector */
    .tool-radio-group {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin: 10px 0;
    }
    .tool-radio-option {
      position: relative;
      display: inline-flex;
      cursor: pointer;
    }
    .tool-radio-option input[type="radio"] {
      position: absolute;
      opacity: 0;
      width: 1px;
      height: 1px;
      pointer-events: none;
    }
    .tool-radio-label {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 6px 10px;
      background: var(--input-bg);
      color: var(--text-muted);
      border: 1px solid var(--glass-border);
      border-radius: var(--radius-md);
      font-size: 0.78rem;
      font-weight: 600;
      white-space: nowrap;
      transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
    }
    .tool-radio-option:hover .tool-radio-label {
      color: var(--text-main);
      border-color: var(--accent-gold);
    }
    .tool-radio-option input[type="radio"]:checked + .tool-radio-label {
      background: var(--brand-green);
      color: var(--text-main);
      border-color: var(--accent-gold);
    }
    .tool-radio-option input[type="radio"]:focus-visible + .tool-radio-label {
      outline: 2px solid var(--accent-gold);
      outline-offset: 1px;
    }

    .section-top {
      display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 16px; margin-bottom: 26px;
    }
    .guides-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 20px; }
    .guide-card {
      background: var(--glass-bg); backdrop-filter: blur(var(--blur-amount));
      border: 1px solid var(--glass-border); border-radius: var(--radius-lg);
      padding: 24px; display: flex; flex-direction: column; justify-content: space-between; gap: 16px;
    }
    .guide-card h3 { font-size: 1.12rem; color: var(--text-main); margin-bottom: 6px; }
    .guide-card p { font-size: 0.86rem; color: var(--text-muted); }

    .reader-container { max-width: 900px; margin: 0 auto; }
    .reader-step { padding-top: 24px; margin-top: 24px; border-top: 1px solid var(--glass-border); }
    .reader-step:first-child { padding-top: 0; margin-top: 0; border-top: none; }

    .workspace-toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 14px; margin-bottom: 20px; }
    .workspace-grid { display: grid; grid-template-columns: minmax(340px, 460px) 1fr; gap: 24px; align-items: start; }
    .steps-editor-list { display: flex; flex-direction: column; gap: 18px; margin-top: 20px; }
    .step-editor-block { padding: 18px; background: var(--input-bg); border: 1px solid var(--glass-border); border-radius: var(--radius-md); }
    .step-field { margin-bottom: 12px; }
    .step-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }

    .image-stage {
      position: relative; width: 100%; margin-bottom: 14px; border-radius: var(--radius-md);
      overflow: hidden; border: 1px solid var(--glass-border); background: var(--input-bg); user-select: none;
    }
    .image-stage.arrow-active { border-color: var(--accent-gold); }
    .image-stage img { display: block; width: 100%; height: auto; pointer-events: none; }
    .step-canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
    .image-stage.arrow-active .step-canvas { pointer-events: auto; cursor: crosshair; touch-action: none; }
    .empty-stage { padding: 34px 20px; text-align: center; color: var(--text-muted); font-size: 0.88rem; }

    .modal-overlay {
      position: fixed; inset: 0; z-index: 50; display: none; align-items: center; justify-content: center; padding: 20px;
      background: color-mix(in srgb, var(--bg-base) 84%, transparent);
      backdrop-filter: blur(var(--blur-amount));
    }
    .modal-overlay.open { display: flex; }
    .modal-card {
      width: 100%; max-width: 420px; background: var(--glass-bg);
      backdrop-filter: blur(var(--blur-amount)); border: 1px solid var(--glass-border);
      border-radius: var(--radius-lg); padding: 32px;
    }

    @media (max-width: 980px) {
      .guides-grid, .workspace-grid { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <header class="corp-header">
    <div class="corp-header-inner">
      <button type="button" class="brand-group" id="brand-home-btn">
        <div class="company-logo" aria-hidden="true">
          <svg viewBox="0 0 64 48" width="100%" height="100%" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M18 4H26L41 34H33L18 4Z" fill="var(--bg-base)" />
            <path d="M36 4H44L59 34H51L36 4Z" fill="var(--bg-base)" />
            <path d="M4 34H15L20 24H10L4 34Z" fill="var(--accent-gold)" />
            <path d="M14 14H24L19 24L14 14Z" fill="var(--accent-gold)" />
            <path d="M32 14H42L37 24L32 14Z" fill="var(--accent-gold)" />
          </svg>
        </div>
        <span class="company-name">Metrio Group</span>
      </button>

      <div class="header-actions">
        <button type="button" class="btn-header-muted" id="open-login-btn">Editor Login</button>
        <button type="button" class="btn-header-muted" id="logout-btn" style="display: none;">Log Out</button>
      </div>
    </div>
  </header>

  <main class="app-shell">
    <!-- 1. Public Portal -->
    <div id="public-portal">
      <div id="public-list-view">
        <div class="section-top">
          <div>
            <span class="label-kicker">Metrio Group Knowledge Base</span>
            <h1 style="font-size: 2rem; color: var(--text-main);">IT Support Guides</h1>
          </div>
          <input id="public-search" type="search" class="input-control" style="max-width: 280px;" placeholder="Search guides..." />
        </div>
        <div class="guides-grid" id="public-guides-grid"></div>
      </div>

      <div id="public-reader-view" class="reader-container" style="display: none;">
        <button type="button" class="btn-subtle" id="reader-back-btn" style="margin-bottom: 20px;">&larr; Back to Knowledge Base</button>
        <article class="glass-panel">
          <span class="label-kicker" id="reader-meta">Published Guide</span>
          <h1 id="reader-title" style="font-size: clamp(1.75rem, 3vw, 2.4rem); margin-bottom: 24px;"></h1>
          <div id="reader-steps"></div>
        </article>
      </div>
    </div>

    <!-- 2. Admin Dashboard -->
    <div id="admin-dashboard" style="display: none;">
      <div class="section-top">
        <div>
          <span class="label-kicker">Admin Portal</span>
          <h1 style="font-size: 2rem; color: var(--text-main);">Manage IT Guides</h1>
        </div>
        <button type="button" class="btn-primary" id="new-guide-btn">+ Create New Guide</button>
      </div>
      <div class="guides-grid" id="admin-guides-grid"></div>
    </div>

    <!-- 3. Editor Workspace -->
    <div id="editor-workspace" style="display: none;">
      <div class="workspace-toolbar">
        <div style="display: flex; gap: 10px;">
          <button type="button" class="btn-subtle" id="back-dashboard-btn">&larr; Back to Dashboard</button>
          <button type="button" class="btn-subtle" id="cancel-edit-btn">Cancel</button>
        </div>
        <div style="display: flex; align-items: center; gap: 12px;">
          <span id="save-status" style="font-size: 0.85rem; color: var(--accent-gold);"></span>
          <button type="button" class="btn-primary" id="save-guide-btn">Publish / Save Guide</button>
        </div>
      </div>

      <div class="workspace-grid">
        <section class="glass-panel">
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 18px;">
            <div>
              <span class="label-kicker">Step Manager</span>
              <h2 style="font-size: 1.25rem;">Build Guide</h2>
            </div>
            <button type="button" class="btn-primary" id="add-step-btn">+ Add New Step</button>
          </div>
          <label class="field-label" for="guide-title-input">Guide Name</label>
          <input id="guide-title-input" type="text" class="input-control" placeholder="Enter guide title..." />
          <div class="steps-editor-list" id="editor-steps-container"></div>
        </section>

        <section class="glass-panel">
          <span class="label-kicker">Guide Preview</span>
          <h2 id="preview-guide-title" style="font-size: 1.75rem; margin-bottom: 24px;">Untitled Guide</h2>
          <div id="preview-steps-container"></div>
        </section>
      </div>
    </div>
  </main>

  <!-- Login Modal -->
  <div class="modal-overlay" id="login-modal">
    <form class="modal-card" id="login-form">
      <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 20px;">
        <div>
          <span class="label-kicker" style="margin-bottom: 2px;">Metrio Group</span>
          <h2 style="font-size: 1.4rem;">Editor Login</h2>
        </div>
        <button type="button" class="btn-subtle" id="close-login-btn">Close</button>
      </div>
      <div style="margin-bottom: 14px;">
        <label class="field-label" for="login-username">Username</label>
        <input id="login-username" type="text" class="input-control" placeholder="Username" required />
      </div>
      <div style="margin-bottom: 18px;">
        <label class="field-label" for="login-password">Password</label>
        <input id="login-password" type="password" class="input-control" placeholder="Password" required />
      </div>
      <p id="login-error" style="color: var(--arrow-red); font-size: 0.84rem; margin-bottom: 12px; display: none;"></p>
      <button type="submit" class="btn-primary" id="login-submit-btn" style="width: 100%;">Sign In</button>
    </form>
  </div>

  <script>
    (function () {
      var publicPortal = document.getElementById('public-portal');
      var adminDashboard = document.getElementById('admin-dashboard');
      var editorWorkspace = document.getElementById('editor-workspace');

      var openLoginBtn = document.getElementById('open-login-btn');
      var logoutBtn = document.getElementById('logout-btn');
      var loginModal = document.getElementById('login-modal');
      var closeLoginBtn = document.getElementById('close-login-btn');
      var loginForm = document.getElementById('login-form');
      var loginUsername = document.getElementById('login-username');
      var loginPassword = document.getElementById('login-password');
      var loginError = document.getElementById('login-error');
      var loginSubmitBtn = document.getElementById('login-submit-btn');

      var publicListView = document.getElementById('public-list-view');
      var publicReaderView = document.getElementById('public-reader-view');
      var publicGuidesGrid = document.getElementById('public-guides-grid');
      var publicSearch = document.getElementById('public-search');
      var readerBackBtn = document.getElementById('reader-back-btn');
      var readerTitle = document.getElementById('reader-title');
      var readerMeta = document.getElementById('reader-meta');
      var readerSteps = document.getElementById('reader-steps');

      var adminGuidesGrid = document.getElementById('admin-guides-grid');
      var newGuideBtn = document.getElementById('new-guide-btn');
      var backDashboardBtn = document.getElementById('back-dashboard-btn');
      var cancelEditBtn = document.getElementById('cancel-edit-btn');
      var saveGuideBtn = document.getElementById('save-guide-btn');
      var saveStatus = document.getElementById('save-status');

      var guideTitleInput = document.getElementById('guide-title-input');
      var previewGuideTitle = document.getElementById('preview-guide-title');
      var addStepBtn = document.getElementById('add-step-btn');
      var editorContainer = document.getElementById('editor-steps-container');
      var previewContainer = document.getElementById('preview-steps-container');

      var TOOL_OPTIONS = [
        { value: 'arrow', label: 'Arrow' },
        { value: 'number', label: 'Number Marker' },
        { value: 'circle', label: 'Circle' },
        { value: 'square', label: 'Square' }
      ];

      var isLoggedIn = false;
      var guidesCache = [];
      var activeGuideId = null;
      var stepSeq = 1;
      var annotationSeq = 1;
      var steps = [];
      var activeDrag = null;

      function parseGuideRow(row) {
        var parsedSteps = [];
        try {
          parsedSteps = JSON.parse(row.jsonData || '[]');
        } catch (e) {
          parsedSteps = [];
        }
        return {
          id: row.id,
          title: row.title || 'Untitled Guide',
          createdAt: row.date || new Date().toISOString(),
          steps: Array.isArray(parsedSteps)
            ? parsedSteps.map(function (s) {
                s.arrows = s.arrows || [];
                s.markers = s.markers || [];
                s.shapes = s.shapes || [];
                return s;
              })
            : []
        };
      }

      function fetchAllGuides(onComplete) {
        publicGuidesGrid.innerHTML = '<div class="glass-panel" style="grid-column:1/-1;"><p style="color:var(--text-muted);">Loading guides from Google Sheets...</p></div>';
        google.script.run
          .withSuccessHandler(function (rows) {
            guidesCache = (rows || []).map(parseGuideRow);
            renderPublicPortal();
            if (isLoggedIn) renderAdminDashboard();
            if (onComplete) onComplete();
          })
          .withFailureHandler(function (err) {
            publicGuidesGrid.innerHTML = '<div class="glass-panel" style="grid-column:1/-1;"><p style="color:var(--arrow-red);">Unable to load guides: ' + (err && err.message ? err.message : 'Apps Script error') + '</p></div>';
          })
          .getGuides();
      }

      function showSection(name) {
        publicPortal.style.display = name === 'public' ? 'block' : 'none';
        adminDashboard.style.display = name === 'admin' ? 'block' : 'none';
        editorWorkspace.style.display = name === 'editor' ? 'block' : 'none';
        openLoginBtn.style.display = isLoggedIn ? 'none' : 'inline-block';
        logoutBtn.style.display = isLoggedIn ? 'inline-block' : 'none';
        if (name === 'public') renderPublicPortal();
        if (name === 'admin') renderAdminDashboard();
      }

      function getDefaultRed() {
        return getComputedStyle(document.documentElement).getPropertyValue('--arrow-red').trim() || 'red';
      }

      function getTextColor() {
        return getComputedStyle(document.documentElement).getPropertyValue('--text-main').trim() || 'white';
      }

      function drawShape(ctx, w, h, s) {
        var x1 = s.x1 * w, y1 = s.y1 * h, x2 = s.x2 * w, y2 = s.y2 * h;
        var color = s.color || getDefaultRed();

        if (s.type === 'square') {
          var left = Math.min(x1, x2);
          var top = Math.min(y1, y2);
          var rectW = Math.abs(x2 - x1);
          var rectH = Math.abs(y2 - y1);
          if (rectW < 2 && rectH < 2) return;

          ctx.save();
          ctx.strokeStyle = color;
          ctx.lineWidth = 3;
          ctx.lineJoin = 'round';
          ctx.strokeRect(left, top, rectW, rectH);
          ctx.restore();
          return;
        }

        var radius = Math.hypot(x2 - x1, y2 - y1);
        if (radius < 2) return;

        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x1, y1, radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      function drawArrow(ctx, w, h, a) {
        var x1 = a.x1 * w, y1 = a.y1 * h, x2 = a.x2 * w, y2 = a.y2 * h;
        var dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
        if (len < 2) return;
        var color = a.color || getDefaultRed();
        var sw = Math.max(3, Math.round(Math.min(w, h) * 0.008));
        var headLen = Math.min(len * 0.45, sw * 3.8);
        var angle = Math.atan2(dy, dx);
        ctx.save();
        ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = sw; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(x1, y1);
        ctx.lineTo(x2 - Math.cos(angle) * headLen * 0.65, y2 - Math.sin(angle) * headLen * 0.65);
        ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
        ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
        ctx.closePath(); ctx.fill(); ctx.restore();
      }

      function drawMarker(ctx, w, h, m) {
        var cx = m.x * w, cy = m.y * h;
        var r = Math.max(12, Math.round(Math.min(w, h) * 0.028));
        var color = m.color || getDefaultRed();
        var txt = getTextColor();
        ctx.save();
        ctx.fillStyle = color; ctx.strokeStyle = txt; ctx.lineWidth = Math.max(2, Math.round(r * 0.14));
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = txt; ctx.font = '700 ' + Math.round(r * 1.1) + 'px "Segoe UI", sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(m.label), cx, cy + 0.5);
        ctx.restore();
      }

      function paintCanvas(canvas, stage, step, draftArrow, draftShape) {
        if (!canvas || !stage || !step.imageSrc) return;
        var rect = stage.getBoundingClientRect();
        var w = Math.max(1, Math.round(rect.width)), h = Math.max(1, Math.round(rect.height));
        var dpr = window.devicePixelRatio || 1;
        if (canvas.width !== w * dpr || canvas.height !== h * dpr) { canvas.width = w * dpr; canvas.height = h * dpr; }
        var ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        (step.shapes || []).forEach(function (s) { drawShape(ctx, w, h, s); });
        if (draftShape) drawShape(ctx, w, h, draftShape);
        (step.arrows || []).forEach(function (a) { drawArrow(ctx, w, h, a); });
        if (draftArrow) drawArrow(ctx, w, h, draftArrow);
        (step.markers || []).forEach(function (m) { drawMarker(ctx, w, h, m); });
      }

      function getNormalizedPoint(stage, evt) {
        var r = stage.getBoundingClientRect();
        return {
          x: Math.max(0, Math.min(1, (evt.clientX - r.left) / Math.max(1, r.width))),
          y: Math.max(0, Math.min(1, (evt.clientY - r.top) / Math.max(1, r.height)))
        };
      }

      window.addEventListener('mousemove', function (evt) {
        if (!activeDrag) return;
        var cur = getNormalizedPoint(activeDrag.stage, evt);
        var color = activeDrag.step.color || getDefaultRed();
        if (activeDrag.kind === 'arrow') {
          paintCanvas(activeDrag.canvas, activeDrag.stage, activeDrag.step, {
            x1: activeDrag.startPt.x,
            y1: activeDrag.startPt.y,
            x2: cur.x,
            y2: cur.y,
            color: color
          }, null);
        } else {
          paintCanvas(activeDrag.canvas, activeDrag.stage, activeDrag.step, null, {
            type: activeDrag.kind,
            x1: activeDrag.startPt.x,
            y1: activeDrag.startPt.y,
            x2: cur.x,
            y2: cur.y,
            color: color
          });
        }
      });

      window.addEventListener('mouseup', function (evt) {
        if (!activeDrag) return;
        var drag = activeDrag;
        activeDrag = null;
        var endPt = getNormalizedPoint(drag.stage, evt);
        var color = drag.step.color || getDefaultRed();
        if (Math.hypot(endPt.x - drag.startPt.x, endPt.y - drag.startPt.y) >= 0.015) {
          annotationSeq += 1;
          if (drag.kind === 'arrow') {
            drag.step.arrows.push({
              x1: drag.startPt.x,
              y1: drag.startPt.y,
              x2: endPt.x,
              y2: endPt.y,
              color: color,
              seq: annotationSeq
            });
          } else {
            drag.step.shapes = drag.step.shapes || [];
            drag.step.shapes.push({
              type: drag.kind,
              x1: drag.startPt.x,
              y1: drag.startPt.y,
              x2: endPt.x,
              y2: endPt.y,
              color: color,
              seq: annotationSeq
            });
          }
        }
        paintCanvas(drag.canvas, drag.stage, drag.step, null, null);
      });

      function renderPublicPortal() {
        publicListView.style.display = 'block';
        publicReaderView.style.display = 'none';
        var query = (publicSearch.value || '').trim().toLowerCase();
        var filtered = guidesCache.filter(function (g) {
          return !query || (g.title || '').toLowerCase().includes(query);
        });
        publicGuidesGrid.innerHTML = '';

        if (filtered.length === 0) {
          var empty = document.createElement('div');
          empty.className = 'glass-panel';
          empty.style.gridColumn = '1 / -1';
          empty.innerHTML = '<p style="color: var(--text-muted);">No guides published yet.</p>';
          publicGuidesGrid.appendChild(empty);
          return;
        }

        filtered.forEach(function (guide) {
          var card = document.createElement('article');
          card.className = 'guide-card';
          var d = guide.createdAt ? new Date(guide.createdAt).toLocaleDateString() : '';
          card.innerHTML = '<div><p style="font-size:0.78rem;margin-bottom:6px;">' + d + ' · ' + (guide.steps ? guide.steps.length : 0) + ' steps</p><h3></h3></div>';
          card.querySelector('h3').textContent = guide.title || 'Untitled Guide';
          var btn = document.createElement('button');
          btn.type = 'button'; btn.className = 'btn-primary'; btn.textContent = 'Read Guide';
          btn.addEventListener('click', function () { openReadOnlyGuide(guide); });
          card.appendChild(btn);
          publicGuidesGrid.appendChild(card);
        });
      }

      function openReadOnlyGuide(guide) {
        publicListView.style.display = 'none';
        publicReaderView.style.display = 'block';
        readerTitle.textContent = guide.title || 'Untitled Guide';
        readerMeta.textContent = 'Published ' + (guide.createdAt ? new Date(guide.createdAt).toLocaleDateString() : '');
        readerSteps.innerHTML = '';
        (guide.steps || []).forEach(function (step, idx) {
          var wrap = document.createElement('section');
          wrap.className = 'reader-step';
          var k = document.createElement('span');
          k.className = 'label-kicker';
          k.textContent = step.title || 'Step ' + (idx + 1);
          wrap.appendChild(k);
          if (step.imageSrc) {
            var stage = document.createElement('div');
            stage.className = 'image-stage';
            var img = document.createElement('img');
            img.src = step.imageSrc;
            var cvs = document.createElement('canvas');
            cvs.className = 'step-canvas';
            img.addEventListener('load', function () { paintCanvas(cvs, stage, step, null, null); });
            stage.appendChild(img); stage.appendChild(cvs);
            wrap.appendChild(stage);
            requestAnimationFrame(function () { paintCanvas(cvs, stage, step, null, null); });
          }
          var p = document.createElement('p');
          p.style.color = 'var(--text-muted)'; p.style.whiteSpace = 'pre-wrap';
          p.textContent = step.instructions || '';
          wrap.appendChild(p);
          readerSteps.appendChild(wrap);
        });
      }

      function renderAdminDashboard() {
        adminGuidesGrid.innerHTML = '';
        if (guidesCache.length === 0) {
          var empty = document.createElement('div');
          empty.className = 'glass-panel';
          empty.style.gridColumn = '1 / -1';
          empty.innerHTML = '<p style="color: var(--text-muted);">No guides published yet. Click "+ Create New Guide" to begin.</p>';
          adminGuidesGrid.appendChild(empty);
          return;
        }
        guidesCache.forEach(function (guide) {
          var card = document.createElement('article');
          card.className = 'guide-card';
          var d = guide.createdAt ? new Date(guide.createdAt).toLocaleDateString() : '';
          card.innerHTML = '<div><p style="font-size:0.78rem;margin-bottom:6px;">' + d + ' · ' + (guide.steps ? guide.steps.length : 0) + ' steps</p><h3></h3></div>';
          card.querySelector('h3').textContent = guide.title || 'Untitled Guide';

          var row = document.createElement('div');
          row.style.display = 'flex'; row.style.gap = '10px';
          var editBtn = document.createElement('button');
          editBtn.type = 'button'; editBtn.className = 'btn-primary'; editBtn.textContent = 'Edit';
          editBtn.addEventListener('click', function () {
            activeGuideId = guide.id;
            guideTitleInput.value = guide.title || '';
            steps = JSON.parse(JSON.stringify(guide.steps || []));
            steps.forEach(function (s) {
              s.arrows = s.arrows || [];
              s.markers = s.markers || [];
              s.shapes = s.shapes || [];
            });
            stepSeq = steps.length + 1;
            showSection('editor');
            renderWorkspace();
          });
          var delBtn = document.createElement('button');
          delBtn.type = 'button'; delBtn.className = 'btn-subtle'; delBtn.textContent = 'Delete';
          delBtn.addEventListener('click', function () {
            delBtn.disabled = true;
            delBtn.textContent = 'Deleting...';
            google.script.run
              .withSuccessHandler(function () { fetchAllGuides(); })
              .withFailureHandler(function () { delBtn.disabled = false; delBtn.textContent = 'Delete'; })
              .deleteGuide(guide.id);
          });
          row.appendChild(editBtn); row.appendChild(delBtn);
          card.appendChild(row);
          adminGuidesGrid.appendChild(card);
        });
      }

      function undoLastStepAnnotation(step) {
        step.arrows = step.arrows || [];
        step.markers = step.markers || [];
        step.shapes = step.shapes || [];

        var lastArrow = step.arrows.length ? step.arrows[step.arrows.length - 1] : null;
        var lastMarker = step.markers.length ? step.markers[step.markers.length - 1] : null;
        var lastShape = step.shapes.length ? step.shapes[step.shapes.length - 1] : null;

        var candidates = [
          { kind: 'arrow', seq: lastArrow ? (lastArrow.seq || 0) : -1, has: Boolean(lastArrow) },
          { kind: 'marker', seq: lastMarker ? (lastMarker.seq || 0) : -1, has: Boolean(lastMarker) },
          { kind: 'shape', seq: lastShape ? (lastShape.seq || 0) : -1, has: Boolean(lastShape) }
        ].filter(function (c) { return c.has; });

        if (!candidates.length) return;
        candidates.sort(function (a, b) { return b.seq - a.seq; });

        var topKind = candidates[0].kind;
        if (topKind === 'shape') step.shapes.pop();
        else if (topKind === 'marker') step.markers.pop();
        else step.arrows.pop();
      }

      function renderWorkspace() {
        previewGuideTitle.textContent = guideTitleInput.value.trim() || 'Untitled Guide';
        editorContainer.innerHTML = '';
        previewContainer.innerHTML = '';

        steps.forEach(function (step, index) {
          step.arrows = step.arrows || [];
          step.markers = step.markers || [];
          step.shapes = step.shapes || [];
          step.tool = step.tool || 'arrow';

          var block = document.createElement('div');
          block.className = 'step-editor-block';

          var top = document.createElement('div');
          top.style.display = 'flex'; top.style.justifyContent = 'space-between'; top.style.marginBottom = '10px';
          top.innerHTML = '<span class="label-kicker" style="margin:0;">Step ' + (index + 1) + '</span>';
          var rm = document.createElement('button');
          rm.type = 'button'; rm.className = 'btn-subtle'; rm.textContent = 'Remove Step';
          rm.disabled = steps.length <= 1;
          rm.addEventListener('click', function () {
            if (steps.length <= 1) return;
            steps = steps.filter(function (s) { return s.id !== step.id; });
            renderWorkspace();
          });
          top.appendChild(rm);
          block.appendChild(top);

          var tIn = document.createElement('input');
          tIn.type = 'text'; tIn.className = 'input-control step-field';
          tIn.value = step.title; tIn.placeholder = 'Step title...';
          tIn.addEventListener('input', function (e) {
            step.title = e.target.value;
            var el = document.getElementById('pv-title-' + step.id);
            if (el) el.textContent = step.title || 'Step ' + (index + 1);
          });
          block.appendChild(tIn);

          var txtIn = document.createElement('textarea');
          txtIn.className = 'textarea-control step-field';
          txtIn.value = step.instructions; txtIn.placeholder = 'Step instructions...';
          txtIn.addEventListener('input', function (e) {
            step.instructions = e.target.value;
            var el = document.getElementById('pv-text-' + step.id);
            if (el) el.textContent = step.instructions;
          });
          block.appendChild(txtIn);

          var fIn = document.createElement('input');
          fIn.type = 'file'; fIn.accept = 'image/*'; fIn.className = 'input-control step-field';
          var uploadStatus = document.createElement('p');
          uploadStatus.style.fontSize = '0.78rem';
          uploadStatus.style.color = 'var(--accent-gold)';
          uploadStatus.style.marginBottom = '8px';

          fIn.addEventListener('change', function (e) {
            var f = e.target.files && e.target.files[0];
            if (!f) return;
            uploadStatus.textContent = 'Uploading screenshot to Google Drive...';
            var r = new FileReader();
            r.onload = function (ev) {
              google.script.run
                .withSuccessHandler(function (driveUrl) {
                  step.imageSrc = driveUrl;
                  step.arrows = [];
                  step.markers = [];
                  step.shapes = [];
                  uploadStatus.textContent = '';
                  renderWorkspace();
                })
                .withFailureHandler(function (err) {
                  uploadStatus.textContent = 'Drive upload failed: ' + (err && err.message ? err.message : 'Error');
                })
                .uploadImageToDrive(ev.target.result, f.name);
            };
            r.readAsDataURL(f);
          });
          block.appendChild(fIn);
          block.appendChild(uploadStatus);

          /* Draw Mode Toggle */
          var drawRow = document.createElement('div');
          drawRow.className = 'step-actions';

          var drawBtn = document.createElement('button');
          drawBtn.type = 'button';
          drawBtn.className = 'btn-primary' + (step.drawMode ? ' active-toggle' : '');
          drawBtn.textContent = step.drawMode ? 'Draw Mode: ON' : 'Draw Mode: OFF';
          drawBtn.addEventListener('click', function () {
            var next = !step.drawMode;
            steps.forEach(function (s) { s.drawMode = false; });
            step.drawMode = next;
            renderWorkspace();
          });
          drawRow.appendChild(drawBtn);
          block.appendChild(drawRow);

          /* Forescape Radio Buttons for Annotation Tools */
          var toolGroup = document.createElement('div');
          toolGroup.className = 'tool-radio-group';
          toolGroup.setAttribute('role', 'radiogroup');
          toolGroup.setAttribute('aria-label', 'Annotation tool for Step ' + (index + 1));

          TOOL_OPTIONS.forEach(function (opt) {
            var lbl = document.createElement('label');
            lbl.className = 'tool-radio-option';

            var radio = document.createElement('input');
            radio.type = 'radio';
            radio.name = 'tool-' + step.id;
            radio.value = opt.value;
            radio.checked = step.tool === opt.value;
            radio.addEventListener('change', function () {
              step.tool = opt.value;
              steps.forEach(function (s) { s.drawMode = s.id === step.id; });
              renderWorkspace();
            });

            var span = document.createElement('span');
            span.className = 'tool-radio-label';
            span.textContent = opt.label;

            lbl.appendChild(radio);
            lbl.appendChild(span);
            toolGroup.appendChild(lbl);
          });
          block.appendChild(toolGroup);

          /* Color Picker + Undo + Clear */
          var act = document.createElement('div');
          act.className = 'step-actions';

          var colorPicker = document.createElement('input');
          colorPicker.type = 'color';
          colorPicker.value = step.color || getDefaultRed();
          colorPicker.title = 'Annotation Color';
          colorPicker.style.width = '36px'; colorPicker.style.height = '34px';
          colorPicker.style.border = '1px solid var(--glass-border)';
          colorPicker.style.borderRadius = 'var(--radius-md)';
          colorPicker.style.background = 'var(--input-bg)';
          colorPicker.style.cursor = 'pointer';
          colorPicker.addEventListener('input', function (e) { step.color = e.target.value; });

          var undoBtn = document.createElement('button');
          undoBtn.type = 'button'; undoBtn.className = 'btn-subtle'; undoBtn.textContent = 'Undo';
          undoBtn.addEventListener('click', function () {
            undoLastStepAnnotation(step);
            paintCanvas(document.getElementById('pv-cvs-' + step.id), document.getElementById('pv-stg-' + step.id), step, null, null);
          });

          var clearBtn = document.createElement('button');
          clearBtn.type = 'button'; clearBtn.className = 'btn-subtle'; clearBtn.textContent = 'Clear';
          clearBtn.addEventListener('click', function () {
            step.arrows = [];
            step.markers = [];
            step.shapes = [];
            paintCanvas(document.getElementById('pv-cvs-' + step.id), document.getElementById('pv-stg-' + step.id), step, null, null);
          });

          act.appendChild(colorPicker); act.appendChild(undoBtn); act.appendChild(clearBtn);
          block.appendChild(act);
          editorContainer.appendChild(block);

          /* Preview Item */
          var pv = document.createElement('article');
          pv.className = 'reader-step';
          var pvTitle = document.createElement('span');
          pvTitle.className = 'label-kicker';
          pvTitle.id = 'pv-title-' + step.id;
          pvTitle.textContent = step.title || 'Step ' + (index + 1);
          pv.appendChild(pvTitle);

          var stg = document.createElement('div');
          stg.className = 'image-stage' + (step.drawMode && step.imageSrc ? ' arrow-active' : '');
          stg.id = 'pv-stg-' + step.id;

          if (step.imageSrc) {
            var img = document.createElement('img');
            img.src = step.imageSrc;
            var cvs = document.createElement('canvas');
            cvs.className = 'step-canvas';
            cvs.id = 'pv-cvs-' + step.id;
            img.addEventListener('load', function () { paintCanvas(cvs, stg, step, null, null); });

            cvs.addEventListener('mousedown', function (evt) {
              if (!step.drawMode) return;
              var pt = getNormalizedPoint(stg, evt);
              var col = step.color || getDefaultRed();
              if (step.tool === 'number') {
                annotationSeq += 1;
                step.markers.push({
                  x: pt.x,
                  y: pt.y,
                  label: step.markers.length + 1,
                  color: col,
                  seq: annotationSeq
                });
                paintCanvas(cvs, stg, step, null, null);
                return;
              }
              activeDrag = {
                step: step,
                canvas: cvs,
                stage: stg,
                startPt: pt,
                kind: step.tool || 'arrow'
              };
            });

            stg.appendChild(img); stg.appendChild(cvs);
            requestAnimationFrame(function () { paintCanvas(cvs, stg, step, null, null); });
          } else {
            var emp = document.createElement('div');
            emp.className = 'empty-stage';
            emp.textContent = 'Upload a screenshot in Step ' + (index + 1) + ' to store on Google Drive & annotate.';
            stg.appendChild(emp);
          }
          pv.appendChild(stg);

          var pvTxt = document.createElement('p');
          pvTxt.id = 'pv-text-' + step.id;
          pvTxt.style.color = 'var(--text-muted)';
          pvTxt.style.whiteSpace = 'pre-wrap';
          pvTxt.textContent = step.instructions || '';
          pv.appendChild(pvTxt);
          previewContainer.appendChild(pv);
        });
      }

      document.getElementById('brand-home-btn').addEventListener('click', function () {
        showSection(isLoggedIn ? 'admin' : 'public');
      });

      openLoginBtn.addEventListener('click', function () {
        loginError.style.display = 'none';
        loginModal.classList.add('open');
      });

      closeLoginBtn.addEventListener('click', function () {
        loginModal.classList.remove('open');
      });

      loginForm.addEventListener('submit', function (e) {
        e.preventDefault();
        loginSubmitBtn.disabled = true;
        loginSubmitBtn.textContent = 'Checking Credentials...';
        loginError.style.display = 'none';

        google.script.run
          .withSuccessHandler(function (valid) {
            loginSubmitBtn.disabled = false;
            loginSubmitBtn.textContent = 'Sign In';
            if (valid) {
              isLoggedIn = true;
              loginModal.classList.remove('open');
              loginUsername.value = ''; loginPassword.value = '';
              showSection('admin');
            } else {
              loginError.textContent = 'Invalid credentials in Credentials sheet.';
              loginError.style.display = 'block';
            }
          })
          .withFailureHandler(function (err) {
            loginSubmitBtn.disabled = false;
            loginSubmitBtn.textContent = 'Sign In';
            loginError.textContent = 'Error checking login: ' + (err && err.message ? err.message : 'Apps Script error');
            loginError.style.display = 'block';
          })
          .checkLogin(loginUsername.value.trim(), loginPassword.value);
      });

      logoutBtn.addEventListener('click', function () {
        isLoggedIn = false;
        showSection('public');
      });

      publicSearch.addEventListener('input', renderPublicPortal);
      readerBackBtn.addEventListener('click', renderPublicPortal);

      newGuideBtn.addEventListener('click', function () {
        activeGuideId = null;
        guideTitleInput.value = '';
        stepSeq = 1;
        steps = [{
          id: 'step-1',
          title: 'Step 1: Initial Check',
          instructions: '',
          imageSrc: '',
          drawMode: false,
          tool: 'arrow',
          color: getDefaultRed(),
          arrows: [],
          markers: [],
          shapes: []
        }];
        showSection('editor');
        renderWorkspace();
      });

      backDashboardBtn.addEventListener('click', function () { showSection('admin'); });
      cancelEditBtn.addEventListener('click', function () { showSection('admin'); });

      guideTitleInput.addEventListener('input', function () {
        previewGuideTitle.textContent = guideTitleInput.value.trim() || 'Untitled Guide';
      });

      addStepBtn.addEventListener('click', function () {
        stepSeq += 1;
        steps.push({
          id: 'step-' + stepSeq,
          title: 'Step ' + (steps.length + 1) + ': Next Action',
          instructions: '',
          imageSrc: '',
          drawMode: false,
          tool: 'arrow',
          color: getDefaultRed(),
          arrows: [],
          markers: [],
          shapes: []
        });
        renderWorkspace();
      });

      saveGuideBtn.addEventListener('click', function () {
        var title = guideTitleInput.value.trim() || 'Untitled Guide';
        var cleanSteps = steps.map(function (s) {
          return {
            id: s.id,
            title: s.title,
            instructions: s.instructions,
            imageSrc: s.imageSrc || '',
            arrows: s.arrows || [],
            markers: s.markers || [],
            shapes: s.shapes || []
          };
        });
        saveGuideBtn.disabled = true;
        saveStatus.textContent = 'Saving to Google Sheets...';

        google.script.run
          .withSuccessHandler(function (res) {
            saveGuideBtn.disabled = false;
            if (res && res.id) activeGuideId = res.id;
            saveStatus.textContent = 'Saved to Google Sheets';
            fetchAllGuides();
            setTimeout(function () { saveStatus.textContent = ''; }, 2400);
          })
          .withFailureHandler(function (err) {
            saveGuideBtn.disabled = false;
            saveStatus.textContent = 'Save failed: ' + (err && err.message ? err.message : 'Apps Script error');
          })
          .saveGuide(activeGuideId, title, JSON.stringify(cleanSteps));
      });

      showSection('public');
      fetchAllGuides();
    })();
  </script>
</body>
</html>`;
}
