# Vacío MIDI — diseño

Fecha: 2026-11-28 · Estado: borrador para aprobar

## Intención

Vacío es el mundo que ya está en el Lab de mxnchv.xyz: vuelas por un vacío infinito
(la cámara gira hacia donde apunta el puntero y siempre avanza), lleno de formas que nacen
de orígenes por raíces, y cada forma suena con su propia voz sintetizada en La menor.

La idea nueva: que ese mismo paseo sirva para **generar material musical en el DAW**.
Mientras andas por andar, lo que pasa en el mundo (rozar formas, acercarte, girar, cruzar
orígenes) sale como **MIDI**: notas y controles continuos. En el DAW se graba (notas a
clips, controles a automatización), se edita y se resamplea. Andar es la manera de generar.

Es primero una herramienta para mxnchv (Ableton), pero desde el principio tiene que poder
usarla cualquiera con cualquier DAW o sinte que hable MIDI.

## Objetivos

- Vacío, tal cual, con una **salida MIDI** a un puerto que elige el usuario.
- **Notas** desde los eventos del mundo y **CCs** desde los estados continuos (tabla abajo).
- Un **panel de mapeo dentro de Vacío** que haga cómodo el MIDI en cualquier DAW:
  por señal, activar/desactivar, canal, número de CC o nota, rango, curva, invertir,
  suavizado y botón **«aprender»**.
- Funciona como **página web** en Chrome/Edge de escritorio, sin instalar nada propio.
- El sonido interno de Vacío sigue ahí y se puede apagar sin afectar al MIDI.
- Ajustes guardados en el navegador y **exportables/importables** como archivo (para compartir).
- Una guía corta dentro de la página para conectar en Mac (bus IAC) y Windows (loopMIDI).

## No-objetivos (por ahora)

- Sincronía de tempo: Ableton Link, reloj MIDI, cuantizar al compás.
- Plugin VST/AU/CLAP, dispositivo Max for Live (fase 2), app de escritorio.
- Entrada MIDI (controlar Vacío desde un controlador).
- Safari (no tiene Web MIDI), móvil, MPE, CC de 14 bits, OSC.
- Cambiar la versión que hay en la web (vacio.js en mxnchv.xyz/lab) — esa sigue igual.

## Anti-objetivos (sería un fracaso aunque funcione)

- **Notas colgadas**: cualquier nota que se encienda tiene que apagarse, también al cerrar,
  recargar, cambiar de puerto, desactivar una señal o pulsar pánico.
- **Inundar el DAW**: ráfagas de cientos de mensajes por segundo que lo vuelvan lento o
  conviertan la automatización en ruido.
- **Que deje de sentirse como pasear**: el panel no tapa el mundo; al abrir la página se ve
  el mundo, y el panel se abre cuando se quiere.
- Romper o ensuciar la versión de la web.

## Restricciones

- **Web MIDI** (`navigator.requestMIDIAccess`, sin sysex): solo en contexto seguro (https o
  localhost) y fuera de iframes con sandbox. Por eso **no puede vivir como artifact de
  claude.ai**; tiene que servirse desde una URL propia.
- Navegadores: Chrome y Edge de escritorio (objetivo). Firefox lo soporta con un permiso
  extra; si funciona, bien, pero no es objetivo. Safari no.
- Windows no trae puerto MIDI virtual: el usuario instala loopMIDI (gratis). En Mac se activa
  el bus IAC en «Configuración de Audio MIDI».
- **Los navegadores pausan el dibujado** de las ventanas ocultas o completamente tapadas
  (requestAnimationFrame). Si Vacío se minimiza o queda detrás de Ableton a pantalla completa,
  el mundo se para y deja de mandar MIDI. Se resuelve en uso: Vacío visible (otra pantalla o
  ventanas lado a lado). La página lo avisa en la guía y muestra un aviso cuando detecta que
  estuvo oculta. Arreglarlo de verdad (app de escritorio) queda fuera.
- El motor es el del editor actual (`vacio-editor.html` en este repo). La lógica del mundo y
  del sonido no se reescribe; se le añade la capa MIDI.

## Enfoques considerados

1. **Solo MIDI con el mapeo del DAW** (MIDI learn de Ableton y compañía). Funciona en todas
   partes y es poco trabajo, pero mapear es torpe: números de CC, rangos y curvas en el DAW.
2. **Dispositivo Max for Live como puente**, con botón Map por señal (como el LFO de Ableton).
   Muy cómodo, pero solo para quien tiene Live Suite, y es más trabajo.
3. **Núcleo MIDI universal con el mapeo cómodo dentro de Vacío** (aprender, rango, curva…),
   y el Max for Live como extra después.

