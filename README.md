# ✨ Reimagina tu casa

Extensión de Chrome que, mientras navegas por **Idealista** (España, Portugal e Italia), sustituye automáticamente las fotos de cada vivienda por una versión **decorada con gusto** generada con **Gemini / Nano Banana**, usando **tu propia API key de Google**. Sirve para imaginar cómo quedaría la casa antes de visitarla.

- Decoración **automática** al abrir la ficha de un inmueble (o también en los listados, si lo activas).
- **11 estilos**: A criterio del diseñador, Nórdico, Japandi, Mediterráneo, Moderno minimalista, Mid-century, Industrial, Boho chic, Clásico contemporáneo, Lujo silencioso, o **Personalizado** (lo describes tú).
- **3 niveles de intervención**: *Solo decorar* (muebles y textiles), *Lavado de cara* (además pintura y lámparas) o *Reforma integral* (suelos, cocina y baño). La estructura, las ventanas y el encuadre se conservan siempre.
- **Tus gustos** en texto libre («tengo un perro, quiero un rincón de teletrabajo…») se tienen en cuenta en cada foto.
- **Detección inteligente**: un modelo de texto barato clasifica cada foto y omite planos, fachadas y vistas. Si quieres, puedes decorarlas igualmente.
- Al pasar el ratón por una foto: **ver original / decorada**, **comparador antes / después** con deslizador, **otra versión** y **descargar**.
- Barra flotante con el estado y un interruptor global Original / Decorada. Atajo de teclado: **Alt+R**.
- **Caché local**: una foto con un mismo estilo no se paga dos veces, aunque Idealista la muestre en varios tamaños (miniatura, galería, pantalla completa).
- **Control de gasto**: límite diario de imágenes, máximo de fotos automáticas por página y contador de coste estimado.

## Instalación (2 minutos)

1. Descarga o clona este repositorio.
2. Abre `chrome://extensions`, activa el **Modo de desarrollador** (arriba a la derecha) y pulsa **Cargar descomprimida**. Selecciona la carpeta del repositorio, la que contiene `manifest.json`.
3. Se abrirá la página de **Opciones**. Pega tu API key de Google y pulsa **Probar clave**.
4. Entra en cualquier vivienda de idealista.com y verás cómo las fotos se van decorando.

> Funciona en Chrome 116 o posterior y en navegadores basados en Chromium (Edge, Brave, Arc…).

### Conseguir la API key

