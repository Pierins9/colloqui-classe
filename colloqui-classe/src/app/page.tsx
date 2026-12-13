'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  supabase,
  SlotColloquio,
  PrenotazioneDettaglio,
  formatOra,
} from '@/lib/supabase';

const STORAGE_KEY = 'codice_colloquio_18dic';

export default function PaginaGenitori() {
  const [slots, setSlots] = useState<SlotColloquio[]>([]);
  const [loading, setLoading] = useState(true);
  const [messaggio, setMessaggio] = useState<{ tipo: 'ok' | 'err'; testo: string } | null>(null);

  const [slotSelezionato, setSlotSelezionato] = useState<SlotColloquio | null>(null);
  const [nomeCognome, setNomeCognome] = useState('');
  const [invioInCorso, setInvioInCorso] = useState(false);

  const [appenaPrenotato, setAppenaPrenotato] = useState<{
    codice: string;
    nome: string;
    inizio: string;
    fine: string;
  } | null>(null);

  const [codiceInput, setCodiceInput] = useState('');
  const [prenotazioneAttiva, setPrenotazioneAttiva] = useState<PrenotazioneDettaglio | null>(null);
  const [modalitaSposta, setModalitaSposta] = useState(false);

  async function caricaSlots() {
    const { data, error } = await supabase
      .from('slot_colloqui')
      .select('id, inizio, fine, stato')
      .order('inizio', { ascending: true });

    if (!error && data) {
      setSlots(data as SlotColloquio[]);
    }
    setLoading(false);
  }

  async function cercaCodice(codiceDaCercare: string, silenzioso = false) {
    const pulito = codiceDaCercare.trim().toUpperCase();
    if (!pulito) return;

    const { data, error } = await supabase.rpc('recupera_prenotazione', {
      p_codice: pulito,
    });

    if (error || !data?.ok) {
      if (!silenzioso) {
        setPrenotazioneAttiva(null);
        setMessaggio({ tipo: 'err', testo: data?.errore || 'Codice non trovato.' });
      }
      return;
    }

    setPrenotazioneAttiva(data as PrenotazioneDettaglio);
    setModalitaSposta(false);
    if (!silenzioso) setMessaggio(null);
  }

  useEffect(() => {
    caricaSlots();

    const salvato = typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    if (salvato) {
      setCodiceInput(salvato);
      cercaCodice(salvato, true);
    }

    const channel = supabase
      .channel('slots-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'slot_colloqui' },
        () => {
          caricaSlots();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  async function handlePrenota(e: React.FormEvent) {
    e.preventDefault();
    if (!slotSelezionato) return;
    setInvioInCorso(true);
    setMessaggio(null);

    const { data, error } = await supabase.rpc('prenota_slot', {
      p_slot_id: slotSelezionato.id,
      p_nome_cognome: nomeCognome.trim(),
    });

    setInvioInCorso(false);

    if (error || !data?.ok) {
      setMessaggio({
        tipo: 'err',
        testo: data?.errore || 'Impossibile completare la prenotazione.',
      });
      caricaSlots();
      return;
    }

    localStorage.setItem(STORAGE_KEY, data.codice_accesso);
    setCodiceInput(data.codice_accesso);
    setAppenaPrenotato({
      codice: data.codice_accesso,
      nome: data.nome_cognome,
      inizio: data.inizio,
      fine: data.fine,
    });
    setPrenotazioneAttiva({
      prenotazione_id: data.prenotazione_id,
      nome_cognome: data.nome_cognome,
      codice_accesso: data.codice_accesso,
      slot_id: data.slot_id,
      inizio: data.inizio,
      fine: data.fine,
      puo_spostare: true,
      limite_spostamento: '',
    });
    setSlotSelezionato(null);
    setNomeCognome('');
    caricaSlots();
  }

  async function handleSpostaSlot(nuovoSlot: SlotColloquio) {
    if (!prenotazioneAttiva) return;
    setInvioInCorso(true);
    setMessaggio(null);

    const { data, error } = await supabase.rpc('sposta_prenotazione', {
      p_codice: prenotazioneAttiva.codice_accesso,
      p_nuovo_slot_id: nuovoSlot.id,
    });

    setInvioInCorso(false);

    if (error || !data?.ok) {
      setMessaggio({
        tipo: 'err',
        testo: data?.errore || 'Impossibile spostare la prenotazione.',
      });
      caricaSlots();
      return;
    }

    setModalitaSposta(false);
    setMessaggio({
      tipo: 'ok',
      testo: `Orario aggiornato alle ${formatOra(data.inizio)} – ${formatOra(data.fine)}.`,
    });
    await cercaCodice(prenotazioneAttiva.codice_accesso, true);
    caricaSlots();
  }

  async function handleCancellaPrenotazione() {
    if (!prenotazioneAttiva) return;
    setInvioInCorso(true);
    setMessaggio(null);

    const { data, error } = await supabase.rpc('cancella_prenotazione', {
      p_codice: prenotazioneAttiva.codice_accesso,
    });

    setInvioInCorso(false);

    if (error || !data?.ok) {
      setMessaggio({
        tipo: 'err',
        testo: data?.errore || 'Impossibile cancellare la prenotazione.',
      });
      return;
    }

    localStorage.removeItem(STORAGE_KEY);
    setPrenotazioneAttiva(null);
    setAppenaPrenotato(null);
    setModalitaSposta(false);
    setMessaggio({ tipo: 'ok', testo: 'Prenotazione cancellata. Lo slot è ora nuovamente libero.' });
    caricaSlots();
  }

  function copiaCodice(codice: string) {
    navigator.clipboard.writeText(codice);
    setMessaggio({ tipo: 'ok', testo: `Codice ${codice} copiato negli appunti.` });
  }

  const liberiCount = slots.filter((s) => s.stato === 'libero').length;
  const occupatiCount = slots.filter((s) => s.stato !== 'libero').length;

  return (
    <main className="page-wrap">
      {/* Intestazione */}
      <header className="hero-card">
        <div>
          <span className="hero-badge">Ricevimento Genitori</span>
          <h1 className="hero-title">Colloqui di Classe</h1>
          <p className="hero-sub">
            Venerdì 18 dicembre · Fascia <strong>16:00 – 19:30</strong> · Durata{' '}
            <strong>10 minuti</strong> per colloquio
          </p>
        </div>
        <Link href="/docente" className="btn-docente">
          Area docente →
        </Link>
      </header>

      {messaggio && (
        <div className={`alert ${messaggio.tipo === 'ok' ? 'alert-ok' : 'alert-err'}`}>
          {messaggio.testo}
        </div>
      )}

      {/* Riepilogo prenotazione appena effettuata */}
      {appenaPrenotato && (
        <section className="card card-highlight">
          <p style={{ margin: 0, fontSize: 12, fontWeight: 800, color: '#059669', textTransform: 'uppercase' }}>
            Prenotazione confermata
          </p>
          <h2 style={{ margin: '6px 0 4px', fontSize: 22, fontWeight: 800 }}>
            {appenaPrenotato.nome} ·{' '}
            <span style={{ color: '#047857' }}>
              {formatOra(appenaPrenotato.inizio)} – {formatOra(appenaPrenotato.fine)}
            </span>
          </h2>
          <p className="card-desc">
            Segnati questo codice personale per rientrare, spostare l&apos;orario (fino alle 23:59
            di giovedì 17 dicembre) o cancellare la prenotazione:
          </p>
          <div className="code-box">
            <span className="code-value">{appenaPrenotato.codice}</span>
            <button
              type="button"
              onClick={() => copiaCodice(appenaPrenotato.codice)}
              className="btn btn-dark"
            >
              Copia codice
            </button>
          </div>
        </section>
      )}

      {/* Gestione prenotazione con codice */}
      <section className="card">
        <h2 className="card-title">Hai già prenotato? Gestisci orario o cancellazione</h2>
        <p className="card-desc">
          Spostamento orario consentito fino alle <strong>23:59 di giovedì 17 dicembre</strong> ·
          Cancellazione sempre disponibile
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            cercaCodice(codiceInput);
          }}
          className="form-row"
        >
          <input
            type="text"
            value={codiceInput}
            onChange={(e) => setCodiceInput(e.target.value.toUpperCase())}
            placeholder="Es. K7M9P2"
            maxLength={10}
            className="input-field input-code"
          />
          <button type="submit" className="btn btn-dark">
            Verifica codice
          </button>
        </form>

        {prenotazioneAttiva && (
          <div className="active-booking-box">
            <div className="active-booking-header">
              <div>
                <p style={{ margin: 0, fontWeight: 700, fontSize: 15 }}>
                  {prenotazioneAttiva.nome_cognome}{' '}
                  <span
                    style={{
                      marginLeft: 8,
                      background: '#e2e8f0',
                      padding: '2px 8px',
                      borderRadius: 6,
                      fontSize: 12,
                      fontFamily: 'monospace',
                    }}
                  >
                    {prenotazioneAttiva.codice_accesso}
                  </span>
                </p>
                <p style={{ margin: '4px 0 0', fontSize: 14, color: '#334155' }}>
                  Orario attuale:{' '}
                  <strong>
                    {formatOra(prenotazioneAttiva.inizio)} – {formatOra(prenotazioneAttiva.fine)}
                  </strong>
                </p>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {prenotazioneAttiva.puo_spostare && (
                  <button
                    type="button"
                    onClick={() => setModalitaSposta((v) => !v)}
                    className="btn btn-blue"
                  >
                    {modalitaSposta ? 'Chiudi modifica' : 'Sposta orario'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={invioInCorso}
                  onClick={handleCancellaPrenotazione}
                  className="btn btn-danger-outline"
                >
                  Cancella prenotazione
                </button>
              </div>
            </div>

            {!prenotazioneAttiva.puo_spostare && (
              <p
                style={{
                  marginTop: 12,
                  padding: '8px 12px',
                  borderRadius: 8,
                  background: '#fef3c7',
                  color: '#92400e',
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                Il termine per spostare l&apos;orario (17 dicembre alle 23:59) è terminato: puoi
                solo cancellare la prenotazione.
              </p>
            )}

            {modalitaSposta && prenotazioneAttiva.puo_spostare && (
              <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid #e2e8f0' }}>
                <p style={{ margin: 0, fontSize: 12, fontWeight: 700, color: '#475569' }}>
                  CLICCA SU UN ORARIO VERDE PER SPOSTARE LA PRENOTAZIONE:
                </p>
                <div className="mini-slots-grid">
                  {slots.map((s) => {
                    const libero = s.stato === 'libero';
                    return (
                      <button
                        key={s.id}
                        type="button"
                        disabled={!libero || invioInCorso}
                        onClick={() => handleSpostaSlot(s)}
                        className={`mini-slot ${libero ? 'slot-free' : 'slot-busy'}`}
                      >
                        {formatOra(s.inizio)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Form conferma slot selezionato */}
      {slotSelezionato && (
        <section className="card card-highlight">
          <h2 className="card-title">
            Prenota fascia{' '}
            <span style={{ color: '#059669' }}>
              {formatOra(slotSelezionato.inizio)} – {formatOra(slotSelezionato.fine)}
            </span>
          </h2>
          <p className="card-desc">Inserisci Nome e Cognome (massimo uno slot per famiglia).</p>

          <form onSubmit={handlePrenota} className="form-row">
            <input
              type="text"
              required
              value={nomeCognome}
              onChange={(e) => setNomeCognome(e.target.value)}
              placeholder="Es. Maria Rossi"
              className="input-field input-name"
            />
            <button type="submit" disabled={invioInCorso} className="btn btn-green">
              {invioInCorso ? 'Salvataggio...' : 'Conferma prenotazione'}
            </button>
            <button
              type="button"
              onClick={() => setSlotSelezionato(null)}
              className="btn btn-ghost"
            >
              Annulla
            </button>
          </form>
        </section>
      )}

      {/* Griglia degli orari */}
      <section className="card">
        <div className="grid-header">
          <div>
            <h2 className="card-title">Orari disponibili — Venerdì 18 dicembre</h2>
            <p className="card-desc">
              <strong>{liberiCount}</strong> liberi · <strong>{occupatiCount}</strong> occupati su{' '}
              {slots.length} slot totali
            </p>
          </div>

          <div className="legend">
            <span className="legend-pill legend-free">
              <span className="dot dot-free" /> Libero
            </span>
            <span className="legend-pill legend-busy">
              <span className="dot dot-busy" /> Occupato
            </span>
          </div>
        </div>

        {loading ? (
          <p className="card-desc">Caricamento orari in corso...</p>
        ) : (
          <div className="slots-grid">
            {slots.map((slot) => {
              const isLibero = slot.stato === 'libero';
              return (
                <button
                  key={slot.id}
                  type="button"
                  disabled={!isLibero}
                  onClick={() => {
                    setMessaggio(null);
                    setAppenaPrenotato(null);
                    setSlotSelezionato(slot);
                  }}
                  className={`slot-btn ${isLibero ? 'slot-free' : 'slot-busy'}`}
                >
                  <span className="slot-time">
                    {formatOra(slot.inizio)} – {formatOra(slot.fine)}
                  </span>
                  <span className="slot-badge">{isLibero ? 'Libero' : 'Occupato'}</span>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
    </main>
  );
}
