import type { Assessment } from '../lib/assess';
import type { Draft, UtmZone } from '../types';
import { ColorPicker } from './ColorPicker';
import { MapPreview } from './MapPreview';
import { VertexTable } from './VertexTable';

type Props = {
  draft: Draft;
  assessment: Assessment;
  online: boolean;
  exporting: boolean;
  note: string | null;
  onChange: (draft: Draft) => void;
  onNotice: (message: string) => void;
  onClear: () => void;
  onExport: () => void;
};

export function DatosForm({ draft, assessment, online, exporting, note, onChange, onNotice, onClear, onExport }: Props) {
  function patch(partial: Partial<Draft>) {
    onChange({ ...draft, ...partial, updatedAt: Date.now() });
  }

  const docLabel = draft.docType === 'titulo' ? 'Número de título' : 'Número de certificado';

  return (
    <form
      className="datos"
      onSubmit={(event) => {
        event.preventDefault();
        onExport();
      }}
    >
      {note && <p className="note">{note}</p>}
      <section className="card">
        <header className="card-head">
          <h2>Del documento</h2>
          <button type="button" className="text-btn" onClick={onClear}>
            Limpiar
          </button>
        </header>
        <fieldset className="choice">
          <legend>Tipo de documento</legend>
          <div className="choice-row">
            <label className={draft.docType === 'certificado' ? 'on' : ''}>
              <input
                type="radio"
                name="tipo"
                checked={draft.docType === 'certificado'}
                onChange={() => patch({ docType: 'certificado' })}
              />
              Certificado parcelario
            </label>
            <label className={draft.docType === 'titulo' ? 'on' : ''}>
              <input type="radio" name="tipo" checked={draft.docType === 'titulo'} onChange={() => patch({ docType: 'titulo' })} />
              Título de propiedad
            </label>
          </div>
        </fieldset>
        <label className="field">
          <span>{docLabel}</span>
          <input value={draft.numeroDocumento} autoComplete="off" onChange={(event) => patch({ numeroDocumento: event.target.value })} />
        </label>
        <label className="field">
          <span>Número de parcela</span>
          <input value={draft.numeroParcela} inputMode="text" autoComplete="off" placeholder="317" onChange={(event) => patch({ numeroParcela: event.target.value })} />
        </label>
        <div className="split">
          <label className="field">
            <span>Zona</span>
            <input value={draft.zona} autoComplete="off" placeholder="Z-07" onChange={(event) => patch({ zona: event.target.value })} />
          </label>
          <label className="field">
            <span>Polígono</span>
            <input value={draft.poligono} autoComplete="off" placeholder="P2/2" onChange={(event) => patch({ poligono: event.target.value })} />
          </label>
        </div>
        <label className="field">
          <span>Nombre del titular</span>
          <input value={draft.titular} autoComplete="name" onChange={(event) => patch({ titular: event.target.value })} />
        </label>
        <label className="field">
          <span>Superficie (h-aa-cc.ccc)</span>
          <input
            value={draft.superficie}
            inputMode="decimal"
            autoComplete="off"
            placeholder="10-20-32.230"
            onChange={(event) => patch({ superficie: event.target.value })}
          />
          <small className={draft.superficie.trim() && !assessment.declared ? 'eq bad' : 'eq'}>
            {assessment.declared
              ? `Equivalente: ${assessment.declared.hectaresText} ha`
              : 'Ejemplo: 10-20-32.230 son 10.203223 ha'}
          </small>
        </label>
        <label className="field">
          <span>Ejido</span>
          <input value={draft.ejido} autoComplete="off" onChange={(event) => patch({ ejido: event.target.value })} />
        </label>
        <div className="split">
          <label className="field">
            <span>Municipio</span>
            <input value={draft.municipio} autoComplete="off" onChange={(event) => patch({ municipio: event.target.value })} />
          </label>
          <label className="field">
            <span>Estado</span>
            <input value={draft.estado} autoComplete="off" onChange={(event) => patch({ estado: event.target.value })} />
          </label>
        </div>
      </section>

      <section className="card">
        <header className="card-head">
          <h2>Vértices</h2>
        </header>
        <p className="lede">Pega la tabla del certificado o escríbela. El orden es vértice, X (este) y Y (norte).</p>
        <VertexTable vertices={draft.vertices} onChange={(vertices) => patch({ vertices })} onNotice={onNotice} />
      </section>

      <section className="card">
        <header className="card-head">
          <h2>Sistema de coordenadas</h2>
        </header>
        <fieldset className="choice">
          <legend>Proyección</legend>
          <div className="choice-row column">
            <label className={draft.crsMode === 'utm' ? 'on' : ''}>
              <input type="radio" name="crs" checked={draft.crsMode === 'utm'} onChange={() => patch({ crsMode: 'utm' })} />
              UTM WGS84 / ITRF
            </label>
            <label className={draft.crsMode === 'tme' ? 'on' : ''}>
              <input type="radio" name="crs" checked={draft.crsMode === 'tme'} onChange={() => patch({ crsMode: 'tme' })} />
              TME ejidal
            </label>
          </div>
        </fieldset>
        {draft.crsMode === 'utm' ? (
          <fieldset className="choice">
            <legend>Zona norte</legend>
            <div className="choice-row zones">
              {([13, 14, 15] as UtmZone[]).map((zone) => (
                <label key={zone} className={draft.utmZone === zone ? 'on' : ''}>
                  <input
                    type="radio"
                    name="zona-utm"
                    checked={draft.utmZone === zone}
                    onChange={() => patch({ utmZone: zone })}
                  />
                  {zone} norte
                </label>
              ))}
            </div>
          </fieldset>
        ) : (
          <div className="tme">
            <p className="lede">
              Elipsoide GRS80 (ITRF92). El KMZ sale en latitud y longitud para Google Earth. Ajusta lo que diga el plano.
            </p>
            <label className="field">
              <span>Meridiano central</span>
              <input
                value={draft.centralMeridian}
                inputMode="decimal"
                autoComplete="off"
                placeholder="-99 o 99° O"
                onChange={(event) => patch({ centralMeridian: event.target.value })}
              />
            </label>
            <div className="split">
              <label className="field">
                <span>Falso este</span>
                <input value={draft.falseEasting} inputMode="decimal" onChange={(event) => patch({ falseEasting: event.target.value })} />
              </label>
              <label className="field">
                <span>Falso norte</span>
                <input value={draft.falseNorthing} inputMode="decimal" onChange={(event) => patch({ falseNorthing: event.target.value })} />
              </label>
            </div>
            <label className="field">
              <span>Factor de escala</span>
              <input value={draft.scaleFactor} inputMode="decimal" onChange={(event) => patch({ scaleFactor: event.target.value })} />
            </label>
          </div>
        )}
      </section>

      <section className="card">
        <header className="card-head">
          <h2>Colores en Google Earth</h2>
        </header>
        <ColorPicker
          fillHex={draft.fillHex}
          borderHex={draft.borderHex}
          onFill={(fillHex) => patch({ fillHex })}
          onBorder={(borderHex) => patch({ borderHex })}
        />
      </section>

      <MapPreview
        assessment={assessment}
        fill={draft.fillHex}
        border={draft.borderHex}
        parcelNumber={draft.numeroParcela}
        online={online}
      />

      <div className="dock">
        <button
          type="button"
          className="btn secondary"
          onClick={() => document.getElementById('vista-previa')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
        >
          Ver mapa
        </button>
        <button type="submit" className="btn" disabled={exporting}>
          {exporting ? 'Preparando…' : 'Compartir KMZ'}
        </button>
      </div>
    </form>
  );
}
