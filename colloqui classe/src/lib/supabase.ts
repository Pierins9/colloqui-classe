import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export type SlotColloquio = {
  id: string;
  inizio: string;
  fine: string;
  stato: 'libero' | 'occupato' | 'bloccato';
};

export type PrenotazioneDettaglio = {
  prenotazione_id: string;
  nome_cognome: string;
  codice_accesso: string;
  slot_id: string;
  inizio: string;
  fine: string;
  puo_spostare: boolean;
  limite_spostamento: string;
};

export function formatOra(iso: string): string {
  return new Date(iso).toLocaleTimeString('it-IT', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Rome',
  });
}