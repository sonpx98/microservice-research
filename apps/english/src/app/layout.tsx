import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/literata/wght.css';
import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/500.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/800.css';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'English', template: '%s · English' },
  description: 'Read, listen and speak along.',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

// Follows the system setting. Runs before paint so a dark system never sees a white flash.
const followSystem = `(()=>{const m=matchMedia('(prefers-color-scheme: dark)'),f=()=>document.documentElement.classList.toggle('dark',m.matches);f();m.addEventListener('change',f)})()`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: followSystem }} />
      </head>
      <body data-theme="booth">{children}</body>
    </html>
  );
}
