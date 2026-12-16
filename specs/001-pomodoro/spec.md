# Especificación Funcional — Temporizador Pomodoro Local

## 1. Resumen y objetivos del producto

### 1.1 Visión general
Una aplicación web local, minimalista, visualmente agradable y de muy bajo consumo de recursos destinada a organizar jornadas de trabajo mediante ciclos configurables de **Enfoque** y **Descanso** (corto y largo). Funciona completamente en el navegador del computador del usuario sin requerir conexión a internet, cuentas, servidores ni bases de datos externas.

### 1.2 Objetivos del producto
- **Acompañar la jornada sin distracciones:** ofrecer una interfaz limpia, serena y enfocada en el tiempo actual y el estado del ciclo.
- **Automatizar el inicio diario:** comenzar el primer bloque de enfoque automáticamente a la hora local configurada (por defecto `07:30`), manteniendo flexibilidad manual en todo momento.
- **Adaptarse al ritmo del usuario:** permitir configurar duraciones, frecuencia del descanso largo, tipo de conteo (regresivo o progresivo), alertas sonoras y transiciones automáticas o manuales de forma persistente en el dispositivo.
- **Mantener eficiencia y precisión:** consumir mínimos recursos del navegador durante jornadas prolongadas (8 a 12+ horas abiertas) sin perder exactitud cuando la pestaña está en segundo plano.

### 1.3 Configuración predeterminada

| Parámetro | Valor por defecto | Rango / Opciones válidas |
| :--- | :--- | :--- |
| Duración de Enfoque | `60` minutos | Entero de `1` a `180` minutos |
| Duración de Descanso corto | `5` minutos | Entero de `1` a `60` minutos |
| Duración de Descanso largo | `15` minutos | Entero de `1` a `90` minutos |
| Intervalo para Descanso largo | `2` bloques de enfoque | Entero de `1` a `10` bloques |
| Modo de visualización | Cuenta regresiva | `Cuenta regresiva` / `Cuenta progresiva` |
| Hora de inicio automático | `07:30` (hora local) | Formato 24 h (`00:00` a `23:59`) |
| Transición Enfoque → Descanso | Automática | `Automática` / `Manual` |
| Transición Descanso → Enfoque | Automática | `Automática` / `Manual` |
| Volumen de alerta sonora | `80%` | `0%` a `100%` |
| Silencio (Mute) | Desactivado | `Activado` / `Desactivado` |

---

## 2. Requisitos funcionales

### RF-01: Gestión de bloques y secuencia de ciclos
1. La aplicación gestiona tres tipos de bloque: **Enfoque**, **Descanso corto** y **Descanso largo**.
2. La secuencia por defecto sigue el patrón:
   - Bloque 1 de Enfoque (60 min) → al finalizar reproduce **Sonido A** → Descanso corto (5 min) → al finalizar reproduce **Sonido B**.
   - Bloque 2 de Enfoque (60 min) → al finalizar reproduce **Sonido A** → Descanso largo (15 min) → al finalizar reproduce **Sonido B**.
3. Regla general de repetición:
   - Cada vez que concluye un bloque de enfoque, se incrementa el contador de bloques de enfoque completados dentro del ciclo actual.
   - Si el contador es menor que el intervalo configurado para descanso largo, el siguiente bloque es un **Descanso corto**.
   - Si el contador alcanza (o supera, tras un cambio de configuración) el intervalo configurado, el siguiente bloque es un **Descanso largo**.
   - Al finalizar el **Descanso largo**, el contador del ciclo se reinicia a `0` y el siguiente bloque vuelve a ser el **Bloque 1 de Enfoque**, repitiendo la secuencia indefinidamente según las reglas de transición configuradas.
4. La interfaz muestra de forma clara el tipo de bloque actual y el progreso dentro del ciclo (por ejemplo: `Enfoque · Bloque 1 de 2`, `Descanso corto`, `Descanso largo`).

### RF-02: Modos de visualización del temporizador
1. El usuario puede elegir entre dos modos de visualización:
   - **Cuenta regresiva (predeterminado):** inicia en la duración total del bloque (ej. `60:00`) y desciende segundo a segundo hasta `00:00`.
   - **Cuenta progresiva:** inicia en `00:00` y asciende segundo a segundo hasta alcanzar la duración total del bloque (ej. `60:00`).
