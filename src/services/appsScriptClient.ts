import {getIndexHtmlSource, GuideStep, SavedGuide} from '../utils/appsScriptTemplates';

export type UserRole = 'admin' | 'editor';

export interface AuthSession {
  valid: boolean;
  token?: string;
  username?: string;
  role?: UserRole;
}

export interface EditorAccount {
  username: string;
  role: UserRole;
  createdAt: string;
  createdBy: string;
}

export interface DatabaseSyncStatus {
  success: boolean;
  createdNewSheet: boolean;
  spreadsheetId: string;
  spreadsheetUrl: string;
  spreadsheetName: string;
  folderId: string;
  folderUrl: string;
  guideCount: number;
  userCount: number;
  syncedAt: string;
  guides?: SheetGuideRow[];
}

export interface SheetGuideRow {
  id: string;
  title: string;
  jsonData: string;
  date: string;
}

interface GoogleScriptRunBuilder {
  withSuccessHandler: <T>(callback: (result: T) => void) => GoogleScriptRunBuilder;
  withFailureHandler: (callback: (error: Error) => void) => GoogleScriptRunBuilder;
  checkLogin: (username: string, password: string) => void;
  logoutSession: (token: string) => void;
  getGuides: () => void;
  saveGuide: (guideId: string | null, title: string, jsonData: string, token: string) => void;
  deleteGuide: (guideId: string, token: string) => void;
  uploadImageToDrive: (base64Data: string, fileName: string, token: string) => void;
  changePassword: (currentPassword: string, newPassword: string, token: string) => void;
  listUsers: (token: string) => void;
  createEditor: (username: string, password: string, role: UserRole, token: string) => void;
  adminResetUserPassword: (username: string, newPassword: string, token: string) => void;
  deleteUser: (username: string, token: string) => void;
  syncDatabase: (token: string) => void;
}

declare global {
  interface Window {
    google?: {
      script?: {
        run?: GoogleScriptRunBuilder;
      };
    };
  }
}

const ENV_APPS_SCRIPT_URL = String(import.meta.env.VITE_APPS_SCRIPT_URL || '').trim();
let runtimeEndpointUrl = ENV_APPS_SCRIPT_URL;

export function hasAppsScriptRuntime(): boolean {
  return typeof window !== 'undefined' && Boolean(window.google?.script?.run);
}

export function getSyncEndpointUrl(): string {
  return runtimeEndpointUrl;
}

export function hasEnvSyncEndpoint(): boolean {
  return Boolean(ENV_APPS_SCRIPT_URL);
}

export function setRuntimeSyncEndpointUrl(url: string): void {
  runtimeEndpointUrl = url.trim();
}

export function isAppsScriptHosted(): boolean {
  return hasAppsScriptRuntime() || Boolean(runtimeEndpointUrl);
}

export function isRemoteSyncConnected(): boolean {
  return Boolean(runtimeEndpointUrl) && !hasAppsScriptRuntime();
}

// In-memory preview store used ONLY when running without Apps Script HtmlService
// and without a configured VITE_APPS_SCRIPT_URL endpoint.
interface MemoryUserRecord {
  username: string;
  password: string;
  role: UserRole;
  createdAt: string;
  createdBy: string;
}

let memoryUsers: MemoryUserRecord[] = [
  {
    username: 'admin',
    password: 'admin123',
    role: 'admin',
    createdAt: new Date().toISOString(),
    createdBy: 'system',
  },
];

let memoryTokens: Record<string, {username: string; role: UserRole}> = {};

let memoryGuides: SheetGuideRow[] = [
  {
    id: 'guide-starter-network',
    title: 'How to Troubleshoot Network Connectivity',
    jsonData: JSON.stringify([
      {
        id: 'step-seed-1',
        title: 'Step 1: Verify Physical Link & Adapter',
        instructions:
          'Confirm the Ethernet patch cable or corporate Wi-Fi profile is active before testing external destinations.',
        imageSrc: null,
        imageName: '',
        imgWidth: 1600,
        imgHeight: 900,
        arrows: [],
        markers: [],
        shapes: [],
      },
      {
        id: 'step-seed-2',
        title: 'Step 2: Flush Local DNS Cache',
        instructions:
          'Open a terminal window, run ipconfig /flushdns, and reload the Metrio internal portal.',
        imageSrc: null,
        imageName: '',
        imgWidth: 1600,
        imgHeight: 900,
        arrows: [],
        markers: [],
        shapes: [],
      },
    ]),
    date: new Date().toISOString(),
  },
];

