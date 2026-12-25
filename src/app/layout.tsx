import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  display: 'swap',
  variable: '--font-inter',
});

export const metadata: Metadata = {
  title: 'Cartaz Rio — Claro & Petrobras',
  description:
    'Agenda minimalista de eventos, shows, festivais e espetáculos patrocinados pela Claro e pela Petrobras no Rio de Janeiro.',
};

export const viewport: Viewport = {
  themeColor: '#ffffff',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" className={inter.variable}>
      <body className="font-sans bg-[var(--bg)] text-[var(--text-primary)]">{children}</body>
    </html>
  );
}
