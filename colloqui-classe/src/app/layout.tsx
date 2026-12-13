import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';

const inter = Inter({ subsets: ['latin'] });

export const metadata: Metadata = {
  title: 'Colloqui di Classe — Venerdì 18 Dicembre',
  description: 'Prenotazione colloqui di classe (16:00 - 19:30, slot da 10 minuti).',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="it">
      <body className={`${inter.className} min-h-screen bg-slate-100 text-slate-900 antialiased`}>
        {children}
      </body>
    </html>
  );
}
