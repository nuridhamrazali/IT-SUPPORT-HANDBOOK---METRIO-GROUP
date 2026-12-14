import {FormEvent, useCallback, useEffect, useState} from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Database,
  ExternalLink,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  adminResetPassword,
  autoCreateAndSyncDatabase,
  buildShareablePortalUrl,
  changeOwnPassword,
  checkLogin,
  createEditorAccount,
  DatabaseSyncStatus,
  deleteEditorAccount,
  EditorAccount,
  getPendingLocalGuides,
  getSyncEndpointUrl,
  hasAppsScriptRuntime,
  hasEnvSyncEndpoint,
  isMemoryPreviewToken,
  listUsers,
  saveGuide,
  setRuntimeSyncEndpointUrl,
  testSyncConnection,
  uploadImageToDrive,
  UserRole,
  validateAppsScriptExecUrl,
} from '../services/appsScriptClient';
import {getStepImages, syncStepPrimaryImage} from '../utils/appsScriptTemplates';
import {formatDateDDMonthYYYY} from '../utils/dateFormat';

interface AdminSettingsPanelProps {
  username: string;
  role: UserRole;
  token: string;
  onBackToGuides: () => void;
  onGuidesSynced: () => Promise<void>;
  onSessionUpgraded: (session: {username: string; role: UserRole; token: string}) => void;
}

