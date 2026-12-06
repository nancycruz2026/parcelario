import { mkdir, writeFile } from 'node:fs/promises';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import JSZip from 'jszip';
import puppeteer from 'puppeteer-core';

const outDir = process.env.OUT_DIR || '/tmp/parcelario-capturas';
const base = process.env.BASE_URL || 'http://127.0.0.1:4173/parcelario/';

const vertices = [
  ['1', '355338.214', '2277173.988'],
  ['2', '355518.214', '2277193.988'],
  ['3', '355488.214', '2277333.988'],
  ['4', '355328.214', '2277313.988'],
];

async function makePdf(path) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page1 = doc.addPage([612, 792]);
  const page2 = doc.addPage([612, 792]);
  const lines1 = [
    'REGISTRO AGRARIO NACIONAL',
    'CERTIFICADO PARCELARIO',
    '',
    'Número de certificado: 000123456789',
    'Ejido: El Salitre',
    'Municipio: Querétaro',
    'Estado: Querétaro',
    'Nombre del titular: María Elena Hernández Ruiz',
    'Número de parcela: 317',
    'Zona: Z-07',
    'Polígono: P2/2',
    'Superficie: 10-20-32.230',
  ];
  lines1.forEach((line, index) => page1.drawText(line, { x: 48, y: 740 - index * 22, size: 12, font }));
  const lines2 = [
    'Cuadro de construcción',
    'Vértice    X    Y',
    '1    348210.552    2278450.331',
    '2    348260.104    2278450.880',
    '3    348259.440    2278402.115',
    '4    348209.900    2278401.600',
  ];
  lines2.forEach((line, index) => page2.drawText(line, { x: 48, y: 740 - index * 22, size: 12, font }));
  await writeFile(path, await doc.save());
}

async function setValue(page, label, value) {
  const ok = await page.evaluate(
    (labelText, next) => {
      const field = [...document.querySelectorAll('label.field')].find((node) => node.querySelector('span')?.textContent === labelText);
      const input = field?.querySelector('input');
      if (!input) return false;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input, next);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    },
    label,
    value,
  );
  if (!ok) throw new Error(`No encontré el campo ${label}`);
}

async function setVertex(page, index, label, x, y) {
  await page.evaluate(
    (i, values) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      for (const [name, value] of values) {
        const input = document.querySelector(`[aria-label="${name} ${i}"]`);
        if (!input) throw new Error(`Falta ${name} ${i}`);
        setter?.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
    },
    index,
    [
      ['Vértice', label],
      ['Este del vértice', x],
      ['Norte del vértice', y],
    ],
  );
}

const browser = await puppeteer.launch({
  executablePath: '/usr/local/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});

const page = await browser.newPage();
const logs = [];
page.on('console', (message) => logs.push(`${message.type()}: ${message.text()}`));
page.on('pageerror', (error) => logs.push(`pageerror: ${error.message}`));
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.setUserAgent(
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
);

await mkdir(outDir, { recursive: true });
await page.goto(base, { waitUntil: 'networkidle0' });
await setValue(page, 'Número de certificado', '000123456789');
await setValue(page, 'Número de parcela', '317');
await setValue(page, 'Zona', 'Z-07');
await setValue(page, 'Polígono', 'P2/2');
await setValue(page, 'Nombre del titular', 'María Elena Hernández Ruiz');
await setValue(page, 'Superficie (h-aa-cc.ccc)', '2-42-00');
await setValue(page, 'Ejido', 'El Salitre');
await setValue(page, 'Municipio', 'Querétaro');
await setValue(page, 'Estado', 'Querétaro');
for (let i = 0; i < vertices.length; i += 1) {
  await setVertex(page, i + 1, ...vertices[i]);
}
await page.waitForFunction(() => document.body.innerText.includes('Equivalente: 2.42 ha'));
await page.screenshot({ path: `${outDir}/formulario.png` });

await page.evaluate(() => {
  const card = document.getElementById('vista-previa');
  const header = document.querySelector('.top');
  const top = (card?.getBoundingClientRect().top ?? 0) + window.scrollY - (header?.offsetHeight ?? 0) - 10;
  window.scrollTo(0, Math.max(0, top));
});
await page
  .waitForFunction(() => document.querySelectorAll('.leaflet-tile-loaded').length > 0, { timeout: 15000 })
  .catch(() => {});
await new Promise((resolve) => setTimeout(resolve, 1200));
const mapText = await page.evaluate(() => document.getElementById('vista-previa')?.innerText ?? '');
await page.screenshot({ path: `${outDir}/mapa.png` });

await page.evaluate(() => {
  const orig = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function patched() {
    window.__downloadName = this.download;
    window.__downloadHref = this.href;
    return orig.apply(this, arguments);
  };
});
await page.click('.dock button[type="submit"]');
await page.waitForSelector('[data-action="download"]', { timeout: 8000 });
await page.click('[data-action="download"]');
await page.waitForFunction(() => window.__downloadName, { timeout: 8000 });
const downloadName = await page.evaluate(() => window.__downloadName || document.body.innerText);
const kmzBytes = await page.evaluate(async () => {
  const response = await fetch(window.__downloadHref);
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
});
const kmz = Buffer.from(kmzBytes, 'base64');
const zip = await JSZip.loadAsync(kmz);
const kml = await zip.file('doc.kml').async('string');
if (!kml.includes('4dC080FF') || !kml.includes('<b>Número de Certificado:</b> 000123456789')) {
  throw new Error('El KMZ descargado no trae el KML esperado');
}

await page.click('nav button:nth-child(2)');
await page.waitForFunction(() => document.body.innerText.includes('Foto del certificado'));
await new Promise((resolve) => setTimeout(resolve, 4800));
await page.screenshot({ path: `${outDir}/foto.png` });

const pdfPath = '/tmp/certificado-demo.pdf';
await makePdf(pdfPath);
await page.click('nav button:nth-child(3)');
const input = await page.$('input[type="file"][accept="application/pdf,.pdf"]');
await input.uploadFile(pdfPath);
await page.waitForFunction(
  () => document.body.innerText.includes('Página 2: texto del PDF') && document.body.innerText.includes('4 vértices'),
  { timeout: 20000 },
);
await page.screenshot({ path: `${outDir}/pdf.png` });
await page.evaluate(() => {
  const button = [...document.querySelectorAll('button')].find((node) => node.textContent?.includes('Revisar y corregir'));
  button?.click();
});
await page.waitForFunction(() => {
  const field = [...document.querySelectorAll('label.field')].find((node) => node.querySelector('span')?.textContent === 'Número de parcela');
  return field?.querySelector('input')?.value === '317' && document.body.innerText.includes('10.203223 ha');
});

const report = {
  mapText,
  downloadName,
  logs: logs.filter((line) => /error|warn|pageerror/i.test(line)).slice(0, 30),
};
await writeFile(`${outDir}/report.json`, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await browser.close();
