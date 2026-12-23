# Auditoría de accesibilidad (WCAG 2.2 AA)

Fecha: 2026-12-22. Se audita con tres herramientas automáticas que se repiten con un comando y una revisión manual con lector de pantalla. Las auditorías se pueden correr cada vez que cambie una pantalla (`npm run test:a11y` es parte de `npm test`) y antes de cada entrega (`npm run audit:a11y`).

| Herramienta | Qué ve | Comando | Cuándo |
| --- | --- | --- | --- |
| jest-axe (axe-core en jsdom) | Login, Registro, Eventos (con datos y vacío), Formulario de evento y Perfil | `npm run test:a11y` | en cada `npm test` y en CI |
| axe-core 4 en Chrome real (`scripts/a11y-audit.mjs`) | Las 7 pantallas del flujo completo (registra un usuario descartable y navega), con Shadow DOM de Ionic, contraste real, modo claro y oscuro, reglas WCAG 2.0, 2.1 y 2.2 nivel A y AA | `npm run audit:a11y` y `AUDIT_DARK=1 npm run audit:a11y` | antes de entregar |
| Lighthouse 13 (categoría Accesibilidad) | Páginas públicas (Login) sobre la compilación de producción | `npx lighthouse http://localhost:4173/login --only-categories=accessibility` | antes de entregar |
| Revisión manual con TalkBack | Orden de foco, nombres anunciados, estados | ver sección final | antes de entregar |

jest-axe no puede sustituir a la auditoría en navegador: jsdom no tiene Shadow DOM ni cálculo de estilos real, así que no mide contraste y trata el `<input>` interno de `ion-toggle` como hijo enfocable (`nested-interactive`, falso positivo). Esa regla se desactiva solo en la prueba del Perfil, con comentario, porque la auditoría en Chrome real da 0 violaciones en esa pantalla.

## Resultados

### Lighthouse, accesibilidad de `/login`

| | Antes | Después |
| --- | --- | --- |
| Puntaje (3 y 5 ejecuciones) | 94, 94, 94 | 100, 100, 100, 100, 100 |
| Auditorías fallidas | `meta-viewport`, `label-content-name-mismatch` | ninguna |

Evidencia: `docs/evidencias/performance/lighthouse-login-before-run*.json` y `lighthouse-login-after-run*.json`; informes completos `lighthouse-login-before.html` y `lighthouse-login-after.html`.

### axe-core en Chrome real (7 pantallas)

| Pantalla | Antes | Después (claro) | Después (oscuro) |
| --- | --- | --- | --- |
| Login | 1 violación | 0 | 0 |
| Registro | 1 violación (el Login sigue montado debajo) | 0 | 0 |
| Eventos (vacío) | 0 | 0 | 0 |
| Formulario de evento | 0 | 0 | 0 |
| Eventos (con un evento) | 1 violación de contraste (ver nota) | 0 | 0 |
| Detalle del evento | 0 | 0 | 0 |
| Perfil | 0 | 0 | 0 |

Evidencia: `docs/evidencias/a11y/axe-browser-before-light.json`, `axe-browser-after-light.json`, `axe-browser-after-dark.json`.

Nota sobre el contraste: la violación de `color-contrast` en la lista apareció en la primera ejecución y no volvió en las tres siguientes (dos claras y una oscura). Lo más probable es una medición durante la transición de la página (opacidad a medio animar), no un color mal elegido: el CSS propio ya fija los colores de los avisos con más de 4,5:1 en claro y oscuro (`src/theme/events.css`). Queda anotado como hallazgo no reproducible, no como corregido.

## Hallazgos corregidos