function parseGuideRows(rows: SheetGuideRow[]): SavedGuide[] {
  return (rows || []).map((row) => {
    let parsedSteps: GuideStep[] = [];
    try {
      const rawSteps = JSON.parse(row.jsonData || '[]');
      if (Array.isArray(rawSteps)) {
        parsedSteps = rawSteps;
      }
    } catch {
      parsedSteps = [];
    }
    return {
      id: row.id,
      title: row.title || 'Untitled Guide',
      createdAt: row.date || new Date().toISOString(),
      updatedAt: row.date || new Date().toISOString(),
      steps: parsedSteps,
    };
  });
}

async function callRemotePost<T>(action: string, payload: Record<string, unknown>): Promise<T> {
  if (!runtimeEndpointUrl) {
    throw new Error('Apps Script Web App URL is not configured.');
  }
  const response = await fetch(runtimeEndpointUrl, {
    method: 'POST',
    // Use text/plain to keep CORS a simple request (Apps Script does not serve OPTIONS preflight)
    headers: {'Content-Type': 'text/plain;charset=utf-8'},
    body: JSON.stringify({action, ...payload}),
  });
  if (!response.ok) {
    throw new Error(`Apps Script HTTP error (${response.status})`);
  }
  const json = (await response.json()) as {ok: boolean; data?: T; error?: string};
  if (!json.ok) {
    throw new Error(json.error || 'Apps Script request failed.');
  }
  return json.data as T;
}

async function callRemoteGetGuides(): Promise<SheetGuideRow[]> {
  if (!runtimeEndpointUrl) {
    throw new Error('Apps Script Web App URL is not configured.');
  }
  const sep = runtimeEndpointUrl.includes('?') ? '&' : '?';
  const response = await fetch(`${runtimeEndpointUrl}${sep}action=guides`);
  if (!response.ok) {
    throw new Error(`Apps Script HTTP error (${response.status})`);
  }
  const json = (await response.json()) as {ok: boolean; guides?: SheetGuideRow[]; error?: string};
  if (!json.ok) {
    throw new Error(json.error || 'Failed to read guides from Google Sheets.');
  }
  return json.guides || [];
}

function requireMemorySession(token: string): {username: string; role: UserRole} {
  const sess = memoryTokens[token];
  if (!sess) {
    throw new Error('Session expired or invalid. Please sign in again.');
  }
  return sess;
}

function requireMemoryAdmin(token: string): {username: string; role: UserRole} {
  const sess = requireMemorySession(token);
  if (sess.role !== 'admin') {
    throw new Error('Admin permission required.');
  }
  return sess;
}

