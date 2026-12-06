import { useRef } from 'react';

export type PhotoShot = {
  id: string;
  url: string;
  name: string;
};

type Props = {
  busy: string | null;
  note: string | null;
  shots: PhotoShot[];
  onAdd: (files: File[]) => void;
  onRemove: (id: string) => void;
  onMove: (id: string, direction: -1 | 1) => void;
  onReview: () => void;
};

export function FotoMode({ busy, note, shots, onAdd, onRemove, onMove, onReview }: Props) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);

  function take(list: FileList | null) {
    const files = list ? [...list] : [];
    if (files.length) onAdd(files);
  }

  return (
    <section className="card mode-card">
      <header className="card-head">
        <h2>Fotos del título</h2>
      </header>
      <p className="lede">
        Sube la carátula y el cuadro de construcción, las dos. Del carrete puedes elegir varias a la vez. Con la cámara agregas una página y luego otra.
      </p>
      <div className="callout">
        El orden es el de las páginas. Puedes quitar una o moverla. Tú revisas el formulario antes de generar el KMZ.
      </div>
      {shots.length === 0 ? (
        <div className="shot">
          <span>Las fotos se quedan en este teléfono.</span>
        </div>
      ) : (
        <ol className="thumbs">
          {shots.map((shot, index) => (
            <li key={shot.id}>
              <img src={shot.url} alt={`Página ${index + 1}`} />
              <div className="thumb-tools">
                <span>Página {index + 1}</span>
                <button type="button" className="text-btn" onClick={() => onMove(shot.id, -1)} disabled={busy !== null || index === 0}>
                  Subir
                </button>
                <button
                  type="button"
                  className="text-btn"
                  onClick={() => onMove(shot.id, 1)}
                  disabled={busy !== null || index === shots.length - 1}
                >
                  Bajar
                </button>
                <button type="button" className="text-btn danger" onClick={() => onRemove(shot.id)} disabled={busy !== null}>
                  Quitar
                </button>
              </div>
            </li>
          ))}
        </ol>
      )}
      <div className="stack">
        <button type="button" className="btn" onClick={() => camera.current?.click()} disabled={Boolean(busy)}>
          Tomar foto
        </button>
        <button type="button" className="btn secondary" onClick={() => gallery.current?.click()} disabled={Boolean(busy)}>
          Elegir del carrete
        </button>
      </div>
      <input
        ref={camera}
        hidden
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(event) => {
          take(event.target.files);
          event.target.value = '';
        }}
      />
      <input
        ref={gallery}
        id="foto-carrete"
        hidden
        type="file"
        accept="image/*"
        multiple
        onChange={(event) => {
          take(event.target.files);
          event.target.value = '';
        }}
      />
      {busy && (
        <p className="progress" role="status">
          {busy}
        </p>
      )}
      {note && <p className="note">{note}</p>}
      {note && !busy && shots.length > 0 && (
        <button type="button" className="btn" onClick={onReview}>
          Revisar y corregir
        </button>
      )}
    </section>
  );
}
