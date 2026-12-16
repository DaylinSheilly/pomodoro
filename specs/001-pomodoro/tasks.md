# Plan de Tareas de Implementación — Temporizador Pomodoro Local

Este documento desglosa la **Fase 3** a partir de [spec.md](file:///c:/Users/shill/Downloads/proyecto-pomodoro/spec.md) y [plan.md](file:///c:/Users/shill/Downloads/proyecto-pomodoro/plan.md) en tareas atómicas, secuenciales y verificables de forma independiente directamente en el navegador (abriendo `index.html` vía `file://` o mediante servidor local simple).

> **Regla de avance:** no pasar a la siguiente tarea hasta confirmar el criterio de verificación de la tarea actual y comprobar que la consola del navegador permanece libre de errores.

---

## Fase 1: Estructura base y estilos minimalistas

### [X] T-01: Crear estructura HTML semántica base de la aplicación
1. **Objetivo:** Construir el documento HTML5 semántico con la vista principal del temporizador, barra superior, franja de avisos contextuales y panel de configuración accesible.
2. **Archivos involucrados:**
   - Crear: `index.html`
3. **Requisitos cubiertos:** `RF-03`, `RF-07`, `RF-10`, `RNF-03`, `RNF-05`, `RNF-06`.
4. **Criterio de verificación:**
   - Abrir `index.html` directamente desde el explorador de archivos (`file://`).
   - Confirmar que se renderizan la cabecera (marca, botón de silencio y botón de configuración), la tarjeta del reloj (etiqueta de fase, anillo SVG, dígitos iniciales `60:00`, subtítulo y controles) y el panel de configuración con todos los campos especificados.
   - Comprobar que la consola no muestra errores CORS ni recursos faltantes y que los controles son accesibles navegando con `Tab`.

### [X] T-02: Implementar estilos minimalistas, temas por estado y tipografía tabular
1. **Objetivo:** Crear la hoja de estilos con variables CSS por estado visual, paleta suave para jornadas largas, dígitos tabulares, anillo SVG ligero, drawer de configuración y diseño responsive.
2. **Archivos involucrados:**
   - Crear: `css/styles.css`
   - Modificar: `index.html` (vincular `css/styles.css`)
3. **Requisitos cubiertos:** `RF-02`, `RF-10`, `RNF-01`, `RNF-05`, `RNF-06`.
4. **Criterio de verificación:**
   - Abrir `index.html` y alternar manualmente en DevTools el atributo `data-theme` en `<body>` (`idle`, `focus`, `short-break`, `long-break`) y `data-paused="true"`.
   - Confirmar que los colores cambian de forma suave y legible, el reloj mantiene ancho uniforme (`tabular-nums`), el foco de teclado (`:focus-visible`) es claro en todos los botones e inputs, y el layout se adapta limpiamente desde `320 px` hasta pantalla completa sin desbordamientos.

---

## Fase 2: Configuración y persistencia local

### [X] T-03: Implementar defaults, reglas de validación y formateo de tiempo
1. **Objetivo:** Crear el módulo de configuración con los valores por defecto, rangos permitidos, sanitización granular campo por campo y formateo `MM:SS`.
2. **Archivos involucrados:**
   - Crear: `js/config.js`
   - Modificar: `index.html` (agregar `<script defer src="js/config.js">`)
3. **Requisitos cubiertos:** `RF-02`, `RF-07`, `RNF-04`, Caso borde #9.
4. **Criterio de verificación:**
   - Abrir `index.html` y verificar en la consola de DevTools que `window.PomodoroApp.config` está definido sin errores.
   - Probar en consola: (a) defaults exactos (`60`, `5`, `15`, `2`, `"countdown"`, `"07:30"`, `true`, `true`, `80`, `false`); (b) sanitización con entradas inválidas (`-5`, `0`, `999`, `"abc"`, `"25:99"`, `null`) devolviendo el valor seguro; (c) formateo de tiempo (`3600 -> "60:00"`, `599 -> "09:59"`, `0 -> "00:00"`, `7200 -> "120:00"`).

### [X] T-04: Implementar persistencia resiliente en `localStorage` y metadatos diarios
1. **Objetivo:** Crear el módulo de almacenamiento local para leer/escribir preferencias y fecha local del último inicio automático, con recuperación ante corrupción y respaldo en memoria.
2. **Archivos involucrados:**
   - Crear: `js/storage.js`
   - Modificar: `index.html` (agregar `<script defer src="js/storage.js">`)
3. **Requisitos cubiertos:** `RF-08`, `RNF-03`, `RNF-04`, Caso borde #9.
4. **Criterio de verificación:**
   - Desde la consola de DevTools: guardar una configuración modificada, recargar la página y comprobar que se restaura intacta bajo `pomodoro_local_v1_settings`.
   - Corromper manualmente el contenido de `pomodoro_local_v1_settings` en *Application → Local Storage* (p. ej. texto no JSON), recargar y confirmar que la lectura devuelve los defaults sin excepciones.
   - Alterar un único campo a un valor fuera de rango, recargar y confirmar que solo ese campo revierte al default manteniendo el resto.
   - Guardar el metadato diario (`pomodoro_local_v1_daily_meta`) y confirmar que la fecha almacenada corresponde a la fecha local `YYYY-MM-DD` (no UTC).

---

## Fase 3: Máquina de estados y motor de tiempo preciso

### [X] T-05: Implementar la máquina de estados finitos y conteo de ciclos
1. **Objetivo:** Crear el módulo de estado con los 7 estados válidos, transiciones controladas, congelación de duración del bloque activo y lógica de descanso corto/largo.
2. **Archivos involucrados:**
   - Crear: `js/state.js`
   - Modificar: `index.html` (agregar `<script defer src="js/state.js">`)
3. **Requisitos cubiertos:** `RF-01`, `RF-03`, `RF-04`, `RF-07`, `CA-01`, `CA-03`, `CA-04`, `CA-06`, Caso borde #8.
4. **Criterio de verificación:**
   - Ejecutar desde la consola de DevTools un ciclo completo con defaults (`START` y cuatro `COMPLETE_BLOCK`) y comprobar la secuencia exacta: `FOCUS` (1/2, señal Sonido A) → `SHORT_BREAK` (señal Sonido B) → `FOCUS` (2/2, señal Sonido A) → `LONG_BREAK` (señal Sonido B) → `FOCUS` (1/2, `completedFocusCount = 0`).
   - Verificar `PAUSE`/`RESUME`, `RESET_BLOCK` (reinicia tiempo sin alterar contador ni emitir sonido), `SKIP_BLOCK` (avanza sin emitir sonido), `RESET_CYCLE` (vuelve a `IDLE` en bloque 1) y `SLEEP_EXPIRE` (deja el siguiente bloque en `WAITING_*` con `sleepNotice = true`).
   - Confirmar transiciones independientes (`autoStartBreak = true` + `autoStartFocus = false`), congelación de `blockDurationMs` al cambiar duraciones en vivo, y activación de `LONG_BREAK` si se reduce `longBreakInterval` a mitad del ciclo.

### [X] T-06: Implementar el motor de tiempo preciso basado en timestamps reales
1. **Objetivo:** Crear el motor de tiempo usando reloj monotónico (`performance.now()`) y reloj de pared (`Date.now()`) con pulso autoalineado al segundo, reconciliación en segundo plano y detección de suspensión.
2. **Archivos involucrados:**
   - Crear: `js/timer.js`
   - Modificar: `index.html` (agregar `<script defer src="js/timer.js">`)
3. **Requisitos cubiertos:** `RF-02`, `RF-03`, `RNF-01`, `RNF-02`, `CA-02`, `CA-05`, Casos borde #5, #6 y #10.
4. **Criterio de verificación:**
   - Desde la consola, iniciar un bloque de prueba de `10` segundos verificando pulsos limpios (~1 Hz) tanto en cálculo regresivo (`10..0`) como progresivo (`0..10`), además de pausa y reanudación exactas sin pérdida de segundos.
   - Confirmar que al pausar o detener no quedan temporizadores activos disparándose.
   - Iniciar un bloque de `15` segundos, cambiar a otra pestaña durante ~7 segundos y regresar: comprobar que el tiempo se reconcilia de inmediato sin atraso acumulado.
   - Simular una brecha prolongada de reloj de pared con el bloque vencido y confirmar que se dispara `onSleepExpired` una sola vez sin encadenar ciclos adicionales.

---

## Fase 4: Audio nativo y política de autoplay

### [X] T-07: Implementar síntesis de Sonido A y Sonido B vía Web Audio API
1. **Objetivo:** Crear el módulo de audio sin archivos externos con dos tonos claramente diferenciables, control de volumen perceptual, silencio, previsualización y detección/desbloqueo de autoplay.
2. **Archivos involucrados:**
   - Crear: `js/audio.js`
   - Modificar: `index.html` (agregar `<script defer src="js/audio.js">`)
3. **Requisitos cubiertos:** `RF-05`, `RNF-01`, `RNF-03`, `CA-09`, Caso borde #7.
4. **Criterio de verificación:**
   - Hacer clic en la página y ejecutar desde consola `playFocusEnd()` (Sonido A) y `playBreakEnd()` (Sonido B): comprobar que ambos tonos son claramente distinguibles, suaves y sin chasquidos.
   - Probar cambios de volumen (`0%`, `50%`, `100%`) y silencio (`muted: true` no produce sonido).
   - Recargar la página y, **sin hacer clic ni presionar teclas**, invocar la verificación de autoplay / reproducción: confirmar que detecta el estado bloqueado sin lanzar errores no capturados y que se desbloquea automáticamente al primer clic o tecla.

---

## Fase 5: Planificador de inicio programado

### [X] T-08: Implementar el planificador de inicio automático por hora local (`07:30`)
1. **Objetivo:** Crear el módulo que gestiona el arranque automático a la hora local configurada, el arranque inmediato en aperturas tardías, el registro diario único, los cambios de hora en el mismo día y el cruce de medianoche.
2. **Archivos involucrados:**
   - Crear: `js/scheduler.js`
   - Modificar: `index.html` (agregar `<script defer src="js/scheduler.js">`)
3. **Requisitos cubiertos:** `RF-06`, `RF-08`, `CA-07`, `CA-08`, Casos borde #1, #2, #3 y #4.
4. **Criterio de verificación:**
   - **Caso antes de la hora:** limpiar `pomodoro_local_v1_daily_meta`, fijar `autoStartTime` a 1 minuto en el futuro, iniciar el planificador y confirmar que dispara `onTrigger` al alcanzarse ese minuto y registra la fecha local.
   - **Caso después de la hora:** limpiar `pomodoro_local_v1_daily_meta`, fijar `autoStartTime` a 2 minutos en el pasado e inicializar: comprobar que dispara `onTrigger` de inmediato.
   - **Caso recarga mismo día:** reiniciar el planificador sin borrar el metadato diario y confirmar que **no** vuelve a disparar ese mismo día.
   - **Caso cambio de hora futura:** actualizar `autoStartTime` a una hora futura del mismo día y comprobar que vuelve a armarse; actualizar a una hora pasada y comprobar que no dispara retroactivamente.

---

## Fase 6: Integración de interfaz y orquestación

### [X] T-09: Implementar renderizado de la vista principal, banners y `<title>` dinámico
1. **Objetivo:** Crear la primera parte del controlador de DOM (`js/ui.js`) encargada de actualizar diferencialmente el reloj, anillo SVG, progreso de ciclo, botones por estado, avisos contextuales y título de la pestaña.
2. **Archivos involucrados:**
   - Crear: `js/ui.js`
   - Modificar: `index.html` (agregar `<script defer src="js/ui.js">`)
3. **Requisitos cubiertos:** `RF-01`, `RF-02`, `RF-03`, `RF-09`, `RF-10`, `RNF-01`, `RNF-05`, `CA-10`.
4. **Criterio de verificación:**
   - Desde la consola, invocar el renderizado de `window.PomodoroApp.ui` con cada uno de los 7 estados (`IDLE`, `FOCUS_RUNNING`, `FOCUS_PAUSED`, `WAITING_BREAK`, `BREAK_RUNNING`, `BREAK_PAUSED`, `WAITING_FOCUS`).
   - Comprobar en cada estado: tema visual correcto, etiqueta de fase/ciclo, visibilidad exacta de botones, avance del anillo SVG, aparición/ocultamiento de los banners de autoplay y suspensión, y formato exacto de `document.title` (`59:42 · Enfoque`, `⏸ 42:10 · Enfoque`, `Listo · Descanso corto`, `Pomodoro`).

### [X] T-10: Implementar el panel de configuración interactivo y validación visual
1. **Objetivo:** Extender `js/ui.js` para abrir/cerrar el panel de configuración de forma accesible, validar cada campo en vivo con mensajes claros, gestionar los botones de prueba de sonido y restaurar defaults.
2. **Archivos involucrados:**
   - Modificar: `js/ui.js`
   - Modificar: `css/styles.css` (si se requieren ajustes de estados de error o foco en el drawer)
3. **Requisitos cubiertos:** `RF-04`, `RF-05`, `RF-07`, `RF-08`, `RNF-05`, `CA-05`, `CA-06`, `CA-09`, Caso borde #9.
4. **Criterio de verificación:**
   - Abrir el panel de configuración y comprobar que cierra con el botón cerrar, clic fuera del panel y tecla `Escape`.
   - Probar entradas inválidas en duraciones, intervalo y hora (vacío, `0`, `-3`, `999`, decimales) y verificar que aparece un mensaje claro junto al campo sin sobrescribir el último valor válido.
   - Comprobar el funcionamiento visual y de teclado de los dos interruptores de transición, el selector regresivo/progresivo, el control de volumen, los botones *Probar Sonido A* / *Probar Sonido B* y *Restaurar valores predeterminados*.

### [X] T-11: Conectar todos los módulos en el orquestador principal (`js/app.js`)
1. **Objetivo:** Crear `js/app.js` para ensamblar `config`, `storage`, `state`, `timer`, `audio`, `scheduler` y `ui` en un flujo funcional completo de extremo a extremo.
2. **Archivos involucrados:**
   - Crear: `js/app.js`
   - Modificar: `index.html` (agregar `<script defer src="js/app.js">`)
3. **Requisitos cubiertos:** `RF-01` a `RF-10`, `CA-01` a `CA-10`.
4. **Criterio de verificación:**
   - Abrir `index.html` directamente vía `file://` y configurar duraciones breves (ej. `1` min enfoque, `1` min descanso corto, `1` min descanso largo, intervalo `2`) para validar en vivo:
     - Ciclo completo `Enfoque 1 → Sonido A → Descanso corto → Sonido B → Enfoque 2 → Sonido A → Descanso largo → Sonido B → Enfoque 1`.
     - Pausar y reanudar en enfoque y en descanso.
     - Transiciones independientes (una automática y otra manual).
     - Reiniciar bloque, saltar bloque (sin sonido) y reiniciar ciclo completo.
     - Cambio en vivo entre cuenta regresiva y progresiva sin perder el tiempo transcurrido.
     - Cambio de duración mientras corre un bloque verificando que aplica al siguiente bloque y persiste tras recargar la página.

---

## Fase 7: Verificación integral de casos borde y pulido final

### [X] T-12: Validar casos borde, consumo de recursos y pulido de experiencia de usuario
1. **Objetivo:** Ejecutar una verificación exhaustiva de todos los casos borde y requisitos no funcionales en `file://` y en servidor local, aplicando únicamente los ajustes finos necesarios.
2. **Archivos involucrados:**
   - Revisar y ajustar solo si las pruebas detectan incidencias: `index.html`, `css/styles.css`, `js/timer.js`, `js/scheduler.js`, `js/audio.js`, `js/ui.js`, `js/app.js`.
3. **Requisitos cubiertos:** `RNF-01` a `RNF-06`, `CA-01` a `CA-10`, Casos borde #1 a #11.
4. **Criterio de verificación:**
   - Comprobar todos los escenarios críticos en navegador de escritorio (tanto abriendo `index.html` directo como en un servidor local simple):
     1. Apertura antes de la hora programada (arranca al llegar la hora) y apertura después de la hora programada (arranca de inmediato en la primera apertura del día y **no** al recargar más tarde).
     2. Inicio manual previo a la hora programada sin interrupción al alcanzarse esa hora.
     3. Bloqueo de autoplay en arranque automático mostrando banner accionable que habilita el sonido en un clic sin detener el temporizador.
     4. Pestaña en segundo plano mostrando `<title>` actualizado y reconciliando al instante al volver.
     5. Recuperación sin errores tras corromper o vaciar `localStorage`.
     6. Consumo mínimo de CPU y memoria en el Administrador de Tareas del navegador / DevTools (sin errores ni advertencias en consola) y accesibilidad completa por teclado.

---

## Matriz de trazabilidad rápida

| Requisito (`spec.md`) | Tareas que lo cubren |
| :--- | :--- |
| `RF-01` (Ciclos y secuencia) | `T-05`, `T-09`, `T-11` |
| `RF-02` (Regresiva / progresiva) | `T-02`, `T-03`, `T-06`, `T-09`, `T-11` |
| `RF-03` (Controles de sesión) | `T-01`, `T-05`, `T-06`, `T-09`, `T-11` |
| `RF-04` (Transiciones auto/manual) | `T-05`, `T-10`, `T-11` |
| `RF-05` (Sonido A/B, volumen, silencio) | `T-07`, `T-10`, `T-11` |
| `RF-06` (Inicio programado 07:30) | `T-08`, `T-11`, `T-12` |
| `RF-07` (Configuración y aplicación en vivo) | `T-01`, `T-03`, `T-05`, `T-10`, `T-11` |
| `RF-08` (Persistencia local) | `T-04`, `T-08`, `T-10`, `T-11` |
| `RF-09` (Título dinámico de pestaña) | `T-09`, `T-11`, `T-12` |
| `RF-10` (Identidad visual por estado) | `T-01`, `T-02`, `T-09`, `T-11` |
| `RNF-01` a `RNF-06` | `T-01`, `T-02`, `T-03`, `T-04`, `T-06`, `T-07`, `T-09`, `T-10`, `T-12` |
| Casos borde #1 a #11 | `T-03`, `T-04`, `T-05`, `T-06`, `T-07`, `T-08`, `T-10`, `T-12` |