2. El formato de visualización es `MM:SS` expresado en minutos totales (por ejemplo, `60:00`, `59:59`, `05:00`, `120:00`), acompañado de un indicador visual sutil de progreso del bloque (como una barra o anillo minimalista).
3. Cambiar el modo de visualización mientras un bloque está activo o pausado actualiza la cifra mostrada de forma inmediata, sin reiniciar el bloque ni alterar el tiempo real transcurrido.

### RF-03: Controles de sesión y ciclo
La interfaz principal ofrece los siguientes controles según el estado actual:
1. **Iniciar:** comienza el bloque preparado cuando el temporizador está inactivo o esperando confirmación manual de transición.
2. **Pausar:** detiene temporalmente el temporizador en cualquier momento (tanto en enfoque como en descanso corto o largo), conservando exactamente el tiempo transcurrido.
3. **Reanudar:** continúa el bloque en curso desde el instante exacto en que fue pausado.
4. **Reiniciar bloque actual:** restablece el tiempo del bloque actual a su punto inicial (usando la duración configurada vigente) y lo deja detenido/pausado listo para iniciar o reanudar, sin modificar el contador de bloques completados del ciclo.
5. **Saltar al siguiente bloque:** finaliza anticipadamente el bloque actual **sin reproducir alerta sonora** y avanza al siguiente bloque lógico de la secuencia:
   - Si se salta un bloque de **Enfoque**, se contabiliza dentro de la secuencia para dar paso al descanso correspondiente (corto o largo).
   - Si se salta un **Descanso corto**, avanza al siguiente bloque de enfoque.
   - Si se salta un **Descanso largo**, reinicia el contador del ciclo a `0` y avanza al Bloque 1 de Enfoque.
   - El bloque al que se avanza inicia automáticamente o queda en espera manual según el ajuste de transición correspondiente (RF-04).
6. **Reiniciar ciclo completo:** detiene el bloque actual (si existe), reinicia el contador de bloques de enfoque completados a `0` y prepara el Bloque 1 de Enfoque en estado inactivo, esperando inicio manual.

### RF-04: Transiciones configurables entre bloques
1. Existen dos ajustes independientes para controlar el paso entre bloques:
   - **Inicio automático de descansos (`Enfoque → Descanso`):** determina si el descanso (corto o largo) comienza automáticamente al terminar un bloque de enfoque.
   - **Inicio automático de enfoque (`Descanso → Enfoque`):** determina si el siguiente bloque de enfoque comienza automáticamente al terminar un descanso (corto o largo).
2. Cuando la transición aplicable está en modo **Automático**: al completarse el bloque actual, se reproduce el sonido correspondiente y el siguiente bloque inicia de inmediato.
3. Cuando la transición aplicable está en modo **Manual**: al completarse el bloque actual, se reproduce el sonido correspondiente y el temporizador se detiene en un estado de espera mostrando claramente el siguiente bloque preparado y un botón destacado para iniciarlo.
4. Modificar cualquiera de estos ajustes aplica de inmediato para la próxima transición sin interrumpir el bloque en curso.

### RF-05: Alertas sonoras diferenciadas y control de audio
1. La aplicación incluye dos tonos predeterminados claramente distinguibles al oído:
   - **Sonido A:** se reproduce únicamente al concluir un bloque de Enfoque.
   - **Sonido B:** acústicamente diferente al Sonido A; se reproduce únicamente al concluir un bloque de Descanso corto o Descanso largo.
2. Los sonidos no se reproducen cuando el usuario salta un bloque manualmente, reinicia un bloque o reinicia el ciclo completo.
3. El usuario dispone de:
   - Un control rápido de **Silenciar / Activar sonido** accesible desde la vista principal.
   - Un control de **Volumen** (`0%` a `100%`) en la configuración.
   - Botones de **Probar Sonido A** y **Probar Sonido B** en la configuración para previsualizar cada alerta con el volumen actual (incluso mientras el temporizador está pausado o inactivo).
