'use client';

import {
  BookOpen,
  Code2,
  FileCode2,
  Home,
  LayoutDashboard,
  PenTool,
  TrendingUp,
  Users,
} from 'lucide-react';
import { navigate, useRoute, type Screen } from '@/lib/router';
import { useAppData } from '@/lib/data/store';

interface Item {
  id: Screen;
  label: string;
  icon: typeof Home;
  also?: Screen[];
}

export function BottomNav() {
  const route = useRoute();
  const data = useAppData();
  const isTeacher = data.role === 'teacher';

  const items: Item[] = isTeacher
    ? [
        { id: 'home', label: 'Home', icon: LayoutDashboard },
        { id: 'lab', label: 'Studio', icon: PenTool },
        { id: 'lessons', label: 'Lessons', icon: BookOpen, also: ['lesson'] },
        { id: 'assignments', label: 'Tasks', icon: FileCode2, also: ['assignment'] },
        { id: 'classroom', label: 'Class', icon: Users },
      ]
    : [
        { id: 'home', label: 'Home', icon: LayoutDashboard },
        { id: 'lab', label: 'Lab', icon: Code2 },
        { id: 'lessons', label: 'Lessons', icon: BookOpen, also: ['lesson'] },
        { id: 'assignments', label: 'Tasks', icon: FileCode2, also: ['assignment'] },
        { id: 'progress', label: 'Progress', icon: TrendingUp },
      ];

  return (
    <nav className="bottom-nav" aria-label="Mobile navigation">
      {items.map((item) => {
        const Icon = item.icon;
        const active = route.screen === item.id || (item.also ?? []).includes(route.screen);
        return (
          <button
            key={item.id}
            type="button"
            className={active ? 'active' : ''}
            onClick={() => navigate(item.id)}
            aria-current={active ? 'page' : undefined}
          >
            <Icon size={19} />
            {item.label}
          </button>
        );
      })}
    </nav>
  );
}
