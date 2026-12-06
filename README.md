# Parcelario

Genera un KMZ de una parcela ejidal o de un título de propiedad para abrirlo en Google Earth. La app es tuya: corre en el iPhone, no pide cuenta, no usa un servidor y no manda tus datos a ningún lado.

Está en español de México, de tú, con la zona UTM 14 norte lista (Querétaro).

![Formulario](capturas/screenshot_formulario_iphone.png)

## Instalarla en el iPhone

Tiene que abrirse por **HTTPS** en **Safari**. Un enlace dentro de WhatsApp o de Mail a veces abre un navegador interno: en ese caso toca el ícono de la brújula, o elige «Abrir en Safari».

1. Abre la dirección de la app en Safari.
2. Toca el botón **Compartir** (el cuadrado con la flecha hacia arriba).
3. Baja y elige **Agregar a inicio**.
4. Confirma. El ícono queda junto a tus apps, con el nombre **Parcelario**.

La primera vez necesita internet para guardarse en el teléfono. Después puedes capturar parcelas y generar el KMZ sin conexión. El satélite del mapa sí pide red; sin red ves solo el contorno, y el archivo se genera igual.

La primera vez que uses una foto o un PDF escaneado, déjala terminar con Wi-Fi: baja el reconocimiento en español (unos 25 MB) y lo guarda en el teléfono. Un PDF que ya trae texto no necesita eso.

## Cómo capturas una parcela

Hay tres entradas. Las tres terminan en el mismo formulario: tú revisas y corriges antes de generar.

### Datos

Escribes lo que dice el documento:

- tipo: certificado parcelario o título de propiedad
- número de certificado o de título
- número de parcela, zona (por ejemplo `Z-07`) y polígono (por ejemplo `P2/2`)
- titular, superficie en hectáreas-áreas-centiáreas (`10-20-32.230`, que la app muestra también como `10.203223 ha`)
- ejido, municipio y estado
- la tabla de vértices (vértice, X / este, Y / norte)

Puedes pegar la tabla desde Notas, un correo o una hoja de cálculo. Acepta tabuladores, espacios y la coma decimal.

El sistema de coordenadas puede ser:

- **UTM WGS84 / ITRF**, zona 13, 14 o 15 norte. La 14 es la de Querétaro.
- **TME ejidal**, en el elipsoide GRS80 (ITRF92). Tú pones el meridiano central (oeste negativo, o `99° O`), el falso este (500000), el falso norte (0) y el factor de escala (0.9996).

### Foto

Tomas la foto o la eliges del carrete. El reconocimiento corre en el teléfono, en español. Se equivoca: sobre todo en nombres y en la tabla. El formulario se llena para que lo corrijas. No generes el KMZ hasta haberlo leído.

### Subir certificado en PDF

Tocas **Elegir PDF**. En el iPhone se abre Archivos: iCloud, En mi iPhone y lo que hayas guardado desde WhatsApp.

Si el PDF trae texto, lo lee directo, aunque la tabla de vértices esté en la página 2 o en la 3. Si una página es solo imagen, la reconoce en el teléfono. Luego pasas al formulario a corregir.

![PDF](capturas/screenshot_pdf_iphone.png)

Para un PDF que te llegó por WhatsApp: en el chat toca el archivo, elige **Guardar en Archivos** y, ya en Parcelario, súbelo. El iPhone, hoy, no deja soltar un archivo directo sobre esta app desde la hoja de compartir (Safari no implementa ese recibo). En Chrome de Android, ya instalada, sí aparece como destino al compartir un PDF o una foto.

## El mapa

Con internet ves el satélite (imágenes de Esri, sin cuenta). Sin internet, el contorno. Abajo compara la superficie del documento con la que sale de los vértices, y avisa si hay lados cruzados, vértices repetidos o si el primero y el último son el mismo cierre.

![Mapa](capturas/screenshot_mapa_iphone.png)

## El KMZ

Un archivo por parcela. Se llama `Parcela No. 317.kmz` (con el número que escribiste). Al tocar **Compartir KMZ** se abre la hoja del iPhone: elige Google Earth si está instalado, o WhatsApp, Archivos o Mail. Si esa hoja no aparece, el archivo se descarga y lo buscas en Archivos.

Dentro va `doc.kml` en la raíz. El polígono lleva el color que elegiste, al 30 % de opacidad (el rosa de inicio es `4dC080FF`), con línea de 1.5. El número de la parcela se ve una sola vez, en blanco, sobre el centro del predio, y solo cuando te acercas. La ficha, en el polígono y en esa etiqueta, trae nada más estas líneas:

- Número de certificado (o número de título)
- Número de parcela, con la zona y el polígono en la misma línea
- Nombre del titular
- Superficie en hectáreas y en la notación del documento
- Ejido
- Municipio y estado

## Historial

Cada KMZ que generas queda en este teléfono. Puedes abrirlo, corregirlo y volver a compartirlo. Si eliges varias, cada una sale en su propio KMZ: no se meten juntas en un zip. Borrar una solo la quita del teléfono; el archivo que ya enviaste no se toca.

## Proyectos

En **Proyectos** armas un conjunto, por ejemplo «Gran Proyecto Montehermoso». Le agregas parcelas del historial o importas varios KMZ o KML desde Archivos. De cada archivo se leen el polígono, el nombre, la ficha y el color.

El KMZ del proyecto se llama como el proyecto. Adentro va cada parcela con su relleno, línea negra de 1.5, su número en blanco y la misma ficha corta. Si agrupas por ejido o por un grupo (empresa o titular), cada grupo queda en una carpeta y puede llevar su color. El contorno general es la unión de todos los polígonos: un trazo negro sin relleno, con la superficie de esa unión. En la pantalla ves el mapa completo y la suma de las superficies declaradas y calculadas.

## Publicarla en GitHub Pages

La app vive en este repositorio y se publica en:

https://nancycruz2026.github.io/parcelario/

Ábrela en Safari y usa **Agregar a inicio**. El sitio cuelga de `/parcelario/` (el nombre del repositorio): el manifiesto, el service worker, los íconos y los archivos de reconocimiento de texto usan esa ruta.

Cada push a `main` corre las pruebas, construye `dist` y lo despliega con GitHub Actions (`.github/workflows/pages.yml`). También puedes lanzar el flujo a mano en la pestaña Actions.

Si la dirección no abre, en el repositorio entra a **Settings → Pages → Build and deployment → Source** y elige **GitHub Actions**. La primera vez el flujo `enablement: true` intenta activarlo solo; si GitHub lo pide, ese ajuste es el que falta.

## Desarrollo

Hace falta Node 22.

```bash
npm install
npm test
npm run dev
npm run build
npm run preview
```

`npm test` cubre la superficie `10-20-32.230`, la conversión UTM de un punto conocido de Santiago de Querétaro (20°35′17″N, 100°23′17″W, zona 14 norte, cotejado con PROJ), el TME ejidal en GRS80, el polígono (área, cruce, cierre, punto interior) y el KMZ (XML válido, `doc.kml` en la raíz, colores, una sola etiqueta y la ficha corta).

Las capturas de este documento salen de `node scripts/capturas.mjs` contra `npm run preview`, con Chrome y una ventana del tamaño de un iPhone.

## Qué queda en el teléfono

El borrador, el historial y el reconocimiento de texto viven en el almacenamiento local del navegador (IndexedDB y la caché de la app). No hay cuentas ni backend. Si borras los datos de Safari, o quitas la app del inicio y Safari limpia el sitio, se pierde el historial de ese teléfono. Los KMZ que ya compartiste siguen donde los hayas enviado.