export function AdminSettingsPanel({
  username,
  role,
  token,
  onBackToGuides,
  onGuidesSynced,
  onSessionUpgraded,
}: AdminSettingsPanelProps) {
  const isAdminRole = role === 'admin';

  // Change own password
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwFeedback, setPwFeedback] = useState<{type: 'ok' | 'err'; text: string} | null>(null);

  // Google Sheet Auto-Create & Sync (Admin only)
  const [endpointInput, setEndpointInput] = useState(() => getSyncEndpointUrl());
  const [sheetAuthUser, setSheetAuthUser] = useState(username);
  const [sheetAuthPass, setSheetAuthPass] = useState('');
  const [testingConn, setTestingConn] = useState(false);
  const [syncingDb, setSyncingDb] = useState(false);
  const [syncStatus, setSyncStatus] = useState<DatabaseSyncStatus | null>(null);
  const [copiedPortalLink, setCopiedPortalLink] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<{type: 'ok' | 'err'; text: string} | null>(
    null,
  );

  // Editor Account Management (Admin only)
  const [users, setUsers] = useState<EditorAccount[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersError, setUsersError] = useState('');
  const [newEditorUser, setNewEditorUser] = useState('');
  const [newEditorPass, setNewEditorPass] = useState('');
  const [newEditorRole, setNewEditorRole] = useState<UserRole>('editor');
  const [creatingEditor, setCreatingEditor] = useState(false);
  const [editorFeedback, setEditorFeedback] = useState<{type: 'ok' | 'err'; text: string} | null>(
    null,
  );
  const [resetTarget, setResetTarget] = useState<string | null>(null);
  const [resetPassValue, setResetPassValue] = useState('');
  const [busyUser, setBusyUser] = useState<string | null>(null);

  const loadUsers = useCallback(
    async (overrideToken?: string) => {
      const activeToken = overrideToken || token;
      if (!isAdminRole || !activeToken) return;
      setUsersLoading(true);
      setUsersError('');
      try {
        const list = await listUsers(activeToken);
        setUsers(list);
      } catch (err) {
        setUsersError(err instanceof Error ? err.message : 'Unable to load accounts.');
      } finally {
        setUsersLoading(false);
      }
    },
    [isAdminRole, token],
  );

  useEffect(() => {
    if (isAdminRole) {
      void loadUsers();
    }
  }, [isAdminRole, loadUsers]);

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setPwFeedback(null);

    if (newPassword.length < 6) {
      setPwFeedback({type: 'err', text: 'New password must be at least 6 characters.'});
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwFeedback({type: 'err', text: 'New passwords do not match.'});
      return;
    }

    setPwSaving(true);
    try {
      await changeOwnPassword(currentPassword, newPassword, token);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwFeedback({type: 'ok', text: 'Password updated successfully.'});
    } catch (err) {
      setPwFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to update password.',
      });
    } finally {
      setPwSaving(false);
    }
  }

  async function handleTestConnection() {
    setSyncFeedback(null);
    const trimmed = endpointInput.trim();
    const urlError = validateAppsScriptExecUrl(trimmed);
    if (urlError) {
      setSyncFeedback({type: 'err', text: urlError});
      return;
    }
    setTestingConn(true);
    try {
      await testSyncConnection(trimmed);
      setRuntimeSyncEndpointUrl(trimmed);
      setSyncFeedback({
        type: 'ok',
        text: 'Connected to Apps Script Web App. Enter your Sheet Admin password below and click Auto-Create & Sync Google Sheet.',
      });
    } catch (err) {
      setSyncFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Connection test failed.',
      });
    } finally {
      setTestingConn(false);
    }
  }

  async function handleConnectAndSyncDb() {
    setSyncFeedback(null);
    let activeToken = token;
    const pendingLocal = getPendingLocalGuides();

    if (!hasAppsScriptRuntime()) {
      const trimmed = endpointInput.trim();
      const urlError = validateAppsScriptExecUrl(trimmed);
      if (urlError) {
        setSyncFeedback({type: 'err', text: urlError});
        return;
      }

      setSyncingDb(true);
      try {
        await testSyncConnection(trimmed);
        setRuntimeSyncEndpointUrl(trimmed);

        if (isMemoryPreviewToken(activeToken)) {
          const authUserTrimmed = sheetAuthUser.trim();
          if (!authUserTrimmed || !sheetAuthPass) {
            setSyncingDb(false);
            setSyncFeedback({
              type: 'err',
              text: 'Enter your Google Sheet Admin password below (default: admin123 on a new Sheet) to authorize sync.',
            });
            return;
          }
          const loginRes = await checkLogin(authUserTrimmed, sheetAuthPass);
          if (!loginRes.valid || !loginRes.token) {
            setSyncingDb(false);
            setSyncFeedback({
              type: 'err',
              text: 'Sheet Admin username or password did not match the Credentials tab.',
            });
            return;
          }
          if (loginRes.role !== 'admin') {
            setSyncingDb(false);
            setSyncFeedback({
              type: 'err',
              text: 'This account has Editor permission. Admin permission is required to sync or create the database.',
            });
            return;
          }
          activeToken = loginRes.token;
          setSheetAuthPass('');
          onSessionUpgraded({
            username: loginRes.username || authUserTrimmed,
            role: 'admin',
            token: activeToken,
          });
        }
      } catch (err) {
        setSyncingDb(false);
        setSyncFeedback({
          type: 'err',
          text: err instanceof Error ? err.message : 'Failed to connect to Apps Script Web App.',
        });
        return;
      }
    } else {
      setSyncingDb(true);
    }

    try {
      let status = await autoCreateAndSyncDatabase(activeToken);
      const existingIds = new Set((status.guides || []).map((g) => g.id));
      const unsyncedGuides = pendingLocal.filter((g) => !existingIds.has(g.id));

      let pushedCount = 0;
      for (const localGuide of unsyncedGuides) {
        const preparedSteps = await Promise.all(
          localGuide.steps.map(async (step) => {
            const imgs = getStepImages(step);
            if (imgs.length === 0) return step;
            const uploadedImgs = await Promise.all(
              imgs.map(async (img) => {
                if (img.imageSrc.startsWith('data:image/')) {
                  const driveUrl = await uploadImageToDrive(
                    img.imageSrc,
                    img.imageName || 'screenshot.png',
                    activeToken,
                  );
                  return {...img, imageSrc: driveUrl};
                }
                return img;
              }),
            );
            return syncStepPrimaryImage(step, uploadedImgs);
          }),
        );
        await saveGuide(localGuide.id, localGuide.title, preparedSteps, activeToken);
        pushedCount += 1;
      }

      if (pushedCount > 0) {
        status = await autoCreateAndSyncDatabase(activeToken);
      }

      setSyncStatus(status);
      await onGuidesSynced();
      await loadUsers(activeToken);

      const baseMsg = status.createdNewSheet
        ? 'Created new Google Sheet database & synced guides.'
        : 'Google Sheet database verified & synced.';
      setSyncFeedback({
        type: 'ok',
        text:
          pushedCount > 0
            ? `${baseMsg} Pushed ${pushedCount} local ${pushedCount === 1 ? 'guide' : 'guides'} to Google Sheets.`
            : baseMsg,
      });
    } catch (err) {
      setSyncFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to sync Google Sheet database.',
      });
    } finally {
      setSyncingDb(false);
    }
  }

  async function handleCopyShareablePortalUrl() {
    const shareUrl = buildShareablePortalUrl();
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedPortalLink(true);
      setTimeout(() => setCopiedPortalLink(false), 2200);
    } catch {
      // Fallback: ignore clipboard error if permissions blocked
    }
  }

  async function handleCreateEditor(e: FormEvent) {
    e.preventDefault();
    setEditorFeedback(null);
    setCreatingEditor(true);
    try {
      const res = await createEditorAccount(newEditorUser.trim(), newEditorPass, newEditorRole, token);
      setNewEditorUser('');
      setNewEditorPass('');
      setNewEditorRole('editor');
      setEditorFeedback({
        type: 'ok',
        text: `Created ${res.user.role} account "${res.user.username}".`,
      });
      await loadUsers();
    } catch (err) {
      setEditorFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to create account.',
      });
    } finally {
      setCreatingEditor(false);
    }
  }

  async function handleConfirmResetPassword(targetUser: string) {
    if (resetPassValue.length < 6) {
      setEditorFeedback({type: 'err', text: 'Reset password must be at least 6 characters.'});
      return;
    }
    setBusyUser(targetUser);
    setEditorFeedback(null);
    try {
      await adminResetPassword(targetUser, resetPassValue, token);
      setResetTarget(null);
      setResetPassValue('');
      setEditorFeedback({type: 'ok', text: `Password updated for "${targetUser}".`});
    } catch (err) {
      setEditorFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to reset password.',
      });
    } finally {
      setBusyUser(null);
    }
  }

  async function handleDeleteUser(targetUser: string) {
    setBusyUser(targetUser);
    setEditorFeedback(null);
    try {
      await deleteEditorAccount(targetUser, token);
      setEditorFeedback({type: 'ok', text: `Removed account "${targetUser}".`});
      await loadUsers();
    } catch (err) {
      setEditorFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to delete account.',
      });
    } finally {
      setBusyUser(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="label-kicker mb-1">Account &amp; Database</p>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight" style={{color: 'var(--text-main)'}}>
            Dashboard Settings
          </h2>
          <p className="text-sm mt-1" style={{color: 'var(--text-muted)'}}>
            Signed in as <strong style={{color: 'var(--text-main)'}}>{username}</strong>
            <span aria-hidden="true"> · </span>
            <span>{isAdminRole ? 'Admin Permission' : 'Editor Permission'}</span>
          </p>
        </div>

        <button
          type="button"
          onClick={onBackToGuides}
          className="btn-secondary px-4 py-2 text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Guides</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Password Change Card (Available to Admin & Editor) */}
        <section className="glass-panel p-6 sm:p-7">
          <div className="flex items-center gap-2.5 mb-4">
            <KeyRound className="w-5 h-5" style={{color: 'var(--accent-gold)'}} />
            <div>
              <p className="label-kicker">Account Security</p>
              <h3 className="text-lg font-bold" style={{color: 'var(--text-main)'}}>
                Change Password
              </h3>
            </div>
          </div>

          <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-4">
            <div>
              <label
                htmlFor="settings-current-pw"
                className="block text-xs font-semibold mb-1.5"
                style={{color: 'var(--text-main)'}}
              >
                Current Password
              </label>
              <input
                id="settings-current-pw"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
                autoComplete="current-password"
                className="input-field w-full px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="settings-new-pw"
                className="block text-xs font-semibold mb-1.5"
                style={{color: 'var(--text-main)'}}
              >
                New Password (min 6 characters)
              </label>
              <input
                id="settings-new-pw"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                minLength={6}
                autoComplete="new-password"
                className="input-field w-full px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="settings-confirm-pw"
                className="block text-xs font-semibold mb-1.5"
                style={{color: 'var(--text-main)'}}
              >
                Confirm New Password
              </label>
              <input
                id="settings-confirm-pw"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                minLength={6}
                autoComplete="new-password"
                className="input-field w-full px-3.5 py-2.5 text-sm"
              />
            </div>

            {pwFeedback && (
              <p
                className="text-xs font-medium inline-flex items-center gap-1.5"
                style={{color: pwFeedback.type === 'ok' ? 'var(--accent-gold)' : 'var(--arrow-red)'}}
              >
                {pwFeedback.type === 'ok' && <Check className="w-3.5 h-3.5" />}
                <span>{pwFeedback.text}</span>
              </p>
            )}

            <button
              type="submit"
              disabled={pwSaving}
              className="btn-primary px-4 py-2.5 text-sm font-semibold cursor-pointer disabled:opacity-50"
            >
              {pwSaving ? 'Updating Password...' : 'Update Password'}
            </button>
          </form>
        </section>

        {/* Google Sheet Auto-Create & Sync (Admin Only) */}
        {isAdminRole ? (
          <section className="glass-panel p-6 sm:p-7">
            <div className="flex items-center gap-2.5 mb-4">
              <Database className="w-5 h-5" style={{color: 'var(--accent-gold)'}} />
              <div>
                <p className="label-kicker">Database Automation</p>
                <h3 className="text-lg font-bold" style={{color: 'var(--text-main)'}}>
                  Auto-Create &amp; Sync Google Sheet
                </h3>
              </div>
            </div>

            <p className="text-xs sm:text-sm mb-4" style={{color: 'var(--text-muted)'}}>
              Automatically provisions the{' '}
              <strong style={{color: 'var(--text-main)'}}>Metrio Group Knowledge Base DB</strong>{' '}
              Google Sheet (with <strong style={{color: 'var(--text-main)'}}>Credentials</strong>{' '}
              and <strong style={{color: 'var(--text-main)'}}>Guides</strong> tabs) plus the Drive
              screenshots folder, then syncs all guides.
            </p>

            {!hasAppsScriptRuntime() && (
              <div className="space-y-3 mb-4">
                <div>
                  <label
                    htmlFor="apps-script-exec-url"
                    className="block text-xs font-semibold mb-1.5"
                    style={{color: 'var(--text-main)'}}
                  >
                    Apps Script Web App URL (/exec)
                  </label>
                  <input
                    id="apps-script-exec-url"
                    type="url"
                    value={endpointInput}
                    onChange={(e) => setEndpointInput(e.target.value)}
                    placeholder="https://script.google.com/macros/s/.../exec"
                    className="input-field w-full px-3.5 py-2.5 text-xs font-mono-code"
                  />
                  <p className="text-xs mt-1.5" style={{color: 'var(--text-muted)'}}>
                    {hasEnvSyncEndpoint()
                      ? 'Configured via VITE_APPS_SCRIPT_URL environment variable.'
                      : 'Deploy Code.gs as Web App (Execute as: Me, Who has access: Anyone). Set VITE_APPS_SCRIPT_URL in Vercel for automatic public sync.'}
                  </p>
                </div>

                {isMemoryPreviewToken(token) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label
                        htmlFor="sheet-auth-user"
                        className="block text-xs font-semibold mb-1.5"
                        style={{color: 'var(--text-main)'}}
                      >
                        Sheet Admin Username
                      </label>
                      <input
                        id="sheet-auth-user"
                        type="text"
                        value={sheetAuthUser}
                        onChange={(e) => setSheetAuthUser(e.target.value)}
                        placeholder="admin"
                        className="input-field w-full px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="sheet-auth-pass"
                        className="block text-xs font-semibold mb-1.5"
                        style={{color: 'var(--text-main)'}}
                      >
                        Sheet Admin Password
                      </label>
                      <input
                        id="sheet-auth-pass"
                        type="password"
                        value={sheetAuthPass}
                        onChange={(e) => setSheetAuthPass(e.target.value)}
                        placeholder="Default: admin123"
                        className="input-field w-full px-3 py-2 text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              {!hasAppsScriptRuntime() && (
                <button
                  type="button"
                  disabled={testingConn || syncingDb}
                  onClick={() => void handleTestConnection()}
                  className="btn-secondary px-4 py-2.5 text-sm font-medium whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  {testingConn ? 'Testing...' : 'Test Connection'}
                </button>
              )}

              <button
                type="button"
                disabled={syncingDb || testingConn}
                onClick={() => void handleConnectAndSyncDb()}
                className="btn-primary px-4 py-2.5 text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${syncingDb ? 'animate-spin' : ''}`} />
                <span>{syncingDb ? 'Syncing Database...' : 'Auto-Create & Sync Google Sheet'}</span>
              </button>
            </div>

            {syncFeedback && (
              <p
                className="text-xs font-medium mt-3 inline-flex items-center gap-1.5"
                style={{color: syncFeedback.type === 'ok' ? 'var(--accent-gold)' : 'var(--arrow-red)'}}
              >
                {syncFeedback.type === 'ok' && <Check className="w-3.5 h-3.5" />}
                <span>{syncFeedback.text}</span>
              </p>
            )}

            {syncStatus && (
              <div
                className="mt-4 pt-4 border-t space-y-2 text-xs tabular-nums"
                style={{borderColor: 'var(--glass-border)', color: 'var(--text-muted)'}}
              >
                <p>
                  <strong style={{color: 'var(--text-main)'}}>{syncStatus.spreadsheetName}</strong>
                  <span aria-hidden="true"> · </span>
                  <span>{syncStatus.guideCount} guides</span>
                  <span aria-hidden="true"> · </span>
                  <span>{syncStatus.userCount} accounts</span>
                </p>
                <div className="flex flex-wrap items-center gap-4">
                  <a
                    href={syncStatus.spreadsheetUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold hover:underline"
                    style={{color: 'var(--accent-gold)'}}
                  >
                    <span>Open Google Sheet</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <a
                    href={syncStatus.folderUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold hover:underline"
                    style={{color: 'var(--accent-gold)'}}
                  >
                    <span>Open Drive Screenshots Folder</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            )}

            {(syncStatus || Boolean(getSyncEndpointUrl())) && (
              <div
                className="mt-4 pt-4 border-t space-y-2.5 text-xs"
                style={{borderColor: 'var(--glass-border)', color: 'var(--text-muted)'}}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold" style={{color: 'var(--text-main)'}}>
                      Shareable Public Link
                    </p>
                    <p className="mt-0.5 leading-relaxed">
                      {hasEnvSyncEndpoint() || hasAppsScriptRuntime()
                        ? 'Your portal URL automatically loads guides from Google Sheets for everyone.'
                        : 'Send this link (includes ?sheet=...) so external visitors load your synced Google Sheet guides without configuring settings. For a shorter URL without ?sheet=, set VITE_APPS_SCRIPT_URL in Vercel Environment Variables and redeploy.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyShareablePortalUrl()}
                    className="btn-secondary px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedPortalLink ? (
                      <>
                        <Check className="w-3.5 h-3.5" style={{color: 'var(--accent-gold)'}} />
                        <span>Copied Link</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Shareable Portal Link</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </section>
        ) : (
          <section className="glass-panel p-6 sm:p-7">
            <div className="flex items-center gap-2.5 mb-3">
              <ShieldCheck className="w-5 h-5" style={{color: 'var(--accent-gold)'}} />
              <div>
                <p className="label-kicker">Permissions</p>
                <h3 className="text-lg font-bold" style={{color: 'var(--text-main)'}}>
                  Editor Access Scope
                </h3>
              </div>
            </div>
            <p className="text-sm leading-relaxed" style={{color: 'var(--text-muted)'}}>
              You are signed in with <strong style={{color: 'var(--text-main)'}}>Editor</strong>{' '}
              permission. You can create, edit, and publish IT guides and update your own password.
              Creating editor accounts and syncing database configuration require{' '}
              <strong style={{color: 'var(--text-main)'}}>Admin</strong> permission.
            </p>
          </section>
        )}
      </div>

      {/* Editor Management Table (Strictly Admin Permission Only) */}
      {isAdminRole && (
        <section className="glass-panel p-6 sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
            <div className="flex items-center gap-2.5">
              <UserPlus className="w-5 h-5" style={{color: 'var(--accent-gold)'}} />
              <div>
                <p className="label-kicker">Admin Permission Only</p>
                <h3 className="text-xl font-bold" style={{color: 'var(--text-main)'}}>
                  Create &amp; Manage Editor Accounts
                </h3>
              </div>
            </div>
            <span className="text-xs tabular-nums" style={{color: 'var(--text-muted)'}}>
              {users.length} {users.length === 1 ? 'account' : 'accounts'}
            </span>
          </div>

          <form
            onSubmit={(e) => void handleCreateEditor(e)}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_160px_auto] gap-3 items-end pb-6 border-b"
            style={{borderColor: 'var(--glass-border)'}}
          >
            <div>
              <label
                htmlFor="new-editor-username"
                className="block text-xs font-semibold mb-1.5"
                style={{color: 'var(--text-main)'}}
              >
                New Username
              </label>
              <input
                id="new-editor-username"
                type="text"
                value={newEditorUser}
                onChange={(e) => setNewEditorUser(e.target.value)}
                placeholder="e.g., sarah.it"
                required
                minLength={3}
                className="input-field w-full px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="new-editor-password"
                className="block text-xs font-semibold mb-1.5"
                style={{color: 'var(--text-main)'}}
              >
                Initial Password
              </label>
              <input
                id="new-editor-password"
                type="password"
                value={newEditorPass}
                onChange={(e) => setNewEditorPass(e.target.value)}
                placeholder="Min 6 characters"
                required
                minLength={6}
                className="input-field w-full px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="new-editor-role"
                className="block text-xs font-semibold mb-1.5"
                style={{color: 'var(--text-main)'}}
              >
                Role
              </label>
              <select
                id="new-editor-role"
                value={newEditorRole}
                onChange={(e) => setNewEditorRole(e.target.value === 'admin' ? 'admin' : 'editor')}
                className="input-field w-full px-3 py-2 text-sm cursor-pointer"
              >
                <option value="editor">Editor</option>
                <option value="admin">Admin</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={creatingEditor}
              className="btn-primary px-4 py-2 text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <UserPlus className="w-4 h-4" />
              <span>{creatingEditor ? 'Creating...' : 'Create Account'}</span>
            </button>
          </form>

          {editorFeedback && (
            <p
              className="text-xs font-medium mt-4 inline-flex items-center gap-1.5"
              style={{color: editorFeedback.type === 'ok' ? 'var(--accent-gold)' : 'var(--arrow-red)'}}
            >
              {editorFeedback.type === 'ok' && <Check className="w-3.5 h-3.5" />}
              <span>{editorFeedback.text}</span>
            </p>
          )}

          {usersError && (
            <p className="text-xs font-medium mt-4" style={{color: 'var(--arrow-red)'}}>
              {usersError}
            </p>
          )}

          <div className="mt-4 overflow-x-auto">
            {usersLoading ? (
              <p className="text-xs py-4" style={{color: 'var(--text-muted)'}}>
                Loading accounts...
              </p>
            ) : (
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr
                    className="border-b text-xs"
                    style={{borderColor: 'var(--glass-border)', color: 'var(--text-muted)'}}
                  >
                    <th className="py-2.5 pr-4 font-semibold">Username</th>
                    <th className="py-2.5 pr-4 font-semibold">Permission</th>
                    <th className="py-2.5 pr-4 font-semibold">Created By</th>
                    <th className="py-2.5 pr-4 font-semibold">Created</th>
                    <th className="py-2.5 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((acc) => {
                    const isSelf = acc.username.toLowerCase() === username.toLowerCase();
                    const isBusy = busyUser === acc.username;
                    const dateText = acc.createdAt ? formatDateDDMonthYYYY(acc.createdAt) : '—';

                    return (
                      <tr
                        key={acc.username}
                        className="border-b last:border-b-0"
                        style={{borderColor: 'var(--glass-border)'}}
                      >
                        <td className="py-3 pr-4 font-semibold" style={{color: 'var(--text-main)'}}>
                          {acc.username}
                          {isSelf && (
                            <span className="text-xs font-normal ml-2" style={{color: 'var(--accent-gold)'}}>
                              (You)
                            </span>
                          )}
                        </td>
                        <td
                          className="py-3 pr-4 text-xs font-medium uppercase tracking-wider"
                          style={{
                            color: acc.role === 'admin' ? 'var(--accent-gold)' : 'var(--text-muted)',
                          }}
                        >
                          {acc.role}
                        </td>
                        <td className="py-3 pr-4 text-xs" style={{color: 'var(--text-muted)'}}>
                          {acc.createdBy || 'system'}
                        </td>
                        <td
                          className="py-3 pr-4 text-xs tabular-nums"
                          style={{color: 'var(--text-muted)'}}
                        >
                          {dateText}
                        </td>
                        <td className="py-3 text-right">
                          {resetTarget === acc.username ? (
                            <div className="inline-flex items-center gap-2">
                              <input
                                type="password"
                                value={resetPassValue}
                                onChange={(e) => setResetPassValue(e.target.value)}
                                placeholder="New password"
                                minLength={6}
                                className="input-field px-2.5 py-1 text-xs w-36"
                              />
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleConfirmResetPassword(acc.username)}
                                className="btn-primary px-2.5 py-1 text-xs font-semibold cursor-pointer disabled:opacity-50"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setResetTarget(null);
                                  setResetPassValue('');
                                }}
                                className="btn-secondary px-2.5 py-1 text-xs cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setResetTarget(acc.username);
                                  setResetPassValue('');
                                }}
                                className="btn-secondary px-2.5 py-1 text-xs font-medium whitespace-nowrap cursor-pointer disabled:opacity-50"
                              >
                                Reset Password
                              </button>
                              {!isSelf && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleDeleteUser(acc.username)}
                                  aria-label={`Delete ${acc.username}`}
                                  className="btn-secondary px-2.5 py-1 text-xs inline-flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Remove</span>
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
