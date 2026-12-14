'use client';

import { useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  CloudOff,
  Copy,
  LogIn,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  Wifi,
} from 'lucide-react';
import {
  changePassword,
  connectCloud,
  createClassAndSwitch,
  deleteAccount,
  disconnectCloud,
  joinClassAndSwitch,
  logoutEverywhere,
  setUseServerAI,
  switchCloudClass,
  syncCloud,
  useCloud,
} from '@/lib/cloud/store';
import { copyText } from '@/lib/utils';
import { navigate } from '@/lib/router';
import { useToast } from '@/components/ui/Toast';

export function CloudSettings() {
  const cloud = useCloud();
  const toast = useToast();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [baseUrl, setBaseUrl] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<'teacher' | 'student'>('teacher');
  const [className, setClassName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [newClassName, setNewClassName] = useState('');
  const [switchCode, setSwitchCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [classBusy, setClassBusy] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [accountPassword, setAccountPassword] = useState('');
  const [accountBusy, setAccountBusy] = useState(false);

  const submit = async () => {
    if (!email.trim() || !password) {
      toast({ title: 'Enter your email and password', tone: 'error' });
      return;
    }
    if (mode === 'register' && !name.trim()) {
      toast({ title: 'Enter your name', tone: 'error' });
      return;
    }
    if (mode === 'register' && role === 'student' && !joinCode.trim()) {
      toast({ title: 'Enter the class join code', tone: 'error' });
      return;
    }
    setBusy(true);
    try {
      await connectCloud({
        mode,
        baseUrl,
        email: email.trim(),
        password,
        name: name.trim(),
        role,
        className: className.trim() || undefined,
        joinCode: joinCode.trim() || undefined,
      });
      toast({ title: 'Classroom connected', tone: 'success' });
    } catch (error) {
      toast({
        title: 'Could not connect',
        message: error instanceof Error ? error.message : undefined,
        tone: 'error',
      });
    } finally {
      setBusy(false);
    }
  };

  if (cloud.status === 'connected' && cloud.session) {
    const { session } = cloud;
    return (
      <div className="card pad stack" style={{ gap: 14 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div>
            <div className="eyebrow">
              <Cloud size={12} /> CLOUD CLASSROOM
            </div>
            <h2 style={{ marginTop: 6 }}>{session.classroom.name}</h2>
            <p className="tiny" style={{ marginTop: 4 }}>
              {session.user.name} · {session.user.role} · {session.user.email}
            </p>
          </div>
          <span className="badge success">
            <CheckCircle2 size={11} /> Synced
          </span>
        </div>

        <div className="cloud-facts">
          <div>
            <span>Join code</span>
            <b className="mono">{session.classroom.joinCode}</b>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 24, height: 24 }}
              aria-label="Copy class join code"
              onClick={async () => {
                const ok = await copyText(session.classroom.joinCode);
                toast({ title: ok ? 'Join code copied' : 'Copy failed', tone: ok ? 'success' : 'error' });
              }}
            >
              <Copy size={12} />
            </button>
          </div>
          <div>
            <span>Server</span>
            <b className="mono" title={session.baseUrl}>
              {session.baseUrl.replace(/^https?:\/\//, '')}
            </b>
          </div>
          <div>
            <span>Workspace version</span>
            <b>{cloud.version}</b>
          </div>
          <div>
            <span>Last sync</span>
            <b>
              {cloud.lastSyncedAt
                ? new Date(cloud.lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                : '—'}
            </b>
          </div>
        </div>

        <div className="cloud-classes">
          <div className="formula-block-title">
            <Users size={13} /> Your classes
          </div>
          {cloud.classes.length > 0 ? (
            <div className="cloud-class-list">
              {cloud.classes.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  className={`cloud-class${entry.id === session.classroom.id ? ' on' : ''}`}
                  disabled={classBusy || entry.id === session.classroom.id}
                  onClick={async () => {
                    setClassBusy(true);
                    try {
                      await switchCloudClass(entry);
                      toast({ title: `Switched to ${entry.name}`, tone: 'success' });
                    } catch (error) {
                      toast({
                        title: 'Could not switch class',
                        message: error instanceof Error ? error.message : undefined,
                        tone: 'error',
                      });
                    } finally {
                      setClassBusy(false);
                    }
                  }}
                >
                  <b>{entry.name}</b>
                  <span>
                    {entry.role} · {entry.joinCode}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p className="tiny">No classes listed yet.</p>
          )}

          <div className="cloud-class-actions">
            <div className="cloud-class-form">
              <input
                className="input"
                value={newClassName}
                onChange={(event) => setNewClassName(event.target.value)}
                placeholder="New class name"
                aria-label="New class name"
              />
              <button
                type="button"
                className="btn btn-sm"
                disabled={classBusy}
                onClick={async () => {
                  if (newClassName.trim().length < 2) {
                    toast({ title: 'Enter a class name', tone: 'error' });
                    return;
                  }
                  setClassBusy(true);
                  try {
                    await createClassAndSwitch(newClassName.trim());
                    setNewClassName('');
                    toast({ title: 'New class created', tone: 'success' });
                  } catch (error) {
                    toast({
                      title: 'Could not create class',
                      message: error instanceof Error ? error.message : undefined,
                      tone: 'error',
                    });
                  } finally {
                    setClassBusy(false);
                  }
                }}
              >
                <Plus size={13} /> Create
              </button>
            </div>
            <div className="cloud-class-form">
              <input
                className="input mono"
                value={switchCode}
                onChange={(event) => setSwitchCode(event.target.value.toUpperCase())}
                placeholder="Join code"
                maxLength={8}
                aria-label="Class code to join"
              />
              <button
                type="button"
                className="btn btn-sm"
                disabled={classBusy}
                onClick={async () => {
                  if (switchCode.trim().length < 4) {
                    toast({ title: 'Enter a join code', tone: 'error' });
                    return;
                  }
                  setClassBusy(true);
                  try {
                    await joinClassAndSwitch(switchCode.trim());
                    setSwitchCode('');
                    toast({ title: 'Joined class', tone: 'success' });
                  } catch (error) {
                    toast({
                      title: 'Could not join class',
                      message: error instanceof Error ? error.message : undefined,
                      tone: 'error',
                    });
                  } finally {
                    setClassBusy(false);
                  }
                }}
              >
                <LogIn size={13} /> Join
              </button>
            </div>
          </div>
        </div>

        <details className="cloud-account">
          <summary>
            <ShieldCheck size={13} /> Account security
          </summary>
          <div className="cloud-account-body">
            <div className="cloud-account-row">
              <input
                type="password"
                className="input"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                placeholder="Current password"
                aria-label="Current password"
                autoComplete="current-password"
              />
              <input
                type="password"
                className="input"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                placeholder="New password (8+ characters)"
                aria-label="New password"
                autoComplete="new-password"
              />
              <button
                type="button"
                className="btn btn-sm"
                disabled={accountBusy}
                onClick={async () => {
                  if (!currentPassword || newPassword.length < 8) {
                    toast({ title: 'Enter your current and new password', tone: 'error' });
                    return;
                  }
                  setAccountBusy(true);
                  try {
                    await changePassword(currentPassword, newPassword);
                    setCurrentPassword('');
                    setNewPassword('');
                    toast({ title: 'Password updated', message: 'Other sessions were signed out.', tone: 'success' });
                  } catch (error) {
                    toast({
                      title: 'Could not update password',
                      message: error instanceof Error ? error.message : undefined,
                      tone: 'error',
                    });
                  } finally {
                    setAccountBusy(false);
                  }
                }}
              >
                Update password
              </button>
            </div>

            <div className="cloud-account-row">
              <input
                type="password"
                className="input"
                value={accountPassword}
                onChange={(event) => setAccountPassword(event.target.value)}
                placeholder="Account password"
                aria-label="Account password"
                autoComplete="current-password"
              />
              <button
                type="button"
                className="btn btn-sm"
                disabled={accountBusy}
                onClick={async () => {
                  if (!accountPassword) {
                    toast({ title: 'Enter your password', tone: 'error' });
                    return;
                  }
                  setAccountBusy(true);
                  try {
                    await logoutEverywhere(accountPassword);
                    toast({ title: 'Signed out everywhere', tone: 'success' });
                  } catch (error) {
                    toast({
                      title: 'Could not sign out everywhere',
                      message: error instanceof Error ? error.message : undefined,
                      tone: 'error',
                    });
                  } finally {
                    setAccountBusy(false);
                  }
                }}
              >
                <LogOut size={13} /> Sign out everywhere
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={accountBusy}
                onClick={async () => {
                  if (!accountPassword) {
                    toast({ title: 'Enter your password', tone: 'error' });
                    return;
                  }
                  if (
                    !window.confirm(
                      'Delete this account and every class you own? Lessons, submissions and class data will be removed. This cannot be undone.',
                    )
                  ) {
                    return;
                  }
                  setAccountBusy(true);
                  try {
                    await deleteAccount(accountPassword);
                    toast({ title: 'Account deleted', tone: 'success' });
                  } catch (error) {
                    toast({
                      title: 'Could not delete account',
                      message: error instanceof Error ? error.message : undefined,
                      tone: 'error',
                    });
                  } finally {
                    setAccountBusy(false);
                  }
                }}
              >
                <Trash2 size={13} /> Delete account
              </button>
            </div>
            <p className="tiny">
              Updating your password signs out other devices. Deleting your account removes classes you own and
              cannot be undone; your local offline copy stays on this device.
            </p>
          </div>
        </details>

        {cloud.error ? (
          <div className="notice formula-error">
            <CloudOff size={14} /> <span>{cloud.error}</span>
          </div>
        ) : null}

        <div className="cloud-toggle">
          <div>
            <b>
              <Sparkles size={13} /> Classroom AI
            </b>
            <p className="tiny">
              Tutor requests use the server-managed model. The provider key never reaches this browser.
            </p>
          </div>
          <button
            type="button"
            className={`switch${cloud.useServerAI ? ' on' : ''}`}
            role="switch"
            aria-checked={cloud.useServerAI}
            aria-label="Use classroom AI"
            onClick={() => setUseServerAI(!cloud.useServerAI)}
          >
            <span />
          </button>
        </div>

        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={cloud.syncing}
            onClick={async () => {
              await syncCloud();
              toast({ title: 'Classroom synced', tone: 'success' });
            }}
          >
            <RefreshCw size={15} className={cloud.syncing ? 'spin' : ''} /> Sync now
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => navigate(session.user.role === 'teacher' ? 'classroom' : 'progress')}
          >
            <Users size={15} /> Open classroom
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              disconnectCloud();
              toast({ title: 'Disconnected', message: 'Your local copy is unchanged.', tone: 'info' });
            }}
          >
            <LogOut size={15} /> Disconnect
          </button>
        </div>

        <div className="notice">
          <ShieldCheck size={14} />
          <span>
            This browser keeps a local copy for offline work. Changes sync to the classroom server and are
            visible to other signed-in devices within about 20 seconds.
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="card pad stack" style={{ gap: 14 }}>
      <div>
        <div className="eyebrow">
          <Cloud size={12} /> CLOUD CLASSROOM
        </div>
        <h2 style={{ marginTop: 6 }}>Real accounts. One shared class.</h2>
        <p className="tiny" style={{ marginTop: 5, maxWidth: 560 }}>
          Connect this app to your school&apos;s Lowe CodeLab server for teacher/student accounts, a shared
          class workspace, real class join codes, native code execution and a managed AI tutor.
        </p>
      </div>

      <div className="seg" style={{ width: '100%', maxWidth: 360 }}>
        <button
          type="button"
          className={mode === 'login' ? 'on' : ''}
          style={{ flex: 1 }}
          onClick={() => setMode('login')}
        >
          <LogIn size={13} /> Sign in
        </button>
        <button
          type="button"
          className={mode === 'register' ? 'on' : ''}
          style={{ flex: 1 }}
          onClick={() => setMode('register')}
        >
          <UserPlus size={13} /> Create account
        </button>
      </div>

      <div className="field">
        <label className="field-label" htmlFor="cloud-server">
          Classroom server URL
        </label>
        <input
          id="cloud-server"
          className="input mono"
          value={baseUrl}
          onChange={(event) => setBaseUrl(event.target.value)}
          placeholder="http://localhost:4310"
          spellCheck={false}
        />
        <span className="tiny">
          Leave blank when this app is served directly by the classroom server. Never enter a password on a
          server you do not trust.
        </span>
      </div>

      {mode === 'register' ? (
        <div className="field">
          <label className="field-label" htmlFor="cloud-name">
            Full name
          </label>
          <input
            id="cloud-name"
            className="input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="name"
          />
        </div>
      ) : null}

      <div className="two-col">
        <div className="field">
          <label className="field-label" htmlFor="cloud-email">
            Email
          </label>
          <input
            id="cloud-email"
            className="input"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="cloud-password">
            Password
          </label>
          <input
            id="cloud-password"
            className="input"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          />
        </div>
      </div>

      {mode === 'register' ? (
        <>
          <div className="field">
            <span className="field-label">I am a…</span>
            <div className="seg" style={{ width: '100%', maxWidth: 300 }}>
              <button
                type="button"
                className={role === 'teacher' ? 'on' : ''}
                style={{ flex: 1 }}
                onClick={() => setRole('teacher')}
              >
                Teacher
              </button>
              <button
                type="button"
                className={role === 'student' ? 'on' : ''}
                style={{ flex: 1 }}
                onClick={() => setRole('student')}
              >
                Student
              </button>
            </div>
          </div>
          {role === 'teacher' ? (
            <div className="field">
              <label className="field-label" htmlFor="cloud-class">
                Class name
              </label>
              <input
                id="cloud-class"
                className="input"
                value={className}
                onChange={(event) => setClassName(event.target.value)}
                placeholder="CS Foundations · Grade 10"
              />
              <span className="tiny">A join code is generated automatically.</span>
            </div>
          ) : (
            <div className="field">
              <label className="field-label" htmlFor="cloud-join">
                Class join code
              </label>
              <input
                id="cloud-join"
                className="input mono"
                value={joinCode}
                onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
                placeholder="ABC234"
                maxLength={8}
                spellCheck={false}
              />
            </div>
          )}
        </>
      ) : null}

      {cloud.error ? (
        <div className="notice formula-error">
          <CloudOff size={14} /> <span>{cloud.error}</span>
        </div>
      ) : null}

      <div className="row">
        <button type="button" className="btn btn-primary" disabled={busy || cloud.status === 'connecting'} onClick={submit}>
          <Wifi size={15} /> {busy || cloud.status === 'connecting' ? 'Connecting…' : mode === 'login' ? 'Sign in' : 'Create account'}
        </button>
        <span className="tiny">
          Offline mode stays available even if the server is unreachable.
        </span>
      </div>
    </div>
  );
}




