'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { Session } from '@supabase/supabase-js';
import { supabase, formatOra } from '@/lib/supabase';

type StatoSlot = 'libero' | 'occupato' | 'bloccato';

type RigaDocente = {
  slot_id: string;
  inizio: string;
  fine: string;
  stato: StatoSlot;
  prenotazione_id: string | null;
  nome_cognome: string | null;
  codice_accesso: string | null;
};

function generaCodiceLocale(): string {
  const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += alfabeto[Math.floor(Math.random() * alfabeto.length)];
  }
  return out;
}

export default function PaginaDocente() {
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [erroreLogin, setErroreLogin] = useState('');

  const [righe, setRighe] = useState<RigaDocente[]>([]);
  const [caricamentoDati, setCaricamentoDati] = useState(false);
  const [azioneInCorsoId, setAzioneInCorsoId] = useState<string | null>(null);
  const [messaggio, setMessaggio] = useState<{ tipo: 'ok' | 'err'; testo: string } | null>(null);

  // Stato per blocco slot con Cognome e Nome opzionale
  const [slotDaBloccareId, setSlotDaBloccareId] = useState<string | null>(null);
  const [cognomeNomeBlocco, setCognomeNomeBlocco] = useState('');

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
          stato: s.stato as StatoSlot,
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

  function apriFormBlocco(riga: RigaDocente) {
    setMessaggio(null);
    setSlotDaBloccareId(riga.slot_id);
    setCognomeNomeBlocco(riga.nome_cognome || '');
  }

  function annullaFormBlocco() {
    setSlotDaBloccareId(null);
    setCognomeNomeBlocco('');
  }

  async function handleConfermaBloccaSlot(riga: RigaDocente) {
    if (riga.stato !== 'libero') return;
    setAzioneInCorsoId(riga.slot_id);
    setMessaggio(null);

    const nominativo = cognomeNomeBlocco.trim();

    if (nominativo.length > 0 && nominativo.length < 3) {
      setAzioneInCorsoId(null);
      setMessaggio({
        tipo: 'err',
        testo: 'Inserisci almeno 3 caratteri per Cognome e Nome oppure lascia il campo vuoto.',
      });
      return;
    }

    const { error: errUpd } = await supabase
      .from('slot_colloqui')
      .update({ stato: 'bloccato' })
      .eq('id', riga.slot_id)
      .eq('stato', 'libero');

    if (errUpd) {
      setAzioneInCorsoId(null);
      setMessaggio({ tipo: 'err', testo: 'Impossibile bloccare lo slot.' });
      return;
    }

    if (nominativo.length >= 3) {
      let inserita = false;
      for (let tentativo = 0; tentativo < 5; tentativo++) {
        const codice = generaCodiceLocale();
        const { error: errIns } = await supabase.from('prenotazioni').insert({
          slot_id: riga.slot_id,
          nome_cognome: nominativo,
          codice_accesso: codice,
        });

        if (!errIns) {
          inserita = true;
          break;
        }
      }

      if (!inserita) {
        setAzioneInCorsoId(null);
        setMessaggio({
          tipo: 'err',
          testo: 'Slot bloccato, ma non è stato possibile salvare il nominativo.',
        });
        await caricaTabellaDocente();
        return;
      }
    }

    setAzioneInCorsoId(null);
    setSlotDaBloccareId(null);
    setCognomeNomeBlocco('');
    setMessaggio({
      tipo: 'ok',
      testo: nominativo
        ? `Slot ${formatOra(riga.inizio)} – ${formatOra(riga.fine)} bloccato per ${nominativo}.`
        : `Slot ${formatOra(riga.inizio)} – ${formatOra(riga.fine)} bloccato.`,
    });
    await caricaTabellaDocente();
  }

  async function handleSbloccaSlot(riga: RigaDocente) {
    if (riga.stato !== 'bloccato') return;
    setAzioneInCorsoId(riga.slot_id);
    setMessaggio(null);

    if (riga.prenotazione_id) {
      const { error: errDel } = await supabase
        .from('prenotazioni')
        .delete()
        .eq('id', riga.prenotazione_id);

      if (errDel) {
        setAzioneInCorsoId(null);
        setMessaggio({ tipo: 'err', testo: 'Impossibile rimuovere il nominativo associato.' });
        return;
      }
    }

    const { error: errUpd } = await supabase
      .from('slot_colloqui')
      .update({ stato: 'libero' })
      .eq('id', riga.slot_id)
      .eq('stato', 'bloccato');

    setAzioneInCorsoId(null);

    if (errUpd) {
      setMessaggio({ tipo: 'err', testo: 'Impossibile sbloccare lo slot.' });
      return;
    }

    if (slotDaBloccareId === riga.slot_id) {
      annullaFormBlocco();
    }

    setMessaggio({
      tipo: 'ok',
      testo: `Slot ${formatOra(riga.inizio)} – ${formatOra(riga.fine)} riportato a libero.`,
    });
    await caricaTabellaDocente();
  }

  async function handleLiberaSlot(riga: RigaDocente) {
    setAzioneInCorsoId(riga.slot_id);
    setMessaggio(null);

    if (riga.prenotazione_id) {
      const { error: errDel } = await supabase
        .from('prenotazioni')
        .delete()
        .eq('id', riga.prenotazione_id);

      if (errDel) {
        setAzioneInCorsoId(null);
        setMessaggio({ tipo: 'err', testo: 'Impossibile rimuovere la prenotazione associata.' });
        return;
      }
    }

    const { error: errUpd } = await supabase
      .from('slot_colloqui')
      .update({ stato: 'libero' })
      .eq('id', riga.slot_id);

    setAzioneInCorsoId(null);

    if (errUpd) {
      setMessaggio({ tipo: 'err', testo: 'Impossibile liberare lo slot.' });
      return;
    }

    setMessaggio({
      tipo: 'ok',
      testo: `Slot ${formatOra(riga.inizio)} – ${formatOra(riga.fine)} liberato.`,
    });
    await caricaTabellaDocente();
  }

  function renderStatoPill(stato: StatoSlot) {
    if (stato === 'libero') {
      return <span className="status-pill status-free">Libero</span>;
    }
    if (stato === 'bloccato') {
      return (
        <span
          className="status-pill"
          style={{ background: '#fef3c7', color: '#92400e' }}
        >
          Bloccato
        </span>
      );
    }
    return <span className="status-pill status-busy">Occupato</span>;
  }

  function esportaCSV() {
    const intestazioni = ['Orario', 'Stato', 'Cognome e Nome', 'Codice'];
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
  const bloccati = righe.filter((r) => r.stato === 'bloccato').length;
  const liberi = righe.filter((r) => r.stato === 'libero').length;

  return (
    <main className="page-wrap">
      <header className="hero-card">
        <div>
          <span className="hero-badge">Pannello Docente</span>
          <h1 className="hero-title">Riepilogo Colloqui — 18 Dicembre</h1>
          <p className="hero-sub">
            Prenotati: <strong>{occupati}</strong> · Bloccati: <strong>{bloccati}</strong> · Liberi:{' '}
            <strong>{liberi}</strong> · Totale: <strong>{righe.length}</strong>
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

      {messaggio && (
        <div className={`alert ${messaggio.tipo === 'ok' ? 'alert-ok' : 'alert-err'}`}>
          {messaggio.testo}
        </div>
      )}

      {caricamentoDati ? (
        <p className="card-desc">Caricamento elenco...</p>
      ) : (
        <div className="table-wrap">
          <table className="doc-table">
            <thead>
              <tr>
                <th>Orario</th>
                <th>Stato</th>
                <th>Cognome e Nome</th>
                <th>Codice</th>
                <th className="no-print" style={{ textAlign: 'right' }}>Azione</th>
              </tr>
            </thead>
            <tbody>
              {righe.map((r) => {
                const isBusyRow = azioneInCorsoId === r.slot_id;
                const isEditingBlock = slotDaBloccareId === r.slot_id && r.stato === 'libero';

                return (
                  <tr key={r.slot_id}>
                    <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>
                      {formatOra(r.inizio)} – {formatOra(r.fine)}
                    </td>
                    <td>{renderStatoPill(r.stato)}</td>
                    <td style={{ fontWeight: 600 }}>
                      {isEditingBlock ? (
                        <input
                          type="text"
                          value={cognomeNomeBlocco}
                          onChange={(e) => setCognomeNomeBlocco(e.target.value)}
                          placeholder="Cognome e Nome genitore (opzionale)"
                          className="input-field"
                          style={{ padding: '7px 10px', fontSize: 13, width: '100%', minWidth: 210 }}
                          autoFocus
                        />
                      ) : (
                        r.nome_cognome || '—'
                      )}
                    </td>
                    <td style={{ fontFamily: 'monospace', fontSize: 13, color: '#64748b' }}>
                      {r.codice_accesso || '—'}
                    </td>
                    <td className="no-print" style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        {r.stato === 'libero' && !isEditingBlock && (
                          <button
                            type="button"
                            disabled={isBusyRow}
                            onClick={() => apriFormBlocco(r)}
                            className="btn btn-ghost"
                            style={{ padding: '6px 12px', fontSize: 12 }}
                          >
                            Blocca slot
                          </button>
                        )}
                        {isEditingBlock && (
                          <>
                            <button
                              type="button"
                              disabled={isBusyRow}
                              onClick={() => handleConfermaBloccaSlot(r)}
                              className="btn btn-green"
                              style={{ padding: '6px 12px', fontSize: 12 }}
                            >
                              {isBusyRow ? 'Salvataggio...' : 'Conferma blocco'}
                            </button>
                            <button
                              type="button"
                              disabled={isBusyRow}
                              onClick={annullaFormBlocco}
                              className="btn btn-ghost"
                              style={{ padding: '6px 12px', fontSize: 12 }}
                            >
                              Annulla
                            </button>
                          </>
                        )}
                        {r.stato === 'bloccato' && (
                          <button
                            type="button"
                            disabled={isBusyRow}
                            onClick={() => handleSbloccaSlot(r)}
                            className="btn btn-blue"
                            style={{ padding: '6px 12px', fontSize: 12 }}
                          >
                            Sblocca slot
                          </button>
                        )}
                        {r.stato === 'occupato' && (
                          <button
                            type="button"
                            disabled={isBusyRow}
                            onClick={() => handleLiberaSlot(r)}
                            className="btn btn-danger-outline"
                            style={{ padding: '6px 12px', fontSize: 12 }}
                          >
                            Libera slot
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
