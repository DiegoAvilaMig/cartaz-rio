'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  CATEGORY_LABELS,
  REGION_LABELS,
  type Brand,
  type CulturalEvent,
  type EventCategory,
  type EventCertainty,
  type Region,
  type SponsorshipType,
  type Venue,
} from '@/types/event';
import { getRioTodayISO } from '@/lib/date-parser';

interface ManualEventModalProps {
  open: boolean;
  editingEvent: CulturalEvent | null;
  venues: Venue[];
  onClose: () => void;
  onSave: (payload: Record<string, unknown>, existingId?: string) => Promise<string | null>;
}

const CATEGORIES = Object.entries(CATEGORY_LABELS) as Array<[EventCategory, string]>;
const REGIONS = Object.entries(REGION_LABELS) as Array<[Region, string]>;

export function ManualEventModal({
  open,
  editingEvent,
  venues,
  onClose,
  onSave,
}: ManualEventModalProps) {
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [brand, setBrand] = useState<Brand>('petrobras');
  const [sponsorshipType, setSponsorshipType] = useState<SponsorshipType>('pontual');
  const [category, setCategory] = useState<EventCategory>('show');
  const [venueId, setVenueId] = useState('');
  const [venueName, setVenueName] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [region, setRegion] = useState<Region>('zona-sul');
  const [startDate, setStartDate] = useState(getRioTodayISO());
  const [endDate, setEndDate] = useState('');
  const [timeLabel, setTimeLabel] = useState('');
  const [priceInfo, setPriceInfo] = useState('');
  const [url, setUrl] = useState('https://');
  const [sponsorshipProofUrl, setSponsorshipProofUrl] = useState('');
  const [certeza, setCerteza] = useState<EventCertainty>('confirmado');
  const [description, setDescription] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    if (editingEvent) {
      setTitle(editingEvent.title);
      setSubtitle(editingEvent.subtitle ?? '');
      setBrand(editingEvent.brand);
      setSponsorshipType(editingEvent.sponsorshipType);
      setCategory(editingEvent.category);
      setVenueId(editingEvent.venueId ?? '');
      setVenueName(editingEvent.venueName);
      setNeighborhood(editingEvent.neighborhood);
      setRegion(editingEvent.region);
      setStartDate(editingEvent.startDate);
      setEndDate(editingEvent.endDate ?? '');
      setTimeLabel(editingEvent.timeLabel ?? '');
      setPriceInfo(editingEvent.priceInfo ?? '');
      setUrl(editingEvent.url);
      setSponsorshipProofUrl(editingEvent.sponsorshipProofUrl ?? '');
      setCerteza(editingEvent.certeza ?? 'confirmado');
      setDescription(editingEvent.description);
      setTagsText(editingEvent.tags.join(', '));
    } else {
      setTitle('');
      setSubtitle('');
      setBrand('petrobras');
      setSponsorshipType('pontual');
      setCategory('show');
      setVenueId('');
      setVenueName('');
      setNeighborhood('');
      setRegion('zona-sul');
      setStartDate(getRioTodayISO());
      setEndDate('');
      setTimeLabel('');
      setPriceInfo('');
      setUrl('https://');
      setSponsorshipProofUrl('');
      setCerteza('confirmado');
      setDescription('');
      setTagsText('');
    }
  }, [open, editingEvent]);

  useEffect(() => {
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    if (open) document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [open, onClose]);

  if (!open) return null;

  function handleSelectPresetVenue(selectedId: string) {
    setVenueId(selectedId);
    const v = venues.find((item) => item.id === selectedId);
    if (v) {
      setVenueName(v.name);
      setNeighborhood(v.neighborhood);
      setRegion(v.region);
      setBrand(v.brand);
      setSponsorshipType('fixo');
      if (!url || url === 'https://') {
        setUrl(v.websiteUrl);
      }
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    const tags = tagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    const err = await onSave(
      {
        title,
        subtitle,
        brand,
        sponsorshipType,
        category,
        venueId,
        venueName,
        neighborhood,
        region,
        startDate,
        endDate,
        timeLabel,
        priceInfo,
        url,
        sponsorshipProofUrl,
        certeza,
        description,
        tags,
        status: 'confirmado',
      },
      editingEvent?.id,
    );

    setSubmitting(false);
    if (err) {
      setErrorMsg(err);
    } else {
      onClose();
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div
        className="fixed inset-0 bg-black/30 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 flex max-h-[90vh] w-full max-w-lg flex-col rounded-lg border border-[var(--border)] bg-[var(--bg)] shadow-2xl overscroll-contain">
        <div className="flex items-center justify-between border-b border-[var(--border)] px-6 py-4">
          <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
            {editingEvent ? 'Editar evento' : 'Adicionar evento'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-[var(--text-tertiary)] hover:bg-[var(--surface)] hover:text-[var(--text-primary)]"
            aria-label="Fechar formulário"
          >
            <X className="h-4 w-4" strokeWidth={1.7} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-6 py-5 space-y-4 text-[13px]">
          {errorMsg && (
            <div className="rounded-md border border-red-200 bg-[var(--claro-bg)] px-3 py-2 text-[12px] text-[var(--claro-text)]">
              {errorMsg}
            </div>
          )}

          <div>
            <label className="block text-[12px] font-medium text-[var(--text-secondary)]">
              Nome do evento *
            </label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex.: Show de Verão na Lagoa"
              className="mt-1 h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 text-[13px] focus:border-[var(--border-strong)] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[var(--text-secondary)]">
              Subtítulo ou atração principal
            </label>
            <input
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="Ex.: Turnê especial no Rio"
              className="mt-1 h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 text-[13px] focus:border-[var(--border-strong)] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)]">
                Marca patrocinadora *
              </label>
              <select
                value={brand}
                onChange={(e) => setBrand(e.target.value as Brand)}
                className="mt-1 h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-[13px] focus:border-[var(--border-strong)] focus:outline-none"
              >
                <option value="petrobras">Petrobras</option>
                <option value="claro">Claro</option>
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)]">
                Tipo de patrocínio *
              </label>
              <select
                value={sponsorshipType}
                onChange={(e) => setSponsorshipType(e.target.value as SponsorshipType)}
                className="mt-1 h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-[13px] focus:border-[var(--border-strong)] focus:outline-none"
              >
                <option value="pontual">Evento Pontual</option>
                <option value="fixo">Espaço Fixo</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)]">
                Categoria *
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as EventCategory)}
                className="mt-1 h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-[13px] focus:border-[var(--border-strong)] focus:outline-none"
              >
                {CATEGORIES.map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)]">
                Espaço fixo (opcional)
              </label>
              <select
                value={venueId}
                onChange={(e) => handleSelectPresetVenue(e.target.value)}
                className="mt-1 h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-[13px] focus:border-[var(--border-strong)] focus:outline-none"
              >
                <option value="">Outro local…</option>
                {venues.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-[12px] font-medium text-[var(--text-secondary)]">
                Local *
              </label>
              <input
                required
                value={venueName}
                onChange={(e) => setVenueName(e.target.value)}
                placeholder="Ex.: Marina da Glória"
                className="mt-1 h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 text-[13px] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)]">
                Região *
              </label>
              <select
                value={region}
                onChange={(e) => setRegion(e.target.value as Region)}
                className="mt-1 h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 text-[13px] focus:border-[var(--border-strong)] focus:outline-none"
              >
                {REGIONS.map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[var(--text-secondary)]">
              Bairro *
            </label>
            <input
              required
              value={neighborhood}
              onChange={(e) => setNeighborhood(e.target.value)}
              placeholder="Ex.: Glória, Copacabana, Centro…"
              className="mt-1 h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 text-[13px] focus:border-[var(--border-strong)] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)]">
                Data inicial *
              </label>
              <input
                required
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1 h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-[13px] tabular-nums focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)]">
                Data final (opcional)
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="mt-1 h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-[13px] tabular-nums focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)]">
                Horário
              </label>
              <input
                value={timeLabel}
                onChange={(e) => setTimeLabel(e.target.value)}
                placeholder="Ex.: 20h"
                className="mt-1 h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 text-[13px] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)]">
                Preço / benefício
              </label>
              <input
                value={priceInfo}
                onChange={(e) => setPriceInfo(e.target.value)}
                placeholder="Ex.: Gratuito, Claro Clube…"
                className="mt-1 h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 text-[13px] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)]">
                Nível de certeza *
              </label>
              <select
                value={certeza}
                onChange={(e) => setCerteza(e.target.value as EventCertainty)}
                className="mt-1 h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-[13px] focus:border-[var(--border-strong)] focus:outline-none"
              >
                <option value="confirmado">Confirmado (data + patrocínio)</option>
                <option value="provavel">Provável (em verificação)</option>
                <option value="suposicao">Suposição (histórico)</option>
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)]">
                Link da prova de patrocínio
              </label>
              <input
                type="url"
                value={sponsorshipProofUrl}
                onChange={(e) => setSponsorshipProofUrl(e.target.value)}
                placeholder="PRONAC, site oficial ou notícia…"
                className="mt-1 h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 text-[13px] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[var(--text-secondary)]">
              Link oficial / ingressos *
            </label>
            <input
              required
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://..."
              className="mt-1 h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 text-[13px] focus:border-[var(--border-strong)] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[var(--text-secondary)]">
              Descrição *
            </label>
            <textarea
              required
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Resumo curto sobre o evento e a relação com Claro ou Petrobras."
              className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[13px] focus:border-[var(--border-strong)] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[var(--text-secondary)]">
              Tags (separadas por vírgula)
            </label>
            <input
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="Ex.: samba, gratuito, verão"
              className="mt-1 h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 text-[13px] focus:border-[var(--border-strong)] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[var(--border)] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 items-center rounded-md border border-[var(--border)] px-4 text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface)]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-9 items-center rounded-md bg-[var(--text-primary)] px-4 text-[13px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {submitting ? 'Salvando…' : editingEvent ? 'Salvar alterações' : 'Adicionar evento'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
