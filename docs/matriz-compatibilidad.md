# Matriz de compatibilidad

Suite: `e2e/test/specs/*.e2e.ts` (smoke, auth, compat) con WebdriverIO + Appium (UiAutomator2) sobre APK debug.
Ejecutada el 2026-12-22 con `bash e2e/scripts/run-matrix.sh` (un emulador a la vez, arranque limpio sin snapshot). Los emuladores quedaron apagados.

| Dispositivo (AVD) | Android / API | Pantalla | WebView (Chromium) | Resultado | Pruebas | Notas |
| --- | --- | --- | --- | --- | --- | --- |
| Pixel 3a | 10 / API 29 | 1080x2220, 440 dpi | 74.0.3729.185 | passed (parcial) | 5 passed, 0 failed, 14 skipped | WebView menor al mínimo (89): Capacitor muestra la página de aviso. Las pruebas funcionales (auth, shell Ionic) se omiten a propósito y `compat.e2e.ts` verifica la página de aviso. Ver BUG-006. |
| Pixel 7 | 14 / API 34 | 1080x2400, 420 dpi | 113.0.5672.136 | passed | 15 passed, 0 failed, 0 skipped | Primera ejecución sin fallos. Sin crashes (`AndroidRuntime: FATAL`) en logcat. `compat.e2e.ts` se agregó después de esta ejecución y se omite en WebView moderno. |
| Pixel 10 Pro | 17 / API 37 | 1280x2856, 480 dpi | 149.0.7827.5 | passed | 15 passed, 0 failed, 0 skipped | Imagen con páginas de 16 KB. La suite tardó 400 s frente a ~156 s en API 34 (causa no investigada). |

## Diferencias entre niveles de API

- **WebView:** es la diferencia que importa. API 29 trae Chromium 74 (por debajo de los 89 que exige Ionic 9), API 34 trae 113 y API 37 trae 149. En el emulador sin Play Store no se puede actualizar el WebView de API 29, así que ahí solo se prueba el comportamiento de degradación controlada.
- **Chromedriver:** Appium descarga el que corresponde a cada WebView (`chromedriver_autodownload`).
- **Entrada de texto en Ionic:** el helper `ionic.ts` documenta un caso de Chrome 113 (API 34) donde `clear()` y la escritura se rechazan como "not interactable" si no se hace foco; la suite ya lo maneja.
- **Permisos:** los tests de auth/perfil no piden permisos en tiempo de ejecución, por lo que no hubo diferencias de permisos entre API 29, 34 y 37 en estas suites. El permiso de notificaciones (Android 13+) no está cubierto por estas pruebas.

## Evidencia

`docs/evidencias/api29`, `api34` y `api37`: JUnit XML, salida de WebdriverIO y, según el caso, captura o extracto de logcat.
