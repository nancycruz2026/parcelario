import { BORDER_PALETTE, FILL_PALETTE, kmlColor } from '../lib/colors';

type Props = {
  fillHex: string;
  borderHex: string;
  onFill: (hex: string) => void;
  onBorder: (hex: string) => void;
};

export function ColorPicker({ fillHex, borderHex, onFill, onBorder }: Props) {
  let fillKml = fillHex;
  try {
    fillKml = kmlColor(fillHex, '4d');
  } catch {
    fillKml = '—';
  }

  return (
    <div className="colors">
      <div>
        <span className="label">Color de relleno</span>
        <div className="swatches" role="listbox" aria-label="Color de relleno">
          {FILL_PALETTE.map((swatch) => (
            <button
              key={swatch.hex}
              type="button"
              className={fillHex.toUpperCase() === swatch.hex ? 'swatch on' : 'swatch'}
              style={{ background: swatch.hex }}
              aria-label={swatch.name}
              aria-pressed={fillHex.toUpperCase() === swatch.hex}
              onClick={() => onFill(swatch.hex)}
            />
          ))}
          <label className="custom-color">
            Otro
            <input type="color" value={fillHex} aria-label="Elegir otro color de relleno" onChange={(event) => onFill(event.target.value.toUpperCase())} />
          </label>
        </div>
        <small>En el KMZ el relleno va al 30 %: {fillKml}</small>
      </div>
      <div>
        <span className="label">Color de la línea</span>
        <div className="swatches" role="listbox" aria-label="Color de la línea">
          {BORDER_PALETTE.map((swatch) => (
            <button
              key={swatch.hex}
              type="button"
              className={borderHex.toUpperCase() === swatch.hex ? 'swatch on' : 'swatch'}
              style={{ background: swatch.hex }}
              aria-label={swatch.name}
              aria-pressed={borderHex.toUpperCase() === swatch.hex}
              onClick={() => onBorder(swatch.hex)}
            />
          ))}
          <label className="custom-color">
            Otro
            <input
              type="color"
              value={borderHex}
              aria-label="Elegir otro color de línea"
              onChange={(event) => onBorder(event.target.value.toUpperCase())}
            />
          </label>
        </div>
        <small>La línea siempre va a 1.5.</small>
      </div>
    </div>
  );
}
