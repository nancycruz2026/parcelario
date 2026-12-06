import { writeFile } from 'node:fs/promises';
import puppeteer from 'puppeteer-core';

function kml(number, ejido, titular, fill, ring) {
  const coords = [...ring, ring[0]].map(([lon, lat]) => `${lon},${lat},0`).join(' ');
  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document>
<Style id="p"><LineStyle><color>ff000000</color><width>1.5</width></LineStyle><PolyStyle><color>${fill}</color></PolyStyle></Style>
<Placemark><name>${number}</name><styleUrl>#p</styleUrl>
<description><![CDATA[<b>Número de Certificado:</b> 000123456789<br/><b>Número de Parcela:</b> ${number} Z-07 P2/2<br/><b>Nombre del Titular:</b> ${titular}<br/><b>Superficie:</b> 2.42 ha (2-42-00)<br/><b>Ejido:</b> ${ejido}<br/><b>Municipio:</b> Querétaro, Querétaro]]></description>
<Polygon><outerBoundaryIs><LinearRing><coordinates>${coords}</coordinates></LinearRing></outerBoundaryIs></Polygon>
</Placemark>
<Placemark><name>${number}</name><Point><coordinates>${ring[0][0] + 0.001},${ring[0][1] + 0.001},0</coordinates></Point></Placemark>
</Document></kml>`;
}

const a = [[-100.39, 20.588], [-100.388, 20.588], [-100.388, 20.59], [-100.39, 20.59]];
const b = [[-100.388, 20.588], [-100.386, 20.588], [-100.386, 20.59], [-100.388, 20.59]];
await writeFile('/tmp/parcela-317.kml', kml('317', 'El Salitre', 'María Elena Hernández Ruiz', '4dC080FF', a));
await writeFile('/tmp/parcela-318.kml', kml('318', 'La Laja', 'Juan Pérez', '4d71bf2f', b));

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
await page.goto('http://127.0.0.1:4173/parcelario/', { waitUntil: 'networkidle0' });
await page.evaluate(() => {
  const button = [...document.querySelectorAll('nav button')].find((node) => node.textContent?.trim() === 'Proyectos');
  button?.click();
});
await page.waitForFunction(() => document.body.innerText.includes('Crear proyecto'));
await page.evaluate(() => {
  const input = document.querySelector('input[placeholder="Gran Proyecto Montehermoso"]');
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, 'Gran Proyecto Montehermoso');
  input?.dispatchEvent(new Event('input', { bubbles: true }));
});
await page.evaluate(() => {
  const button = [...document.querySelectorAll('button')].find((node) => node.textContent?.includes('Crear proyecto'));
  button?.click();
});
await page.waitForFunction(() => document.body.innerText.includes('Importar KMZ o KML'));
const input = await page.$('input[type="file"][multiple]');
await input.uploadFile('/tmp/parcela-317.kml', '/tmp/parcela-318.kml');
await page.waitForFunction(() => document.body.innerText.includes('Parcela 317') && document.body.innerText.includes('Parcela 318'), { timeout: 10000 });
await page.evaluate(() => {
  const box = [...document.querySelectorAll('label.switch')].find((node) => node.textContent?.includes('Contorno'));
  box?.querySelector('input')?.click();
});
await page.waitForFunction(() => document.body.innerText.includes('Contorno') && /[\d.]+ ha/.test(document.body.innerText), { timeout: 8000 });
await page.evaluate(() => {
  const name = [...document.querySelectorAll('label.field span')].find((node) => node.textContent === 'Nombre');
  const header = document.querySelector('.top');
  const top = (name?.getBoundingClientRect().top ?? 0) + window.scrollY - (header?.offsetHeight ?? 0) - 10;
  window.scrollTo(0, Math.max(0, top));
});
await page.waitForFunction(() => document.querySelectorAll('.leaflet-tile-loaded').length > 0, { timeout: 15000 }).catch(() => {});
await new Promise((resolve) => setTimeout(resolve, 5200));
await page.screenshot({ path: '/tmp/parcelario-capturas/proyecto.png' });
const text = await page.evaluate(() => document.body.innerText);
console.log(text.slice(0, 1800));
console.log('--- errors ---');
console.log(logs.filter((line) => /error|pageerror/i.test(line)).join('\n') || 'none');
await browser.close();
