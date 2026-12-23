# Matriz de compatibilidad

Suite: `e2e/test/specs/*.e2e.ts` con WebdriverIO + Appium (UiAutomator2) sobre el APK debug: humo, autenticación, eventos (CRUD y modo sin conexión), periféricos (permisos, GPS, cámara, recordatorios, compartir, `.ics`), simulación de dispositivo y compatibilidad de WebView. 54 pruebas por emulador.

Ejecución con `npm run test:matrix` (`e2e/scripts/run-matrix.sh`): un emulador a la vez, arranque limpio sin snapshot, GPU del anfitrión (`-gpu host`), registro de `logcat` por dispositivo y apagado al terminar. Equipo: MacBook Pro Intel i7-9750H, 16 GB. Fecha: 2026-12-22 (ejecuciones 1 a 5) y 2026-12-23 (ejecución 6, final).

## Resultado final por dispositivo

| Dispositivo (AVD) | Android / API | Pantalla | RAM / núcleos | WebView (Chromium) | Resultado | Duración | Notas |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Pixel 3a (`Pixel_3a_API_29`) | 10 / 29 | 1080x2220, 440 dpi | 2 GB / 4 | 74.0.3729.185 | 5 pasan, 0 fallan, 49 omitidas | 51 s | WebView menor al mínimo (89): la app muestra la página de aviso. Solo se ejecutan humo (contexto depurable) y las 4 pruebas de `compat.e2e.ts`; el resto se omite a propósito (BUG-006) |
| Pixel 7 (`Pixel_7_API_34`) | 14 / 34 | 1080x2400, 420 dpi | 2 GB / 4 | 113.0.5672.136 | 50 pasan, 0 fallan, 4 omitidas | 587 s | Sin ANR registrados. Las 4 omitidas son de `compat.e2e.ts` (solo aplican a un WebView antiguo) |
| Pixel 10 Pro (`Pixel_10_Pro`) | 17 / 37 (imagen con páginas de 16 KB) | 1280x2856, 480 dpi | 2 GB / 4 | 159.0.8154.107 | 50 pasan, 0 fallan, 4 omitidas | 675 s | Pantalla más grande y densa; el WebView se actualiza solo con Play Store |
| Medium Phone (`Medium_Phone_API_37.0`) | 17 / 37.0 | 1080x2400, 420 dpi | 2 GB / 6 | 145.0.7632.218 | 50 pasan, 0 fallan, 4 omitidas | 506 s | Segundo tamaño de pantalla en API 37 y otro WebView |

Resultado de la ejecución 6, hecha sobre el APK compilado desde el código final (commit 15d399a: aviso de fallo de sincronización, confirmación de cierre de sesión con cambios pendientes, `signOut` que limpia caché y cancela recordatorios). Los resultados por prueba están en `docs/evidencias/matrix/run6-final/` (los 4 AVD): JUnit por especificación, salida de consola y `logcat` comprimido. La ejecución 5 (`run5-final/`) queda como historial.

Nota honesta: los specs E2E no referencian los selectores nuevos de ese commit (`events-sync-error`, `logout-confirm`); la ejecución muestra que no hubo regresiones en los 54 casos existentes, no que esos flujos tengan prueba E2E propia.

Duración por especificación en un emulador moderno (Pixel 10 Pro, ejecución 6): autenticación 67 s, eventos 83 s, periféricos 381 s (258 s solo el recordatorio local, que incluye la espera de una alarma real del sistema), simulación 20 s, humo 3 s. En la ejecución 5 el mismo AVD tardó 477 s en total (periféricos 258 s). La diferencia (+198 s) no se investigó: no hubo fallos, reintentos ni ANR y no se midió la carga del anfitrión; no se atribuye a ningún cambio de la app.

## Simulación de dispositivo (`simulation.e2e.ts`)

Más allá del GPS y del modo avión de los periféricos, la suite recrea condiciones reales de uso con `adb`:

| Condición | Cómo se simula | Qué se comprueba | Resultado |
| --- | --- | --- | --- |
| Tema oscuro del sistema | `cmd uimode night yes` | El WebView informa `prefers-color-scheme: dark` y el fondo pasa de transparente (blanco) a `rgb(18, 18, 18)`; el botón sigue siendo accionable | pasa en los 3 AVD modernos |
| Tamaño de fuente 1,3x y 2,0x | `settings put system font_scale` | El texto del botón escala en vivo (14 px a 18,2 y a 28 px), lo escrito en el formulario se conserva y no hay desborde horizontal | pasa; encontró BUG-027 |
| Horizontal | `settings put system user_rotation 1` | El WebView pasa a horizontal sin desbordar y el botón se alcanza al desplazar; vuelve a vertical | pasa |
| Red 3G lenta | `adb emu network speed umts` y `delay umts` | Un registro completo termina (5,3 s en Medium Phone) | pasa |
| Modo avión y reconexión | `cmd connectivity airplane-mode` (`events.e2e.ts`) | Banner sin conexión, creación con insignia de pendientes en menos de 5 s, sincronización al reconectar | pasa; encontró BUG-018 |
| GPS | `geo fix` (periféricos) | Ubicación y dirección | pasa |
| Cámara | escena virtual del emulador (periféricos) | Foto, vista previa y subida | pasa |

