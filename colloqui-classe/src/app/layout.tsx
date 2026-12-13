import type { Metadata } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
});

export const metadata: Metadata = {
  title: 'Colloqui generali 2D - prof.sse Musmeci (italiano), Noci (tecnologia), Gandola (musica) — Venerdì 18 Dicembre',
  description: 'Prenotazione colloqui di classe (16:00 - 19:30, slot da 10 minuti).',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="it">
      <body className={jakarta.className}>{children}</body>
    </html>
  );
}
