import type { Metadata, Viewport } from 'next';
import './globals.css';
import { ExambroToolbar } from '@/components/ExambroToolbar';

export const metadata: Metadata = {
  title: 'SIPENA — SMA Muhammadiyah 18 Jakarta',
  description: 'Aplikasi Ujian Berbasis Komputer SMA Muhammadiyah 18 Jakarta',
  icons: {
    icon: [
      { url: '/favicon.ico?v=3', sizes: '16x16 32x32 48x48', type: 'image/x-icon' },
      { url: '/images/logo-sipena-clean.png?v=3', sizes: '512x512', type: 'image/png' },
    ],
    shortcut: '/favicon.ico?v=3',
    apple: '/images/logo-sipena-clean.png?v=3',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="antialiased bg-slate-50 text-slate-900">
        <ExambroToolbar />
        {children}
      </body>
    </html>
  );
}
