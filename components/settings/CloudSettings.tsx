'use client';

import { useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  CloudOff,
  Copy,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
  Wifi,
} from 'lucide-react';
import {
  connectCloud,
  disconnectCloud,
  setUseServerAI,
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
  const [busy, setBusy] = useState(false);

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
