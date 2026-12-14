'use client';

import { useRef, useState } from 'react';
import {
  BookOpen,
  Bot,
  Check,
  Cloud,
  CircleHelp,
  Database,
  Download,
  ExternalLink,
  Github,
  KeyRound,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import { actions, currentStudent, useAppData } from '@/lib/data/store';
import { saveAISettings, testRemote } from '@/lib/ai/remote';
import { downloadFile } from '@/lib/utils';
import { buildCurriculumPackage, parseCurriculumPackage } from '@/lib/curriculum/package';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { CloudSettings } from '@/components/settings/CloudSettings';

type Tab = 'cloud' | 'appearance' | 'ai' | 'data' | 'about';

const NAV: Array<{ id: Tab; label: string; icon: typeof Palette }> = [
  { id: 'cloud', label: 'Cloud classroom', icon: Cloud },
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'ai', label: 'AI model', icon: Bot },
  { id: 'data', label: 'Data & backup', icon: Database },
  { id: 'about', label: 'About', icon: CircleHelp },
];

export function SettingsScreen() {
  const data = useAppData();
  const toast = useToast();
  const isTeacher = data.role === 'teacher';
  const learner = currentStudent(data);
  const [tab, setTab] = useState<Tab>('appearance');
  const [baseUrl, setBaseUrl] = useState(data.ai.remote?.baseUrl ?? 'https://api.openai.com/v1');
  const [model, setModel] = useState(data.ai.remote?.model ?? 'gpt-4o-mini');
  const [apiKey, setApiKey] = useState(data.ai.remote?.apiKey ?? '');
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const curriculumRef = useRef<HTMLInputElement>(null);

  const saveRemote = () => {
    if (!baseUrl.trim() || !model.trim() || !apiKey.trim()) {
      toast({ title: 'Fill in the endpoint, model and key', tone: 'error' });
      return;
    }
    const remote = { baseUrl: baseUrl.trim(), model: model.trim(), apiKey: apiKey.trim() };
    actions.setAISettings({ remote });
    saveAISettings({ remote });
    toast({
      title: 'AI model connected',
      message: 'Tutor requests now use your endpoint. The key stays in this browser.',
      tone: 'success',
    });
  };

  const runTest = async () => {
    if (!baseUrl.trim() || !model.trim() || !apiKey.trim()) {
      toast({ title: 'Fill in the endpoint, model and key first', tone: 'error' });
      return;
    }
    setTesting(true);
    try {
      const result = await testRemote({ baseUrl, model, apiKey });
      toast({
        title: result.ok ? 'Model responded' : 'Model test failed',
        message: result.message,
        tone: result.ok ? 'success' : 'error',
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="lab-head">
        <div>
          <div className="eyebrow">WORKSPACE</div>
          <h1>Settings</h1>
          <p>Theme, tutoring model, backups and the details behind this build.</p>
        </div>
      </div>

      <div className="settings-grid">
        <nav className="settings-nav" aria-label="Settings sections">
          {NAV.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={tab === item.id ? 'on' : ''}
                onClick={() => setTab(item.id)}
              >
                <Icon size={15} /> {item.label}
              </button>
            );
          })}
        </nav>

        <div>
          {tab === 'cloud' ? (
            <CloudSettings />
          ) : tab === 'appearance' ? (
            <>
              <div className="setting-card">
                <div className="setting-head">
                  <h4>Theme</h4>
                  <p>Switch instantly. The choice is remembered on this device.</p>
                </div>
                <div className="setting-row">
                  <div className="theme-cards">
                    {(
                      [
                        { value: 'light', label: 'Light', icon: Sun },
                        { value: 'dark', label: 'Dark', icon: Moon },
                        { value: 'system', label: 'System', icon: Monitor },
                      ] as const
                    ).map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        className={`theme-card${data.theme === option.value ? ' on' : ''}`}
                        onClick={() => actions.setTheme(option.value)}
                      >
                        <div className={`theme-preview ${option.value}`}>
                          <i />
                          <i />
                          <i />
                        </div>
                        <span>{option.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="setting-card">
                <div className="setting-head">
                  <h4>Comfort</h4>
                  <p>Reduce motion across the interface, including the visualizer.</p>
                </div>
                <div className="setting-row">
                  <div className="grow">
                    <b>Reduce motion</b>
                    <p>Turns off decorative animation and smooth transitions.</p>
                  </div>
                  <button
                    type="button"
                    className={`switch${data.reduceMotion ? ' on' : ''}`}
                    aria-label="Toggle reduced motion"
                    aria-pressed={data.reduceMotion}
                    onClick={() => actions.setReduceMotion(!data.reduceMotion)}
                  />
                </div>
              </div>

              <div className="setting-card">
                <div className="setting-head">
                  <h4>Profile</h4>
                  <p>This demo stores one teacher and one learner on this device.</p>
                </div>
                <div className="setting-row">
                  <span className="avatar lg" aria-hidden="true">
                    {(isTeacher ? data.teacher.name : learner.name).slice(0, 1)}
                  </span>
                  <div className="grow">
                    <b>{isTeacher ? data.teacher.name : learner.name}</b>
                    <p>
                      {isTeacher ? data.teacher.email : learner.email} · {isTeacher ? 'Teacher' : 'Student'}
                    </p>
                  </div>
                  <span className={`badge ${isTeacher ? 'success' : 'violet'}`}>
                    <User size={11} /> {isTeacher ? 'Owner' : 'Learner'}
                  </span>
                </div>
                <div className="setting-row">
                  <div className="grow">
                    <b>Classroom</b>
                    <p>{data.classroom.name}</p>
                  </div>
                  <span className="join-code" style={{ padding: '4px 10px' }}>
                    <b style={{ fontSize: 13 }}>{data.classroom.joinCode}</b>
                  </span>
                </div>
              </div>
            </>
          ) : null}

          {tab === 'ai' ? (
            <>
              <div className="setting-card">
                <div className="setting-head">
                  <h4>AI tutor model</h4>
                  <p>
                    By default the tutor runs entirely on-device. Connect any OpenAI-compatible endpoint to
                    unlock free-form answers.
                  </p>
                </div>
                <div className="setting-row">
                  <div className="grow">
                    <b>Current mode</b>
                    <p>
                      {data.ai.remote
                        ? `Remote · ${data.ai.remote.model} at ${data.ai.remote.baseUrl}`
                        : 'On-device · deterministic explanations, reviews and hints'}
                    </p>
                  </div>
                  <span className={`badge ${data.ai.remote ? 'cyan' : 'violet'}`}>
                    {data.ai.remote ? 'MODEL' : 'LOCAL'}
                  </span>
                </div>
                <div className="setting-row" style={{ alignItems: 'flex-start' }}>
                  <div className="field" style={{ flex: 1 }}>
                    <label className="field-label" htmlFor="ai-base">
                      Base URL
                    </label>
                    <input
                      id="ai-base"
                      className="input"
                      value={baseUrl}
                      onChange={(event) => setBaseUrl(event.target.value)}
                      placeholder="https://api.openai.com/v1"
                      spellCheck={false}
                    />
                  </div>
                  <div className="field" style={{ flex: 1 }}>
                    <label className="field-label" htmlFor="ai-model">
                      Model
                    </label>
                    <input
                      id="ai-model"
                      className="input"
                      value={model}
                      onChange={(event) => setModel(event.target.value)}
                      placeholder="gpt-4o-mini"
                      spellCheck={false}
                    />
                  </div>
                </div>
                <div className="setting-row" style={{ alignItems: 'flex-start' }}>
                  <div className="field" style={{ flex: 1 }}>
                    <label className="field-label" htmlFor="ai-key">
                      API key
                    </label>
                    <div style={{ position: 'relative' }}>
                      <input
                        id="ai-key"
                        className="input"
                        type={showKey ? 'text' : 'password'}
                        value={apiKey}
                        onChange={(event) => setApiKey(event.target.value)}
                        placeholder="sk-…"
                        autoComplete="off"
                        spellCheck={false}
                        style={{ paddingRight: 44 }}
                      />
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ position: 'absolute', right: 3, top: 3, width: 32, height: 32 }}
                        onClick={() => setShowKey((value) => !value)}
                        aria-label={showKey ? 'Hide API key' : 'Show API key'}
                      >
                        <KeyRound size={14} />
                      </button>
                    </div>
                  </div>
                </div>
                <div className="setting-row">
                  <div className="notice" style={{ flex: 1 }}>
                    <ShieldCheck size={15} />
                    <span>
                      The key is stored only in this browser's localStorage and sent directly to the endpoint
                      you choose. Do not use a production key on a shared computer.
                    </span>
                  </div>
                </div>
                <div className="setting-row">
                  <button type="button" className="btn btn-primary" onClick={saveRemote}>
                    <Check size={15} /> Save model
                  </button>
                  <button type="button" className="btn" onClick={runTest} disabled={testing}>
                    {testing ? 'Testing…' : 'Test connection'}
                  </button>
                  {data.ai.remote ? (
                    <button
                      type="button"
                      className="btn btn-danger"
                      onClick={() => {
                        actions.setAISettings({ remote: null });
                        saveAISettings({ remote: null });
                        setApiKey('');
                        toast({ title: 'Back to the on-device tutor', tone: 'info' });
                      }}
                    >
                      <Trash2 size={15} /> Remove
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="setting-card">
                <div className="setting-head">
                  <h4>What the on-device tutor can do</h4>
                  <p>No network required. Deterministic and safe for a classroom.</p>
                </div>
                <div className="setting-row">
                  <div className="grow">
                    <b>Explain · Review · Hint · Quiz</b>
                    <p>
                      Explains each line, estimates complexity, finds common syntax and logic mistakes, and
                      asks guiding questions instead of giving answers away.
                    </p>
                  </div>
                  <Sparkles size={18} style={{ color: 'var(--brand)' }} />
                </div>
              </div>
            </>
          ) : null}

          {tab === 'data' ? (
            <>
              <div className="setting-card">
                <div className="setting-head">
                  <h4>Your data</h4>
                  <p>
                    Everything lives in this browser: {data.lessons.length} lessons, {data.students.length}{' '}
                    students, {data.submissions.length} submissions.
                  </p>
                </div>
                <div className="setting-row">
                  <div className="grow">
                    <b>Export a backup</b>
                    <p>Download a JSON file with lessons, progress and settings.</p>
                  </div>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      downloadFile(
                        `lowe-codelab-backup-${new Date().toISOString().slice(0, 10)}.json`,
                        actions.exportData(),
                        'application/json',
                      );
                      toast({ title: 'Backup downloaded', message: 'API keys are not included.', tone: 'success' });
                    }}
                  >
                    <Download size={15} /> Export
                  </button>
                </div>
                <div className="setting-row">
                  <div className="grow">
                    <b>Import a backup</b>
                    <p>Replaces the current workspace with a previously exported file.</p>
                  </div>
                  <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
                    <Upload size={15} /> Import
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="application/json,.json"
                    className="sr-only"
                    onChange={async (event) => {
                      const file = event.target.files?.[0];
                      if (!file) return;
                      try {
                        const text = await file.text();
                        actions.importData(text);
                        toast({ title: 'Backup restored', tone: 'success' });
                      } catch (error) {
                        toast({
                          title: 'Could not import that file',
                          message: error instanceof Error ? error.message : 'Invalid JSON.',
                          tone: 'error',
                        });
                      } finally {
                        event.target.value = '';
                      }
                    }}
                  />
                </div>
                <div className="setting-row">
                  <div className="grow">
                    <b>Reset the demo</b>
                    <p>Restore the original class, lessons and progress.</p>
                  </div>
                  <button type="button" className="btn btn-danger" onClick={() => setResetOpen(true)}>
                    <RotateCcw size={15} /> Reset
                  </button>
                </div>
              </div>

              <div className="setting-card">
                <div className="setting-head">
                  <h4>Curriculum package</h4>
                  <p>Move lessons and assignments between classes or schools without moving student data.</p>
                </div>
                <div className="setting-row">
                  <div className="grow">
                    <b>Export lessons &amp; assignments</b>
                    <p>{data.lessons.length} lessons and {data.assignments.length} assignments, as a portable JSON package.</p>
                  </div>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      downloadFile(
                        `lowe-curriculum-${new Date().toISOString().slice(0, 10)}.json`,
                        buildCurriculumPackage(data.lessons, data.assignments),
                        'application/json',
                      );
                      toast({ title: 'Curriculum exported', tone: 'success' });
                    }}
                  >
                    <BookOpen size={15} /> Export curriculum
                  </button>
                </div>
                <div className="setting-row">
                  <div className="grow">
                    <b>Import a curriculum package</b>
                    <p>Adds or updates lessons and assignments as unpublished drafts for review.</p>
                  </div>
                  <button type="button" className="btn" onClick={() => curriculumRef.current?.click()}>
                    <Upload size={15} /> Import curriculum
                  </button>
                  <input
                    ref={curriculumRef}
                    type="file"
                    accept="application/json,.json"
                    className="sr-only"
                    onChange={async (event) => {
                      const file = event.target.files?.[0];
                      if (!file) return;
                      try {
                        const parsed = parseCurriculumPackage(await file.text());
                        if (!parsed.ok || !parsed.data) {
                          toast({
                            title: 'Curriculum was not imported',
                            message: parsed.errors[0] ?? 'Invalid package.',
                            tone: 'error',
                          });
                          return;
                        }
                        const lessonCount = parsed.data.lessons.length;
                        const assignmentCount = parsed.data.assignments.length;
                        const confirmed = window.confirm(
                          `Import ${lessonCount} lesson(s) and ${assignmentCount} assignment(s) as drafts? Existing items with the same id will be replaced.`,
                        );
                        if (!confirmed) return;
                        const now = new Date().toISOString();
                        parsed.data.lessons.forEach((lesson) =>
                          actions.saveLesson({ ...lesson, published: false, updatedAt: now }),
                        );
                        parsed.data.assignments.forEach((assignment) =>
                          actions.saveAssignment({ ...assignment, published: false }),
                        );
                        toast({
                          title: 'Curriculum imported',
                          message: `${lessonCount} lessons and ${assignmentCount} assignments added as drafts.`,
                          tone: 'success',
                        });
                      } catch (error) {
                        toast({
                          title: 'Could not import that package',
                          message: error instanceof Error ? error.message : 'Invalid file.',
                          tone: 'error',
                        });
                      } finally {
                        event.target.value = '';
                      }
                    }}
                  />
                </div>
              </div>

              <div className="notice">
                <Database size={15} />
                <span>
                  Offline-first by default. For real accounts, a shared class, native execution and a managed
                  AI tutor, connect a self-hosted classroom server in <b>Cloud classroom</b>.
                </span>
              </div>
            </>
          ) : null}

          {tab === 'about' ? (
            <>
              <div className="setting-card">
                <div className="setting-head">
                  <h4>Lowe CodeLab</h4>
                  <p>An intelligent visual programming classroom for teachers and students.</p>
                </div>
                <div className="setting-row">
                  <div className="grow">
                    <b>Version</b>
                    <p>{process.env.NEXT_PUBLIC_APP_VERSION ?? '1.0.0'} · static export · offline-first</p>
                  </div>
                  <span className="badge success">Stable</span>
                </div>
                <div className="setting-row">
                  <div className="grow">
                    <b>Source code</b>
                    <p>Issues, releases and the deployment workflow live on GitHub.</p>
                  </div>
                  <a
                    className="btn btn-sm"
                    href="https://github.com/sanzoked-lab/lowe-codelab"
                    target="_blank"
                    rel="noreferrer noopener"
                  >
                    <Github size={14} /> Repository <ExternalLink size={12} />
                  </a>
                </div>
                <div className="setting-row">
                  <div className="grow">
                    <b>Features</b>
                    <p>
                      SmartBoard shape + handwriting recognition · pseudocode, C, C++ and Python conversion ·
                      step-through logic visualizer · flowcharts · lessons, quizzes, challenges · auto-graded
                      assignments · classroom analytics · AI tutor.
                    </p>
                  </div>
                </div>
                <div className="setting-row">
                  <div className="grow">
                    <b>Privacy</b>
                    <p>
                      No analytics, no tracking, no server. Drawings and learner data never leave this device
                      unless you export them.
                    </p>
                  </div>
                  <ShieldCheck size={18} style={{ color: 'var(--success)' }} />
                </div>
              </div>

              <div className="setting-card">
                <div className="setting-head">
                  <h4>Keyboard shortcuts</h4>
                </div>
                <div className="setting-row">
                  <div className="grow">
                    <b>Command palette</b>
                    <p>Search lessons, assignments and pages.</p>
                  </div>
                  <span className="kbd-hint">
                    <kbd>Ctrl</kbd> + <kbd>K</kbd>
                  </span>
                </div>
                <div className="setting-row">
                  <div className="grow">
                    <b>Close dialogs</b>
                    <p>Dismiss the active modal or palette.</p>
                  </div>
                  <span className="kbd-hint">
                    <kbd>Esc</kbd>
                  </span>
                </div>
              </div>
            </>
          ) : null}
        </div>
      </div>

      <Modal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Reset the whole workspace?"
        subtitle="Lessons, students, submissions and settings return to the original demo."
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setResetOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                actions.resetDemo();
                setResetOpen(false);
                toast({ title: 'Workspace reset', tone: 'success' });
              }}
            >
              <RotateCcw size={15} /> Reset everything
            </button>
          </>
        }
      >
        <p className="tiny">
          Export a backup first if you want to keep your lessons. This action cannot be undone.
        </p>
      </Modal>
    </div>
  );
}




