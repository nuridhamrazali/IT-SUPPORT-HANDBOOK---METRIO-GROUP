/**
 * ============================================================================
 * Metrio Group IT — Knowledge Base & Guide Creator (Google Apps Script Backend)
 * ============================================================================
 *
 * HOW TO DEPLOY THIS GOOGLE APPS SCRIPT WEB APP:
 *
 * 1. CREATE THE GOOGLE SHEET:
 *    - Create a new Google Sheet in Google Drive.
 *    - Rename the first tab to: Credentials
 *      Row 1 headers: Username | Password
 *      Row 2 example: admin    | admin123
 *    - Create a second tab named: Guides
 *      Row 1 headers: ID | Title | JSON_Data | Date
 *
 * 2. CREATE A GOOGLE DRIVE FOLDER FOR SCREENSHOTS:
 *    - Create a folder in Google Drive (e.g. "Metrio IT Guide Screenshots").
 *    - Copy the folder ID from its URL:
 *      https://drive.google.com/drive/folders/<THIS_IS_THE_FOLDER_ID>
 *    - Paste it into DRIVE_FOLDER_ID below.
 *
 * 3. PASTE FILES INTO APPS SCRIPT:
 *    - From your Google Sheet, click Extensions > Apps Script.
 *    - Replace the contents of Code.gs with this entire file.
 *    - Click "+" next to Files > HTML, name it "Index" (creates Index.html),
 *      and paste the complete Index.html frontend code into it.
 *
 * 4. DEPLOY AS A WEB APP:
 *    - Click Deploy > New deployment.
 *    - Select type: Web app.
 *    - Execute as: Me (your Google account with Sheet & Drive access).
 *    - Who has access: Anyone (or Anyone within your Google Workspace org).
 *    - Click Deploy, authorize permissions, and open the Web App URL!
 *    - Because Index.html is served directly by doGet() via HtmlService,
 *      google.script.run automatically links the HTML to these functions.
 * ============================================================================
 */

// Optional: If this script is NOT bound directly to the Sheet, paste the Sheet ID here.
var SPREADSHEET_ID = '';

// Required for screenshot uploads: Paste your Google Drive Folder ID here.
var DRIVE_FOLDER_ID = 'PASTE_YOUR_GOOGLE_DRIVE_FOLDER_ID_HERE';

var CREDENTIALS_TAB = 'Credentials';
var GUIDES_TAB = 'Guides';

/**
 * Serves Index.html when the deployed Web App URL is opened.
 */
function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Metrio Group IT — Knowledge Base & Guide Editor')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * Helper to open the target Google Sheet and fetch a tab by name.
 */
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

/**
 * 1. Validate login credentials against the "Credentials" tab.
 * Columns: A = Username, B = Password
 */
function checkLogin(username, password) {
  var sheet = getSheet_(CREDENTIALS_TAB);
  var rows = sheet.getDataRange().getValues();
  var targetUser = String(username || '').trim();
  var targetPass = String(password || '');

  if (!targetUser || !targetPass) {
    return false;
  }

  for (var i = 1; i < rows.length; i++) {
    var rowUser = String(rows[i][0] || '').trim();
    var rowPass = String(rows[i][1] || '');
    if (rowUser === targetUser && rowPass === targetPass) {
      return true;
    }
  }
  return false;
}

/**
 * 2. Read all rows from the "Guides" tab for the Public Portal and Admin Dashboard.
 * Columns: A = ID, B = Title, C = JSON_Data, D = Date
 */
function getGuides() {
  var sheet = getSheet_(GUIDES_TAB);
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

  // Return newest guides first
  guides.reverse();
  return guides;
}

/**
 * 3. Append a new row or update an existing row in the "Guides" tab.
 * Columns: A = ID, B = Title, C = JSON_Data, D = Date
 */
function saveGuide(guideId, title, jsonData) {
  var sheet = getSheet_(GUIDES_TAB);
  var rows = sheet.getDataRange().getValues();
  var finalId = String(guideId || '').trim() || 'guide-' + new Date().getTime();
  var cleanTitle = String(title || '').trim() || 'Untitled Guide';
  var cleanJson = typeof jsonData === 'string' ? jsonData : JSON.stringify(jsonData || []);
  var nowIso = new Date().toISOString();

  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === finalId) {
      var rowNumber = i + 1;
      sheet.getRange(rowNumber, 1, 1, 4).setValues([[finalId, cleanTitle, cleanJson, nowIso]]);
      return {
        success: true,
        id: finalId,
        title: cleanTitle,
        date: nowIso
      };
    }
  }

  sheet.appendRow([finalId, cleanTitle, cleanJson, nowIso]);
  return {
    success: true,
    id: finalId,
    title: cleanTitle,
    date: nowIso
  };
}

/**
 * Optional helper: Delete a guide row by ID from the "Guides" tab.
 */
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

/**
 * 4. Decode Base64 image data, save it to Google Drive, and return a shareable image URL.
 */
function uploadImageToDrive(base64Data, fileName) {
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

  var folder = (DRIVE_FOLDER_ID && DRIVE_FOLDER_ID !== 'PASTE_YOUR_GOOGLE_DRIVE_FOLDER_ID_HERE')
    ? DriveApp.getFolderById(DRIVE_FOLDER_ID)
    : DriveApp.getRootFolder();

  var file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  // Direct high-resolution thumbnail URL that renders reliably inside <img> tags
  return 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w2000';
}
