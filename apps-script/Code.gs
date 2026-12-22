/**
 * ============================================================================
 * Metrio Group — Knowledge Base & Guide Creator (Google Apps Script Backend)
 * ============================================================================
 *
 * ZERO-SETUP AUTO-DATABASE + VERCEL & APPS SCRIPT SYNC:
 *
 * 1. AUTO-CREATED GOOGLE SHEET DATABASE & DRIVE FOLDER:
 *    - You do NOT need to manually create tabs or folders.
 *    - On first run (or when clicking "Auto-Create & Sync Google Sheet" in
 *      Admin Settings), this script automatically creates and links:
 *        * Google Sheet: "Metrio Group Knowledge Base DB"
 *          - Tab "Credentials": Username | Password | Role | CreatedAt | CreatedBy
 *            (auto-seeded with admin / admin123 on first run — change in Settings!)
 *          - Tab "Guides": ID | Title | JSON_Data | Date | UpdatedBy
 *        * Google Drive Folder: "Metrio Group Guide Screenshots"
 *    - If you want to bind to an existing Sheet or Drive folder instead,
 *      optionally paste their IDs in SPREADSHEET_ID / DRIVE_FOLDER_ID below.
 *
 * 2. DEPLOY AS A WEB APP (Works standalone AND as the backend for Vercel):
 *    - Go to https://script.google.com -> New project (or Extensions > Apps Script
 *      inside an existing Google Sheet).
 *    - Paste this file into Code.gs.
 *    - (Optional if hosting UI inside Apps Script too): Add HTML file "Index"
 *      and paste Index.html.
 *    - Click Deploy > New deployment > Web app:
 *        * Execute as: Me
 *        * Who has access: Anyone
 *    - Copy the generated Web App URL (https://script.google.com/macros/s/.../exec):
 *        * For Vercel: Set VITE_APPS_SCRIPT_URL=<that /exec URL> in Vercel
 *          Environment Variables (or test it inside Admin Dashboard > Settings).
 * ============================================================================
 */

// Optional manual overrides (leave blank to auto-create Sheet & Drive folder):
var SPREADSHEET_ID = '';
var DRIVE_FOLDER_ID = '';

var CREDENTIALS_TAB = 'Credentials';
var GUIDES_TAB = 'Guides';
var PROP_SHEET_ID = 'AUTO_SPREADSHEET_ID';
var PROP_FOLDER_ID = 'AUTO_DRIVE_FOLDER_ID';
var PROP_SESSION_SECRET = 'AUTO_SESSION_SECRET';
var SESSION_TTL_SECONDS = 21600; // 6 hours

/**
 * Optional helper: Select "setupOnce" in the Apps Script toolbar and click Run
 * to authorize Spreadsheet/Drive access and auto-create the database immediately.
 */
function setupOnce() {
  var db = ensureDatabase_();
  var folder = ensureDriveFolder_();
  Logger.log('Google Sheet DB URL: ' + db.spreadsheet.getUrl());
  Logger.log('Google Drive Screenshots Folder URL: ' + folder.getUrl());
  return {
    spreadsheetUrl: db.spreadsheet.getUrl(),
    folderUrl: folder.getUrl()
  };
}

/**
 * Web App HTTP GET entry point:
 * - ?action=guides  -> JSON feed for Vercel / external frontend
 * - ?action=health  -> JSON status check
 * - no action param -> Serves standalone Index.html via HtmlService
 */
