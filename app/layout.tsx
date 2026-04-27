import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Yomu · 読む',
  description: 'App de leitura imersiva de japonês',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <body className="min-h-screen" style={{ background: 'var(--paper-bg)', color: 'var(--ink)' }}>
        {children}
      </body>
    </html>
  );
}
