import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';

const inter = Inter({ subsets: ['latin'], display: 'swap' });

const SCHOOL_LOGO_URL =
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEgaAVN3-qAI3aTSLi8D1eBJgglbs5O1K-j231Xbv4_7fXZgLTvz2ZGmpxelUfMdZwmdwcnS77A1Z33wuxF5zlmELhN4N-qQkZFnHKjiJVZLX229D9K56cSDQ2-rUXX2lNMW8UF1bBl8GVQcPHhuw4oLw0ISHBxXYEEfB3Ta9oJg67rNehit4x9toh7Ym9k/s884/logo%20SMA%20MUHAMMADIYAH%2018%20JAKARTA%20-%203.png';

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
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className={`${inter.className} antialiased bg-slate-50 text-slate-900`}>
        {children}
      </body>
    </html>
  );
}
