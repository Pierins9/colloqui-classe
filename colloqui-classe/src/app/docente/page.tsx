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
    return <main className="page-wrap">Verifica sessione...</main>;
  }

  if (!session) {
    return (
      <main className="page-wrap" style={{ maxWidth: 460 }}>
        <div style={{ marginBottom: 16 }}>
          <Link href="/" style={{ fontSize: 14, fontWeight: 600, color: '#334155', textDecoration: 'none' }}>
            ← Torna alla pagina genitori
          </Link>
        </div>
        <div className="card">
          <h1 className="card-title" style={{ fontSize: 22 }}>Area Docente</h1>
          <p className="card-desc">Accedi con le tue credenziali docente.</p>

          <form onSubmit={handleLogin} style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input-field"
                style={{ width: '100%' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="input-field"
                style={{ width: '100%' }}
              />
            </div>
            {erroreLogin && <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: '#dc2626' }}>{erroreLogin}</p>}
            <button type="submit" className="btn btn-dark" style={{ width: '100%' }}>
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
    <main className="page-wrap">
      <header className="hero-card">
        <div>
          <span className="hero-badge">Pannello Docente</span>
          <h1 className="hero-title">Riepilogo Colloqui — 18 Dicembre</h1>
          <p className="hero-sub">
            Prenotati: <strong>{occupati}</strong> · Liberi: <strong>{liberi}</strong> · Totale:{' '}
            <strong>{righe.length}</strong>
          </p>
        </div>

        <div className="no-print" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button type="button" onClick={caricaTabellaDocente} className="btn btn-ghost">
            Aggiorna
          </button>
          <button type="button" onClick={esportaCSV} className="btn btn-blue">
            Esporta CSV
          </button>
          <button type="button" onClick={() => window.print()} className="btn btn-green">
            Stampa / Salva PDF
          </button>
          <button type="button" onClick={handleLogout} className="btn btn-danger-outline">
            Esci
          </button>
        </div>
      </header>

      {caricamentoDati ? (
        <p className="card-desc">Caricamento elenco...</p>
      ) : (
        <div className="table-wrap">
          <table className="doc-table">
            <thead>
              <tr>
                <th>Orario</th>
                <th>Stato</th>
                <th>Genitore</th>
                <th>Codice</th>
                <th className="no-print" style={{ textAlign: 'right' }}>Azione</th>
              </tr>
            </thead>
            <tbody>
              {righe.map((r) => (
                <tr key={r.slot_id}>
                  <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>
                    {formatOra(r.inizio)} – {formatOra(r.fine)}
                  </td>
                  <td>
                    {r.stato === 'libero' ? (
                      <span className="status-pill status-free">Libero</span>
                    ) : (
                      <span className="status-pill status-busy">Occupato</span>
                    )}
                  </td>
                  <td style={{ fontWeight: 600 }}>{r.nome_cognome || '—'}</td>
                  <td style={{ fontFamily: 'monospace', fontSize: 13, color: '#64748b' }}>
                    {r.codice_accesso || '—'}
                  </td>
                  <td className="no-print" style={{ textAlign: 'right' }}>
                    {r.stato !== 'libero' && (
                      <button
                        type="button"
                        onClick={() => handleLiberaSlot(r)}
                        className="btn btn-ghost"
                        style={{ padding: '6px 12px', fontSize: 12 }}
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
