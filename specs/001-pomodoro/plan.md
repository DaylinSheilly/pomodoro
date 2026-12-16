# Plan de Arquitectura Técnica — Temporizador Pomodoro Local

Este documento define el diseño técnico de la **Fase 2** a partir de la especificación funcional en [spec.md](file:///c:/Users/shill/Downloads/proyecto-pomodoro/spec.md). La solución utiliza exclusivamente **HTML5, CSS3 y JavaScript puro (Vanilla JS)**, sin frameworks, sin bundlers, sin librerías externas, sin backend y con compatibilidad directa tanto abriendo `index.html` desde el sistema de archivos (`file://`) como desde un servidor local simple.

---

## 1. Arquitectura y estructura de archivos

### 1.1 Estrategia de carga compatible con `file://` y servidor local
- **Sin ES Modules (`type="module"`):** abrir `index.html` directamente vía `file://` provoca errores CORS en navegadores modernos al importar módulos ES.
- **Patrón modular sin bundler:** cada archivo JavaScript se encapsula en una función autoinvocada (IIFE) en modo estricto (`"use strict"`) que registra su API pública bajo un único espacio de nombres global (`window.PomodoroApp`).
- **Orden determinista:** `index.html` carga los scripts con el atributo `defer` en orden estricto de dependencias, garantizando ejecución secuencial una vez analizado el DOM y cero llamadas de red externas.

### 1.2 Estructura exacta de archivos

```text
proyecto-pomodoro/
├── index.html          # Documento HTML5 semántico: vista principal, controles, avisos y panel de configuración
├── css/
│   └── styles.css      # Tokens CSS, paletas por estado, tipografía tabular, layout responsive y accesibilidad
└── js/
    ├── config.js       # Valores por defecto, rangos válidos, constantes de dominio y sanitización pura
    ├── storage.js      # Persistencia resiliente en localStorage (con respaldo en memoria) y metadatos diarios
    ├── audio.js        # Síntesis de Sonido A y Sonido B vía Web Audio API, volumen, silencio y gestión de autoplay
    ├── state.js        # Máquina de estados finitos, transiciones válidas y conteo de ciclos para descanso largo
    ├── timer.js        # Motor de tiempo preciso basado en timestamps reales, visibilidad y detección de suspensión
    ├── scheduler.js    # Planificador de inicio programado por hora local (07:30), arranque tardío y cambio de día
    ├── ui.js           # Controlador de DOM, renderizado mínimo diferencial, actualización de <title> y formulario
    └── app.js          # Orquestador principal (composition root): conecta módulos, eventos y ciclo de vida
```

### 1.3 Responsabilidad única y flujo de dependencias

| Archivo | Responsabilidad única | Depende de |
| :--- | :--- | :--- |
| `index.html` | Estructura semántica accesible del temporizador, barra superior, banners contextuales y panel de configuración. | `css/styles.css`, `js/*.js` |
| `css/styles.css` | Estilos minimalistas, temas suaves por estado mediante `data-theme`, anillo/barra de progreso y foco de teclado. | Ninguno |
| `js/config.js` | Fuente única de verdad para defaults, rangos (`1–180`, `1–60`, `1–90`, `1–10`, `0–100`), validación y formateo de tiempo (`MM:SS`). | Ninguno |
| `js/storage.js` | Leer, validar y persistir la configuración y la fecha local del último inicio automático, con fallback transparente en memoria. | `config.js` |
| `js/audio.js` | Sintetizar Sonido A (fin de enfoque) y Sonido B (fin de descanso) con Web Audio API, controlar volumen/silencio y detectar/desbloquear autoplay. | Ninguno |
| `js/state.js` | Mantener el estado de la sesión, validar transiciones, congelar la duración del bloque activo y calcular el siguiente bloque (corto vs. largo). | `config.js` |
| `js/timer.js` | Medir el tiempo real del bloque activo sin deriva, programar pulsos alineados al segundo, reconciliar al volver a la pestaña y detectar suspensión del equipo. | Ninguno |
| `js/scheduler.js` | Evaluar la hora local contra `autoStartTime` al abrir la app, al cruzar el minuto programado, al editar la hora y al cruzar la medianoche (`00:00`). | `storage.js` |
| `js/ui.js` | Actualizar solo los nodos DOM modificados, sincronizar `<title>`, gestionar el panel de configuración y validar visualmente las entradas del usuario. | `config.js` |
| `js/app.js` | Inicializar la aplicación, suscribir eventos de UI/teclado/visibilidad y coordinar las interacciones entre `state`, `timer`, `audio`, `scheduler`, `storage` y `ui`. | Todos los módulos `js/*` |

```mermaid
flowchart LR
    UI["ui.js (DOM & Eventos)"] --> APP["app.js (Orquestador)"]
    SCH["scheduler.js (Inicio 07:30)"] --> APP
    TIM["timer.js (Motor de Tiempo)"] --> APP

    APP --> STA["state.js (Máquina de Estados)"]
    APP --> AUD["audio.js (Web Audio API)"]
    APP --> STO["storage.js (localStorage)"]
    APP --> UI
    APP --> TIM
    APP --> SCH

    STA --> CFG["config.js (Defaults & Reglas)"]
    STO --> CFG
    UI --> CFG
    SCH --> STO
```

---

## 2. Motor de tiempo preciso (`js/timer.js`)

### 2.1 Por qué no depender únicamente de `setInterval`
Depender de sumar o restar `1` segundo en cada ejecución de `setInterval(fn, 1000)` acumula deriva progresiva y falla cuando el navegador desacelera pestañas en segundo plano (1 ejecución/segundo o hasta 1 ejecución/minuto en Chromium tras 5 minutos ocultas).

### 2.2 Estrategia de doble referencia temporal (Monotónico + Reloj de pared)
Al iniciar o reanudar un bloque, `timer.js` guarda cuatro referencias en memoria:
1. `blockDurationMs`: duración fija del bloque congelada al iniciar (cumple **RF-07**: cambios posteriores en configuración no alteran el bloque actual).
2. `accumulatedMs`: milisegundos ya transcurridos antes de la última pausa (`0` al empezar un bloque nuevo).
3. `startMonoMs = performance.now()`: reloj monotónico del navegador, inmune a ajustes manuales del reloj del sistema o cambios de horario de verano (**Caso borde #10**).
4. `startWallMs = Date.now()` y `lastWallMs = Date.now()`: reloj de pared UTC en milisegundos, usado específicamente para detectar suspensiones/hibernaciones del sistema operativo (donde `performance.now()` puede pausarse en algunos equipos mientras `Date.now()` siempre refleja el tiempo real dormido).

En cada evaluación del motor:
- `elapsedMono = accumulatedMs + (performance.now() - startMonoMs)`
- `elapsedWall = accumulatedMs + (Date.now() - startWallMs)`
- `wallGapMs = Date.now() - lastWallMs`

### 2.3 Detección de suspensión / hibernación (**Caso borde #6**)
- Si se detecta una brecha de inactividad prolongada (`wallGapMs > 60_000 ms`) y el tiempo total transcurrido (`Math.max(elapsedMono, elapsedWall)`) superó el fin del bloque por un margen significativo (ej. `> 60_000 ms` vencido), el motor **no** encadena ciclos perdidos en cascada.
- En su lugar, detiene el conteo y dispara el callback `onSleepExpired()` para que `app.js` cierre únicamente el bloque que corría, prepare el siguiente bloque en espera manual y muestre un aviso discreto.

### 2.4 Conversión a segundos visibles (Cuenta regresiva vs. Progresiva)
Con `elapsedMs = Math.min(blockDurationMs, Math.max(0, elapsedMono))`:
- **Cuenta regresiva (`countdown`):** `displaySeconds = Math.ceil((blockDurationMs - elapsedMs) / 1000)` → muestra `60:00` al arrancar y llega limpiamente a `00:00` al finalizar.
- **Cuenta progresiva (`countup`):** `displaySeconds = Math.floor(elapsedMs / 1000)` → inicia en `00:00` y alcanza `60:00` al completar el bloque.
- **Progreso continuo:** `progressRatio = elapsedMs / blockDurationMs` (valor `0..1` para el anillo/barra de progreso).

### 2.5 Programación de bajo consumo y precisión en segundo plano
- **Pulso autoalineado al segundo:** en lugar de un bucle de alta frecuencia (100 ms), se usa un `setTimeout` calculado exactamente hacia el siguiente cambio de segundo (`msToNextSecond = 1000 - (elapsedMs % 1000)`, mínimo `50 ms`). Produce ~1 ejecución por segundo solo mientras el temporizador corre y **0 ejecuciones** en estados pausados o inactivos.
- **Temporizador de finalización dedicado:** al iniciar/reanudar se programa un segundo `setTimeout` directo (nivel de anidamiento 0) por `remainingMs` exactos para maximizar la puntualidad de finalización cuando la pestaña está oculta.
- **Reconciliación inmediata:** ante los eventos `visibilitychange` (cuando `document.visibilityState === "visible"`) y `window.focus`, el motor recalcula de inmediato `elapsedMs` y actualiza interfaz y `<title>` sin esperar al próximo pulso.

---

## 3. Diseño de la máquina de estados (`js/state.js`)

### 3.1 Estados y estructura del modelo de sesión
La máquina de estados opera sobre un estado plano y predecible:

- **`status` (7 estados exactos):**
  1. `IDLE`: estado inicial o tras *Reiniciar ciclo*; Bloque 1 de Enfoque preparado.
  2. `FOCUS_RUNNING`: bloque de Enfoque corriendo.
  3. `FOCUS_PAUSED`: bloque de Enfoque pausado (o recién reiniciado).
  4. `WAITING_BREAK`: bloque de Enfoque concluido/saltado con transición `Enfoque → Descanso` en Manual; descanso preparado.
  5. `BREAK_RUNNING`: bloque de Descanso (corto o largo) corriendo.
  6. `BREAK_PAUSED`: bloque de Descanso pausado (o recién reiniciado).
  7. `WAITING_FOCUS`: bloque de Descanso concluido/saltado con transición `Descanso → Enfoque` en Manual; enfoque preparado.
- **`blockType`:** `"FOCUS"` | `"SHORT_BREAK"` | `"LONG_BREAK"`.
- **`completedFocusCount`:** entero `>= 0` (cantidad de bloques de enfoque completados en el ciclo vigente).
- **`blockDurationMs`:** duración congelada del bloque actual.
- **`elapsedMs`:** tiempo acumulado del bloque actual (actualizado al pausar o consultar snapshot).
- **`sleepNotice`:** booleano para mostrar el aviso discreto si el bloque anterior venció durante suspensión del equipo.

### 3.2 Matriz de transiciones válidas

| Acción | Estados permitidos | Estado destino | Reglas y efectos |
| :--- | :--- | :--- | :--- |
| `START` | `IDLE`, `WAITING_BREAK`, `WAITING_FOCUS` | `FOCUS_RUNNING` o `BREAK_RUNNING` | Congela `blockDurationMs` con la configuración vigente. Si proviene de `IDLE`, marca el inicio diario como atendido. Limpia `sleepNotice`. |
| `PAUSE` | `FOCUS_RUNNING`, `BREAK_RUNNING` | `FOCUS_PAUSED`, `BREAK_PAUSED` | Persiste `elapsedMs` acumulado exacto y detiene `timer.js`. |
| `RESUME` | `FOCUS_PAUSED`, `BREAK_PAUSED` | `FOCUS_RUNNING`, `BREAK_RUNNING` | Reanuda `timer.js` desde `elapsedMs` sin alterar `blockDurationMs`. |
| `RESET_BLOCK` | `FOCUS_RUNNING`, `FOCUS_PAUSED`, `BREAK_RUNNING`, `BREAK_PAUSED` | `FOCUS_PAUSED` o `BREAK_PAUSED` | Reinicia `elapsedMs = 0`, actualiza `blockDurationMs` desde la configuración vigente, conserva `completedFocusCount`. Sin sonido. |
| `SKIP_BLOCK` | Todos excepto `IDLE` | Según siguiente bloque y flags `autoStart*` | Avanza secuencia **sin reproducir sonido** (usa la misma regla de conteo que `COMPLETE_BLOCK`). |
| `COMPLETE_BLOCK` | `FOCUS_RUNNING`, `BREAK_RUNNING` | Según siguiente bloque y flags `autoStart*` | Reproduce **Sonido A** (si venía de `FOCUS`) o **Sonido B** (si venía de `SHORT_BREAK` / `LONG_BREAK`) y avanza secuencia. |
| `SLEEP_EXPIRE` | `FOCUS_RUNNING`, `BREAK_RUNNING` | `WAITING_BREAK` o `WAITING_FOCUS` | Avanza un único paso de secuencia, fuerza espera manual (ignora `autoStart*` para no correr un bloque sin el usuario), activa `sleepNotice = true`. |
| `RESET_CYCLE` | Todos excepto `IDLE` | `IDLE` | Detiene `timer.js`, establece `blockType = "FOCUS"`, `completedFocusCount = 0`, `elapsedMs = 0`, refresca `blockDurationMs` y limpia `sleepNotice`. |

### 3.3 Regla de conteo de ciclos y descanso largo
- **Al concluir o saltar `FOCUS`:**
  1. `nextCount = completedFocusCount + 1`.
  2. Si `nextCount >= settings.longBreakInterval` → próximo bloque es `LONG_BREAK` (cubre automáticamente el **Caso borde #8** si el usuario redujo el intervalo a mitad de ciclo).
  3. En caso contrario → próximo bloque es `SHORT_BREAK`.
  4. Destino: `BREAK_RUNNING` si `settings.autoStartBreak === true`; de lo contrario `WAITING_BREAK`.
- **Al concluir o saltar `SHORT_BREAK`:**
  1. Conserva `completedFocusCount`.
  2. Próximo bloque es `FOCUS` (Bloque `completedFocusCount + 1`).
  3. Destino: `FOCUS_RUNNING` si `settings.autoStartFocus === true`; de lo contrario `WAITING_FOCUS`.
- **Al concluir o saltar `LONG_BREAK`:**
  1. Reinicia `completedFocusCount = 0`.
  2. Próximo bloque es `FOCUS` (Bloque 1).
  3. Destino: `FOCUS_RUNNING` si `settings.autoStartFocus === true`; de lo contrario `WAITING_FOCUS`.
- **Etiqueta segura del bloque de enfoque:** al mostrar `Bloque X de N`, `X = Math.min(completedFocusCount + 1, settings.longBreakInterval)` para evitar textos incoherentes (como `Bloque 3 de 2`) si el usuario reduce el intervalo mientras corre un bloque.

### 3.4 Integración del planificador diario (`js/scheduler.js`)
- Se apoya en la fecha local `YYYY-MM-DD` (calculada con `getFullYear()`, `getMonth() + 1`, `getDate()`, nunca UTC).
- **Al abrir la aplicación:**
  - Lee `lastAutoStartDate` de `storage.js`.
  - Si `lastAutoStartDate !== todayLocal` y la hora local actual es `>= autoStartTime`: dispara inmediatamente `START` en `IDLE` y registra `lastAutoStartDate = todayLocal` y `lastTriggeredTime = autoStartTime` (**RF-06** y **CA-08**).
  - Si ya fue ejecutado hoy (`lastAutoStartDate === todayLocal`), mantiene la app en `IDLE` (**Caso borde #1**).
- **Mientras está abierta en `IDLE`:**
  - Un chequeo ligero programado cada ~15 s (más reconciliación inmediata en `visibilitychange`/`focus`) evalúa:
    1. Si cambió el día calendario (`00:00`), habilita nuevamente el disparador para el nuevo día (**Caso borde #4**).
    2. Si aún no se disparó hoy y `horaActual >= autoStartTime` estando en `IDLE`, dispara `START` y marca el día atendido (**CA-07**).
- **Al iniciar manualmente antes de la hora programada:** `app.js` notifica a `scheduler.js` para marcar `todayLocal` como atendido, evitando interrupciones a las `07:30` (**Caso borde #2**).
- **Al editar `autoStartTime` en configuración:** si la nueva hora es estrictamente futura respecto a la hora local actual del mismo día, `scheduler.js` habilita el disparador para esa nueva hora (si la app está en `IDLE` cuando llegue); si es pasada, aplica recién al día siguiente (**Caso borde #3**).

---

## 4. Estrategia de audio — Web Audio API (`js/audio.js`)

### 4.1 Síntesis sin archivos externos
Se utiliza la **Web Audio API** nativa (`AudioContext` / `webkitAudioContext`), sin depender de archivos `.mp3` ni `.wav` (cero solicitudes locales, cero problemas de CORS en `file://`, peso casi nulo):
- **Instancia única diferida:** un solo `AudioContext` creado bajo demanda y reutilizado en toda la jornada. Cada alerta crea nodos `OscillatorNode` y `GainNode` efímeros que se detienen y desconectan automáticamente al concluir la envolvente (cero fugas de memoria en jornadas de 12+ horas).
- **Envolventes limpias (sin clics):** cada nota aplica un ataque rápido (~15 ms) y un decaimiento exponencial suave hasta casi cero (`0.0001`) antes de detener el oscilador.
- **Ganancia perceptual:** el volumen de usuario (`0–100%`) se mapea con curva cuadrática `(volume / 100) ** 2 * 0.45` para ofrecer control fino a volúmenes bajos y evitar saturación al `100%`. Si `muted === true` o `volume === 0`, no se instancian osciladores.

### 4.2 Diseño acústico diferenciado
- **Sonido A (Fin de Enfoque — sensación de cierre y pausa):**
  - Motivo ascendente cálido de 3 tonos breves en onda sinusoidal (`sine`): `C5 (523.25 Hz)` → `E5 (659.25 Hz)` → `G5 (783.99 Hz)`, duración total ~`0.9 s`, con decaimiento tipo campana suave.
- **Sonido B (Fin de Descanso — señal clara de regreso al enfoque):**
  - Motivo distinto en timbre, ritmo y dirección con onda triangular filtrada suavemente (`triangle` + filtro paso-bajo a ~`1800 Hz`): doble pulso rítmico `G4 (392.00 Hz)` → `D5 (587.33 Hz)` repetido con cadencia breve (~`0.75 s`). Es inconfundible respecto a Sonido A incluso sin mirar la pantalla.
- **Botones de prueba:** `previewFocusSound()` y `previewBreakSound()` reproducen cada tono respetando el volumen configurado (y en el propio clic desbloquean el `AudioContext`).

### 4.3 Manejo de la política de Autoplay para el inicio programado (07:30 AM)
Los navegadores bloquean la reproducción de audio hasta que exista un gesto del usuario en la pestaña. Si la sesión arranca sola a las `07:30` (o al abrir la app después de esa hora sin haber hecho clic), se aplica una estrategia en tres capas:
1. **Desbloqueo oportunista silencioso:** se registran listeners globales de una sola ejecución (`{ once: true, capture: true }`) en `pointerdown` y `keydown` para llamar a `audioContext.resume()` en cuanto el usuario interactúe con cualquier parte de la página.
2. **Detección proactiva y aviso accionable:** al ocurrir un inicio automático (con audio no silenciado), `audio.js` comprueba si el contexto sigue bloqueado (`!ctx || ctx.state === "suspended"`). En ese caso, notifica a `ui.js` para mostrar un banner discreto: *"El navegador requiere un clic para habilitar los sonidos de alerta — Activar sonido"*. Un clic en el banner (o en cualquier control) ejecuta `resume()` y oculta el aviso de inmediato.
3. **Degradación elegante sin bloqueo del temporizador:** toda llamada de audio corre dentro de un `try/catch` que nunca interrumpe la máquina de estados ni el reloj. Si un bloque termina mientras el audio continúa bloqueado, `ui.js` refuerza el cambio mediante un destello sutil en el indicador de fase y una marca temporal en `<title>` (ej. `🔔 Listo · Descanso corto` o `🔔 05:00 · Descanso corto`).

---

## 5. Modelo de datos en `localStorage` (`js/storage.js`)

### 5.1 Claves y esquema JSON exacto
Se utilizan dos claves con prefijo versionado para evitar colisiones y facilitar futuras migraciones:

1. **`pomodoro_local_v1_settings`** (preferencias del usuario):
```json
{
  "schemaVersion": 1,
  "focusMinutes": 60,
  "shortBreakMinutes": 5,
  "longBreakMinutes": 15,
  "longBreakInterval": 2,
  "displayMode": "countdown",
  "autoStartTime": "07:30",
  "autoStartBreak": true,
  "autoStartFocus": true,
  "volume": 80,
  "muted": false
}
```

2. **`pomodoro_local_v1_daily_meta`** (control de disparo diario único):
```json
{
  "schemaVersion": 1,
  "lastAutoStartDate": "2026-12-16",
  "lastTriggeredTime": "07:30"
}
```

### 5.2 Reglas de validación y recuperación ante corrupción
- **Validación granular campo por campo (`sanitizeSettings`):**
  - `focusMinutes`: entero en `[1, 180]` → fallback `60`.
  - `shortBreakMinutes`: entero en `[1, 60]` → fallback `5`.
  - `longBreakMinutes`: entero en `[1, 90]` → fallback `15`.
  - `longBreakInterval`: entero en `[1, 10]` → fallback `2`.
  - `displayMode`: `"countdown"` o `"countup"` → fallback `"countdown"`.
  - `autoStartTime`: cadena válida `^([01]\d|2[0-3]):([0-5]\d)$` → fallback `"07:30"`.
  - `autoStartBreak` / `autoStartFocus` / `muted`: booleano estricto → fallbacks `true`, `true`, `false`.
  - `volume`: entero en `[0, 100]` → fallback `80`.
- **Recuperación transparente:**
  - Si `localStorage.getItem` retorna `null`, JSON inválido o un tipo no-objeto, se cargan los defaults completos sin errores visibles y se reescribe un estado limpio en el próximo guardado.
  - Si solo uno o dos campos están corruptos, se reparan únicamente esos campos preservando el resto de preferencias válidas del usuario.
  - Si `localStorage` lanza `SecurityError` o `QuotaExceededError` (p. ej. navegación privada estricta), `storage.js` conmuta automáticamente a un almacenamiento en memoria para la sesión actual.
- **Restaurar valores predeterminados:** sobrescribe `pomodoro_local_v1_settings` con `DEFAULT_SETTINGS` y mantiene intacto `pomodoro_local_v1_daily_meta` para evitar disparos automáticos indeseados ese mismo día.

---

## 6. Diseño de interfaz minimalista (`index.html`, `css/styles.css`, `js/ui.js`)

### 6.1 Estructura visual (Layout)
Una sola pantalla centrada con amplio espacio negativo y jerarquía clara:

1. **Encabezado minimalista:** marca discreta a la izquierda (`Pomodoro`) y dos botones limpios a la derecha: **Silenciar / Activar sonido** y **Configuración**.
2. **Franja de avisos contextuales (oculta por defecto):** muestra únicamente banners puntuales y descartables (desbloqueo de autoplay de audio o aviso de bloque concluido tras suspensión del equipo).
3. **Núcleo del temporizador (tarjeta central limpia):**
   - **Insignia de fase + progreso de ciclo:** etiqueta legible (`Enfoque · Bloque 1 de 2`, `Descanso corto`, `Descanso largo`) junto a puntos indicadores del ciclo (`● ○`).
   - **Anillo SVG ligero de progreso** envolviendo el reloj (un único `<circle>` con `stroke-dashoffset`, sin librerías ni canvas).
   - **Reloj protagonista:** dígitos grandes y nítidos en `MM:SS` con `font-variant-numeric: tabular-nums`.
   - **Línea de estado contextual:** muestra información útil y breve (`Inicio automático a las 07:30`, `En pausa`, `Listo para iniciar descanso corto`, etc.).
   - **Controles de sesión:**
     - Acción principal de alta jerarquía (`Iniciar`, `Pausar`, `Reanudar`, `Iniciar descanso` o `Iniciar enfoque`).
     - Fila secundaria discreta con `Reiniciar bloque`, `Saltar` y `Reiniciar ciclo` (habilitados/visibles únicamente en los estados donde aplican según `spec.md`).
4. **Panel de configuración (Drawer lateral deslizable o modal ligero):**
   - Accesible sin detener ni ocultar el estado del temporizador; cerrable con botón, clic fuera o tecla `Escape`.
   - Agrupado en 4 bloques breves: *Duraciones y ciclo*, *Visualización y horario*, *Transiciones automáticas* (dos `switch` independientes) y *Sonido* (volumen + botones `Probar Sonido A` y `Probar Sonido B`), más un pie con confirmación sutil *"Cambios guardados automáticamente"* y el botón `Restaurar valores predeterminados`.

### 6.2 Paleta de colores sugerida (suave para la vista)
Pensada para jornadas largas con contraste accesible (WCAG AA/AAA) y sin blanco puro estridente ni saturaciones agresivas. Se implementa mediante variables CSS controladas por `body[data-theme="..."]`:

| Estado visual (`data-theme`) | Fondo de página | Superficie tarjeta | Acento principal | Acento suave / Anillo base | Texto principal / secundario |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Inactivo (`idle`)** | `#F5F6F4` | `#FFFFFF` | `#4A5D6E` | `#E3E8EC` | `#1F2623` / `#5D6863` |
| **Enfoque (`focus`)** | `#F2F5F8` | `#FFFFFF` | `#355C7D` | `#DAE4EE` | `#1C252C` / `#576673` |
| **Descanso corto (`short-break`)** | `#F1F7F4` | `#FFFFFF` | `#3A755E` | `#D7EAE2` | `#1C2722` / `#556960` |
| **Descanso largo (`long-break`)** | `#EFF6F6` | `#FFFFFF` | `#2E6E75` | `#D1E6E8` | `#1B2729` / `#52686B` |
| **Pausado / Espera manual (`data-paused="true"`)** | Mantiene fondo de fase | `#FFFFFF` | `#9E6B3B` (insignia de pausa) | Opacidad sutil en dígitos (`0.78`) | Contraste conservado |

### 6.3 Tipografía y accesibilidad
- **Familia tipográfica:** pila nativa del sistema (`system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`) → 0 descargas externas, renderizado instantáneo.
- **Reloj:** `font-size: clamp(3.5rem, 11vw, 5.75rem)`, `font-weight: 500`, `font-variant-numeric: tabular-nums`, `letter-spacing: -0.02em`.
- **Accesibilidad:**
  - `outline` visible con `:focus-visible` en todos los botones, interruptores e inputs.
  - Región `aria-live="polite"` dedicada únicamente a cambios de fase y avisos (nunca en el conteo segundo a segundo).
  - Transiciones CSS suaves y ligeras (`opacity`, `background-color`, `transform`), desactivadas automáticamente si el usuario tiene `prefers-reduced-motion: reduce`.
  - Responsive desde `320 px` (ventana estrecha en pantalla dividida) hasta monitores amplios.

### 6.4 Actualización dinámica del `<title>` de la pestaña
`ui.js` mantiene el último título aplicado en caché para evitar escrituras redundantes al DOM y aplica el formato exacto de **RF-09**:

| Estado | Formato de `document.title` |
| :--- | :--- |
| `IDLE` | `Pomodoro` |
| `FOCUS_RUNNING` | `59:42 · Enfoque` |
| `BREAK_RUNNING` (corto / largo) | `04:18 · Descanso corto` / `14:55 · Descanso largo` |
| `FOCUS_PAUSED` | `⏸ 42:10 · Enfoque` |
| `BREAK_PAUSED` (corto / largo) | `⏸ 03:10 · Descanso corto` / `⏸ 12:00 · Descanso largo` |
| `WAITING_BREAK` | `Listo · Descanso corto` / `Listo · Descanso largo` |
| `WAITING_FOCUS` | `Listo · Enfoque` |

*(Si un bloque finaliza con el audio bloqueado por el navegador, se antepone discretamente `🔔 ` hasta la próxima interacción del usuario.)*

---

## 7. Riesgos técnicos y mitigaciones

| # | Riesgo técnico | Impacto | Mitigación planificada |
| :--- | :--- | :--- | :--- |
| 1 | **Bloqueo CORS al abrir `index.html` vía `file://`** si se usan ES Modules o Web Workers externos. | La aplicación no arrancaría al hacer doble clic en `index.html`. | Uso de scripts clásicos `defer` en orden explícito encapsulados en IIFE bajo `window.PomodoroApp`, sin `type="module"`, sin Workers externos y sin archivos de audio externos. |
| 2 | **Throttling de temporizadores en pestañas en segundo plano** (1 s estándar; hasta 1 min tras 5 min ocultas en Chromium). | Atraso visual o ligera demora al disparar la alerta sonora si la pestaña lleva mucho tiempo oculta. | Cálculo por timestamps reales (`performance.now()` + `Date.now()`), `setTimeout` dedicado de nivel 0 para el fin del bloque y reconciliación instantánea en `visibilitychange`/`focus` (cero deriva acumulada). |
| 3 | **Política de autoplay del navegador** bloqueando Web Audio API en inicios automáticos (`07:30` o apertura tardía sin interacción). | El bloque terminaría en silencio sin que el usuario lo advierta. | Desbloqueo automático en el primer `pointerdown`/`keydown`, banner discreto y accionable para activar audio cuando el contexto está suspendido, y refuerzo visual + `<title>` como respaldo sin detener jamás el reloj. |
| 4 | **Suspensión o hibernación del computador** durante un bloque activo. | Al despertar, una lógica ingenua podría disparar múltiples sonidos y ciclos vencidos en cascada. | Comparación de brecha en reloj de pared (`Date.now()`): si el bloque venció durante suspensión, concluye solo ese bloque, queda en espera manual del siguiente y muestra un aviso claro. |
| 5 | **Desfase del inicio diario por uso de fechas UTC (`toISOString()`)**. | El inicio programado fallaría o se duplicaría cerca de medianoche según la zona horaria local. | Generación de clave diaria `YYYY-MM-DD` estrictamente en hora local (`getFullYear`, `getMonth`, `getDate`). |
| 6 | **Corrupción o restricción de `localStorage`** (modo incógnito, políticas estrictas en `file://` o edición manual). | Excepciones al iniciar o pérdida de operatividad. | Acceso envuelto en `try/catch`, sanitización campo por campo contra defaults y fallback transparente en memoria durante la sesión. |
| 7 | **Consumo creciente de memoria o CPU en jornadas de 8–12+ horas**. | Ralentización del navegador o consumo excesivo de batería. | Un único `AudioContext` reutilizado con liberación de osciladores tras sonar, 0 temporizadores en pausa, pulso de 1 Hz alineado solo cuando corre, renderizado DOM diferencial (solo cuando cambia el segundo) y chequeo ligero en `scheduler.js`. |
| 8 | **Cambios de hora del sistema o horario de verano (DST)** durante un bloque en curso. | Saltos bruscos hacia adelante o atrás en el tiempo restante. | `performance.now()` gobierna la duración transcurrida del bloque activo; `new Date()` local se reserva solo para evaluar la hora programada (`07:30`). |
