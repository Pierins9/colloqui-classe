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
  const [erroreConnessione, setErroreConnessione] = useState<string | null>(null);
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
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
      setErroreConnessione(
        'Mancano le variabili NEXT_PUBLIC_SUPABASE_URL o NEXT_PUBLIC_SUPABASE_ANON_KEY su Vercel.'
      );
      setLoading(false);
      return;
    }

    const { data, error } = await supabase
      .from('slot_colloqui')
      .select('id, inizio, fine, stato')
      .order('inizio', { ascending: true });

    if (error) {
      setErroreConnessione(`Errore caricamento slot: ${error.message}`);
    } else if (data) {
      setErroreConnessione(null);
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
    setMessaggio({ tipo: 'ok', testo: 'Prenotazione cancellata. Lo slot è ora libero.' });
    caricaSlots();
  }

  function copiaCodice(codice: string) {
    navigator.clipboard.writeText(codice);
    setMessaggio({ tipo: 'ok', testo: `Codice ${codice} copiato negli appunti.` });
  }

  const liberiCount = slots.filter((s) => s.stato === 'libero').length;
  const occupatiCount = slots.filter((s) => s.stato !== 'libero').length;

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      {/* Header card */}
      <header className="mb-6 flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center">
        <div>
          <span className="inline-block rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
            Ricevimento Genitori
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Colloqui di Classe
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Venerdì 18 dicembre · Fascia <strong>16:00 – 19:30</strong> · Durata{' '}
            <strong>10 minuti</strong> per colloquio
          </p>
        </div>

        <Link
          href="/docente"
          className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-800 transition hover:bg-slate-200"
        >
          Area docente →
        </Link>
      </header>

      {erroreConnessione && (
        <div className="mb-6 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm font-medium text-amber-950">
          {erroreConnessione}
        </div>
      )}

      {messaggio && (
        <div
          className={`mb-6 rounded-xl border p-4 text-sm font-medium shadow-sm ${
            messaggio.tipo === 'ok'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
              : 'border-red-300 bg-red-50 text-red-950'
          }`}
        >
          {messaggio.testo}
        </div>
      )}

      {/* Conferma immediata con codice */}
      {appenaPrenotato && (
        <section className="mb-6 rounded-2xl border-2 border-emerald-600 bg-emerald-50 p-6 shadow-sm">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                Conferma prenotazione
              </p>
              <h2 className="mt-1 text-xl font-bold text-slate-900">
                {appenaPrenotato.nome} ·{' '}
                <span className="text-emerald-800">
                  {formatOra(appenaPrenotato.inizio)} – {formatOra(appenaPrenotato.fine)}
                </span>
              </h2>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-white px-4 py-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Il tuo codice personale
              </p>
              <div className="mt-1 flex items-center gap-3">
                <span className="font-mono text-2xl font-extrabold tracking-widest text-slate-900">
                  {appenaPrenotato.codice}
                </span>
                <button
                  type="button"
                  onClick={() => copiaCodice(appenaPrenotato.codice)}
                  className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-700"
                >
                  Copia
                </button>
              </div>
            </div>
          </div>

          <p className="mt-4 text-xs leading-relaxed text-slate-700">
            Segnati questo codice per rientrare e gestire la prenotazione: puoi{' '}
            <strong>spostare l&apos;orario fino alle 23:59 di giovedì 17 dicembre</strong>; dopo tale
            scadenza potrai solo <strong>cancellare</strong> in caso di imprevisto.
          </p>
        </section>
      )}

      {/* Rientro con codice */}
      <section className="mb-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Hai già prenotato? Gestisci orario o cancellazione
            </h2>
            <p className="text-xs text-slate-500">
              Spostamento consentito fino alle 23:59 di giovedì 17 dicembre · Cancellazione sempre
              disponibile
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            cercaCodice(codiceInput);
          }}
          className="mt-4 flex flex-wrap gap-2.5"
        >
          <input
            type="text"
            value={codiceInput}
            onChange={(e) => setCodiceInput(e.target.value.toUpperCase())}
            placeholder="Inserisci codice (es. K7M9P2)"
            maxLength={10}
            className="w-52 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 font-mono text-sm font-semibold uppercase text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800"
          >
            Verifica codice
          </button>
        </form>

        {prenotazioneAttiva && (
          <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-slate-900">
                  {prenotazioneAttiva.nome_cognome}{' '}
                  <span className="ml-1.5 rounded bg-slate-200 px-2 py-0.5 font-mono text-xs text-slate-700">
                    {prenotazioneAttiva.codice_accesso}
                  </span>
                </p>
                <p className="mt-1 text-sm text-slate-700">
                  Orario prenotato:{' '}
                  <strong className="text-slate-900">
                    {formatOra(prenotazioneAttiva.inizio)} – {formatOra(prenotazioneAttiva.fine)}
                  </strong>
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {prenotazioneAttiva.puo_spostare && (
                  <button
                    type="button"
                    onClick={() => setModalitaSposta((v) => !v)}
                    className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-700"
                  >
                    {modalitaSposta ? 'Chiudi modifica' : 'Sposta orario'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={invioInCorso}
                  onClick={handleCancellaPrenotazione}
                  className="rounded-xl border border-red-300 bg-white px-4 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-50"
                >
                  Cancella prenotazione
                </button>
              </div>
            </div>

            {!prenotazioneAttiva.puo_spostare && (
              <p className="mt-3 rounded-lg bg-amber-100 px-3 py-2 text-xs font-medium text-amber-900">
                Termine per spostare l&apos;orario (17 dicembre ore 23:59) superato: è possibile solo
                cancellare la prenotazione.
              </p>
            )}

            {modalitaSposta && prenotazioneAttiva.puo_spostare && (
              <div className="mt-4 border-t border-slate-200 pt-4">
                <p className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-600">
                  Seleziona un nuovo slot VERDE disponibile:
                </p>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-7">
                  {slots.map((s) => {
                    const libero = s.stato === 'libero';
                    return (
                      <button
                        key={s.id}
                        type="button"
                        disabled={!libero || invioInCorso}
                        onClick={() => handleSpostaSlot(s)}
                        className={`rounded-xl px-2.5 py-2.5 text-xs font-bold transition ${
                          libero
                            ? 'bg-emerald-600 text-white shadow-sm hover:bg-emerald-700'
                            : 'cursor-not-allowed bg-red-600/80 text-white opacity-60'
                        }`}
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

      {/* Form prenotazione slot selezionato */}
      {slotSelezionato && (
        <section className="mb-8 rounded-2xl border-2 border-emerald-600 bg-white p-6 shadow-md">
          <h2 className="text-lg font-bold text-slate-900">
            Prenota slot{' '}
            <span className="text-emerald-700">
              {formatOra(slotSelezionato.inizio)} – {formatOra(slotSelezionato.fine)}
            </span>
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            È consentita una sola prenotazione per famiglia/codice.
          </p>

          <form onSubmit={handlePrenota} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                Nome e Cognome
              </label>
              <input
                type="text"
                required
                value={nomeCognome}
                onChange={(e) => setNomeCognome(e.target.value)}
                placeholder="Es. Maria Rossi"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div className="flex gap-2">
              <button
                type="submit"
                disabled={invioInCorso}
                className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
              >
                {invioInCorso ? 'Salvataggio...' : 'Conferma'}
              </button>
              <button
                type="button"
                onClick={() => setSlotSelezionato(null)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
              >
                Annulla
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Griglia degli orari */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Orari del 18 dicembre</h2>
            <p className="text-xs text-slate-500">
              {liberiCount} liberi · {occupatiCount} occupati su {slots.length} slot totali
            </p>
          </div>

          <div className="flex items-center gap-4 text-xs font-bold">
            <span className="flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 text-emerald-800 border border-emerald-200">
              <span className="inline-block h-3 w-3 rounded-full bg-emerald-600" /> Libero
            </span>
            <span className="flex items-center gap-1.5 rounded-lg bg-red-50 px-2.5 py-1 text-red-800 border border-red-200">
              <span className="inline-block h-3 w-3 rounded-full bg-red-600" /> Occupato
            </span>
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div key={idx} className="h-20 animate-pulse rounded-xl bg-slate-200" />
            ))}
          </div>
        ) : slots.length === 0 ? (
          <p className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-600">
            Nessuno slot trovato. Verifica che lo script SQL sia stato eseguito su Supabase e che le
            variabili d&apos;ambiente siano configurate su Vercel.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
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
                  className={`flex flex-col items-center justify-center rounded-xl border px-3 py-4 text-center shadow-sm transition ${
                    isLibero
                      ? 'border-emerald-700 bg-emerald-600 text-white hover:-translate-y-0.5 hover:bg-emerald-700 active:translate-y-0'
                      : 'cursor-not-allowed border-red-700 bg-red-600 text-white opacity-90'
                  }`}
                >
                  <span className="text-base font-extrabold tracking-tight">
                    {formatOra(slot.inizio)} – {formatOra(slot.fine)}
                  </span>
                  <span className="mt-1 rounded-full bg-black/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider">
                    {isLibero ? 'Libero' : 'Occupato'}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
