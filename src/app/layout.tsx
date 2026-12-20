import type { Metadata, Viewport } from 'next';
import './globals.css';
import { ExambroToolbar } from '@/components/ExambroToolbar';

const SCHOOL_LOGO_URL = '/sipena-logo.jpeg';

export const metadata: Metadata = {
  title: 'SIPENA - Sistem Penilaian Akademik CBT Online',
  description: 'Aplikasi Ujian Berbasis Komputer SMA Muhammadiyah 18 Jakarta',
  icons: {
    icon: SCHOOL_LOGO_URL,
    apple: SCHOOL_LOGO_URL,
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