4. Los cambios de volumen y silencio se aplican de forma inmediata.

### RF-06: Inicio programado automático por hora local
1. El inicio programado permanece **siempre activo** y utiliza la hora local del computador, con una hora configurable por el usuario (por defecto `07:30`).
2. **Apertura antes de la hora programada:**
   - La aplicación abre en estado inactivo mostrando un aviso discreto con la hora del inicio automático (por ejemplo: `Inicio automático a las 07:30`).
   - El usuario puede iniciar manualmente antes si lo desea.
   - Si llega la hora programada y todavía no ha comenzado ninguna sesión ese día, inicia automáticamente el Bloque 1 de Enfoque.
3. **Apertura después de la hora programada:**
   - Si la aplicación se abre después de la hora configurada y el inicio programado aún no se ha ejecutado en la fecha calendario actual, inicia automáticamente el Bloque 1 de Enfoque de inmediato.
4. **Control de ejecución diaria única:**
   - Una vez que el inicio programado se ha ejecutado hoy —o si el usuario inició una sesión manualmente antes de la hora programada—, el disparador queda marcado como atendido para ese día, evitando reinicios involuntarios si ya hay un ciclo en curso o si se recarga la página más tarde el mismo día.
   - Al iniciar un nuevo día calendario (`00:00`), el disparador vuelve a quedar disponible para la hora configurada del nuevo día.

### RF-07: Panel de configuración y aplicación en vivo
1. El usuario puede abrir y cerrar un panel de configuración limpio sin abandonar la aplicación ni detener el temporizador en curso.
2. Todos los parámetros listados en la sección 1.3 son editables desde este panel.
3. **Regla de validación:** si el usuario introduce un valor vacío, no numérico o fuera del rango permitido, se muestra una indicación clara junto al campo y se conserva el último valor válido.
4. **Regla de aplicación en vivo:**
   - Cambiar la **duración de enfoque**, **duración de descanso corto**, **duración de descanso largo** o el **intervalo de descanso largo** mientras un bloque está corriendo o pausado **no** interrumpe ni modifica el bloque en curso; el nuevo valor se guarda y se aplica a partir del siguiente bloque (o inmediatamente si el temporizador está inactivo antes de empezar, o al pulsar *Reiniciar bloque* / *Reiniciar ciclo*).
   - Cambiar el **modo de visualización**, los **ajustes de transición automática**, el **volumen** o el **silencio** surte efecto de inmediato.
5. Incluye una acción para **Restaurar valores predeterminados**, devolviendo todos los parámetros a los valores iniciales de la sección 1.3 (respetando la misma regla de no interrumpir un bloque en curso).

### RF-08: Persistencia local
1. Cada cambio válido en la configuración se guarda automáticamente de forma local en el navegador del usuario sin necesidad de un botón explícito de "Guardar" (o con confirmación visual discreta de guardado automático).
2. Al cerrar y volver a abrir la aplicación, se restauran todos los parámetros personalizados por el usuario.
3. Se persiste localmente la fecha del último inicio automático atendido para respetar la regla de ejecución diaria única (RF-06).

### RF-09: Visibilidad en el título de la pestaña
1. Mientras haya un bloque en curso, el título de la pestaña del navegador se actualiza dinámicamente con el tiempo (según el modo regresivo o progresivo seleccionado) y el tipo de bloque:
   - En ejecución: `59:42 · Enfoque`, `04:18 · Descanso corto`, `14:55 · Descanso largo`.
   - En pausa: `⏸ 42:10 · Enfoque`.
   - Esperando transición manual: `Listo · Descanso corto` o `Listo · Enfoque`.
   - Inactivo / esperando hora programada: nombre de la aplicación (ej. `Pomodoro`).

### RF-10: Identidad visual sutil por estado
1. La interfaz comunica el contexto actual mediante una paleta minimalista y descansada para la vista, diferenciando de manera sutil pero inequívoca:
   - **Enfoque** (tono principal sereno).
   - **Descanso corto / Descanso largo** (tono diferenciado y relajante).
   - **Pausa / Espera manual** (indicador visual claro de que el tiempo está detenido).
