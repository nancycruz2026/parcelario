export type DocType = 'certificado' | 'titulo';

export type Vertex = {
  id: string;
  label: string;
  x: string;
  y: string;
};

export type CrsMode = 'utm' | 'tme';

export type UtmZone = 13 | 14 | 15;

export type Draft = {
  id: string;
  docType: DocType;
  numeroDocumento: string;
  numeroParcela: string;
  zona: string;
  poligono: string;
  titular: string;
  superficie: string;
  ejido: string;
  municipio: string;
  estado: string;
  vertices: Vertex[];
  crsMode: CrsMode;
  utmZone: UtmZone;
  centralMeridian: string;
  falseEasting: string;
  falseNorthing: string;
  scaleFactor: string;
  fillHex: string;
  borderHex: string;
  createdAt: number;
  updatedAt: number;
};

export type ParsedVertex = {
  label: string;
  x: string;
  y: string;
};

export type ParsedDocument = {
  docType?: DocType;
  numeroDocumento?: string;
  numeroParcela?: string;
  zona?: string;
  poligono?: string;
  titular?: string;
  superficie?: string;
  ejido?: string;
  municipio?: string;
  estado?: string;
  vertices: ParsedVertex[];
  found: string[];
  missing: string[];
};

export type PageReport = {
  page: number;
  kind: 'texto' | 'ocr';
  chars: number;
};

export type GroupBy = 'none' | 'ejido' | 'grupo';

export type ProjectParcel = {
  id: string;
  historyId?: string;
  numeroParcela: string;
  docType: DocType;
  numeroDocumento: string;
  zona: string;
  poligono: string;
  titular: string;
  superficie: string;
  declaredM2: number | null;
  computedM2: number | null;
  ejido: string;
  municipio: string;
  estado: string;
  fillHex: string;
  grupo: string;
  ring: { lon: number; lat: number }[];
  label: { lon: number; lat: number };
};

export type Project = {
  id: string;
  name: string;
  groupBy: GroupBy;
  useGroupColors: boolean;
  groupColors: Record<string, string>;
  showOutline: boolean;
  parcels: ProjectParcel[];
  createdAt: number;
  updatedAt: number;
};
