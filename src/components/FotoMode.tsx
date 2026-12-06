import { useRef } from 'react';

type Props = {
  busy: string | null;
  note: string | null;
  previewUrl: string | null;
  onFile: (file: File) => void;
  onReview: () => void;
};

export function FotoMode({ busy, note, previewUrl, onFile, onReview }: Props) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);

  function take(list: FileList | null) {
    const file = list?.[0];
    if (file) onFile(file);
  }

  return (
    <section className="card mode-card">
      <header className="card-head">
        <h2>Foto del certificado</h2>
      </header>
      <p className="lede">
        Toma la foto o elígela del carrete. El reconocimiento corre en tu teléfono, en español, y no sale a ningún servidor.
      </p>
      <div className="callout">
        Puede equivocarse en nombres, en la zona y en la tabla de vértices. Tú revisas y corriges todo antes de generar el KMZ.
      </div>
      <div className="shot">
        {previewUrl ? <img src={previewUrl} alt="Foto del documento" /> : <span>La foto se queda en este teléfono.</span>}
      </div>
      <div className="stack">
        <button type="button" className="btn" onClick={() => camera.current?.click()} disabled={Boolean(busy)}>
          Tomar foto
        </button>
        <button type="button" className="btn secondary" onClick={() => gallery.current?.click()} disabled={Boolean(busy)}>
          Elegir del carrete
        </button>
      </div>
      <input ref={camera} hidden type="file" accept="image/*" capture="environment" onChange={(event) => take(event.target.files)} />
      <input ref={gallery} hidden type="file" accept="image/*" onChange={(event) => take(event.target.files)} />
      {busy && (
        <p className="progress" role="status">
          {busy}
        </p>
      )}
      {note && <p className="note">{note}</p>}
      {note && !busy && (
        <button type="button" className="btn" onClick={onReview}>
          Revisar y corregir
        </button>
      )}
    </section>
  );
}
