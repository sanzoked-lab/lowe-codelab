import { initials, toneFor } from '@/lib/utils';

interface AvatarProps {
  name: string;
  tone?: string;
  size?: 'sm' | 'lg';
  className?: string;
}

export function Avatar({ name, tone, size, className }: AvatarProps) {
  return (
    <span
      className={`avatar${size ? ` ${size}` : ''}${className ? ` ${className}` : ''}`}
      data-tone={tone ?? toneFor(name)}
      aria-hidden="true"
      title={name}
    >
      {initials(name)}
    </span>
  );
}
