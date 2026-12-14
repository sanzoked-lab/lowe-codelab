'use client';

import { useEffect, useMemo, useState } from 'react';
import { Menu, Search, Sun, Moon, Monitor, CircleHelp, ShieldCheck, Sparkles } from 'lucide-react';
import { actions, hydrateStore, useAppData } from '@/lib/data/store';
import { hydrateCloud, pullCloud, pushCloud, useCloud } from '@/lib/cloud/store';
import { useRoute, navigate } from '@/lib/router';
import { ToastProvider, useToast } from '@/components/ui/Toast';
import { Modal } from '@/components/ui/Modal';
import { Avatar } from '@/components/ui/Avatar';
import { Sidebar } from '@/components/Sidebar';
import { BottomNav } from '@/components/BottomNav';
import { CommandPalette } from '@/components/CommandPalette';
import { HomeScreen } from '@/components/screens/HomeScreen';
import { LabScreen } from '@/components/screens/LabScreen';
import { LessonsScreen } from '@/components/screens/LessonsScreen';
import { LessonScreen } from '@/components/screens/LessonScreen';
import { AssignmentsScreen } from '@/components/screens/AssignmentsScreen';
import { AssignmentScreen } from '@/components/screens/AssignmentScreen';
import { ClassroomScreen } from '@/components/screens/ClassroomScreen';
import { ProgressScreen } from '@/components/screens/ProgressScreen';
import { SettingsScreen } from '@/components/screens/SettingsScreen';

const TITLES: Record<string, string> = {
  home: 'Home',
  lab: 'Code Lab',
  lessons: 'Lesson library',
  lesson: 'Lesson',
  assignments: 'Assignments',
  assignment: 'Assignment',
  classroom: 'Classroom',
  progress: 'My progress',
  settings: 'Settings',
};

function Splash() {
  return (
    <div className="splash">
      <div className="splash-inner">
        <div className="brand-mark">L</div>
        <span>LOWE CODELAB</span>
      </div>
    </div>
  );
}