2. Se mantiene una jerarquía visual enfocada: temporizador protagonista, etiqueta de bloque y progreso de ciclo arriba, controles esenciales debajo y acceso discreto al panel de configuración y silencio.

---

## 3. Requisitos no funcionales

- **RNF-01 (Bajo consumo de recursos):** la aplicación debe mantener un uso mínimo de procesador y memoria durante jornadas completas de 8 a 12+ horas abierta de forma continua, evitando renderizados innecesarios, efectos visuales pesados o animaciones costosas.
- **RNF-02 (Precisión temporal):** el cálculo del tiempo restante o transcurrido debe mantenerse sincronizado con el reloj del sistema, evitando acumulación de desfases cuando la pestaña esté en segundo plano o minimizada.
- **RNF-03 (Autonomía local 100%):** debe operar por completo sin conexión a internet, sin llamadas a servicios externos, sin rastreadores y sin requerir instalación de servidores ni bases de datos.
- **RNF-04 (Resiliencia de persistencia):** si el almacenamiento local no está disponible, fue borrado o contiene datos dañados, la aplicación debe recuperarse silenciosamente cargando los valores predeterminados sin mostrar pantallas rotas.
- **RNF-05 (Usabilidad y accesibilidad):**
  - Los números del temporizador deben utilizar dígitos de ancho fijo visual (tabulares) para evitar vibraciones horizontales al cambiar cada segundo.
  - Contraste legible en todos los estados y controles.
  - Todos los botones y campos deben ser operables mediante teclado con foco claramente visible.
  - Diseño adaptable a ventanas de escritorio completas, ventanas estrechas o pantallas divididas.
- **RNF-06 (Compatibilidad):** comportamiento uniforme en navegadores modernos de escritorio (Chrome, Edge, Firefox y Safari).

---

## 4. Máquina de estados y flujo de usuario

### 4.1 Diagrama de estados

```mermaid
stateDiagram-v2
    [*] --> Inactivo

    Inactivo --> EnfoqueActivo : Iniciar manual / Hora programada alcanzada / Apertura tras hora programada
    EnfoqueActivo --> EnfoquePausado : Pausar
    EnfoquePausado --> EnfoqueActivo : Reanudar
    EnfoqueActivo --> EnfoquePausado : Reiniciar bloque
    EnfoquePausado --> EnfoquePausado : Reiniciar bloque

    EnfoqueActivo --> DescansoActivo : Fin de enfoque [Transicion E->D Automatica] (Sonido A)
    EnfoqueActivo --> EsperandoDescanso : Fin de enfoque [Transicion E->D Manual] (Sonido A)
    EnfoqueActivo --> DescansoActivo : Saltar bloque [Transicion E->D Automatica] (Sin sonido)
    EnfoqueActivo --> EsperandoDescanso : Saltar bloque [Transicion E->D Manual] (Sin sonido)
    EnfoquePausado --> DescansoActivo : Saltar bloque [Transicion E->D Automatica] (Sin sonido)
    EnfoquePausado --> EsperandoDescanso : Saltar bloque [Transicion E->D Manual] (Sin sonido)

    EsperandoDescanso --> DescansoActivo : Iniciar descanso
    DescansoActivo --> DescansoPausado : Pausar
    DescansoPausado --> DescansoActivo : Reanudar
    DescansoActivo --> DescansoPausado : Reiniciar bloque
    DescansoPausado --> DescansoPausado : Reiniciar bloque

    DescansoActivo --> EnfoqueActivo : Fin de descanso [Transicion D->E Automatica] (Sonido B)
    DescansoActivo --> EsperandoEnfoque : Fin de descanso [Transicion D->E Manual] (Sonido B)
    DescansoActivo --> EnfoqueActivo : Saltar bloque [Transicion D->E Automatica] (Sin sonido)
    DescansoActivo --> EsperandoEnfoque : Saltar bloque [Transicion D->E Manual] (Sin sonido)
    DescansoPausado --> EnfoqueActivo : Saltar bloque [Transicion D->E Automatica] (Sin sonido)
    DescansoPausado --> EsperandoEnfoque : Saltar bloque [Transicion D->E Manual] (Sin sonido)

    EsperandoEnfoque --> EnfoqueActivo : Iniciar enfoque

    EnfoqueActivo --> Inactivo : Reiniciar ciclo completo
    EnfoquePausado --> Inactivo : Reiniciar ciclo completo
    EsperandoDescanso --> Inactivo : Reiniciar ciclo completo
    DescansoActivo --> Inactivo : Reiniciar ciclo completo
    DescansoPausado --> Inactivo : Reiniciar ciclo completo
    EsperandoEnfoque --> Inactivo : Reiniciar ciclo completo
```