export async function checkLogin(username: string, password: string): Promise<AuthSession> {
  if (hasAppsScriptRuntime()) {
    return new Promise((resolve, reject) => {
      window.google!.script!.run!
        .withSuccessHandler<AuthSession | boolean>((res) => {
          if (typeof res === 'boolean') {
            resolve({valid: res, username, role: 'admin', token: 'gas-session'});
          } else {
            resolve(res);
          }
        })
        .withFailureHandler((err) => reject(err))
        .checkLogin(username, password);
    });
  }

  if (runtimeEndpointUrl) {
    return callRemotePost<AuthSession>('login', {username, password});
  }

  const target = username.trim().toLowerCase();
  const user = memoryUsers.find(
    (u) => u.username.toLowerCase() === target && u.password === password,
  );
  if (!user) {
    return {valid: false};
  }
  const token = `mem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  memoryTokens[token] = {username: user.username, role: user.role};
  return {valid: true, token, username: user.username, role: user.role};
}

export async function logoutSession(token: string): Promise<void> {
  if (!token) return;
  if (hasAppsScriptRuntime()) {
    return new Promise((resolve) => {
      window.google!.script!.run!
        .withSuccessHandler(() => resolve())
        .withFailureHandler(() => resolve())
        .logoutSession(token);
    });
  }
  if (runtimeEndpointUrl) {
    await callRemotePost('logout', {token}).catch(() => undefined);
    return;
  }
  delete memoryTokens[token];
}

export async function getGuides(): Promise<SavedGuide[]> {
  if (hasAppsScriptRuntime()) {
    return new Promise((resolve, reject) => {
      window.google!.script!.run!
        .withSuccessHandler<SheetGuideRow[]>((rows) => resolve(parseGuideRows(rows)))
        .withFailureHandler((err) => reject(err))
        .getGuides();
    });
  }

  if (runtimeEndpointUrl) {
    const rows = await callRemoteGetGuides();
    return parseGuideRows(rows);
  }

  return parseGuideRows(memoryGuides);
}

export async function saveGuide(
  guideId: string | null,
  title: string,
  steps: GuideStep[],
  token: string,
): Promise<{success: boolean; id: string; date: string}> {
  const cleanJson = JSON.stringify(steps);

  if (hasAppsScriptRuntime()) {
    return new Promise((resolve, reject) => {
      window.google!.script!.run!
        .withSuccessHandler<{success: boolean; id: string; date: string}>((res) => resolve(res))
        .withFailureHandler((err) => reject(err))
        .saveGuide(guideId, title, cleanJson, token);
    });
  }

  if (runtimeEndpointUrl) {
    return callRemotePost('saveGuide', {guideId, title, jsonData: cleanJson, token});
  }

  requireMemorySession(token);
  const finalId = guideId || `guide-${Date.now()}`;
  const nowIso = new Date().toISOString();
  const existingIdx = memoryGuides.findIndex((g) => g.id === finalId);
  const row: SheetGuideRow = {
    id: finalId,
    title: title.trim() || 'Untitled Guide',
    jsonData: cleanJson,
    date: nowIso,
  };

  if (existingIdx >= 0) {
    memoryGuides = memoryGuides.map((g, i) => (i === existingIdx ? row : g));
  } else {
    memoryGuides = [row, ...memoryGuides];
  }

  return {success: true, id: finalId, date: nowIso};
}

export async function deleteGuide(
  guideId: string,
  token: string,
): Promise<{success: boolean; id: string}> {
  if (hasAppsScriptRuntime()) {
    return new Promise((resolve, reject) => {
      window.google!.script!.run!
        .withSuccessHandler<{success: boolean; id: string}>((res) => resolve(res))
        .withFailureHandler((err) => reject(err))
        .deleteGuide(guideId, token);
    });
  }

  if (runtimeEndpointUrl) {
    return callRemotePost('deleteGuide', {guideId, token});
  }

  requireMemorySession(token);
  memoryGuides = memoryGuides.filter((g) => g.id !== guideId);
  return {success: true, id: guideId};
}

export async function uploadImageToDrive(
  base64Data: string,
  fileName: string,
  token: string,
): Promise<string> {
  if (hasAppsScriptRuntime()) {
    return new Promise((resolve, reject) => {
      window.google!.script!.run!
        .withSuccessHandler<string>((driveUrl) => resolve(driveUrl))
        .withFailureHandler((err) => reject(err))
        .uploadImageToDrive(base64Data, fileName, token);
    });
  }

  if (runtimeEndpointUrl) {
    return callRemotePost<string>('uploadImage', {base64Data, fileName, token});
  }

  requireMemorySession(token);
  return base64Data;
}

export async function changeOwnPassword(
  currentPassword: string,
  newPassword: string,
  token: string,
): Promise<{success: boolean; username: string}> {
  if (hasAppsScriptRuntime()) {
    return new Promise((resolve, reject) => {
      window.google!.script!.run!
        .withSuccessHandler<{success: boolean; username: string}>((res) => resolve(res))
        .withFailureHandler((err) => reject(err))
        .changePassword(currentPassword, newPassword, token);
    });
  }

  if (runtimeEndpointUrl) {
    return callRemotePost('changePassword', {currentPassword, newPassword, token});
  }

  const sess = requireMemorySession(token);
  if (newPassword.length < 6) {
    throw new Error('New password must be at least 6 characters.');
  }
  const idx = memoryUsers.findIndex(
    (u) => u.username.toLowerCase() === sess.username.toLowerCase(),
  );
  if (idx < 0 || memoryUsers[idx].password !== currentPassword) {
    throw new Error('Current password is incorrect.');
  }
  memoryUsers = memoryUsers.map((u, i) => (i === idx ? {...u, password: newPassword} : u));
  return {success: true, username: sess.username};
}

export async function listUsers(token: string): Promise<EditorAccount[]> {
  if (hasAppsScriptRuntime()) {
    return new Promise((resolve, reject) => {
      window.google!.script!.run!
        .withSuccessHandler<EditorAccount[]>((rows) => resolve(rows))
        .withFailureHandler((err) => reject(err))
        .listUsers(token);
    });
  }

  if (runtimeEndpointUrl) {
    return callRemotePost('listUsers', {token});
  }

  requireMemoryAdmin(token);
  return memoryUsers.map(({username, role, createdAt, createdBy}) => ({
    username,
    role,
    createdAt,
    createdBy,
  }));
}

export async function createEditorAccount(
  username: string,
  password: string,
  role: UserRole,
  token: string,
): Promise<{success: boolean; user: EditorAccount}> {
  if (hasAppsScriptRuntime()) {
    return new Promise((resolve, reject) => {
      window.google!.script!.run!
        .withSuccessHandler<{success: boolean; user: EditorAccount}>((res) => resolve(res))
        .withFailureHandler((err) => reject(err))
        .createEditor(username, password, role, token);
    });
  }

  if (runtimeEndpointUrl) {
    return callRemotePost('createEditor', {username, password, role, token});
  }

  const sess = requireMemoryAdmin(token);
  const cleanUser = username.trim();
  if (!/^[a-zA-Z0-9._-]{3,40}$/.test(cleanUser)) {
    throw new Error('Username must be 3-40 characters (letters, numbers, dot, underscore, hyphen).');
  }
  if (password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }
  if (memoryUsers.some((u) => u.username.toLowerCase() === cleanUser.toLowerCase())) {
    throw new Error(`Username "${cleanUser}" already exists.`);
  }
  const record: MemoryUserRecord = {
    username: cleanUser,
    password,
    role,
    createdAt: new Date().toISOString(),
    createdBy: sess.username,
  };
  memoryUsers = [...memoryUsers, record];
  return {
    success: true,
    user: {
      username: record.username,
      role: record.role,
      createdAt: record.createdAt,
      createdBy: record.createdBy,
    },
  };
}

export async function adminResetPassword(
  username: string,
  newPassword: string,
  token: string,
): Promise<{success: boolean; username: string}> {
  if (hasAppsScriptRuntime()) {
    return new Promise((resolve, reject) => {
      window.google!.script!.run!
        .withSuccessHandler<{success: boolean; username: string}>((res) => resolve(res))
        .withFailureHandler((err) => reject(err))
        .adminResetUserPassword(username, newPassword, token);
    });
  }

  if (runtimeEndpointUrl) {
    return callRemotePost('resetPassword', {username, newPassword, token});
  }

  requireMemoryAdmin(token);
  if (newPassword.length < 6) {
    throw new Error('New password must be at least 6 characters.');
  }
  const idx = memoryUsers.findIndex((u) => u.username.toLowerCase() === username.toLowerCase());
  if (idx < 0) throw new Error('User not found.');
  memoryUsers = memoryUsers.map((u, i) => (i === idx ? {...u, password: newPassword} : u));
  return {success: true, username: memoryUsers[idx].username};
}

export async function deleteEditorAccount(
  username: string,
  token: string,
): Promise<{success: boolean; username: string}> {
  if (hasAppsScriptRuntime()) {
    return new Promise((resolve, reject) => {
      window.google!.script!.run!
        .withSuccessHandler<{success: boolean; username: string}>((res) => resolve(res))
        .withFailureHandler((err) => reject(err))
        .deleteUser(username, token);
    });
  }

  if (runtimeEndpointUrl) {
    return callRemotePost('deleteUser', {username, token});
  }

  const sess = requireMemoryAdmin(token);
  if (username.toLowerCase() === sess.username.toLowerCase()) {
    throw new Error('You cannot delete your own currently signed-in admin account.');
  }
  const target = memoryUsers.find((u) => u.username.toLowerCase() === username.toLowerCase());
  if (!target) throw new Error('User not found.');
  const adminCount = memoryUsers.filter((u) => u.role === 'admin').length;
  if (target.role === 'admin' && adminCount <= 1) {
    throw new Error('Cannot delete the last remaining admin account.');
  }
  memoryUsers = memoryUsers.filter((u) => u.username.toLowerCase() !== username.toLowerCase());
  return {success: true, username};
}

export async function autoCreateAndSyncDatabase(token: string): Promise<DatabaseSyncStatus> {
  if (hasAppsScriptRuntime()) {
    return new Promise((resolve, reject) => {
      window.google!.script!.run!
        .withSuccessHandler<DatabaseSyncStatus>((res) => resolve(res))
        .withFailureHandler((err) => reject(err))
        .syncDatabase(token);
    });
  }

  if (runtimeEndpointUrl) {
    return callRemotePost<DatabaseSyncStatus>('syncDatabase', {token});
  }

  requireMemoryAdmin(token);
  throw new Error(
    'Connect your deployed Google Apps Script Web App (/exec) URL above or deploy Code.gs first to auto-create the Google Sheet database.',
  );
}

export {getIndexHtmlSource};
