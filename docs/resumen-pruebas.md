# Resumen de pruebas automatizadas

Todo se ejecuta desde la raíz con comandos de una línea; los resultados quedan en `reports/` (JUnit) y `coverage/` (no versionados). Las copias de referencia están en `docs/evidencias/`.

| Capa | Comando | Qué cubre | Resultado (2026-12-22) |
| --- | --- | --- | --- |
| Lint y formato | `npm run lint` | ESLint (Ionic + hooks de React) sin advertencias y Prettier | sin errores |
| Unitarias e integración de componentes | `npm run test:coverage` | 23 suites en jsdom: servicios, repositorio offline, validadores, páginas, guardas, componentes | 259 pruebas, todas pasan (salida en `docs/evidencias/test-all-2026-12-22.txt`) |
| Accesibilidad (jsdom) | `npm run test:a11y` | axe-core sobre Login, Registro, Eventos (con datos y vacío), Formulario y Perfil | 6 pruebas, 0 violaciones |
| Seguridad | `npm run test:security` | RLS de `events` y `profiles`, políticas de Storage, clave anónima, token alterado (Supabase real) | 22 pruebas, todas pasan |
| Compilación | `npm run build` | `tsc` y Vite | sin errores |
| Todo lo anterior | `npm run test:all` | lint, cobertura, seguridad y build en orden | 27 s, verde |
| Accesibilidad (navegador real) | `npm run audit:a11y` | axe-core en las 7 pantallas, modo claro y oscuro | 0 violaciones en ambos |
| E2E en emuladores | `npm run test:matrix` | 5 specs de funcionalidad + 1 de simulación de dispositivo en cada AVD | Ejecución final (run6, 2026-12-23): Pixel 7 50/0/4, Pixel 10 Pro 50/0/4, Medium Phone API 37 50/0/4, Pixel 3a 5/0/49 (WebView 74); 0 ANR. Detalle en `docs/matriz-compatibilidad.md`; evidencia en `docs/evidencias/matrix/run6-final/` (run5 queda como historial) |

## Cobertura de las pruebas unitarias

Total: **85,0 % de líneas, 82,6 % de sentencias, 77,1 % de funciones, 69,8 % de ramas** (`coverage/index.html` tras `npm run test:coverage`; resumen en `docs/evidencias/coverage-summary.json`).

| Carpeta | Líneas (promedio) | Comentario |
| --- | --- | --- |
| `services/` | 99 % | Lógica de negocio: repositorio offline, cola de sincronización, recordatorios, fotos, geocodificación, `.ics` |
| `guards/`, `types/`, `App.tsx` | 100 % | |
| `hooks/` | 94 % | |
| `components/` | 88 % | `NotificationRouter` (52 %) solo se ejerce en el dispositivo |
| `context/` | 83 % | `EventsContext` (56 %): los flujos de sincronización se prueban en el repositorio y en E2E |
| `pages/` | 70 % | `EventDetailPage` (19 %) y `EventFormPage` (57 %) se cubren sobre todo con E2E, no con pruebas unitarias |

Lo que las unitarias no ven (permisos del sistema, alarmas reales, cámara, red cortada, rotación, tamaño de fuente) lo cubren los specs E2E en emulador. Es una división deliberada: la cobertura de líneas de las páginas se mide en jsdom y no cuenta lo que el E2E recorre.

## Specs E2E (WebdriverIO + Appium, UiAutomator2)

| Spec | Pruebas | Qué automatiza |
| --- | --- | --- |
| `smoke.e2e.ts` | 2 | Lanzamiento, contexto WebView depurable, shell de Ionic |
| `auth.e2e.ts` | 13 | Validaciones, registro, guardas de sesión, login, logout, perfil persistente |
| `events.e2e.ts` | 13 | CRUD, validaciones, modo avión: creación offline en menos de 5 s y sincronización al reconectar |
| `peripherals.e2e.ts` | 18 | Permisos de ubicación/cámara/notificaciones (conceder y denegar), GPS simulado, geocodificación, foto con la escena virtual, recordatorio real que llega y abre el evento, compartir, `.ics` |
| `simulation.e2e.ts` | 4 | Tema oscuro del sistema, fuente 1,3x y 2,0x (sin perder lo escrito), horizontal, red 3G lenta |
| `compat.e2e.ts` | 4 | Página de aviso con WebView menor a Chromium 89 (se omite en WebViews modernos) |

Total: 54 pruebas E2E; 50 se ejecutan en WebView moderno y las 4 de compatibilidad solo donde el WebView es antiguo.

## Qué se automatizó del proceso

- Arranque limpio del AVD, espera del arranque, ejecución, JUnit por dispositivo, captura de pantalla con marca de tiempo ante cada fallo y apagado: `e2e/scripts/run-matrix.sh`.
- Appium se levanta y se detiene solo (servicio de WebdriverIO) y reinstala el APK en cada ejecución.
- Mediciones repetibles de rendimiento: `e2e/scripts/perf-startup.mjs` (arranque en frío por CDP), `scripts/perf-signed-urls.mjs` (viajes a Supabase) y los reportes de Lighthouse guardados.
- CI en `.github/workflows/ci.yml`, que corre en GitHub Actions en cada push (https://github.com/MariaJoseTolmo/eventos-app/actions). El job `quality` (lint, cobertura, build y auditoría) pasa en verde. El job `security` se omite mientras el repositorio no tenga configurados los secretos de Supabase.