> **Nota sobre el tipo de descanso:** al transitar hacia `DescansoActivo` o `EsperandoDescanso`, el sistema selecciona **Descanso largo** si el contador de bloques de enfoque completados alcanzó el intervalo configurado (por defecto 2); de lo contrario, selecciona **Descanso corto**. Al salir de un **Descanso largo** hacia enfoque, el contador vuelve a `0` (Bloque 1 de enfoque).

### 4.2 Resumen de estados y acciones disponibles

| Estado | Qué ve el usuario | Acciones principales disponibles |
| :--- | :--- | :--- |
| **Inactivo** | Bloque 1 de Enfoque listo (`60:00` o `00:00`), aviso de hora de inicio automático si aún no pasa hoy. | Iniciar, Configurar, Silenciar. |
| **Enfoque activo** | Temporizador corriendo, etiqueta `Enfoque · Bloque X de N`, progreso visual, título de pestaña activo. | Pausar, Reiniciar bloque, Saltar bloque, Reiniciar ciclo, Configurar, Silenciar. |
| **Enfoque pausado** | Temporizador congelado con indicador de pausa (`⏸`). | Reanudar, Reiniciar bloque, Saltar bloque, Reiniciar ciclo, Configurar, Silenciar. |
| **Esperando descanso** | Siguiente descanso preparado (corto o largo) esperando confirmación manual. | Iniciar descanso, Saltar bloque, Reiniciar ciclo, Configurar, Silenciar. |
| **Descanso activo** | Temporizador corriendo, etiqueta `Descanso corto` o `Descanso largo`, paleta relajada. | Pausar, Reiniciar bloque, Saltar bloque, Reiniciar ciclo, Configurar, Silenciar. |
| **Descanso pausado** | Temporizador de descanso congelado con indicador de pausa (`⏸`). | Reanudar, Reiniciar bloque, Saltar bloque, Reiniciar ciclo, Configurar, Silenciar. |
| **Esperando enfoque** | Siguiente bloque de enfoque preparado esperando confirmación manual. | Iniciar enfoque, Saltar bloque, Reiniciar ciclo, Configurar, Silenciar. |

### 4.3 Flujo de usuario paso a paso (jornada típica por defecto)
1. **Apertura temprana (07:15 AM):** el usuario abre la aplicación. Ve el temporizador listo en `60:00`, etiqueta `Enfoque · Bloque 1 de 2` y el texto discreto `Inicio automático a las 07:30`.
2. **Inicio automático (07:30 AM):** al llegar las `07:30`, el Bloque 1 de Enfoque arranca automáticamente y la pestaña muestra `60:00 · Enfoque` descendiendo.
3. **Pausa ocasional:** a mitad del bloque el usuario atiende una llamada y pulsa **Pausar**. El reloj se detiene en `34:12` y la pestaña muestra `⏸ 34:12 · Enfoque`. Al terminar la llamada pulsa **Reanudar** y continúa desde `34:12`.
4. **Fin de Enfoque 1:** el reloj llega a `00:00`, se reproduce **Sonido A** y, al estar la transición `Enfoque → Descanso` en modo automático, inicia el **Descanso corto** de `05:00`.
5. **Fin de Descanso corto:** el reloj llega a `00:00`, se reproduce **Sonido B** e inicia automáticamente el **Bloque 2 de Enfoque** (`60:00`, `Bloque 2 de 2`).
6. **Fin de Enfoque 2:** el reloj llega a `00:00`, se reproduce **Sonido A** y, al completarse 2 bloques de enfoque, inicia el **Descanso largo** de `15:00`.
7. **Fin de Descanso largo:** el reloj llega a `00:00`, se reproduce **Sonido B**, el contador de ciclo se restablece y vuelve al **Bloque 1 de Enfoque** (`60:00`, `Bloque 1 de 2`).
8. **Ajuste en vivo:** durante el nuevo bloque de enfoque, el usuario abre Configuración, cambia el enfoque a `50` minutos y cambia `Descanso → Enfoque` a modo **Manual**. El bloque actual sigue corriendo hacia los `60` minutos originales; los cambios quedan guardados localmente y a partir del próximo bloque aplican las nuevas reglas.