**Elegido: 3.** El usuario quiere que lo use más gente, aunque empiece siendo para él. La
traducción del mundo a señales y su mapeo hacen falta en cualquier caso; si se hacen en
Max for Live habría que rehacerlos para los demás. Con el 3, mxnchv lo usa en Ableton desde
el primer día (mapeo MIDI normal) y el dispositivo M4L se puede añadir luego encima, sin tirar
nada. Un plugin VST «receptor» también sería universal, pero es mucho más trabajo y se descarta
de entrada. Una app de escritorio aparte duplicaría lo que ya hacen los DAW.

## Señales

Nombres tal como se ven en el panel. Los valores por defecto son decisión del diseño
(se pueden cambiar en el panel); los canales MIDI se numeran 1–16.

### Notas (eventos)

| Señal | Sale cuando | Nota | Velocidad | Canal por defecto | Activa por defecto |
|---|---|---|---|---|---|
| corales | rozas una punta (el mismo momento en que suena el pluck) | escala, según la punta | aleatoria alrededor de 90 (usa el «nivel aleatorio» de la voz) | 1 | sí |
| gotas | la savia llega a una forma cercana | escala, octava alta | 60–90 | 2 | sí |
| bandadas | cada chirrido | escala, octava alta | aleatoria 50–100 | 3 | **no** (son muchas; máximo 12/s si se activa) |
| rayos | empieza una descarga cercana | raíz de la escala, octava baja | según cercanía | 4 | sí |
| fondo | cambia la nota del fondo (deriva por corales) | la nueva nota del fondo | 80 | 5 | sí (legato: suelta la anterior al dar la nueva) |
| orígenes | cada latido de un origen cercano (≤ alcance de su voz) | raíz, octava baja | según cercanía | 6 | no |

- **Escala**: por defecto La menor pentatónica, como el sonido interno. En el panel: raíz
  (Do…Si), escala (menor pentatónica, menor natural, mayor, dórica, cromática) y octava base.
  Cambiarla afecta solo al MIDI, no al sonido interno.
- **Duración**: cada nota lleva su note-off programado. Por defecto 250 ms; gotas 120 ms;
  rayos 1,5 s; fondo sostenida hasta la siguiente.
- **Límite de densidad** por señal de notas (por defecto 16 notas/s; bandadas 12/s): lo que
  sobra se descarta, no se encola.

### Controles continuos (CC, 0–127)

| Señal | Qué mide | CC por defecto | Canal | Activa |
|---|---|---|---|---|
| cercanía · corales | cercanía al coral más próximo (0 lejos → 1 encima) | 20 | 16 | sí |
| cercanía · filamentos | ídem filamentos | 21 | 16 | sí |
| cercanía · nubes | ídem nubes | 22 | 16 | sí |
| cercanía · ovillos | ídem ovillos (lo deshilachado) | 23 | 16 | sí |
| cercanía · erizos | ídem erizos (lo erizado) | 24 | 16 | sí |
| cercanía · bandadas | ídem bandadas (1 cuando te sigue) | 25 | 16 | sí |
| cercanía · micelio | ídem micelio mientras crece | 26 | 16 | no |
| cercanía · origen | cercanía al origen más próximo (lo que hace resonar el fondo) | 27 | 16 | sí |
| giro horizontal | velocidad de giro izquierda ↔ derecha (centro = 64) | 28 | 16 | sí |
| giro vertical | velocidad de giro abajo ↔ arriba (centro = 64) | 29 | 16 | sí |
| cantidad de giro | cuánto estás girando (0 recto → 127 giro máximo; es lo que mueve el feedback) | 30 | 16 | sí |
| densidad de la zona | zona tranquila 0 → zona densa 127 | 31 | 16 | sí |

CC 20–31 son números sin uso asignado en el estándar MIDI, por eso se usan por defecto.
Todas las cercanías miran a las formas cercanas en cualquier dirección (no solo las que se
ven), igual que el sonido interno.

**Por cada CC, en el panel**: canal, número, rango de salida (mín–máx dentro de 0–127),
curva (lineal / suave / brusca), invertir, suavizado (0–1 s). Se manda solo cuando el valor
entero cambia y, como mucho, 50 veces por segundo por CC.

## Panel «MIDI»

Se abre y cierra con un botón discreto; empieza cerrado. Contiene:

1. **Puerto de salida**: lista de salidas MIDI disponibles (se actualiza si se conecta o
   desconecta algo) y un indicador de actividad. Si el navegador no tiene Web MIDI o se
   deniega el permiso, lo dice claro y el resto de Vacío sigue funcionando.
