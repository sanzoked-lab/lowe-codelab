'use client';

import {
  BookOpen,
  Code2,
  FileCode2,
  GraduationCap,
  LayoutDashboard,
  PenTool,
  Settings,
  TrendingUp,
  Users,
} from 'lucide-react';
import { actions, currentStudent, useAppData } from '@/lib/data/store';
import { classSummary, studentStats } from '@/lib/data/selectors';
import { navigate, useRoute, type Screen } from '@/lib/router';
import { useToast } from '@/components/ui/Toast';
import { Avatar } from '@/components/ui/Avatar';

interface NavItem {
  id: Screen;
  label: string;
  icon: typeof LayoutDashboard;
  badge?: string;
  also?: Screen[];
}

interface SidebarProps {
  open: boolean;
  onNavigate: () => void;
}

export function Sidebar({ open, onNavigate }: SidebarProps) {
  const data = useAppData();
  const route = useRoute();
  const toast = useToast();
  const student = currentStudent(data);
  const isTeacher = data.role === 'teacher';

  const publishedLessons = data.lessons.filter((lesson) => lesson.published).length;
  const pendingAssignments = data.assignments.filter(
    (assignment) =>
      assignment.published &&
      !data.submissions.some(
        (submission) =>
          submission.assignmentId === assignment.id &&
          submission.studentId === data.currentStudentId &&
          submission.passed,
      ),
  ).length;

  const items: NavItem[] = isTeacher
    ? [
        { id: 'home', label: 'Overview', icon: LayoutDashboard },
        { id: 'lab', label: 'SmartBoard studio', icon: PenTool },
        { id: 'lessons', label: 'Lesson library', icon: BookOpen, badge: String(publishedLessons), also: ['lesson'] },
        { id: 'assignments', label: 'Assignments', icon: FileCode2, also: ['assignment'] },
        { id: 'classroom', label: 'Classroom', icon: Users, badge: String(data.students.length) },
      ]
    : [
        { id: 'home', label: 'Overview', icon: LayoutDashboard },
        { id: 'lab', label: 'Code Lab', icon: Code2 },
        { id: 'lessons', label: 'Lessons', icon: BookOpen, also: ['lesson'] },
        {
          id: 'assignments',
          label: 'Assignments',
          icon: FileCode2,
          badge: pendingAssignments > 0 ? String(pendingAssignments) : undefined,
          also: ['assignment'],
        },
        { id: 'progress', label: 'My progress', icon: TrendingUp },
      ];

  const isActive = (item: NavItem) =>
    route.screen === item.id || (item.also ?? []).includes(route.screen);

  const stats = studentStats(data, data.currentStudentId);
  const summary = classSummary(data);

  return (
    <aside className={`side${open ? ' open' : ''}`} aria-label="Main navigation">
      <button
        type="button"
        className="brand"
        style={{ width: '100%', textAlign: 'left' }}
        onClick={() => {
          navigate('home');
          onNavigate();
        }}
        aria-label="Lowe CodeLab home"
      >
        <div className="brand-mark">L</div>
        <div className="brand-name">
          <b>LOWE</b>
          <span>CODELAB</span>
        </div>
      </button>

      <div className="side-role">
        <div className="side-role-label">Viewing as</div>
        <div className="seg" style={{ width: '100%' }}>
          <button
            type="button"
            className={isTeacher ? 'on' : ''}
            style={{ flex: 1 }}
            onClick={() => {
              if (!isTeacher) {
                actions.setRole('teacher');
                toast({ title: 'Teacher Studio', message: 'Lesson tools and the full classroom are unlocked.', tone: 'info' });
                onNavigate();
              }
            }}
          >
            <GraduationCap size={14} /> Teacher
          </button>
          <button
            type="button"
            className={!isTeacher ? 'on' : ''}
            style={{ flex: 1 }}
            onClick={() => {
              if (isTeacher) {
                actions.setRole('student');
                toast({ title: 'Student Lab', message: `You are now viewing as ${student.name}.`, tone: 'info' });
                onNavigate();
              }
            }}
          >
            <Code2 size={14} /> Student
          </button>
        </div>
      </div>

      <div className="side-label">Workspace</div>

      <nav style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className={`nav-item${isActive(item) ? ' active' : ''}`}
              onClick={() => {
                navigate(item.id);
                onNavigate();
              }}
            >
              <Icon size={17} />
              <span>{item.label}</span>
              {item.badge ? <span className="nav-badge">{item.badge}</span> : null}
            </button>
          );
        })}
      </nav>

      <div className="side-foot">
        <div className="card" style={{ padding: 12, background: 'var(--gradient-brand-soft)' }}>
          {isTeacher ? (
            <>
              <div className="eyebrow muted" style={{ fontSize: 9 }}>
                Class pulse
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 4 }}>
                <b style={{ fontSize: 21, letterSpacing: '-0.04em' }}>{summary.averageCompletion}%</b>
                <span className="tiny">average completion</span>
              </div>
              <div className="bar" style={{ marginTop: 8 }}>
                <span style={{ width: `${summary.averageCompletion}%` }} />
              </div>
              <div className="tiny" style={{ marginTop: 6 }}>
                {summary.activeThisWeek} of {data.students.length} active this week
              </div>
            </>
          ) : (
            <>
              <div className="eyebrow muted" style={{ fontSize: 9 }}>
                Your progress
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 4 }}>
                <b style={{ fontSize: 21, letterSpacing: '-0.04em' }}>{stats.xp.toLocaleString()}</b>
                <span className="tiny">XP</span>
              </div>
              <div className="bar" style={{ marginTop: 8 }}>
                <span style={{ width: `${stats.completionPercent}%` }} />
              </div>
              <div className="tiny" style={{ marginTop: 6 }}>
                {stats.completedLessons}/{stats.totalLessons} lessons · {stats.streak} day streak
              </div>
            </>
          )}
        </div>

        <button
          type="button"
          className="side-profile"
          onClick={() => {
            navigate('settings');
            onNavigate();
          }}
        >
          <Avatar
            name={isTeacher ? data.teacher.name : student.name}
            tone={isTeacher ? 'blue' : 'violet'}
          />
          <div className="side-profile-meta">
            <b>{isTeacher ? data.teacher.name : student.name}</b>
            <span>{isTeacher ? 'Teacher · Owner' : 'Student · Grade 10'}</span>
          </div>
          <Settings size={15} />
        </button>
      </div>
    </aside>
  );
}