## Diferencias entre niveles de API

- **WebView:** la diferencia que importa. API 29 trae Chromium 74 (por debajo de los 89 que exige Ionic 9; sin Play Store no se puede actualizar), API 34 trae 113 y las de API 37, 145 y 159. En la de API 34, `clear()` y la escritura en `ion-input` se rechazan como "not interactable" si no se hace foco (el helper `ionic.ts` lo maneja).
- **Chromedriver:** Appium descarga el que corresponde a cada WebView (`chromedriver_autodownload`).
- **Rendimiento del emulador:** el AVD de API 37 usaba por defecto renderizado por software (SwiftShader), lo que lo hacía ~6,5 veces más lento (BUG-019). Con `-gpu host` los tres AVD modernos quedan entre 506 s y 675 s en la ejecución 6 (477 s a 527 s en la 5).
- **Permisos:** el permiso de notificaciones (Android 13 y superior), el de ubicación y el de cámara se prueban en API 34 y 37 con el cuadro del sistema real (conceder y denegar); API 29 no ejecuta esas pruebas.
- **Recordatorios:** en API 37 el aviso llega primero como notificación emergente y luego queda en el panel; la prueba espera a que el sistema lo publique antes de abrir el panel (BUG-028).

## Historial de ejecuciones y lo que cada una encontró

| Ejecución | Qué cambió | Resultado |
| --- | --- | --- |
| 1. Pixel 10 Pro, GPU por software | Primera vez con la suite completa en API 37 | 44 pasan, 2 fallan, 1.161 s. Fallos: cierre del renderer del WebView (BUG-019) y guardado sin conexión bloqueado (BUG-018) |
| 2. Los 4 AVD con `-gpu host` | Primera suite con la especificación de simulación | API 34: 46/0/4 en 495 s. Pixel 10 Pro: 46 pasan, 4 fallan (errores de la propia prueba de simulación). Medium Phone: 45/5, una de ellas la carrera del recordatorio (BUG-028) |
| 3. Los 4 AVD, tras corregir la simulación | Corregidas las pruebas de simulación y BUG-027 | Pixel 10 Pro 50/0/4 (536 s). Medium Phone 49/1 y Pixel 7 49/1: la prueba del recordatorio, que seguía dependiendo de dónde caía la notificación (BUG-028, primera versión de la corrección) |
| 4. Medium Phone y Pixel 7 | Prueba del recordatorio con espera a `dumpsys` | Medium Phone 50/0/4 (482 s). Pixel 7: 43 pasan, 7 fallan por un ANR del sistema ("Pixel Launcher isn't responding") que dejó la app sin foco; no hay `logcat` de esa ejecución |
| 5. Pixel 7, Pixel 10 Pro, Pixel 3a | Se añadió `logcat` y conteo de ANR a la matriz | Todas en verde, 0 ANR (tabla de arriba) |
| 6. Los 4 AVD (final) | APK reconstruido desde el código final; `-gpu host` | Pixel 7 50/0/4 (587 s), Pixel 10 Pro 50/0/4 (675 s), Pixel 3a 5/0/49 (51 s), Medium Phone 50/0/4 (506 s); 0 ANR en todos |

Sobre el ANR de la ejecución 4: es un fallo del sistema del emulador, no de la app (el diálogo es del lanzador del sistema); apareció una vez en diez ejecuciones completas con la GPU del anfitrión y no volvió a repetirse. La causa exacta no se pudo determinar porque esa ejecución no guardaba `logcat`; por eso ahora cada ejecución lo guarda y el resumen informa los ANR. En ese momento el equipo tenía además a Spotlight indexando con mucha CPU, una hipótesis razonable pero no comprobada. El helper de las pruebas ya descarta diálogos de "no responde" cuando aparecen.

## Evidencia

- `docs/evidencias/matrix/`: salidas y JUnit de cada ejecución (`Pixel_10_Pro_run1`, `run2`, `run3-before-reminder-test-fix`, `run4`, `run5-final`, `run6-final`).
- `docs/evidencias/simulation/`: salidas de la prueba de simulación antes y después de la corrección de la fuente.
- `docs/evidencias/performance/`: mediciones de rendimiento que explican las duraciones (ver `docs/bitacora-depuracion.md`, BUG-018 a BUG-023).
- `docs/evidencias/api29`, `api34`, `api37`: resultados de la primera matriz (solo humo y autenticación).