2. **Sonido interno**: sí/no (independiente del MIDI).
3. **Escala y octava** para las notas.
4. **Lista de señales** (notas y CCs), cada una con sus ajustes y su botón **«aprender»**:
   durante 4 s se silencian todas las demás señales y esa manda sola (un CC hace un vaivén
   lento de mín a máx; una nota se repite dos veces), para que el MIDI learn del DAW la
   capture sin confundirse. Funciona aunque no estés volando cerca de nada.
5. **Pánico**: all-notes-off y apaga lo que haya sonando en los 16 canales.
6. **Ajustes**: exportar/importar un archivo `.json`; restablecer.
7. **Cómo conectar** (desplegable): Mac (activar IAC), Windows (instalar loopMIDI),
   Ableton (entrada MIDI de la pista, MIDI Map con Cmd/Ctrl+M, grabar automatización),
   y el aviso de mantener la ventana visible.

El panel y la mesa de sonido del editor pueden convivir; la mesa de sonido no es parte de
esta versión pública si estorba (decisión del constructor).

## Dónde vive

Decisión del diseño (corregible): una página propia en el repo de la web
(`mxnchv/mxnchv.xyz`), **sin enlazar** desde el menú al principio (solo la usa mxnchv).
Cuando se quiera abrir a más gente, se enlaza desde el Lab. Se sirve por https (GitHub Pages),
que es lo que Web MIDI necesita.

- Es un **archivo HTML independiente en la raíz**, `vacio-midi.html` (GitHub Pages lo sirve en
  `mxnchv.xyz/vacio-midi`, igual que `lab.html` en `/lab`). No usa la plantilla de la web:
  `tools/build_pages.py` solo copia `index.html` en las páginas de sección y en `404.html`,
  no toca otros archivos, no hay sitemap ni menú generado. Así la versión del Lab
  (`index.html` + `vacio.js`) queda intacta por construcción.
- La página es de pantalla completa: el mundo ocupa la ventana y el panel MIDI flota encima.
  No necesita la lógica de la web de «solo funciona mientras se ve» (fade al hacer scroll,
  `lab:reset`); aquí el mundo corre mientras la pestaña esté visible.
- El código fuente vive en este repo (`mxnchv/q`) junto al editor y un generador nuevo
  (al estilo de `tools/make_site_js.py`) produce `vacio-midi.html` para el repo de la web.

## Qué versión de Vacío es

- **Mundo**: el del editor, con las casillas de formas (qué formas aparecen = qué señales
  hay) y el control de feedback. Sin nombres de formas en pantalla ni botón de entrada:
  el primer clic en la página activa el sonido y pide el permiso de MIDI.
- **Sonido interno**: el mismo que la web (los ajustes de `TUNED` del `vacio.js` publicado);
  se puede apagar. **La mesa de sonido no está en esta página** (sigue en el editor).
- **Los eventos no dependen del sonido**: hoy, en el motor, la deriva de la nota del fondo,
  los chirridos de las bandadas, el latido de los orígenes y las notas de corales, gotas y
  rayos solo ocurren si el sonido interno está encendido (y algunos se recortan por el límite
  de 9 voces cercanas o por solo/mute). En esta versión se separan: el mundo genera los
  eventos y de ahí van, por un lado, al sonido interno (si está encendido) y, por otro, al
  MIDI. Es una refactorización pequeña del motor, permitida.
- **Ritmos de los eventos como ajustes MIDI**: lo que en el editor está en la mesa y decide
  cuántos eventos hay (pasadas por coral para cambiar la nota del fondo, salto y rango de esa
  deriva; chirridos por segundo de las bandadas, normal y cuando te siguen; velocidad del
  latido del origen; alcance de cada señal) pasa a ser parte de los ajustes de la página MIDI,
  con los mismos valores por defecto que la web, y viaja en el archivo exportado. Así un
  archivo compartido reproduce el mismo MIDI.

## Cómo se comprueba

- Pruebas automáticas de la capa MIDI con una salida simulada: bytes de note-on/off y CC
  correctos, rangos y curvas, límites de densidad, «aprender», pánico, y que no queden notas
  colgadas al desactivar señales, cambiar de puerto o descargar la página.
- Prueba manual de mxnchv en Ableton (Mac o Windows): grabar notas a clips y CCs a
  automatización durante unos minutos de paseo, y resamplear.

## Lo que queda en manos del constructor

- Estructura de archivos y cómo se comparte el motor entre editor, web y versión MIDI.
- Aspecto exacto del panel (siguiendo la estética de la web: negro, Space Mono, mínimo).
- Valores finos (duraciones, límites, suavizados) dentro de lo dicho arriba.
