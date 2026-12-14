'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  FileCode2,
  LayoutDashboard,
  PenTool,
  Search,
  Settings,
  Sigma,
  TrendingUp,
  Users,
  ArrowRight,
} from 'lucide-react';
import { useAppData } from '@/lib/data/store';
import { navigate, type Screen } from '@/lib/router';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

interface Command {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: typeof Search;
  run: () => void;
}

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const data = useAppData();
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const commands = useMemo<Command[]>(() => {
    const go = (screen: Screen, label: string, icon: typeof Search) => ({
      id: `go-${screen}`,
      group: 'Go to',
      label,
      icon,
      run: () => navigate(screen),
    });

    const base: Command[] = [
      go('home', 'Overview', LayoutDashboard),
      go('lab', 'Code Lab & SmartBoard', PenTool),
      ...(data.role === 'teacher'
        ? [{
            id: 'formula-studio',
            group: 'Go to',
            label: 'Formula studio',
            hint: 'formula + increment → code',
            icon: Sigma,
            run: () => navigate('lab', undefined, 'formula'),
          } satisfies Command]
        : []),
      go('lessons', 'Lesson library', BookOpen),
      go('assignments', 'Assignments', FileCode2),
      data.role === 'teacher' ? go('classroom', 'Classroom', Users) : go('progress', 'My progress', TrendingUp),
      go('settings', 'Settings', Settings),
    ];

    const visibleLessons = data.lessons.filter((lesson) => lesson.published || data.role === 'teacher');
    const lessons: Command[] = visibleLessons.map((lesson) => ({
      id: lesson.id,
      group: 'Lessons',
      label: lesson.title,
      hint: `${lesson.blocks.length} blocks · ${lesson.level}`,
      icon: BookOpen,
      run: () => navigate('lesson', lesson.id),
    }));

    const assignments = data.assignments
      .filter((assignment) => assignment.published || data.role === 'teacher')
      .map<Command>((assignment) => ({
        id: assignment.id,
        group: 'Assignments',
        label: assignment.title,
        hint: assignment.language,
        icon: FileCode2,
        run: () => navigate('assignment', assignment.id),
      }));

    return [...base, ...lessons, ...assignments];
  }, [data.lessons, data.assignments, data.role]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return commands.slice(0, 12);
    return commands
      .filter(
        (command) =>
          command.label.toLowerCase().includes(term) ||
          command.group.toLowerCase().includes(term) ||
          command.hint?.toLowerCase().includes(term),
      )
      .slice(0, 16);
  }, [commands, query]);

  useEffect(() => {
    setIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    const timer = setTimeout(() => inputRef.current?.focus(), 30);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      clearTimeout(timer);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!listRef.current) return;
    const active = listRef.current.querySelector<HTMLElement>('[data-active="true"]');
    active?.scrollIntoView({ block: 'nearest' });
  }, [index, filtered.length]);

  if (!open || typeof document === 'undefined') return null;

  const grouped = filtered.reduce<Record<string, Command[]>>((accumulator, command) => {
    accumulator[command.group] = accumulator[command.group] ?? [];
    accumulator[command.group].push(command);
    return accumulator;
  }, {});

  let flatIndex = -1;

  return createPortal(
    <div className="cmdk" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="cmdk-box" role="dialog" aria-modal="true" aria-label="Search">
        <div className="cmdk-input">
          <Search size={18} />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search lessons, assignments, pages…"
            aria-label="Search"
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setIndex((current) => Math.min(current + 1, filtered.length - 1));
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                setIndex((current) => Math.max(current - 1, 0));
              } else if (event.key === 'Enter') {
                event.preventDefault();
                const command = filtered[index];
                if (command) {
                  command.run();
                  onClose();
                }
              }
            }}
          />
          <kbd>ESC</kbd>
        </div>

        <div className="cmdk-list" ref={listRef}>
          {filtered.length === 0 ? (
            <div className="cmdk-empty">No matches for “{query}”. Try a lesson title or “settings”.</div>
          ) : (
            Object.entries(grouped).map(([group, items]) => (
              <div key={group}>
                <div className="cmdk-group">{group}</div>
                {items.map((command) => {
                  flatIndex += 1;
                  const active = flatIndex === index;
                  const Icon = command.icon;
                  return (
                    <button
                      key={`${command.group}-${command.id}`}
                      type="button"
                      className={`cmdk-item${active ? ' on' : ''}`}
                      data-active={active}
                      onMouseEnter={() => setIndex(filtered.indexOf(command))}
                      onClick={() => {
                        command.run();
                        onClose();
                      }}
                    >
                      <Icon size={16} />
                      <span className="grow">
                        <b>{command.label}</b>
                        {command.hint ? <span style={{ marginLeft: 8 }}>{command.hint}</span> : null}
                      </span>
                      <ArrowRight size={13} />
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