function AppInner() {
  const data = useAppData();
  const cloud = useCloud();
  const route = useRoute();
  const toast = useToast();
  const [mounted, setMounted] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    hydrateStore();
    hydrateCloud();
    setMounted(true);
  }, []);

  useEffect(() => {
    if (cloud.status !== 'connected') return;
    const timer = setTimeout(() => {
      void pushCloud();
    }, 1400);
    return () => clearTimeout(timer);
  }, [data, cloud.status]);

  useEffect(() => {
    if (cloud.status !== 'connected') return;
    const interval = window.setInterval(() => {
      void pullCloud();
    }, 20_000);
    return () => window.clearInterval(interval);
  }, [cloud.status]);

  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    const base = process.env.NEXT_PUBLIC_BASE_PATH || '';
    const register = () => {
      navigator.serviceWorker.register(`${base}/sw.js`, { scope: `${base}/` }).catch(() => undefined);
    };
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
    return () => window.removeEventListener('load', register);
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const resolved = data.theme === 'system' ? (media.matches ? 'dark' : 'light') : data.theme;
      document.documentElement.dataset.theme = resolved;
      if (data.reduceMotion) {
        document.documentElement.dataset.motion = 'reduced';
      } else {
        delete document.documentElement.dataset.motion;
      }
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [data.theme, data.reduceMotion]);

  useEffect(() => {
    setSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [route.screen, route.id]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const meta = event.metaKey || event.ctrlKey;
      if (meta && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
      if (event.key === 'Escape') setPaletteOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const themeIcon = data.theme === 'system' ? Monitor : data.theme === 'dark' ? Moon : Sun;
  const ThemeIcon = themeIcon;
  const screenTitle = route.screen === 'lesson' ? 'Lesson player' : TITLES[route.screen] ?? 'Home';
  const roleLabel = data.role === 'teacher' ? 'Teacher Studio' : 'Student Lab';

  const screen = useMemo(() => {
    switch (route.screen) {
      case 'lab':
        return <LabScreen initialTab={route.tab} />;
      case 'lessons':
        return <LessonsScreen />;
      case 'lesson':
        return <LessonScreen lessonId={route.id ?? ''} />;
      case 'assignments':
        return <AssignmentsScreen />;
      case 'assignment':
        return <AssignmentScreen assignmentId={route.id ?? ''} />;
      case 'classroom':
        return <ClassroomScreen />;
      case 'progress':
        return <ProgressScreen />;
      case 'settings':
        return <SettingsScreen />;
      default:
        return <HomeScreen />;
    }
  }, [route.screen, route.id, route.tab]);

  if (!mounted) return <Splash />;

  return (
    <div className="app">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      {sidebarOpen ? (
        <div className="scrim" onClick={() => setSidebarOpen(false)} aria-hidden="true" />
      ) : null}
      <Sidebar open={sidebarOpen} onNavigate={() => setSidebarOpen(false)} />

      <div className="main">
        <header className="topbar">
          <button
            type="button"
            className="menu-btn"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open navigation"
          >
            <Menu size={19} />
          </button>

          <div className="mobile-brand" aria-hidden="true">
            <div className="brand-mark" style={{ width: 32, height: 32, borderRadius: 10, fontSize: 16 }}>
              L
            </div>
          </div>

          <div className="topbar-title">
            <b>{screenTitle}</b>
            <span>
              {roleLabel} · {data.classroom.name}
            </span>
          </div>

          <div className="topbar-actions">
            <button
              type="button"
              className="search-trigger"
              onClick={() => setPaletteOpen(true)}
              aria-label="Search lessons, assignments and actions"
            >
              <Search size={15} />
              <span>Search lessons, code…</span>
              <kbd>Ctrl K</kbd>
            </button>
            <button
              type="button"
              className="icon-btn search-mobile"
              onClick={() => setPaletteOpen(true)}
              aria-label="Search"
            >
              <Search size={18} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                const next = data.theme === 'dark' ? 'light' : 'dark';
                actions.setTheme(next);
                toast({
                  title: `${next === 'dark' ? 'Dark' : 'Light'} mode enabled`,
                  tone: 'info',
                  duration: 1800,
                });
              }}
              aria-label="Toggle color theme"
              title="Toggle theme"
            >
              <ThemeIcon size={18} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setHelpOpen(true)}
              aria-label="Help and keyboard shortcuts"
              title="Help"
            >
              <CircleHelp size={18} />
            </button>
            <button
              type="button"
              onClick={() => navigate('settings')}
              aria-label="Open profile settings"
              style={{ display: 'flex' }}
            >
              <Avatar
                name={data.role === 'teacher' ? data.teacher.name : data.students.find((s) => s.id === data.currentStudentId)?.name ?? 'Student'}
                size="sm"
                tone={data.role === 'teacher' ? 'blue' : 'violet'}
              />
            </button>
          </div>
        </header>

        <main className="content" id="main-content" tabIndex={-1}>{screen}</main>
      </div>

      <BottomNav />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />

      <Modal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        title="Welcome to Lowe CodeLab"
        subtitle="Everything you need to run the classroom, in one workspace."
        footer={
          <button type="button" className="btn btn-primary" onClick={() => setHelpOpen(false)}>
            <Sparkles size={15} /> Start exploring
          </button>
        }
      >
        <div className="stack">
          <div className="callout info">
            <div className="callout-icon">
              <ShieldCheck size={15} />
            </div>
            <div>
              <b>Offline-first and private</b>
              <p>
                Lessons, progress and drawings are stored in this browser. No account is required, and
                nothing is uploaded. Export a backup any time from Settings.
              </p>
            </div>
          </div>
          <div className="list">
            <div className="list-item">
              <div className="activity-icon">
                <Sparkles size={15} />
              </div>
              <div className="grow">
                <b>Three ways to work</b>
                <span>Write pseudocode, draw on the SmartBoard, or paste C, C++ and Python.</span>
              </div>
            </div>
            <div className="list-item">
              <div className="activity-icon violet">
                <CircleHelp size={15} />
              </div>
              <div className="grow">
                <b>Keyboard shortcuts</b>
                <span className="kbd-hint">
                  <kbd>Ctrl</kbd> + <kbd>K</kbd> search · <kbd>Esc</kbd> close dialogs
                </span>
              </div>
            </div>
          </div>
          <p className="tiny">
            Tip: switch between Teacher and Student in the sidebar to see both sides of the classroom.
          </p>
        </div>
      </Modal>
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AppInner />
    </ToastProvider>
  );
}

