import { useState } from 'react';
import type { Draft } from '../types';

type Props = {
  items: Draft[];
  busy: boolean;
  onOpen: (draft: Draft) => void;
  onDelete: (id: string) => void;
  onExport: (drafts: Draft[]) => void;
};

function formatWhen(ts: number): string {
  return new Intl.DateTimeFormat('es-MX', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(ts);
}

export function Historial({ items, busy, onOpen, onDelete, onExport }: Props) {
  const [selected, setSelected] = useState<string[]>([]);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const all = items.length > 0 && selected.length === items.length;

  function toggle(id: string) {
    setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }

  return (
    <section className="card">
      <header className="card-head">
        <h2>Historial</h2>
        {items.length > 0 && (
          <button type="button" className="text-btn" onClick={() => setSelected(all ? [] : items.map((item) => item.id))}>
            {all ? 'Quitar selección' : 'Seleccionar todas'}
          </button>
        )}
      </header>
      <p className="lede">Aquí quedan las parcelas que ya generaste, solo en este teléfono. Puedes abrirlas, corregirlas y volver a compartirlas.</p>
      {items.length === 0 ? (
        <p className="empty">Todavía no hay KMZ guardados en este teléfono.</p>
      ) : (
        <ul className="history">
          {items.map((item) => (
            <li key={item.id}>
              <label className="check">
                <input
                  type="checkbox"
                  checked={selected.includes(item.id)}
                  onChange={() => toggle(item.id)}
                  aria-label={`Seleccionar parcela ${item.numeroParcela || 'sin número'}`}
                />
              </label>
              <div>
                <strong>Parcela {item.numeroParcela || 'sin número'}</strong>
                <p>{item.titular || 'Sin titular'}</p>
                <p className="meta">
                  {[item.zona, item.poligono, item.ejido, item.municipio].filter(Boolean).join(' · ') || 'Sin más datos'}
                </p>
                <p className="meta">{formatWhen(item.updatedAt)}</p>
              </div>
              <div className="history-actions">
                <button type="button" className="btn secondary slim" onClick={() => onOpen(item)}>
                  Abrir
                </button>
                {confirmId === item.id ? (
                  <button type="button" className="text-btn danger" onClick={() => onDelete(item.id)}>
                    Confirmar
                  </button>
                ) : (
                  <button type="button" className="text-btn" onClick={() => setConfirmId(item.id)}>
                    Borrar
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        className="btn"
        disabled={busy || selected.length === 0}
        onClick={() => onExport(items.filter((item) => selected.includes(item.id)))}
      >
        {busy ? 'Preparando…' : 'Exportar seleccionadas'}
      </button>
      <p className="fine">Cada parcela sale en su propio KMZ. No se juntan en un zip.</p>
    </section>
  );
}
