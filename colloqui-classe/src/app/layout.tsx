import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Prenotazione Colloqui — Venerdì 18 Dicembre',
  description: 'Prenotazione colloqui di classe (16:00 - 19:30, slot da 10 minuti).',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="it">
      <body className="min-h-screen bg-stone-50 text-stone-900 antialiased">
        {children}
      </body>
    </html>
  );
}