---

## 5. Criterios de aceptación

### CA-01: Ciclo completo con valores por defecto y sonidos diferenciados
- **Dado** que la aplicación tiene la configuración por defecto (Enfoque 60 min, Descanso corto 5 min, Descanso largo 15 min, intervalo 2, ambas transiciones automáticas, audio activo) y el usuario está en el Bloque 1 de Enfoque.
- **Cuando** finalizan sucesivamente el Bloque 1 de Enfoque, el Descanso corto, el Bloque 2 de Enfoque y el Descanso largo.
- **Entonces**:
  - Al finalizar el Bloque 1 de Enfoque se reproduce **Sonido A** e inicia un **Descanso corto** de 5 minutos.
  - Al finalizar el Descanso corto se reproduce **Sonido B** e inicia el **Bloque 2 de Enfoque** de 60 minutos.
  - Al finalizar el Bloque 2 de Enfoque se reproduce **Sonido A** e inicia un **Descanso largo** de 15 minutos.
  - Al finalizar el Descanso largo se reproduce **Sonido B** y el contador se reinicia iniciando nuevamente el **Bloque 1 de Enfoque** de 60 minutos.

### CA-02: Pausar y reanudar en enfoque y en descanso
- **Dado** que un bloque de Enfoque (o de Descanso) está corriendo con `41:25` restantes.
- **Cuando** el usuario pulsa **Pausar**, espera un tiempo y luego pulsa **Reanudar**.
- **Entonces** durante la pausa el temporizador permanece exactamente en `41:25` con indicador visual de pausa en la interfaz y en el título de la pestaña, y al reanudar continúa desde `41:25` sin perder segundos.

### CA-03: Transiciones independientes (automática vs. manual)
- **Dado** que la transición `Enfoque → Descanso` está en **Automática** y `Descanso → Enfoque` está en **Manual**.
- **Cuando** termina un bloque de Enfoque y posteriormente termina el Descanso correspondiente.
- **Entonces**:
  - Al terminar el Enfoque suena **Sonido A** y el Descanso comienza inmediatamente sin intervención del usuario.
  - Al terminar el Descanso suena **Sonido B**, el temporizador se detiene mostrando el siguiente bloque de Enfoque preparado y no inicia hasta que el usuario pulse **Iniciar**.

### CA-04: Reiniciar bloque, saltar bloque y reiniciar ciclo completo
- **Dado** que el usuario está en el Bloque 1 de Enfoque con `30:00` restantes.
- **Cuando** pulsa **Reiniciar bloque actual**.
- **Entonces** el temporizador vuelve a `60:00` en estado pausado/detenido y permanece en el Bloque 1 de 2 sin reproducir sonido.
- **Cuando** desde el Bloque 1 de Enfoque pulsa **Saltar al siguiente bloque**.
- **Entonces** avanza al **Descanso corto** sin reproducir Sonido A y respeta la configuración automática/manual de `Enfoque → Descanso`.
- **Cuando** desde cualquier estado del ciclo (ej. Descanso corto tras el Bloque 1) pulsa **Reiniciar ciclo completo**.
- **Entonces** el temporizador se detiene, el contador vuelve a `0` y la aplicación queda en estado **Inactivo** preparada en el Bloque 1 de Enfoque.

