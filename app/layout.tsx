import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/manrope';
import '@fontsource-variable/jetbrains-mono';
import './globals.css';

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

export const metadata: Metadata = {
  title: {
    default: 'Lowe CodeLab — Intelligent Programming Classroom',
    template: '%s · Lowe CodeLab',
  },
  description:
    'An intelligent visual programming classroom: smart whiteboard, handwriting and shape recognition, multi-language conversion, animated logic visualizer, lessons and progress tracking.',
  applicationName: 'Lowe CodeLab',
  manifest: `${basePath}/manifest.webmanifest`,
  appleWebApp: {
    capable: true,
    title: 'Lowe CodeLab',
    statusBarStyle: 'black-translucent',
  },
  icons: {
    icon: [{ url: `${basePath}/icon.svg`, type: 'image/svg+xml' }],
    apple: [{ url: `${basePath}/icon.svg` }],
  },
  keywords: [
    'programming education',
    'pseudocode',
    'flowchart',
    'python',
    'c++',
    'teacher tools',
    'code visualizer',
  ],
  authors: [{ name: 'Lowe Tekam' }],
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  colorScheme: 'dark light',
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#05070e' },
    { media: '(prefers-color-scheme: light)', color: '#f2f5fc' },
  ],
};

/**
 * Apply the persisted theme before first paint so there is no flash.
 * The store keeps theme inside its JSON payload; we fall back to dark.
 */
const themeBootstrap = `(function(){try{
  var raw = localStorage.getItem('lowe-codelab:data:v1');
  var mode = 'dark';
  var motion = false;
  if (raw) { var d = JSON.parse(raw); if (d && d.theme) mode = d.theme; if (d && d.reduceMotion) motion = true; }
  var systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  var resolved = mode === 'system' ? (systemDark ? 'dark' : 'light') : mode;
  document.documentElement.dataset.theme = resolved === 'light' ? 'light' : 'dark';
  if (motion) document.documentElement.dataset.motion = 'reduced';
} catch (error) {
  document.documentElement.dataset.theme = 'dark';
}})();`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootstrap }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
