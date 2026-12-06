import { useState } from 'react';
import { blankVertex } from '../lib/draft';
import { newId } from '../lib/ids';
import { parseVertexTable } from '../lib/vertices';
import type { Vertex } from '../types';

type Props = {
  vertices: Vertex[];
  onChange: (vertices: Vertex[]) => void;
  onNotice: (message: string) => void;
};

export function VertexTable({ vertices, onChange, onNotice }: Props) {
  const [paste, setPaste] = useState('');

  function update(id: string, patch: Partial<Vertex>) {
    onChange(vertices.map((vertex) => (vertex.id === id ? { ...vertex, ...patch } : vertex)));
  }

  function loadPaste(text: string) {
    const parsed = parseVertexTable(text);
    if (!parsed.length) {
      onNotice('No reconocí coordenadas. Pega filas con el vértice, la X y la Y.');
      return;
    }
    onChange(parsed.map((vertex) => ({ id: newId(), ...vertex })));
    onNotice(
      parsed.length === 1 ? 'Cargué 1 vértice. Revísalo.' : `Cargué ${parsed.length} vértices. Revísalos.`,
    );
  }

  return (
    <div className="vertices">
      <label className="field">
        <span>Pegar tabla</span>
        <textarea
          value={paste}
          rows={4}
          placeholder={'1\t348210.552\t2278450.331\n2\t348260.104\t2278450.880'}
          onChange={(event) => setPaste(event.target.value)}
          onPaste={(event) => {
            const text = event.clipboardData.getData('text/plain');
            if (!text.includes('\n') && !text.includes('\t')) return;
            event.preventDefault();
            setPaste(text);
            loadPaste(text);
          }}
        />
      </label>
      <button type="button" className="btn secondary slim" onClick={() => loadPaste(paste)}>
        Cargar lo pegado
      </button>
      <div className="table-scroll">
        <table>
          <caption className="sr">Vértices con coordenada X (este) y Y (norte)</caption>
          <thead>
            <tr>
              <th>Vértice</th>
              <th>X / Este</th>
              <th>Y / Norte</th>
              <th className="sr">Quitar</th>
            </tr>
          </thead>
          <tbody>
            {vertices.map((vertex, index) => (
              <tr key={vertex.id}>
                <td>
                  <input
                    aria-label={`Vértice ${index + 1}`}
                    value={vertex.label}
                    inputMode="text"
                    onChange={(event) => update(vertex.id, { label: event.target.value })}
                  />
                </td>
                <td>
                  <input
                    aria-label={`Este del vértice ${index + 1}`}
                    value={vertex.x}
                    inputMode="decimal"
                    onChange={(event) => update(vertex.id, { x: event.target.value })}
                  />
                </td>
                <td>
                  <input
                    aria-label={`Norte del vértice ${index + 1}`}
                    value={vertex.y}
                    inputMode="decimal"
                    onChange={(event) => update(vertex.id, { y: event.target.value })}
                  />
                </td>
                <td>
                  <button type="button" className="icon-btn" aria-label={`Quitar vértice ${index + 1}`} onClick={() => onChange(vertices.filter((item) => item.id !== vertex.id))}>
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button type="button" className="btn secondary slim" onClick={() => onChange([...vertices, blankVertex()])}>
        Agregar vértice
      </button>
    </div>
  );
}