### CA-05: Cambio entre cuenta regresiva y progresiva en vivo
- **Dado** que corre un bloque de Enfoque de `60` minutos y han transcurrido exactamente `15:00` (mostrando `45:00` en cuenta regresiva).
- **Cuando** el usuario cambia el modo de visualización a **Cuenta progresiva**.
- **Entonces** el temporizador pasa inmediatamente a mostrar `15:00` ascendiendo hacia `60:00`, el título de la pestaña refleja `15:00 · Enfoque` y el bloque finaliza exactamente cuando el tiempo transcurrido alcanza `60:00`.

### CA-06: Persistencia local y aplicación de cambios de duración al siguiente bloque
- **Dado** que corre un bloque de Enfoque de `60` minutos.
- **Cuando** el usuario cambia la duración de Enfoque a `45` minutos y el Descanso corto a `10` minutos.
- **Entonces** el bloque actual continúa hasta completar sus `60` minutos originales, el siguiente Descanso corto dura `10` minutos y el siguiente bloque de Enfoque dura `45` minutos; además, al recargar o reabrir la aplicación, ambos valores (`45` y `10`) se mantienen conservados.

### CA-07: Inicio programado abriendo antes de la hora configurada
- **Dado** que la hora de inicio automático está configurada en `07:30`, el reloj local marca `07:25` y no se ha iniciado ninguna sesión hoy.
- **Cuando** el reloj local alcanza las `07:30` con la aplicación abierta.
- **Entonces** el Bloque 1 de Enfoque inicia automáticamente a las `07:30` y el inicio programado del día queda marcado como ejecutado.

### CA-08: Inicio programado abriendo después de la hora configurada
- **Dado** que la hora de inicio automático está configurada en `07:30`, son las `08:10` hora local y la aplicación no se ha iniciado hoy.
- **Cuando** el usuario abre la aplicación.
- **Entonces** el Bloque 1 de Enfoque inicia automáticamente de inmediato y el inicio programado del día queda marcado como ejecutado.

### CA-09: Controles de audio y prueba de sonidos
- **Dado** que el usuario abre el panel de configuración.
- **Cuando** ajusta el volumen al `50%` y pulsa **Probar Sonido A** y luego **Probar Sonido B**.
- **Entonces** se reproducen dos tonos claramente distintos al volumen configurado; y si activa **Silenciar**, al finalizar un bloque no se emite sonido aunque la transición y las indicaciones visuales funcionan con normalidad.

### CA-10: Visibilidad en segundo plano mediante título de pestaña
- **Dado** que hay un bloque de Descanso corto en curso con `03:15` restantes y el usuario cambia a otra pestaña del navegador.
- **Cuando** observa la pestaña de la aplicación en la barra del navegador.
- **Entonces** el título muestra `03:15 · Descanso corto` actualizándose conforme avanza el tiempo, y cambia al estado correspondiente cuando el bloque finaliza o se pausa.

---

## 6. Casos borde

1. **Recarga o reapertura de la aplicación el mismo día después de la hora programada:**
   - En la primera apertura del día después de la hora configurada (ej. `08:10`), el primer bloque de enfoque inicia de inmediato y se registra la fecha actual como ya iniciada.
   - Si más tarde ese mismo día el usuario recarga la página o cierra y vuelve a abrir la pestaña, la aplicación **no** dispara un nuevo arranque automático inesperado; abre en estado Inactivo lista para inicio manual.
2. **Inicio manual antes de la hora programada:**
   - Si el usuario abre la app a las `07:10` e inicia manualmente el Bloque 1 de Enfoque, al llegar las `07:30` la aplicación **no** interrumpe ni reinicia el bloque en curso y considera atendido el inicio diario.
3. **Cambio de la hora programada durante el mismo día:**
   - Si son las `09:00` y el usuario cambia la hora programada a una hora futura del mismo día (ej. `09:30`), el disparador se reprograma para las `09:30` siempre que a esa hora la aplicación siga en estado Inactivo.
   - Si la cambia a una hora ya pasada del día actual (ej. `07:00`), no dispara retroactivamente en ese momento y aplica a partir del día siguiente.
4. **Pestaña abierta durante el cambio de día (`00:00`):**
   - Si la aplicación permanece abierta de un día para otro, al cambiar la fecha calendario se habilita nuevamente el inicio programado para la hora configurada de la mañana siguiente (salvo que haya un ciclo activo en ese instante).
