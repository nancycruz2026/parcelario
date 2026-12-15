import { useEffect, useMemo, useRef, useState } from 'react';
import { DatosForm } from './components/DatosForm';
import { FotoMode, type PhotoShot } from './components/FotoMode';
import { Historial } from './components/Historial';
import { PdfMode } from './components/PdfMode';
import { Proyectos } from './components/Proyectos';
import { assessDraft } from './lib/assess';
import { applyParsed, emptyDraft, loadDraft, saveDraft } from './lib/draft';
import { deleteParcel, drainInbox, isPdfFile, listParcels, saveParcel } from './lib/idb';
import { newId } from './lib/ids';
import { buildKmz } from './lib/kml';
import { friendlyError } from './lib/errors';
import { detailFromFile } from './ocr/detail';
import { fileToCanvas, recognizeCanvas } from './ocr/ocr';
import { mergeParsed, parseCertificateText, parseSummary } from './lib/parseDocument';
import { subscribeUpdate } from './lib/updates';
import { downloadFiles, kmzFile, shareFiles, shareOrDownload } from './lib/shareFiles';
import type { Draft, PageReport, ParsedDocument } from './types';

type Tab = 'datos' | 'foto' | 'pdf' | 'historial' | 'proyectos';

export function App() {
  const [tab, setTab] = useState<Tab>('datos');
  const [draft, setDraft] = useState<Draft>(() => loadDraft() ?? emptyDraft());
  const [history, setHistory] = useState<Draft[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [pages, setPages] = useState<PageReport[] | null>(null);
  const [pdfName, setPdfName] = useState<string | null>(null);
  const [shots, setShots] = useState<Array<PhotoShot & { file: File; text?: string }>>([]);
  const [updateRefresh, setUpdateRefresh] = useState<(() => void) | null>(null);
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const [exporting, setExporting] = useState(false);
  const [gaps, setGaps] = useState<string[]>([]);
  const [kmzReady, setKmzReady] = useState<File | null>(null);
  const [readText, setReadText] = useState('');
  const draftRef = useRef(draft);
  const pdfParsedRef = useRef<ParsedDocument | null>(null);
  const pdfTextRef = useRef('');
  draftRef.current = draft;

  const assessment = useMemo(() => assessDraft(draft), [draft]);

  useEffect(() => {
    saveDraft(draft);
  }, [draft]);

  useEffect(() => {
    void refresh();
  }, []);

  useEffect(() => subscribeUpdate((refresh) => setUpdateRefresh(() => refresh)), []);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('compartido') !== '1') return;
    window.history.replaceState({}, '', import.meta.env.BASE_URL);
    void (async () => {
      const inbox = await drainInbox();
      if (!inbox.length) return;
      if (inbox.length > 1) showToast('Llegaron varios archivos. Uso el primero.');
      const item = inbox[0];
      const file = new File([item.blob], item.name, { type: item.mime });
      if (isPdfFile(file)) {
        setTab('pdf');
        await runPdf(file);
      } else {
        setTab('foto');
        addShots([file]);
      }
    })();
    // Solo al abrir un archivo compartido hacia la app.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function showToast(message: string) {
    setToast(message);
    window.setTimeout(() => {
      setToast((current) => (current === message ? null : current));
    }, 4600);
  }

  async function refresh() {
    try {
      setHistory(await listParcels());
    } catch (error) {
      console.error(error);
    }
  }

  async function runPdf(file: File) {
    setPdfName(file.name);
    setPages(null);
    setNote(null);
    setBusy('Abriendo el PDF…');
    try {
      const { readPdf } = await import('./ocr/pdf');
      const read = await readPdf(file, (update) => {
        setBusy(update.message);
        setPages(update.pages);
      });
      pdfParsedRef.current = parseCertificateText(read.text);
      pdfTextRef.current = read.text;
      setReadText(combinedReadText(read.text, shots));
      const parsed = mergedReading(pdfParsedRef.current, shots);
      setDraft(applyParsed(draftRef.current, parsed));
      setKmzReady(null);
      setGaps(parsed.missing);
      setPages(read.pages);
      const extra = read.truncated ? ` Solo leí las primeras 8 de ${read.pageCount} páginas.` : '';
      setNote(`${parseSummary(parsed)}${extra}`);
    } catch (error) {
      setNote(friendlyError(error, 'No pude leer ese PDF.'));
    } finally {
      setBusy(null);
    }
  }

  function applyPhotos(list: Array<PhotoShot & { file: File; text?: string }>) {
    setReadText(combinedReadText(pdfTextRef.current, list));
    if (list.some((shot) => shot.text === undefined)) return;
    const parsed = mergedReading(pdfParsedRef.current, list);
    setDraft(applyParsed(draftRef.current, parsed));
    setKmzReady(null);
    setGaps(parsed.missing);
    setNote(parseSummary(parsed));
  }

  async function readNewShots(list: Array<PhotoShot & { file: File; text?: string }>) {
    setBusy('Preparando las fotos…');
    setNote(null);
    try {
      const next = [...list];
      const pending = next.filter((shot) => shot.text === undefined);
      for (let index = 0; index < pending.length; index += 1) {
        const shot = pending[index];
        const place = next.findIndex((item) => item.id === shot.id) + 1;
        setBusy(`Leyendo foto ${place} de ${next.length}…`);
        const canvas = await fileToCanvas(shot.file);
        const text = await recognizeCanvas(
          canvas,
          (progress) => {
            setBusy(`Leyendo foto ${place} de ${next.length}… ${Math.round(progress * 100)} %`);
          },
          { detail: detailFromFile(shot.file) },
        );
        shot.text = text;
        setShots([...next]);
      }
      setShots(next);
      applyPhotos(next);
    } catch (error) {
      setNote(friendlyError(error, 'No pude leer esas fotos.'));
    } finally {
      setBusy(null);
    }
  }

  function addShots(files: File[]) {
    const added = files.map((file) => ({
      id: newId(),
      file,
      url: URL.createObjectURL(file),
      name: file.name || 'Foto',
    }));
    const next = [...shots, ...added];
    setShots(next);
    void readNewShots(next);
  }

  function removeShot(id: string) {
    const shot = shots.find((item) => item.id === id);
    if (shot) URL.revokeObjectURL(shot.url);
    const next = shots.filter((item) => item.id !== id);
    setShots(next);
    if (next.length && next.every((item) => item.text !== undefined)) applyPhotos(next);
    if (!next.length) setNote(null);
  }

  function moveShot(id: string, direction: -1 | 1) {
    const index = shots.findIndex((item) => item.id === id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= shots.length) return;
    const next = [...shots];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    setShots(next);
    if (next.every((shot) => shot.text !== undefined)) applyPhotos(next);
  }

  async function fileFromDraft(source: Draft): Promise<File> {
    const assessed = assessDraft(source);
    if (!source.numeroParcela.trim()) throw new Error('Escribe el número de parcela. Así se llama el archivo.');
    if (assessed.errors.length || !assessed.interior) {
      throw new Error(assessed.errors[0] || 'Revisa los vértices antes de generar el KMZ.');
    }
    const built = await buildKmz({
      docType: source.docType,
      numeroDocumento: source.numeroDocumento,
      numeroParcela: source.numeroParcela,
      zona: source.zona,
      poligono: source.poligono,
      titular: source.titular,
      superficie: source.superficie,
      ejido: source.ejido,
      municipio: source.municipio,
      estado: source.estado,
      fillHex: source.fillHex,
      borderHex: source.borderHex,
      ring: assessed.vertices.map((vertex) => ({ lon: vertex.lon, lat: vertex.lat })),
      label: { lon: assessed.interior.lon, lat: assessed.interior.lat },
    });
    const stored = { ...source, updatedAt: Date.now() };
    await saveParcel(stored);
    if (source.id === draftRef.current.id) setDraft(stored);
    return kmzFile(built.filename, built.bytes);
  }

  function changeDraft(next: Draft) {
    setDraft(next);
    setKmzReady(null);
  }

  async function generateCurrent() {
    setExporting(true);
    try {
      const file = await fileFromDraft(draftRef.current);
      setKmzReady(file);
      await refresh();
      setNote(`Listo: ${file.name}. Compártelo o descárgalo. Si cambias un dato, genera el KMZ otra vez.`);
    } catch (error) {
      setKmzReady(null);
      showToast(error instanceof Error ? error.message : 'No pude generar el KMZ.');
      document.getElementById('vista-previa')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } finally {
      setExporting(false);
    }
  }

  async function shareReady() {
    if (!kmzReady) return;
    const result = await shareFiles([kmzReady]);
    if (result === 'cancelled') return;
    if (result === 'unavailable') {
      showToast('Este navegador no abre la hoja de compartir. Usa Descargar.');
      return;
    }
    showToast(`Listo para enviar ${kmzReady.name}.`);
  }

  function downloadReady() {
    if (!kmzReady) return;
    downloadFiles([kmzReady]);
    showToast(`Descargué ${kmzReady.name}. Si no se abrió, búscalo en Archivos.`);
  }

  async function exportDrafts(sources: Draft[]) {
    setExporting(true);
    try {
      const files: File[] = [];
      const problems: string[] = [];
      for (const source of sources) {
        try {
          files.push(await fileFromDraft(source));
        } catch (error) {
          const reason = error instanceof Error ? error.message : 'No pude generarla.';
          problems.push(`Parcela ${source.numeroParcela || 'sin número'}: ${reason}`);
        }
      }
      await refresh();
      if (!files.length) {
        showToast(problems[0] || 'No pude generar el KMZ.');
        if (tab === 'datos') document.getElementById('vista-previa')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      const result = await shareOrDownload(files);
      if (result === 'cancelled') return;
      const tail = problems.length ? ` ${problems[0]}` : '';
      if (result === 'shared') {
        showToast(files.length === 1 ? `Listo para enviar ${files[0].name}.${tail}` : `Listo: ${files.length} archivos KMZ, cada uno por separado.${tail}`);
      } else {
        showToast(
          files.length === 1
            ? `Descargué ${files[0].name}. Si no se abrió la hoja para compartir, búscalo en Archivos.${tail}`
            : `Descargué ${files.length} KMZ por separado.${tail}`,
        );
      }
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className={tab === 'datos' || tab === 'proyectos' ? 'app with-dock' : 'app'}>
      {updateRefresh && (
        <button type="button" className="update-banner" onClick={updateRefresh}>
          Hay una versión nueva, toca para actualizar
        </button>
      )}
      <header className="top">
        <p className="eyebrow">Google Earth · parcelas</p>
        <h1>Nan 1</h1>
        <details className="help">
          <summary>Instalar en el iPhone</summary>
          <p>
            Ábrela en Safari, toca Compartir y elige Agregar a inicio. La dirección tiene que terminar en /parcelario/.
            La primera vez, con internet, se guarda en el teléfono. Después puedes capturar y generar el KMZ sin conexión. El
            satélite del mapa sí necesita red.
          </p>
          <p>
            Para recibir un PDF de WhatsApp: en el chat toca el archivo, elige Guardar en Archivos y luego, aquí, Subir PDF.
            El iPhone todavía no deja soltar un archivo directo sobre una app de esta clase; en Android sí aparece en la hoja de compartir.
          </p>
        </details>
        <nav className="tabs" aria-label="Secciones">
          {(
            [
              ['datos', 'Datos'],
              ['foto', 'Foto'],
              ['pdf', 'PDF'],
              ['historial', 'Historial'],
              ['proyectos', 'Proyectos'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" aria-selected={tab === id} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </nav>
      </header>
      <main>
        {tab === 'datos' && (
          <DatosForm
            draft={draft}
            assessment={assessment}
            online={online}
            exporting={exporting}
            note={note}
            gaps={gaps}
            readText={readText}
            kmzName={kmzReady?.name ?? null}
            onChange={changeDraft}
            onNotice={showToast}
            onClear={() => {
              setDraft(emptyDraft());
              setNote(null);
              setGaps([]);
              setPages(null);
              setPdfName(null);
              setReadText('');
              pdfParsedRef.current = null;
              pdfTextRef.current = '';
              setKmzReady(null);
            }}
            onGenerate={() => void generateCurrent()}
            onShare={() => void shareReady()}
            onDownload={downloadReady}
          />
        )}
        {tab === 'foto' && (
          <FotoMode
            busy={busy}
            note={note}
            shots={shots}
            onAdd={addShots}
            onRemove={removeShot}
            onMove={moveShot}
            onReview={() => setTab('datos')}
          />
        )}
        {tab === 'pdf' && (
          <PdfMode
            busy={busy}
            note={note}
            fileName={pdfName}
            pages={pages}
            readText={readText}
            onFile={(file) => void runPdf(file)}
            onPhotos={addShots}
            onReview={() => setTab('datos')}
          />
        )}
        {tab === 'proyectos' && <Proyectos history={history} online={online} onNotice={showToast} />}
        {tab === 'historial' && (
          <Historial
            items={history}
            busy={exporting}
            onOpen={(item) => {
              setDraft(item);
              setGaps([]);
              setKmzReady(null);
              setNote('Abrí esta parcela del historial. Corrígela si hace falta y genera el KMZ otra vez.');
              setTab('datos');
            }}
            onDelete={(id) => {
              void deleteParcel(id).then(refresh);
              showToast('La quité de este teléfono. El KMZ que ya enviaste no se toca.');
            }}
            onExport={(items) => void exportDrafts(items)}
          />
        )}
      </main>
      {toast && (
        <p className="toast" role="status">
          {toast}
        </p>
      )}
    </div>
  );
}

function combinedReadText(pdfText: string, list: Array<{ text?: string }>): string {
  return [pdfText, ...list.map((shot) => shot.text ?? '')].map((part) => part.trim()).filter(Boolean).join('\n\n');
}

function mergedReading(pdf: ParsedDocument | null, list: Array<{ text?: string }>): ParsedDocument {
  const parts = [
    ...(pdf ? [pdf] : []),
    ...list.filter((shot) => shot.text !== undefined).map((shot) => parseCertificateText(shot.text ?? '')),
  ];
  if (!parts.length) return parseCertificateText('');
  return mergeParsed(parts);
}
