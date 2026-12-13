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
      testo: `Orario aggiornato alle ${formatOra(data.inizio)} - ${formatOra(data.fine)}.`,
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

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Colloqui di Classe</h1>
          <p className="text-sm text-stone-600">
            Venerdì 18 dicembre · Fascia 16:00 – 19:30 · Durata 10 minuti
          </p>
        </div>
        <Link
          href="/docente"
          className="rounded border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium text-stone-700 hover:bg-stone-100"
        >
          Accesso docente
        </Link>
      </header>

      {messaggio && (
        <div
          className={`mb-6 rounded border px-4 py-3 text-sm font-medium ${
            messaggio.tipo === 'ok'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-red-300 bg-red-50 text-red-900'
          }`}
        >
          {messaggio.testo}
        </div>
      )}

      {appenaPrenotato && (
        <section className="mb-6 rounded-lg border-2 border-emerald-600 bg-emerald-50 p-5">
          <h2 className="text-lg font-bold text-emerald-950">Prenotazione confermata</h2>
          <p className="mt-1 text-sm text-emerald-900">
            <strong>{appenaPrenotato.nome}</strong> · Orario:{' '}
            <strong>
              {formatOra(appenaPrenotato.inizio)} – {formatOra(appenaPrenotato.fine)}
            </strong>
          </p>
          <div className="mt-4 rounded border border-emerald-200 bg-white p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
              Segnati questo codice per modificare o cancellare in futuro
            </p>
            <div className="mt-1 flex items-center gap-3">
              <span className="font-mono text-2xl font-bold tracking-widest text-stone-900">
                {appenaPrenotato.codice}
              </span>
              <button
                type="button"
                onClick={() => copiaCodice(appenaPrenotato.codice)}
                className="rounded bg-stone-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-stone-700"
              >
                Copia codice
              </button>
            </div>
            <p className="mt-2 text-xs text-stone-600">
              Puoi spostare orario fino alle <strong>23:59 di giovedì 17 dicembre</strong>. Dopo tale
              orario potrai solo cancellare la prenotazione.
            </p>
          </div>
        </section>
      )}

      <section className="mb-8 rounded-lg border border-stone-200 bg-white p-4">
        <h2 className="text-sm font-bold uppercase tracking-wide text-stone-700">
          Hai già prenotato? Rientra con il tuo codice
        </h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            cercaCodice(codiceInput);
          }}
          className="mt-2 flex flex-wrap gap-2"
        >
          <input
            type="text"
            value={codiceInput}
            onChange={(e) => setCodiceInput(e.target.value.toUpperCase())}
            placeholder="Es. K7M9P2"
            maxLength={10}
            className="w-44 rounded border border-stone-300 px-3 py-2 font-mono text-sm uppercase focus:border-stone-900 focus:outline-none"
          />
          <button
            type="submit"
            className="rounded bg-stone-800 px-4 py-2 text-sm font-medium text-white hover:bg-stone-700"
          >
            Verifica prenotazione
          </button>
        </form>

        {prenotazioneAttiva && (
          <div className="mt-4 rounded border border-stone-200 bg-stone-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold">
                  {prenotazioneAttiva.nome_cognome}{' '}
                  <span className="ml-2 font-mono text-xs text-stone-500">
                    ({prenotazioneAttiva.codice_accesso})
                  </span>
                </p>
                <p className="text-sm text-stone-700">
                  Slot attuale:{' '}
                  <strong>
                    {formatOra(prenotazioneAttiva.inizio)} – {formatOra(prenotazioneAttiva.fine)}
                  </strong>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {prenotazioneAttiva.puo_spostare && (
                  <button
                    type="button"
                    onClick={() => setModalitaSposta((v) => !v)}
                    className="rounded bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
                  >
                    {modalitaSposta ? 'Annulla modifica' : 'Sposta orario'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={invioInCorso}
                  onClick={handleCancellaPrenotazione}
                  className="rounded border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50"
                >
                  Cancella prenotazione
                </button>
              </div>
            </div>

            {!prenotazioneAttiva.puo_spostare && (
              <p className="mt-2 text-xs text-amber-800">
                Il termine per spostare l&apos;orario (17 dicembre alle 23:59) è terminato: è
                possibile solo cancellare la prenotazione in caso di imprevisto.
              </p>
            )}

            {modalitaSposta && prenotazioneAttiva.puo_spostare && (
              <div className="mt-4 border-t border-stone-200 pt-3">
                <p className="mb-2 text-xs font-semibold text-stone-700">
                  Clicca su uno slot VERDE per spostare la tua prenotazione:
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
                        className={`rounded px-2 py-2 text-xs font-semibold ${
                          libero
                            ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                            : 'cursor-not-allowed bg-red-600 text-white opacity-60'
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

      {slotSelezionato && (
        <section className="mb-6 rounded-lg border-2 border-emerald-600 bg-white p-4">
          <h2 className="text-base font-bold">
            Prenota slot {formatOra(slotSelezionato.inizio)} – {formatOra(slotSelezionato.fine)}
          </h2>
          <form onSubmit={handlePrenota} className="mt-3 flex flex-wrap items-end gap-3">
            <div className="min-w-[220px] flex-1">
              <label className="block text-xs font-semibold text-stone-700">
                Nome e Cognome
              </label>
              <input
                type="text"
                required
                value={nomeCognome}
                onChange={(e) => setNomeCognome(e.target.value)}
                placeholder="Es. Maria Rossi"
                className="mt-1 w-full rounded border border-stone-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={invioInCorso}
              className="rounded bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {invioInCorso ? 'Salvataggio...' : 'Conferma prenotazione'}
            </button>
            <button
              type="button"
              onClick={() => setSlotSelezionato(null)}
              className="rounded border border-stone-300 px-3 py-2 text-sm text-stone-700 hover:bg-stone-100"
            >
              Chiudi
            </button>
          </form>
        </section>
      )}

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">Orari disponibili</h2>
          <div className="flex items-center gap-4 text-xs font-semibold">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-3.5 w-3.5 rounded bg-emerald-600" /> Libero
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-3.5 w-3.5 rounded bg-red-600" /> Occupato
            </span>
          </div>
        </div>

        {loading ? (
          <p className="text-sm text-stone-500">Caricamento orari...</p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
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
                  className={`flex flex-col items-center justify-center rounded-lg border px-3 py-3.5 text-center transition ${
                    isLibero
                      ? 'border-emerald-700 bg-emerald-600 text-white hover:bg-emerald-700 active:scale-[0.99]'
                      : 'cursor-not-allowed border-red-700 bg-red-600 text-white opacity-90'
                  }`}
                >
                  <span className="text-base font-bold">
                    {formatOra(slot.inizio)} – {formatOra(slot.fine)}
                  </span>
                  <span className="mt-0.5 text-xs uppercase tracking-wider opacity-95">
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
