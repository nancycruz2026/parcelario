import L from 'leaflet';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ProjectOutline } from '../lib/union';
import type { ProjectParcel } from '../types';

type Props = {
  parcels: { parcel: ProjectParcel; fill: string }[];
  outline: ProjectOutline | null;
  online: boolean;
};

export function ProjectMap({ parcels, outline, online }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const [tilesOn, setTilesOn] = useState(online);
  const shapeKey = useMemo(
    () =>
      parcels
        .map((item) => `${item.fill}:${item.parcel.ring.map((point) => `${point.lat.toFixed(5)},${point.lon.toFixed(5)}`).join(' ')}`)
        .join('|') + (outline ? ':outline' : ''),
    [parcels, outline],
  );

  useEffect(() => {
    if (!frame.current || mapRef.current) return;
    mapRef.current = L.map(frame.current, { zoomControl: true, attributionControl: true });
    return () => {
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    let tile: L.TileLayer | null = null;
    let failed = 0;
    if (online) {
      tile = L.tileLayer('https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        attribution: 'Imágenes © Esri',
        maxZoom: 19,
      });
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
    const bounds: [number, number][] = [];
    for (const item of parcels) {
      if (item.parcel.ring.length < 3) continue;
      const latlngs = item.parcel.ring.map((point) => [point.lat, point.lon] as [number, number]);
      bounds.push(...latlngs);
      L.polygon(latlngs, { color: '#000000', weight: 1.5, fillColor: item.fill, fillOpacity: 0.3 }).addTo(group);
      if (item.parcel.numeroParcela) {
        L.marker([item.parcel.label.lat, item.parcel.label.lon], {
          interactive: false,
          keyboard: false,
          icon: L.divIcon({
            className: 'parcel-label',
            html: `<span>${item.parcel.numeroParcela.replace(/[&<>]/g, '')}</span>`,
            iconSize: [88, 24],
            iconAnchor: [44, 12],
          }),
        }).addTo(group);
      }
    }
    if (outline) {
      for (const part of outline.parts) {
        const outer = part.outer.map((point) => [point.lat, point.lon] as [number, number]);
        bounds.push(...outer);
        L.polygon(outer, { color: '#111111', weight: 3, fill: false, interactive: false }).addTo(group);
      }
    }
    if (bounds.length) map.fitBounds(L.latLngBounds(bounds), { padding: [24, 24], maxZoom: 17 });
    const timer = window.setTimeout(() => map.invalidateSize(), 60);
    return () => {
      window.clearTimeout(timer);
      group.remove();
    };
  }, [shapeKey, parcels, outline]);

  return (
    <div className={tilesOn ? 'map-frame project-map map-sat' : 'map-frame project-map map-plain'}>
      <div ref={frame} className="map-canvas" role="img" aria-label="Mapa del proyecto" />
      {parcels.length === 0 && <p className="map-empty">Agrega parcelas para ver el proyecto completo.</p>}
    </div>
  );
}