1. Ve a [Google AI Studio → API keys](https://aistudio.google.com/apikey) y crea una clave.
2. **Importante:** los modelos que generan imágenes (Nano Banana) **no están en el nivel gratuito**. Necesitas tener la facturación activada en el proyecto de Google Cloud asociado a la clave. Si no la tienes, la extensión te lo indicará con un mensaje claro.

## Modelos

| Modelo | ID | Cuándo usarlo |
|---|---|---|
| Nano Banana 2 | `gemini-3.1-flash-image` | **Por defecto.** Buen equilibrio entre calidad, velocidad y precio |
| Nano Banana Pro | `gemini-3-pro-image` | La máxima fidelidad y realismo; admite salida en 2K y 4K |
| Nano Banana 2 Lite | `gemini-3.1-flash-lite-image` | El más barato, para navegar mucho |
| Nano Banana (legado) | `gemini-2.5-flash-image` | Compatibilidad |

- **Detectar modelos de mi cuenta** (en Opciones) consulta a Google qué modelos de imagen tiene disponibles tu clave, así podrás usar modelos nuevos sin actualizar la extensión.
- Si el modelo elegido devuelve «no encontrado», la extensión prueba automáticamente otras alternativas y recuerda la que funcionó.
- La clasificación de fotos usa `gemini-flash-lite-latest`, que cuesta fracciones de céntimo por foto. Se puede cambiar o desactivar.

### ¿Cuánto cuesta?

Depende del modelo y de la resolución. Como referencia, una foto cuesta entre ~0,02 $ (Lite) y ~0,13 $ (Pro) a 1K. Con los valores por defecto (15 fotos automáticas por página como máximo y 150 al día), una sesión normal visitando 10 pisos cuesta del orden de 5–10 $ con Nano Banana 2. Las cifras que muestra la extensión son **estimaciones**: puedes ajustar el coste por imagen en Opciones para que cuadre con tu tarifa. La cifra exacta está en la consola de facturación de Google.

Consejos para gastar menos:
- Deja el modo automático en **«En la ficha de cada inmueble»** (el valor por defecto) y usa el botón ✨ en los listados.
- Usa **Nano Banana 2 Lite** para explorar y **Pro** solo para las casas que te interesen de verdad (con «↻ Otra versión»).
- Mantén activa la **detección de tipo de foto**.

## Cómo funciona

```
Idealista (content script)                     Service worker                          Google
──────────────────────────                     ──────────────                          ──────
detecta <img> de img*.idealista.*  ──url──▶   caché IndexedDB (¿ya generada?)
solo las visibles (IntersectionObserver)       descarga y normaliza la foto (≤1600 px)
                                               clasifica (interior/terraza/plano…)  ──▶ gemini-flash-lite
                                               construye el prompt (estilo+nivel+gustos)
                                               genera la imagen editada              ──▶ Nano Banana
sustituye src/srcset (también <picture>) ◀──── guarda en caché, suma coste
chip al pasar el ratón, comparador, pill
```

- El prompt obliga a mantener el **mismo encuadre, la misma arquitectura** (paredes, ventanas, puertas, techos), las mismas vistas y la misma luz. Solo cambia lo que permite el nivel de intervención. Puedes ver el prompt exacto en *Opciones → Avanzado*.
- La relación de aspecto de la salida se ajusta a la de la foto original (`imageConfig.aspectRatio`).
- En la ficha de un inmueble **no** se decoran automáticamente las fotos de «viviendas similares», que enlazan a otro anuncio.
- Si cambias de estilo, nivel o preferencias, las fotos de la página se regeneran. Las combinaciones que ya habías visto salen de la caché.

## Privacidad

- La API key se guarda en `chrome.storage.local`: solo en este navegador y sin sincronizar.
- Las fotos van **directamente de tu navegador a la API de Google** (`generativelanguage.googleapis.com`). No hay ningún servidor intermedio ni analítica.
- Permisos: `storage` (ajustes y caché), `declarativeNetRequest` (añade el `Referer` de Idealista al descargar las fotos desde la extensión) y acceso a los dominios de Idealista y de la API de Gemini.

## Limitaciones

- Las imágenes son **orientativas**: la IA puede inventar detalles, alterar ligeramente proporciones o cambiar elementos que debería conservar. No las uses para medir ni para decidir una reforma sin verlo en persona. Google añade una marca de agua invisible (SynthID) a las imágenes generadas.
- Si Idealista cambia la estructura de su web, la detección de fotos podría necesitar ajustes. Se apoya en el dominio de las imágenes (`img*.idealista.com/.pt/.it`) y en su tamaño en pantalla, no en clases CSS concretas, así que debería resistir bien a los rediseños.
- Las fotos de los carruseles se procesan cuando se muestran (para no gastar en fotos que no llegas a ver). La primera vez tardan unos segundos.

## Desarrollo

Sin dependencias ni paso de compilación: el código de `src/`, `popup/` y `options/` se carga tal cual.

```
manifest.json          MV3
src/background.js      service worker: cola, descarga, caché, presupuesto, alternativas de modelo
src/gemini.js          cliente REST de la Gemini API (edición de imagen, clasificación, listado de modelos)
src/prompts.js         prompts y clasificación
src/styles.js          estilos, niveles y modelos conocidos
src/settings.js        ajustes y estadísticas
src/cache.js           IndexedDB
src/content.js/.css    detección, sustitución de fotos e interfaz en Idealista (Shadow DOM)
popup/  options/       interfaz de la extensión
tests/e2e.mjs          prueba end-to-end con Playwright (Idealista y Gemini simulados)
```

Scripts:

```bash
npm test
```

```bash
npm run zip
```

```bash
npm run icons
```

`npm test` carga la extensión en Chromium sin interfaz, simula una ficha de Idealista y un servidor de Gemini, y comprueba lo siguiente: la decoración automática, que se omiten los planos, la alternativa de modelo, el chip y el comparador, la caché (también entre tamaños), el cambio de estilo, la clave inválida, y que el popup y las opciones cargan sin errores. Necesita Node 18 o posterior y Playwright con Chromium.

## Vídeo demo

`npm run demo` graba un vídeo promocional de unos 35 segundos en 1080p (`dist/reimagina-tu-casa-demo.mp4`). Se graba la extensión real en Chromium, con una ficha de inmueble simulada y fotos ilustradas: no gasta API.

Para la locución y la música de fondo, primero se genera el audio con [Kokoro](https://github.com/thewh1teagle/kokoro-onnx), un modelo de voz neuronal que funciona en local:

```bash
pip install kokoro-onnx soundfile
```

```bash
python tests/demo/voice.py tests/demo/out/voice kokoro-v1.0.onnx voices-v1.0.bin ef_dora 40
```

Los textos están en `tests/demo/voice.py`. Las voces en español son `ef_dora` (femenina), `em_alex` y `em_santa` (masculinas). Si existe `tests/demo/out/voice/voice.json`, `npm run demo` ajusta cada escena a la duración de su frase y mezcla la voz con la música, que baja de volumen cuando se habla.
