import { useRef } from 'react';
import type { PageReport } from '../types';

type Props = {
  busy: string | null;
  note: string | null;
  fileName: string | null;
  pages: PageReport[] | null;
  onFile: (file: File) => void;
  onReview: () => void;
};

export function PdfMode({ busy, note, fileName, pages, onFile, onReview }: Props) {
  const input = useRef<HTMLInputElement>(null);

  return (
    <section className="card mode-card">
      <header className="card-head">
        <h2>Subir certificado en PDF</h2>
      </header>
      <p className="lede">
        Elige el PDF del certificado o del título. En el iPhone se abre Archivos: ahí están iCloud, En mi iPhone y lo que guardaste desde WhatsApp.
      </p>
      <ol className="steps">
        <li>Si el PDF trae texto, lo leo directo, aunque la tabla de vértices esté en la página 2 o 3.</li>
        <li>Si una página es solo imagen, la reconozco aquí mismo, en español.</li>
        <li>Los datos pasan al formulario para que los corrijas. Nada se envía a un servidor.</li>
      </ol>
      <div className="callout">
        El texto automático puede fallar. No generes el KMZ hasta haber revisado número, titular, superficie y cada vértice.
      </div>
      <button type="button" className="btn" onClick={() => input.current?.click()} disabled={Boolean(busy)}>
        Elegir PDF
      </button>
      <input
        ref={input}
        hidden
        type="file"
        accept="application/pdf,.pdf"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onFile(file);
          event.target.value = '';
        }}
      />
      {fileName && <p className="file-name">{fileName}</p>}
      {busy && (
        <p className="progress" role="status">
          {busy}
        </p>
      )}
      {pages && pages.length > 0 && (
        <ul className="pages">
          {pages.map((page) => (
            <li key={page.page}>
              Página {page.page}: {page.kind === 'texto' ? 'texto del PDF' : 'sin texto, leída con OCR'}
            </li>
          ))}
        </ul>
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
