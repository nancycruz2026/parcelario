import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { deleteProject, listProjects, saveProject } from '../lib/idb';
import { parcelsFromFile } from '../lib/kmlImport';
import { buildProjectKmz } from '../lib/projectKml';
import { effectiveFill, emptyProject, groupKey, parcelFromDraft, projectTotals, syncGroupColors } from '../lib/project';
import { kmzFile, shareOrDownload } from '../lib/shareFiles';
import { dissolveParcels } from '../lib/union';
import type { Draft, GroupBy, Project, ProjectParcel } from '../types';
import { ProjectMap } from './ProjectMap';

function hectares(squareMeters: number): string {
  const text = (squareMeters / 10000).toFixed(4).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  return `${text} ha`;
}

type Props = {
  history: Draft[];
  online: boolean;
  onNotice: (message: string) => void;
};

export function Proyectos({ history, online, onNotice }: Props) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [picking, setPicking] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const open = projects.find((project) => project.id === openId) ?? null;

  useEffect(() => {
    void listProjects().then(setProjects).catch((error) => console.error(error));
  }, []);

  async function persist(next: Project) {
    const saved = syncGroupColors({ ...next, updatedAt: Date.now() });
    await saveProject(saved);
    setProjects((current) => {
      const rest = current.filter((project) => project.id !== saved.id);
      return [saved, ...rest].sort((a, b) => b.updatedAt - a.updatedAt);
    });
  }

  const outline = useMemo(() => {
    if (!open?.showOutline || !open.parcels.length) return null;
    return dissolveParcels(open.parcels.map((parcel) => parcel.ring));
  }, [open]);

  const totals = open ? projectTotals(open.parcels) : null;
  const drawn = open
    ? open.parcels.map((parcel) => ({ parcel, fill: effectiveFill(open, parcel) }))
    : [];

  async function createProject(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      onNotice('Ponle un nombre al proyecto.');
      return;
    }
    const project = emptyProject(trimmed);
    await saveProject(project);
    setProjects(await listProjects());
    setName('');
    setOpenId(project.id);
  }

  async function addHistory() {
    if (!open) return;
    const chosen = history.filter((draft) => selected.includes(draft.id));
    const added: ProjectParcel[] = [];
    const skipped: string[] = [];
    for (const draft of chosen) {
      if (open.parcels.some((parcel) => parcel.historyId === draft.id)) {
        skipped.push(draft.numeroParcela || 'sin número');
        continue;
      }
      const parcel = parcelFromDraft(draft);
      if (!parcel) {
        skipped.push(draft.numeroParcela || 'sin número');
        continue;
      }
      added.push(parcel);
    }
    if (added.length) await persist({ ...open, parcels: [...open.parcels, ...added] });
    setPicking(false);
    setSelected([]);
    if (!added.length) onNotice('No agregué ninguna. Revisa que tengan al menos tres vértices.');
    else if (skipped.length) onNotice(`Agregué ${added.length}. No pude usar: ${skipped.join(', ')}.`);
    else onNotice(added.length === 1 ? 'Agregué 1 parcela del historial.' : `Agregué ${added.length} parcelas del historial.`);
  }

  async function importFiles(list: FileList | null) {
    if (!open || !list?.length) return;
    const files = [...list];
    setBusy('Leyendo los archivos…');
    const added: ProjectParcel[] = [];
    const problems: string[] = [];
    for (const file of files) {
      try {
        added.push(...(await parcelsFromFile(file)));
      } catch (error) {
        problems.push(error instanceof Error ? error.message : file.name);
      }
    }
    if (added.length) await persist({ ...open, parcels: [...open.parcels, ...added] });
    setBusy(null);
    const archivos = files.length === 1 ? '1 archivo' : `${files.length} archivos`;
    if (!added.length) onNotice(problems[0] || 'Esos archivos no traen polígonos.');
    else onNotice(`Agregué ${added.length} ${added.length === 1 ? 'parcela' : 'parcelas'} desde ${archivos}.`);
  }

  async function shareProject() {
    if (!open) return;
    if (!open.parcels.length) {
      onNotice('El proyecto todavía no tiene parcelas.');
      return;
    }
    setBusy('Preparando el KMZ…');
    try {
      const built = await buildProjectKmz(open);
      const result = await shareOrDownload([kmzFile(built.filename, built.bytes)]);
      if (result === 'cancelled') return;
      const contour = open.showOutline && !built.outline ? ' No pude unir el contorno, así que el archivo sale sin él.' : '';
      onNotice(result === 'shared' ? `Listo para enviar ${built.filename}.${contour}` : `Descargué ${built.filename}.${contour}`);
    } catch (error) {
      onNotice(error instanceof Error ? error.message : 'No pude armar el KMZ del proyecto.');
    } finally {
      setBusy(null);
    }
  }

  if (!open) {
    return (
      <section className="card">
        <header className="card-head">
          <h2>Proyectos</h2>
        </header>
        <p className="lede">Junta varias parcelas en un solo KMZ. Puedes armarlo con el historial o con archivos KMZ y KML que ya tengas.</p>
        <form className="stack" onSubmit={(event) => void createProject(event)}>
          <label className="field">
            <span>Nombre del proyecto</span>
            <input value={name} placeholder="Gran Proyecto Montehermoso" onChange={(event) => setName(event.target.value)} />
          </label>
          <button type="submit" className="btn">
            Crear proyecto
          </button>
        </form>
        {projects.length === 0 ? (
          <p className="empty">Todavía no hay proyectos en este teléfono.</p>
        ) : (
          <ul className="history">
            {projects.map((project) => (
              <li key={project.id}>
                <div>
                  <strong>{project.name}</strong>
                  <p className="meta">
                    {project.parcels.length === 1 ? '1 parcela' : `${project.parcels.length} parcelas`}
                  </p>
                </div>
                <div className="history-actions">
                  <button type="button" className="btn secondary slim" onClick={() => setOpenId(project.id)}>
                    Abrir
                  </button>
                  {confirmId === project.id ? (
                    <button
                      type="button"
                      className="text-btn danger"
                      onClick={() => {
                        void deleteProject(project.id).then(() => setProjects((current) => current.filter((item) => item.id !== project.id)));
                        setConfirmId(null);
                      }}
                    >
                      Confirmar
                    </button>
                  ) : (
                    <button type="button" className="text-btn" onClick={() => setConfirmId(project.id)}>
                      Borrar
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  }

  const groups = open.groupBy === 'none' ? [] : [...new Set(open.parcels.map((parcel) => groupKey(open, parcel)))].sort((a, b) => a.localeCompare(b, 'es-MX'));

  return (
    <div className="datos project-view">
      <section className="card">
        <header className="card-head">
          <h2>Proyecto</h2>
          <button type="button" className="text-btn" onClick={() => { setOpenId(null); setPicking(false); }}>
            Volver
          </button>
        </header>
        <label className="field">
          <span>Nombre</span>
          <input value={open.name} onChange={(event) => void persist({ ...open, name: event.target.value })} />
        </label>
        <p className="lede">{online ? 'El mapa usa el satélite cuando hay red.' : 'Sin satélite: solo los contornos.'}</p>
        <ProjectMap parcels={drawn} outline={outline} online={online} />
        {totals && (
          <dl className="area-grid project-totals">
            <div>
              <dt>Declarada</dt>
              <dd>{totals.declaredCount ? hectares(totals.declaredM2) : '—'}</dd>
            </div>
            <div>
              <dt>Calculada</dt>
              <dd>{totals.computedCount ? hectares(totals.computedM2) : '—'}</dd>
            </div>
            <div>
              <dt>Contorno</dt>
              <dd>{outline ? hectares(outline.squareMeters) : '—'}</dd>
            </div>
          </dl>
        )}
        <p className="fine">La declarada suma lo que dicen los documentos. La calculada suma los polígonos. El contorno es la unión de todos.</p>
        <label className="switch">
          <span>Contorno general del proyecto</span>
          <input type="checkbox" checked={open.showOutline} onChange={(event) => void persist({ ...open, showOutline: event.target.checked })} />
        </label>
        {open.showOutline && open.parcels.length > 0 && !outline && <p className="note">No pude unir el contorno. Revisa si hay polígonos cruzados.</p>}
        <fieldset className="choice">
          <legend>Carpetas del KMZ</legend>
          <div className="choice-row zones">
            {(
              [
                ['none', 'Ninguna'],
                ['ejido', 'Ejido'],
                ['grupo', 'Grupo'],
              ] as const
            ).map(([value, label]) => (
              <label key={value} className={open.groupBy === value ? 'on' : ''}>
                <input
                  type="radio"
                  name="agrupar"
                  checked={open.groupBy === value}
                  onChange={() => void persist({ ...open, groupBy: value as GroupBy })}
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        {open.groupBy !== 'none' && (
          <>
            <label className="switch">
              <span>Usar el color de cada grupo</span>
              <input
                type="checkbox"
                checked={open.useGroupColors}
                onChange={(event) => void persist({ ...open, useGroupColors: event.target.checked })}
              />
            </label>
            <ul className="groups">
              {groups.map((key) => (
                <li key={key}>
                  <span>{key}</span>
                  <input
                    type="color"
                    aria-label={`Color de ${key}`}
                    value={open.groupColors[key] || '#3D8BFF'}
                    onChange={(event) => void persist({ ...open, groupColors: { ...open.groupColors, [key]: event.target.value.toUpperCase() } })}
                  />
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="card">
        <header className="card-head">
          <h2>Parcelas</h2>
          <span className="meta">{open.parcels.length}</span>
        </header>
        <div className="stack">
          <button type="button" className="btn secondary" onClick={() => setPicking((value) => !value)}>
            {picking ? 'Cerrar historial' : 'Agregar del historial'}
          </button>
          <label className="btn">
            Importar KMZ o KML
            <input
              hidden
              type="file"
              accept=".kmz,.kml,application/vnd.google-earth.kmz,application/vnd.google-earth.kml+xml"
              multiple
              onChange={(event) => {
                void importFiles(event.target.files);
                event.target.value = '';
              }}
            />
          </label>
        </div>
        <p className="fine">Puedes elegir varios archivos desde Archivos. De cada uno leo el polígono, el nombre, la ficha y el color.</p>
        {picking && (
          <div className="picker">
            {history.length === 0 ? (
              <p className="empty">El historial está vacío. Genera un KMZ en Datos o importa archivos.</p>
            ) : (
              <ul className="history">
                {history.map((draft) => (
                  <li key={draft.id}>
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={selected.includes(draft.id)}
                        onChange={() => setSelected((current) => (current.includes(draft.id) ? current.filter((id) => id !== draft.id) : [...current, draft.id]))}
                        aria-label={`Seleccionar parcela ${draft.numeroParcela || 'sin número'}`}
                      />
                    </label>
                    <div>
                      <strong>Parcela {draft.numeroParcela || 'sin número'}</strong>
                      <p className="meta">{[draft.titular, draft.ejido].filter(Boolean).join(' · ') || 'Sin más datos'}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" className="btn" disabled={!selected.length} onClick={() => void addHistory()}>
              Agregar seleccionadas
            </button>
          </div>
        )}
        {open.parcels.length === 0 ? (
          <p className="empty">Este proyecto aún no tiene parcelas.</p>
        ) : (
          <ul className="parcel-list">
            {open.parcels.map((parcel) => (
              <li key={parcel.id}>
                <span className="dot" style={{ background: effectiveFill(open, parcel) }} />
                <div>
                  <strong>Parcela {parcel.numeroParcela || 'sin número'}</strong>
                  <p className="meta">{[parcel.titular, parcel.ejido, parcel.superficie].filter(Boolean).join(' · ')}</p>
                  <label className="field slim-field">
                    <span>Grupo</span>
                    <input
                      value={parcel.grupo}
                      placeholder="Empresa o titular"
                      onChange={(event) => {
                        const grupo = event.target.value;
                        void persist({
                          ...open,
                          parcels: open.parcels.map((item) => (item.id === parcel.id ? { ...item, grupo } : item)),
                        });
                      }}
                    />
                  </label>
                </div>
                <button
                  type="button"
                  className="text-btn"
                  onClick={() => void persist({ ...open, parcels: open.parcels.filter((item) => item.id !== parcel.id) })}
                >
                  Quitar
                </button>
              </li>
            ))}
          </ul>
        )}
        {busy && <p className="progress">{busy}</p>}
      </section>
      <div className="dock one">
        <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => void shareProject()}>
          {busy ? 'Preparando…' : 'Compartir KMZ del proyecto'}
        </button>
      </div>
    </div>
  );
}