function doGet(e) {
  var action = e && e.parameter ? String(e.parameter.action || '').trim() : '';
  if (action) {
    try {
      if (action === 'guides') {
        return jsonOut_({
          ok: true,
          guides: getGuides(),
          syncedAt: new Date().toISOString()
        });
      }
      if (action === 'health') {
        return jsonOut_({
          ok: true,
          service: 'Metrio Group Knowledge Base',
          timestamp: new Date().toISOString()
        });
      }
      return jsonOut_({ ok: false, error: 'Unsupported GET action: ' + action });
    } catch (err) {
      return jsonOut_({ ok: false, error: err && err.message ? err.message : String(err) });
    }
  }

  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Metrio Group — Knowledge Base & Guide Editor')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * Web App HTTP POST entry point for Vercel / external frontend.
 * Accepts text/plain JSON bodies so browsers skip CORS OPTIONS preflight.
 */
function doPost(e) {
  try {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var body = JSON.parse(raw);
    var action = String(body.action || '').trim();
    var token = String(body.token || '').trim();

    switch (action) {
      case 'login':
        return jsonOut_({ ok: true, data: checkLogin(body.username, body.password) });
      case 'logout':
        return jsonOut_({ ok: true, data: logoutSession(token) });
      case 'guides':
        return jsonOut_({ ok: true, data: getGuides() });
      case 'saveGuide':
        return jsonOut_({ ok: true, data: saveGuide(body.guideId, body.title, body.jsonData, token) });
      case 'deleteGuide':
        return jsonOut_({ ok: true, data: deleteGuide(body.guideId, token) });
      case 'uploadImage':
        return jsonOut_({ ok: true, data: uploadImageToDrive(body.base64Data, body.fileName, token) });
      case 'getImageBase64':
        return jsonOut_({ ok: true, data: getImageBase64(body.imageUrl, token) });
      case 'trashDriveFile':
        return jsonOut_({ ok: true, data: trashDriveFile(body.fileUrl, token) });
      case 'changePassword':
        return jsonOut_({ ok: true, data: changePassword(body.currentPassword, body.newPassword, token) });
      case 'listUsers':
        return jsonOut_({ ok: true, data: listUsers(token) });
      case 'createEditor':
        return jsonOut_({ ok: true, data: createEditor(body.username, body.password, body.role, token) });
      case 'resetPassword':
        return jsonOut_({ ok: true, data: adminResetUserPassword(body.username, body.newPassword, token) });
      case 'deleteUser':
        return jsonOut_({ ok: true, data: deleteUser(body.username, token) });
      case 'syncDatabase':
        return jsonOut_({ ok: true, data: syncDatabase(token) });
      case 'dbStatus':
        return jsonOut_({ ok: true, data: getDatabaseStatus(token) });
      default:
        return jsonOut_({ ok: false, error: 'Unsupported action: ' + action });
    }
  } catch (err) {
    return jsonOut_({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

function jsonOut_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Ensures the Google Sheet database, required tabs, headers, default admin,
 * and Drive screenshot folder exist. Auto-creates anything missing!
 */
function ensureDatabase_() {
  var props = PropertiesService.getScriptProperties();
  var cache = CacheService.getScriptCache();
  var fastSs = null;

  if (SPREADSHEET_ID) {
    fastSs = SpreadsheetApp.openById(SPREADSHEET_ID);
  } else {
    var fastId = props.getProperty(PROP_SHEET_ID);
    if (fastId) {
      try {
        fastSs = SpreadsheetApp.openById(fastId);
      } catch (ignoreFast) {
        fastSs = null;
      }
    }
  }

  if (fastSs && cache.get('db_ready:' + fastSs.getId()) === '1') {
    var fastCred = fastSs.getSheetByName(CREDENTIALS_TAB);
    var fastGuides = fastSs.getSheetByName(GUIDES_TAB);
    if (fastCred && fastGuides) {
      return {
        spreadsheet: fastSs,
        credSheet: fastCred,
        guidesSheet: fastGuides,
        createdNewSheet: false
      };
    }
  }

  var lock = LockService.getScriptLock();
  var hasLock = lock.tryLock(15000);
  if (!hasLock) {
    throw new Error('Server busy initializing database. Please retry in a few seconds.');
  }
  try {
    var ss = null;
    var createdNewSheet = false;

    if (SPREADSHEET_ID) {
      ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    } else {
      var savedId = props.getProperty(PROP_SHEET_ID);
      if (savedId) {
        try {
          ss = SpreadsheetApp.openById(savedId);
        } catch (ignore) {
          ss = null;
        }
      }
      if (!ss) {
        try {
          ss = SpreadsheetApp.getActiveSpreadsheet();
        } catch (ignore2) {
          ss = null;
        }
      }
      if (!ss) {
        ss = SpreadsheetApp.create('Metrio Group Knowledge Base DB');
        createdNewSheet = true;
      }
      props.setProperty(PROP_SHEET_ID, ss.getId());
    }

    // Ensure Credentials tab
    var credSheet = ss.getSheetByName(CREDENTIALS_TAB);
    if (!credSheet) {
      var defaultSheet = ss.getSheetByName('Sheet1');
      if (createdNewSheet && defaultSheet && defaultSheet.getLastRow() === 0) {
        defaultSheet.setName(CREDENTIALS_TAB);
        credSheet = defaultSheet;
      } else {
        credSheet = ss.insertSheet(CREDENTIALS_TAB);
      }
    }

    if (credSheet.getLastRow() === 0) {
      credSheet.appendRow(['Username', 'Password', 'Role', 'CreatedAt', 'CreatedBy']);
      credSheet.setFrozenRows(1);
      credSheet.getRange(1, 1, 1, 5).setFontWeight('bold');
    } else {
      var credHeaders = credSheet.getRange(1, 1, 1, Math.max(5, credSheet.getLastColumn())).getValues()[0];
      if (String(credHeaders[2] || '').trim() !== 'Role') {
        credSheet.getRange(1, 1, 1, 5).setValues([['Username', 'Password', 'Role', 'CreatedAt', 'CreatedBy']]);
        credSheet.setFrozenRows(1);
        credSheet.getRange(1, 1, 1, 5).setFontWeight('bold');
      }
    }

    // Seed default admin account if no accounts exist below header row
    if (credSheet.getLastRow() <= 1) {
      var initialHash = hashPassword_('admin123');
      credSheet.appendRow(['admin', initialHash, 'admin', new Date().toISOString(), 'system']);
    }

    // Ensure Guides tab
    var guidesSheet = ss.getSheetByName(GUIDES_TAB);
    if (!guidesSheet) {
      guidesSheet = ss.insertSheet(GUIDES_TAB);
    }
    if (guidesSheet.getLastRow() === 0) {
      guidesSheet.appendRow(['ID', 'Title', 'JSON_Data', 'Date', 'UpdatedBy']);
      guidesSheet.setFrozenRows(1);
      guidesSheet.getRange(1, 1, 1, 5).setFontWeight('bold');
    } else {
      var guideHeaders = guidesSheet.getRange(1, 1, 1, Math.max(5, guidesSheet.getLastColumn())).getValues()[0];
      if (!String(guideHeaders[4] || '').trim()) {
        guidesSheet.getRange(1, 5).setValue('UpdatedBy').setFontWeight('bold');
      }
    }

    cache.put('db_ready:' + ss.getId(), '1', 21600);

    return {
      spreadsheet: ss,
      credSheet: credSheet,
      guidesSheet: guidesSheet,
      createdNewSheet: createdNewSheet
    };
  } finally {
    lock.releaseLock();
  }
}

function ensureDriveFolder_() {
  var props = PropertiesService.getScriptProperties();

  if (DRIVE_FOLDER_ID && DRIVE_FOLDER_ID !== 'PASTE_YOUR_GOOGLE_DRIVE_FOLDER_ID_HERE') {
    return DriveApp.getFolderById(DRIVE_FOLDER_ID);
  }

  var fastFolderId = props.getProperty(PROP_FOLDER_ID);
  if (fastFolderId) {
    try {
      var existingFolder = DriveApp.getFolderById(fastFolderId);
      if (!existingFolder.isTrashed()) {
        return existingFolder;
      }
    } catch (ignoreFastFolder) {
      // Fall through to locked creation
    }
  }

  var lock = LockService.getScriptLock();
  var hasLock = lock.tryLock(15000);
  if (!hasLock) {
    throw new Error('Server busy preparing Drive folder. Please retry in a few seconds.');
  }
  try {
    var savedFolderId = props.getProperty(PROP_FOLDER_ID);
    if (savedFolderId) {
      try {
        var folder = DriveApp.getFolderById(savedFolderId);
        if (!folder.isTrashed()) {
          return folder;
        }
      } catch (ignore) {
        // Create replacement folder below
      }
    }

    var newFolder = DriveApp.createFolder('Metrio Group Guide Screenshots');
    props.setProperty(PROP_FOLDER_ID, newFolder.getId());
    return newFolder;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Password hashing & verification (salted SHA-256)
 */
function hashPassword_(plainText) {
  var salt = Utilities.getUuid().replace(/-/g, '').substring(0, 16);
  var digest = sha256Hex_(salt + ':' + String(plainText || ''));
  return 'sha256$' + salt + '$' + digest;
}

function verifyPassword_(plainText, storedValue) {
  var input = String(plainText || '');
  var stored = String(storedValue || '');
  if (!stored) return { ok: false, needsUpgrade: false };

  if (stored.indexOf('sha256$') === 0) {
    var parts = stored.split('$');
    if (parts.length !== 3) return { ok: false, needsUpgrade: false };
    var salt = parts[1];
    var expected = parts[2];
    var actual = sha256Hex_(salt + ':' + input);
    return { ok: safeEqual_(actual, expected), needsUpgrade: false };
  }

  // Legacy plaintext compatibility: auto-upgrades to salted hash on login
  var matches = safeEqual_(input, stored);
  return { ok: matches, needsUpgrade: matches };
}

function sha256Hex_(text) {
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  var hex = '';
  for (var i = 0; i < raw.length; i++) {
    var b = raw[i];
    if (b < 0) b += 256;
    var s = b.toString(16);
    if (s.length === 1) s = '0' + s;
    hex += s;
  }
  return hex;
}

function safeEqual_(a, b) {
  var strA = String(a || '');
  var strB = String(b || '');
  if (strA.length !== strB.length) return false;
  var diff = 0;
  for (var i = 0; i < strA.length; i++) {
    diff |= strA.charCodeAt(i) ^ strB.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Stateless HMAC-SHA256 session token management with revocation support
 */
function getSessionSecret_() {
  var props = PropertiesService.getScriptProperties();
  var secret = props.getProperty(PROP_SESSION_SECRET);
  if (!secret) {
    secret = Utilities.getUuid() + '-' + Utilities.getUuid();
    props.setProperty(PROP_SESSION_SECRET, secret);
  }
  return secret;
}

function signHmacHex_(payloadStr) {
  var raw = Utilities.computeHmacSha256Signature(payloadStr, getSessionSecret_());
  var hex = '';
  for (var i = 0; i < raw.length; i++) {
    var b = raw[i];
    if (b < 0) b += 256;
    var s = b.toString(16);
    if (s.length === 1) s = '0' + s;
    hex += s;
  }
  return hex;
}

function createSession_(username, role) {
  var payload = {
    u: username,
    r: role,
    exp: new Date().getTime() + (SESSION_TTL_SECONDS * 1000),
    jti: Utilities.getUuid()
  };
  var payloadB64 = Utilities.base64EncodeWebSafe(JSON.stringify(payload));
  var sig = signHmacHex_(payloadB64);
  return 'v1.' + payloadB64 + '.' + sig;
}

function requireAuth_(token) {
  var cleanToken = String(token || '').trim();
  if (!cleanToken) {
    throw new Error('Authentication required. Please sign in.');
  }
  var parts = cleanToken.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') {
    throw new Error('Session expired or invalid. Please sign in again.');
  }
  var payloadB64 = parts[1];
  var sig = parts[2];
  var expectedSig = signHmacHex_(payloadB64);
  if (!safeEqual_(sig, expectedSig)) {
    throw new Error('Invalid session signature. Please sign in again.');
  }
  var jsonStr = Utilities.newBlob(Utilities.base64DecodeWebSafe(payloadB64)).getDataAsString('UTF-8');
  var payload = JSON.parse(jsonStr);
  if (!payload || !payload.u || new Date().getTime() > Number(payload.exp || 0)) {
    throw new Error('Session expired. Please sign in again.');
  }
  if (payload.jti && CacheService.getScriptCache().get('revoked:' + payload.jti)) {
    throw new Error('Session has been signed out. Please sign in again.');
  }
  return { username: String(payload.u), role: String(payload.r || 'editor'), jti: String(payload.jti || '') };
}

function requireAdmin_(token) {
  var session = requireAuth_(token);
  if (session.role !== 'admin') {
    throw new Error('Admin permission required.');
  }
  return session;
}

function logoutSession(token) {
  try {
    var session = requireAuth_(token);
    if (session.jti) {
      CacheService.getScriptCache().put('revoked:' + session.jti, '1', SESSION_TTL_SECONDS);
    }
  } catch (ignore) {
    // Already expired or invalid
  }
  return { success: true };
}

/**
 * 1. Validate login credentials against "Credentials" tab and issue session token.
 */
function checkLogin(username, password) {
  var db = ensureDatabase_();
  var sheet = db.credSheet;
  var rows = sheet.getDataRange().getValues();
  var targetUser = String(username || '').trim();
  var targetPass = String(password || '');

  if (!targetUser || !targetPass) {
    return { valid: false };
  }

  for (var i = 1; i < rows.length; i++) {
    var rowUser = String(rows[i][0] || '').trim();
    var rowPass = String(rows[i][1] || '');
    var rawRole = String(rows[i][2] || '').trim().toLowerCase();
    var rowRole = rawRole === 'admin' || (!rawRole && rowUser.toLowerCase() === 'admin') ? 'admin' : 'editor';

    if (rowUser.toLowerCase() === targetUser.toLowerCase()) {
      var check = verifyPassword_(targetPass, rowPass);
      if (check.ok) {
        if (check.needsUpgrade) {
          sheet.getRange(i + 1, 2).setValue(hashPassword_(targetPass));
        }
        if (!rawRole) {
          sheet.getRange(i + 1, 3).setValue(rowRole);
        }
        var token = createSession_(rowUser, rowRole);
        return {
          valid: true,
          token: token,
          username: rowUser,
          role: rowRole
        };
      }
      return { valid: false };
    }
  }
  return { valid: false };
}

/**
 * 2. Read all rows from "Guides" tab (public read-only).
 */
function getGuides() {
  var db = ensureDatabase_();
  var sheet = db.guidesSheet;
  var rows = sheet.getDataRange().getValues();
  var guides = [];

  for (var i = 1; i < rows.length; i++) {
    var id = String(rows[i][0] || '').trim();
    var title = String(rows[i][1] || '').trim();
    var jsonData = String(rows[i][2] || '').trim();
    var dateVal = rows[i][3];

    if (!id && !title) {
      continue;
    }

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

/**
 * 3. Create or update a guide in "Guides" tab (requires signed-in admin or editor).
 */
function saveGuide(guideId, title, jsonData, token) {
  var session = requireAuth_(token);
  var db = ensureDatabase_();
  var sheet = db.guidesSheet;
  var rows = sheet.getDataRange().getValues();
  var finalId = String(guideId || '').trim() || 'guide-' + new Date().getTime();
  var cleanTitle = String(title || '').trim() || 'Untitled Guide';
  var cleanJson = typeof jsonData === 'string' ? jsonData : JSON.stringify(jsonData || []);
  var nowIso = new Date().toISOString();

  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === finalId) {
      sheet.getRange(i + 1, 1, 1, 5).setValues([[finalId, cleanTitle, cleanJson, nowIso, session.username]]);
      return { success: true, id: finalId, title: cleanTitle, date: nowIso };
    }
  }

  sheet.appendRow([finalId, cleanTitle, cleanJson, nowIso, session.username]);
  return { success: true, id: finalId, title: cleanTitle, date: nowIso };
}

/**
 * 4. Delete a guide row by ID (requires signed-in admin or editor).
 */
function deleteGuide(guideId, token) {
  requireAuth_(token);
  var db = ensureDatabase_();
  var sheet = db.guidesSheet;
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

/**
 * 5. Upload screenshot to Google Drive folder (requires signed-in admin or editor).
 */
function uploadImageToDrive(base64Data, fileName, token) {
  requireAuth_(token);
  if (!base64Data) {
    throw new Error('No image data provided.');
  }

  var mimeType = 'image/png';
  var rawBase64 = String(base64Data);
  var dataUriMatch = rawBase64.match(/^data:([^;]+);base64,(.+)$/);
  if (dataUriMatch) {
    mimeType = dataUriMatch[1];
    rawBase64 = dataUriMatch[2];
  }

  var bytes = Utilities.base64Decode(rawBase64);
  var safeName = String(fileName || 'screenshot-' + new Date().getTime() + '.png');
  var blob = Utilities.newBlob(bytes, mimeType, safeName);
  var folder = ensureDriveFolder_();
  var file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  return 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w2000';
}

function extractDriveFileId_(rawUrl) {
  var str = String(rawUrl || '').trim();
  if (!str) return '';
  var idParam = str.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (idParam && idParam[1]) return idParam[1];
  var pathMatch = str.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
  if (pathMatch && pathMatch[1]) return pathMatch[1];
  return '';
}

/**
 * 5b. Read a Drive image as a data URI for CORS-free client annotation flattening.
 */
function getImageBase64(imageUrl, token) {
  requireAuth_(token);
  var fileId = extractDriveFileId_(imageUrl);
  if (!fileId) {
    throw new Error('Invalid Google Drive image URL.');
  }
  var file = DriveApp.getFileById(fileId);
  var blob = file.getBlob();
  var mimeType = blob.getContentType() || 'image/png';
  return 'data:' + mimeType + ';base64,' + Utilities.base64Encode(blob.getBytes());
}

/**
 * 5c. Move an outdated annotated screenshot copy inside the screenshots folder to Trash.
 */
function trashDriveFile(fileUrl, token) {
  requireAuth_(token);
  var fileId = extractDriveFileId_(fileUrl);
  if (!fileId) return { success: false };
  try {
    var folder = ensureDriveFolder_();
    var folderId = folder.getId();
    var file = DriveApp.getFileById(fileId);
    var parents = file.getParents();
    var inScreenshotsFolder = false;
    while (parents.hasNext()) {
      if (parents.next().getId() === folderId) {
        inScreenshotsFolder = true;
        break;
      }
    }
    if (!inScreenshotsFolder) {
      return { success: false };
    }
    file.setTrashed(true);
    return { success: true, id: fileId };
  } catch (ignore) {
    return { success: false };
  }
}

/**
 * 6. Change own password (available to signed-in admin or editor).
 */
function changePassword(currentPassword, newPassword, token) {
  var session = requireAuth_(token);
  var curr = String(currentPassword || '');
  var next = String(newPassword || '');

  if (next.length < 6) {
    throw new Error('New password must be at least 6 characters.');
  }

  var db = ensureDatabase_();
  var sheet = db.credSheet;
  var rows = sheet.getDataRange().getValues();

  for (var i = 1; i < rows.length; i++) {
    var rowUser = String(rows[i][0] || '').trim();
    if (rowUser.toLowerCase() === session.username.toLowerCase()) {
      var check = verifyPassword_(curr, String(rows[i][1] || ''));
      if (!check.ok) {
        throw new Error('Current password is incorrect.');
      }
      sheet.getRange(i + 1, 2).setValue(hashPassword_(next));
      return { success: true, username: rowUser };
    }
  }
  throw new Error('Account record not found.');
}

/**
 * 7. List all accounts (ADMIN ONLY — never returns passwords/hashes).
 */
function listUsers(token) {
  requireAdmin_(token);
  var db = ensureDatabase_();
  var rows = db.credSheet.getDataRange().getValues();
  var users = [];

  for (var i = 1; i < rows.length; i++) {
    var uname = String(rows[i][0] || '').trim();
    if (!uname) continue;
    var rawRole = String(rows[i][2] || '').trim().toLowerCase();
    var role = rawRole === 'admin' || (!rawRole && uname.toLowerCase() === 'admin') ? 'admin' : 'editor';
    var createdAt = rows[i][3] instanceof Date ? rows[i][3].toISOString() : String(rows[i][3] || '');
    var createdBy = String(rows[i][4] || '').trim();
    users.push({
      username: uname,
      role: role,
      createdAt: createdAt,
      createdBy: createdBy || 'system'
    });
  }
  return users;
}

/**
 * 8. Create a new Editor (or Admin) account (ADMIN ONLY).
 */
function createEditor(newUsername, newPassword, role, token) {
  var session = requireAdmin_(token);
  var cleanUser = String(newUsername || '').trim();
  var cleanPass = String(newPassword || '');
  var cleanRole = String(role || 'editor').trim().toLowerCase() === 'admin' ? 'admin' : 'editor';

  if (!cleanUser || !/^[a-zA-Z0-9._-]{3,40}$/.test(cleanUser)) {
    throw new Error('Username must be 3-40 characters (letters, numbers, dot, underscore, hyphen).');
  }
  if (cleanPass.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }

  var db = ensureDatabase_();
  var sheet = db.credSheet;
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim().toLowerCase() === cleanUser.toLowerCase()) {
      throw new Error('Username "' + cleanUser + '" already exists.');
    }
  }

  var nowIso = new Date().toISOString();
  sheet.appendRow([cleanUser, hashPassword_(cleanPass), cleanRole, nowIso, session.username]);

  return {
    success: true,
    user: {
      username: cleanUser,
      role: cleanRole,
      createdAt: nowIso,
      createdBy: session.username
    }
  };
}

/**
 * 9. Reset any user's password (ADMIN ONLY).
 */
function adminResetUserPassword(targetUsername, newPassword, token) {
  requireAdmin_(token);
  var cleanTarget = String(targetUsername || '').trim();
  var nextPass = String(newPassword || '');
  if (nextPass.length < 6) {
    throw new Error('New password must be at least 6 characters.');
  }

  var db = ensureDatabase_();
  var sheet = db.credSheet;
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    var rowUser = String(rows[i][0] || '').trim();
    if (rowUser.toLowerCase() === cleanTarget.toLowerCase()) {
      sheet.getRange(i + 1, 2).setValue(hashPassword_(nextPass));
      return { success: true, username: rowUser };
    }
  }
  throw new Error('User not found.');
}

/**
 * 10. Delete an editor/user account (ADMIN ONLY).
 */
function deleteUser(targetUsername, token) {
  var session = requireAdmin_(token);
  var cleanTarget = String(targetUsername || '').trim();
  if (!cleanTarget) throw new Error('Username is required.');
  if (cleanTarget.toLowerCase() === session.username.toLowerCase()) {
    throw new Error('You cannot delete your own currently signed-in admin account.');
  }

  var db = ensureDatabase_();
  var sheet = db.credSheet;
  var rows = sheet.getDataRange().getValues();

  // Ensure at least one admin always remains
  var adminCount = 0;
  var targetRow = -1;
  var targetRole = 'editor';

  for (var i = 1; i < rows.length; i++) {
    var rowUser = String(rows[i][0] || '').trim();
    var rawRole = String(rows[i][2] || '').trim().toLowerCase();
    var rowRole = rawRole === 'admin' || (!rawRole && rowUser.toLowerCase() === 'admin') ? 'admin' : 'editor';
    if (rowRole === 'admin') adminCount++;
    if (rowUser.toLowerCase() === cleanTarget.toLowerCase()) {
      targetRow = i + 1;
      targetRole = rowRole;
    }
  }

  if (targetRow === -1) {
    throw new Error('User not found.');
  }
  if (targetRole === 'admin' && adminCount <= 1) {
    throw new Error('Cannot delete the last remaining admin account.');
  }

  sheet.deleteRow(targetRow);
  return { success: true, username: cleanTarget };
}

/**
 * 11. Auto-create/verify Google Sheet DB + Drive Folder and return full sync status (ADMIN ONLY).
 */
function syncDatabase(token) {
  requireAdmin_(token);
  var db = ensureDatabase_();
  var folder = ensureDriveFolder_();
  var guides = getGuides();
  var userCount = Math.max(0, db.credSheet.getLastRow() - 1);

  return {
    success: true,
    createdNewSheet: db.createdNewSheet,
    spreadsheetId: db.spreadsheet.getId(),
    spreadsheetUrl: db.spreadsheet.getUrl(),
    spreadsheetName: db.spreadsheet.getName(),
    folderId: folder.getId(),
    folderUrl: folder.getUrl(),
    guideCount: guides.length,
    userCount: userCount,
    syncedAt: new Date().toISOString(),
    guides: guides
  };
}

function getDatabaseStatus(token) {
  return syncDatabase(token);
}