5. **Pestaña en segundo plano o minimizada:**
   - Aunque el navegador reduzca la actividad de pestañas inactivas, el tiempo se calcula respecto al reloj real transcurrido. Al completarse el bloque en segundo plano se dispara el sonido (si está habilitado), se actualiza el título de la pestaña y se ejecuta la transición configurada sin desfases acumulados.
6. **Suspensión o hibernación del computador durante un bloque activo:**
   - Si el computador entra en suspensión mientras corre un bloque y despierta cuando ya venció el tiempo de ese bloque (incluso si pasaron varias horas), la aplicación **no** simula ni encadena múltiples ciclos perdidos en cascada. Da por concluido el bloque que estaba en curso, prepara el siguiente bloque de la secuencia en estado detenido/espera manual y muestra un aviso discreto indicando que el bloque finalizó mientras el equipo estuvo inactivo.
7. **Bloqueo de reproducción automática de audio por el navegador:**
   - Si la sesión inició automáticamente sin interacción previa del usuario (por ejemplo, arranque programado a las `07:30` o apertura inmediata tras las `07:30`) y el navegador bloquea el audio:
     - El temporizador nunca se detiene ni falla.
     - La interfaz muestra un aviso visual discreto y accionable (ej. *"Haz clic aquí para activar los sonidos de alerta"*) que desaparece en cuanto el usuario interactúa y habilita el audio.
     - Si el bloque finaliza antes de que el audio sea habilitado, la finalización se comunica mediante un cambio visual claro en pantalla y en el título de la pestaña.
8. **Reducción del intervalo de descanso largo en medio de un ciclo:**
   - Si el usuario llevaba 2 bloques de enfoque completados (con intervalo en 4) y cambia el intervalo a `2` mientras corre el bloque 3, el bloque actual termina normalmente y, dado que el conteo alcanzado es igual o mayor al nuevo intervalo, el descanso siguiente será un **Descanso largo**, reiniciando el contador a `0` al finalizarlo.
9. **Entradas inválidas en configuración o almacenamiento local corrupto/bloqueado:**
   - Cualquier valor fuera de rango, vacío, negativo o no entero es rechazado con un mensaje de validación claro sin sobrescribir el último valor válido.
   - Si el almacenamiento local está corrupto o restringido por el navegador, la aplicación inicia con los valores por defecto y permite operar normalmente durante la sesión.
10. **Ajuste de hora del sistema o cambio de horario de verano:**
    - La hora programada se evalúa siempre contra la hora local actual del computador; sin embargo, un bloque que ya esté corriendo mide tiempo real transcurrido para no saltar ni terminar prematuramente ante un ajuste del reloj o cambio de huso horario.
11. **Múltiples pestañas abiertas simultáneamente:**
    - La aplicación está diseñada para ejecutarse en una sola pestaña. Si se abre en más de una pestaña a la vez, cada una mantiene su propio temporizador independiente aunque compartan las preferencias guardadas localmente (no se requiere sincronización en vivo entre pestañas).

---

## 7. Fuera de alcance (Out of scope)

Para mantener el producto minimalista, liviano y evitar sobreingeniería, quedan explícitamente fuera de esta versión:

- Cuentas de usuario, inicio de sesión, perfiles múltiples o sincronización en la nube / entre dispositivos.
- Servidores externos, bases de datos remotas o servicios de terceros.
- Gestión de tareas (listas *to-do*, subtareas, etiquetas o asignación de bloques a proyectos).
- Historial de sesiones, estadísticas, reportes de productividad, gráficos o rachas (*streaks*).
- Notificaciones nativas del navegador o del sistema operativo.
- Carga de archivos de audio personalizados, bibliotecas de múltiples tonos o sonidos ambientales / ruido blanco.
- Integraciones con calendarios o herramientas externas (Google Calendar, Notion, Slack, Jira, etc.).
- Sincronización en tiempo real de temporizadores entre múltiples pestañas abiertas.
- Aplicación móvil nativa, extensión de navegador o empaquetado como aplicación de escritorio independiente.
