import L from 'leaflet';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Assessment } from '../lib/assess';

type Props = {
  assessment: Assessment;
  fill: string;
  border: string;
  parcelNumber: string;
  online: boolean;
};

function differenceLabel(diffM2: number, diffPct: number | null): string {
  if (Math.abs(diffM2) < 0.05) return 'Coincide';
  const meters = Math.abs(diffM2).toFixed(1).replace(/\.0$/, '');
  const side = diffM2 > 0 ? 'de más en el cálculo' : 'de menos en el cálculo';
  const pct = diffPct == null ? '' : ` (${Math.abs(diffPct).toFixed(1).replace(/\.0$/, '')} %)`;
  return `${meters} m² ${side}${pct}`;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function MapPreview({ assessment, fill, border, parcelNumber, online }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const [tilesOn, setTilesOn] = useState(online);
  const shapeKey = useMemo(
    () => assessment.vertices.map((vertex) => `${vertex.lat.toFixed(6)},${vertex.lon.toFixed(6)}`).join(';'),
    [assessment.vertices],
  );

  useEffect(() => {
    if (!frame.current || mapRef.current) return;
    const map = L.map(frame.current, { zoomControl: true, attributionControl: true });
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    let tile: L.TileLayer | null = null;
    let failed = 0;
    if (online) {
      tile = L.tileLayer(
        'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        { attribution: 'Imágenes © Esri', maxZoom: 19 },
      );
      tile.on('tileerror', () => {
        failed += 1;
        if (failed >= 3) {
          tile?.remove();
          setTilesOn(false);
        }
      });
      tile.addTo(map);
      setTilesOn(true);
    } else {
      setTilesOn(false);
    }
    return () => {
      tile?.remove();
    };
  }, [online]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const group = L.layerGroup().addTo(map);
    const points = assessment.vertices;
    if (points.length >= 3) {
      const latlngs = points.map((vertex) => [vertex.lat, vertex.lon] as [number, number]);
      L.polygon(latlngs, {
        color: border,
        weight: 1.5,
        fillColor: fill,
        fillOpacity: 0.3,
      }).addTo(group);
      if (assessment.interior && parcelNumber.trim()) {
        const icon = L.divIcon({
          className: 'parcel-label',
          html: `<span>${escapeHtml(parcelNumber.trim())}</span>`,
          iconSize: [88, 24],
          iconAnchor: [44, 12],
        });
        L.marker([assessment.interior.lat, assessment.interior.lon], { icon, interactive: false, keyboard: false }).addTo(group);
      }
      map.fitBounds(L.latLngBounds(latlngs), { padding: [28, 28], maxZoom: 18 });
    }
    const timer = window.setTimeout(() => map.invalidateSize(), 60);
    return () => {
      window.clearTimeout(timer);
      group.remove();
    };
  }, [shapeKey, fill, border, parcelNumber, assessment.interior, assessment.vertices]);

  const declared = assessment.declared;
  const diff =
    assessment.diffM2 == null ? '—' : differenceLabel(assessment.diffM2, assessment.diffPct);

  return (
    <section className="card" id="vista-previa">
      <header className="card-head">
        <h2>Vista previa</h2>
      </header>
      <p className="lede">
        {tilesOn
          ? 'Estás viendo el satélite. El archivo para Google Earth usa el mismo contorno.'
          : 'Sin satélite: solo el contorno. El KMZ se genera igual.'}
      </p>
      <div className={tilesOn ? 'map-frame map-sat' : 'map-frame map-plain'}>
        <div ref={frame} className="map-canvas" role="img" aria-label="Mapa de la parcela" />
        {assessment.vertices.length < 3 && <p className="map-empty">Agrega al menos tres vértices para ver el polígono.</p>}
      </div>
      <dl className="area-grid">
        <div>
          <dt>Del documento</dt>
          <dd>{declared ? `${declared.hectaresText} ha` : '—'}</dd>
        </div>
        <div>
          <dt>De los vértices</dt>
          <dd>{assessment.computedHaText ? `${assessment.computedHaText} ha` : '—'}</dd>
        </div>
        <div>
          <dt>Diferencia</dt>
          <dd>{diff}</dd>
        </div>
      </dl>
      {assessment.errors.length > 0 && (
        <ul className="messages bad">
          {assessment.errors.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      )}
      {assessment.warnings.length > 0 && (
        <ul className="messages warn">
          {assessment.warnings.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
