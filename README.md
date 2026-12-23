# Eventos

App móvil para crear y gestionar eventos personales. Hecha con Ionic React y Capacitor 9 para Android (`cl.ipss.eventos`), como examen transversal de Desarrollo de Aplicaciones Móviles. Lo que se evalúa es el proceso: emuladores, depuración y pruebas automatizadas; la app es el medio.

## Qué hace

- Registro, inicio y cierre de sesión (Supabase Auth) y perfil con preferencias de recordatorio.
- CRUD de eventos con funcionamiento sin conexión: los cambios se guardan en el dispositivo, se encolan y se sincronizan al reconectar.
- Ubicación GPS del evento y dirección legible con Nominatim (OpenStreetMap).
- Foto del evento con la cámara o la galería, subida a un bucket privado de Supabase Storage.
- Recordatorios locales antes de cada evento, compartir y exportar a calendario (`.ics`).

## Stack

| Capa | Tecnología |
| --- | --- |
| UI | Ionic React 9, React 19, TypeScript, Vite 8 |
| Nativo | Capacitor 9 (Camera, Geolocation, Local Notifications, Network, Preferences, Share, Filesystem) |
| Backend | Supabase (Auth, PostgREST con Row Level Security, Storage) |
| Pruebas unitarias | Jest 30, Testing Library, jest-axe |
| Pruebas E2E | WebdriverIO 10 + Appium 3 (UiAutomator2) sobre emuladores Android |
| Seguridad / accesibilidad / rendimiento | Jest contra Supabase real, axe-core + Lighthouse, scripts CDP |

## Puesta en marcha

Requisitos: Node 24, JDK 21 (Gradle), Android Studio con el SDK y los AVD, y una cuenta de Supabase.

1. `npm ci`
2. Copiar `.env.example` a `.env` y completar `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` (nunca se versiona).
3. En el editor SQL de Supabase, ejecutar `supabase/schema.sql` (tablas, políticas RLS y bucket privado `event-images`). Se puede volver a ejecutar sin riesgo. **`schema.sql` se actualizó** (restricción `events_ends_after_starts`: `ends_at` no puede ser anterior a `starts_at`); hay que volver a ejecutarlo en Supabase para que la base la aplique.
4. En Supabase, desactivar la confirmación de correo (Authentication, Providers, Email): las pruebas registran usuarios nuevos.
5. Para las pruebas E2E: `npm --prefix e2e ci` y, si se quiere, copiar `e2e/.env.example` a `e2e/.env`.

## Cómo ejecutar

| Qué | Comando |
| --- | --- |
| App en el navegador | `npm run dev` |
| Compilar el sitio | `npm run build` |
| Compilar el APK debug | `export JAVA_HOME=$(/usr/libexec/java_home -v 21) && npm run build && npx cap sync android && (cd android && ./gradlew assembleDebug)` |
| Abrir en Android Studio | `npx cap open android` |

El APK queda en `android/app/build/outputs/apk/debug/app-debug.apk`.

## Pruebas

| Qué | Comando | Salida |
| --- | --- | --- |
| Todo lo que no necesita emulador (lint, unitarias con cobertura, seguridad, build) | `npm run test:all` | consola, `coverage/`, `reports/*.xml` |
| Solo unitarias | `npm test` | consola |
| Unitarias con cobertura | `npm run test:coverage` | `coverage/index.html`, `coverage/lcov.info` |
| Accesibilidad en jsdom | `npm run test:a11y` | consola |
| Seguridad contra Supabase real | `npm run test:security` | consola, `reports/security-junit.xml` |
| Accesibilidad en navegador real | `npm run build && npx vite preview --port 4173` y en otra terminal `npm run audit:a11y` | `reports/a11y/*.json` |
| E2E en un emulador ya iniciado | `npm run test:e2e` | consola, `e2e/reports/<AVD>/results-*.xml` |
| E2E en toda la matriz de emuladores | `npm run test:matrix` | `e2e/reports/summary.txt`, un `.log` y un JUnit por AVD |

`npm run test:matrix` arranca cada AVD desde cero (sin snapshot), espera el arranque, ejecuta la suite completa, guarda los resultados y apaga el emulador antes de pasar al siguiente. Acepta una lista de AVD: `bash e2e/scripts/run-matrix.sh Pixel_7_API_34`. El emulador usa la GPU del anfitrión (`GPU_MODE=host`, ver BUG-019 en la bitácora).

Mediciones de rendimiento sobre el dispositivo (con el emulador y la app debug abiertos): `node e2e/scripts/perf-startup.mjs <etiqueta> 7` y `npm run perf:signed-urls`.

## Documentación

| Documento | Contenido |
| --- | --- |
| [`docs/matriz-compatibilidad.md`](docs/matriz-compatibilidad.md) | Emuladores, resultados por versión de Android, simulación de dispositivo |
| [`docs/bitacora-depuracion.md`](docs/bitacora-depuracion.md) | Errores y problemas de rendimiento reales: síntoma, herramienta, causa, solución y evidencia |
| [`docs/auditoria-accesibilidad.md`](docs/auditoria-accesibilidad.md) | Auditoría WCAG: herramientas, hallazgos, correcciones y puntajes |
| [`docs/pruebas-seguridad.md`](docs/pruebas-seguridad.md) | RLS y Storage entre usuarios, `npm audit`, secretos, revisión de Android |
| [`docs/pruebas-usabilidad.md`](docs/pruebas-usabilidad.md) | Protocolo de prueba de usabilidad (5 tareas, métricas) y tabla de resultados para completar con participantes reales |
| [`docs/resumen-pruebas.md`](docs/resumen-pruebas.md) | Conteos y cobertura de todas las suites |
| `docs/evidencias/` | Logs, capturas, JUnit y reportes de Lighthouse citados por los documentos |

## Estructura

```
src/            app (pages, components, services, context, hooks)
src/a11y/       pruebas de accesibilidad (jest-axe)
test/           mocks de Jest y pruebas de seguridad (test/security)
e2e/            WebdriverIO + Appium: specs, page objects, scripts de la matriz y de rendimiento
scripts/        auditoría de accesibilidad en navegador y mediciones contra Supabase
supabase/       schema.sql
docs/           bitácora, matriz, auditorías y evidencias
```

## Limitaciones conocidas

- No hay iOS: el equipo no tiene Xcode, así que solo se prueba Android.
- Con un WebView menor a Chromium 89 (por ejemplo el del AVD de API 29, que trae 74 y no se puede actualizar sin Play Store) la app muestra una página de aviso en lugar de la interfaz; ese comportamiento es lo que se prueba allí.
- Las pruebas de seguridad crean usuarios descartables en Supabase que no se pueden borrar con la clave pública.
- Más detalle en las secciones de limitaciones de la bitácora y de cada documento.