| ID de bitácora | Criterio WCAG | Hallazgo | Corrección |
| --- | --- | --- | --- |
| BUG-024 | 1.4.4 Cambio de tamaño del texto | El `meta viewport` tenía `maximum-scale=1.0, user-scalable=no`: no se podía acercar | Se quitaron `minimum-scale`, `maximum-scale` y `user-scalable` |
| BUG-025 | 2.5.3 Etiqueta en el nombre | El botón "¿No tienes cuenta? Regístrate" tenía `aria-label="Ir a crear una cuenta"`, que no contiene el texto visible (un usuario de control por voz no podía activarlo diciéndolo) | Se quitó el `aria-label`; el texto visible ya es el nombre |
| BUG-027 | 1.4.4 y 1.4.10 Reflujo | Cambiar el tamaño de fuente del sistema recreaba la app y perdía lo escrito; si se declaraba el cambio, el texto dejaba de escalar | `configChanges` con `fontScale` y `setTextZoom` en `MainActivity`; verificado con la prueba E2E de fuente 1,3x y 2,0x (sin desborde horizontal, botón accionable) |

## Lo que ya cumplía (verificado por las pruebas)

- Todos los campos tienen etiqueta visible asociada (`label` de `ion-input`); los errores se asocian con `aria-describedby`, se marcan con `aria-invalid` y se anuncian con `role="alert"` (WCAG 1.3.1, 3.3.1, 3.3.3, 4.1.3).
- Tras un envío inválido el foco pasa al primer campo con error (WCAG 3.3.1, 2.4.3).
- Los estados de carga usan `aria-busy` y la región de estado (`role="status"`) de la lista de eventos anuncia el modo sin conexión y los cambios pendientes.
- Los botones solo con icono tienen nombre (`aria-label="Nuevo evento"`) y los iconos decorativos están ocultos (`aria-hidden`).
- Colores de avisos y de la insignia de cambios pendientes definidos con contraste superior a 4,5:1 en claro y oscuro.
- Respeta el tema oscuro del sistema y el tamaño de fuente (prueba E2E `simulation.e2e.ts`).

## Limitaciones

- Lighthouse solo audita páginas públicas; las privadas las cubren axe en Chrome y jest-axe.
- La auditoría en Chrome usa un viewport móvil de 412x915, no el WebView de Android; las diferencias de motor se cubren con los E2E.
- No se probó el contraste en el estado "enfocado" ni con el modo de alto contraste del sistema.

## Revisión con TalkBack (emulador Medium Phone, API 37)

Qué se hizo, con el resultado real:

1. TalkBack viene en la imagen con Play Store. Se activó por `adb` (`settings put secure enabled_accessibility_services com.google.android.marvin.talkback/...TalkBackService` y `accessibility_enabled 1`) y se confirmó que estaba activo: apareció su marco verde de foco y el sistema pidió el permiso de notificaciones de la Suite de accesibilidad (`docs/evidencias/a11y/talkback-enabled-login-focus-ring.png`).
2. Se volcó el árbol de accesibilidad que Android entrega a TalkBack para la pantalla de Login (`uiautomator dump`, `docs/evidencias/a11y/android-accessibility-tree-login.txt`). Resultado: los dos campos se exponen como `EditText` con nombre ("Correo electrónico", "Contraseña", este último marcado como contraseña), el botón principal como `Button` ("INICIAR SESIÓN") y el enlace de registro con su texto visible como nombre.
3. **No se pudo automatizar el recorrido por gestos** (deslizar para pasar de elemento en elemento): los deslizamientos enviados con `adb shell input swipe` no movieron el foco de TalkBack de forma observable, y el propio volcado de `uiautomator` interfiere con el foco. Se deja anotado como límite del entorno, no como resultado.

Lista de verificación manual para hacer en un teléfono con TalkBack (no se marca como cumplida):

- [ ] Login: el orden de lectura es título, correo, contraseña, "Iniciar sesión", enlace de registro.
- [ ] Al enviar el formulario vacío, TalkBack lee el error de cada campo (`role="alert"`) y el foco queda en el primer campo inválido.
- [ ] Lista de eventos: cada fila se lee con título, fecha y lugar; el botón flotante se anuncia como "Nuevo evento".
- [ ] Sin conexión: se anuncia el aviso de modo sin conexión y el número de cambios pendientes.
- [ ] Formulario de evento: los selectores de fecha se anuncian como botones con su etiqueta ("Inicio", "Término").
- [ ] Perfil: el interruptor de notificaciones se anuncia como interruptor, con su estado.
