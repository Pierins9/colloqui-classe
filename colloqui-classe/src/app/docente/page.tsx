'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { Session } from '@supabase/supabase-js';
import { supabase, formatOra } from '@/lib/supabase';

type RigaDocente = {
  slot_id: string;
  inizio: string;
  fine: string;
  stato: 'libero' | 'occupato' | 'bloccato';
  prenotazione_id: string | null;
  nome_cognome: string | null;
  codice_accesso: string | null;
};

export default function PaginaDocente() {
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [erroreLogin, setErroreLogin] = useState('');

  const [righe, setRighe] = useState<RigaDocente[]>([]);
  const [caricamentoDati, setCaricamentoDati] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nuovaSessione) => {
      setSession(nuovaSessione);
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  async function caricaTabellaDocente() {
    setCaricamentoDati(true);

    const { data: slots, error: errSlots } = await supabase
      .from('slot_colloqui')
      .select('id, inizio, fine, stato')
      .order('inizio', { ascending: true });

    const { data: pren, error: errPren } = await supabase
      .from('prenotazioni')
      .select('id, slot_id, nome_cognome, codice_accesso');

    if (!errSlots && !errPren && slots) {
      const mappaPren = new Map<string, { id: string; nome_cognome: string; codice_accesso: string }>();
      (pren || []).forEach((p) => {
        mappaPren.set(p.slot_id, {
          id: p.id,
          nome_cognome: p.nome_cognome,
          codice_accesso: p.codice_accesso,
        });
      });

      const combinate: RigaDocente[] = slots.map((s) => {
        const p = mappaPren.get(s.id);
        return {
          slot_id: s.id,
          inizio: s.inizio,
          fine: s.fine,
          stato: s.stato,
          prenotazione_id: p?.id ?? null,
          nome_cognome: p?.nome_cognome ?? null,
          codice_accesso: p?.codice_accesso ?? null,
        };
      });

      setRighe(combinate);
    }

    setCaricamentoDati(false);
  }

  useEffect(() => {
    if (session) {
      caricaTabellaDocente();
    }
  }, [session]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setErroreLogin('');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setErroreLogin('Credenziali non valide.');
    }
  }

  async function handleLogout() {
    await supabase.auth.signOut();
  }

  async function handleLiberaSlot(riga: RigaDocente) {
    if (riga.prenotazione_id) {
      await supabase.from('prenotazioni').delete().eq('id', riga.prenotazione_id);
    }
    await supabase.from('slot_colloqui').update({ stato: 'libero' }).eq('id', riga.slot_id);
    caricaTabellaDocente();
  }

  function esportaCSV() {
    const intestazioni = ['Orario', 'Stato', 'Nome e Cognome', 'Codice'];
    const linee = righe.map((r) => [
      `"${formatOra(r.inizio)} - ${formatOra(r.fine)}"`,
      `"${r.stato}"`,
      `"${(r.nome_cognome || '').replace(/"/g, '""')}"`,
      `"${r.codice_accesso || ''}"`,
    ]);
    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [intestazioni.join(';'), ...linee.map((l) => l.join(';'))].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', 'colloqui-18-dicembre.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  if (authLoading) {
    return <main className="mx-auto max-w-4xl px-4 py-8 text-sm">Verifica sessione...</main>;
  }

  if (!session) {
    return (
      <main className="mx-auto max-w-md px-4 py-12">
        <div className="mb-4">
          <Link href="/" className="text-sm text-stone-600 hover:underline">
            ← Torna alla pagina genitori
          </Link>
        </div>
        <div className="rounded-lg border border-stone-200 bg-white p-6">
          <h1 className="text-xl font-bold">Area Docente</h1>
          <p className="mt-1 text-xs text-stone-500">
            Accedi con email e password configurate su Supabase Auth.
          </p>

          <form onSubmit={handleLogin} className="mt-4 space-y-3">
            <div>
              <label className="block text-xs font-semibold text-stone-700">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            {erroreLogin && <p className="text-xs font-medium text-red-600">{erroreLogin}</p>}
            <button
              type="submit"
              className="w-full rounded bg-stone-900 py-2 text-sm font-semibold text-white hover:bg-stone-800"
            >
              Accedi
            </button>
          </form>
        </div>
      </main>
    );
  }

  const occupati = righe.filter((r) => r.stato === 'occupato').length;
  const liberi = righe.filter((r) => r.stato === 'libero').length;

  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold">Riepilogo Colloqui — Venerdì 18 Dicembre</h1>
          <p className="text-sm text-stone-600">
            Prenotati: <strong>{occupati}</strong> · Liberi: <strong>{liberi}</strong> · Totale:{' '}
            <strong>{righe.length}</strong>
          </p>
        </div>

        <div className="no-print flex flex-wrap gap-2">
          <button
            type="button"
            onClick={caricaTabellaDocente}
            className="rounded border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-stone-100"
          >
            Aggiorna
          </button>
          <button
            type="button"
            onClick={esportaCSV}
            className="rounded bg-stone-800 px-3 py-1.5 text-sm font-medium text-white hover:bg-stone-700"
          >
            Esporta CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded bg-emerald-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-800"
          >
            Stampa / Salva PDF
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="rounded border border-stone-300 px-3 py-1.5 text-sm text-stone-600 hover:bg-stone-100"
          >
            Esci
          </button>
        </div>
      </header>

      {caricamentoDati ? (
        <p className="text-sm text-stone-500">Caricamento elenco...</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-stone-200 bg-stone-100 text-xs uppercase text-stone-600">
                <th className="px-4 py-3">Orario</th>
                <th className="px-4 py-3">Stato</th>
                <th className="px-4 py-3">Genitore</th>
                <th className="px-4 py-3">Codice</th>
                <th className="no-print px-4 py-3 text-right">Azione</th>
              </tr>
            </thead>
            <tbody>
              {righe.map((r) => (
                <tr key={r.slot_id} className="border-b border-stone-100 last:border-none">
                  <td className="px-4 py-2.5 font-mono font-semibold">
                    {formatOra(r.inizio)} – {formatOra(r.fine)}
                  </td>
                  <td className="px-4 py-2.5">
                    {r.stato === 'libero' ? (
                      <span className="inline-block rounded bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                        Libero
                      </span>
                    ) : (
                      <span className="inline-block rounded bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">
                        Occupato
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 font-medium">{r.nome_cognome || '—'}</td>
                  <td className="px-4 py-2.5 font-mono text-xs text-stone-600">
                    {r.codice_accesso || '—'}
                  </td>
                  <td className="no-print px-4 py-2.5 text-right">
                    {r.stato !== 'libero' && (
                      <button
                        type="button"
                        onClick={() => handleLiberaSlot(r)}
                        className="rounded border border-stone-300 px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100"
                      >
                        Libera slot
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
