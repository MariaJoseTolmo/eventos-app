# Pruebas de seguridad

Alcance: lo que el enunciado pide como pruebas de seguridad automatizadas, ejecutadas contra el backend real (Supabase) y sobre el repositorio. Todo se repite con un comando.

| Qué | Comando | Resultado (2026-12-22) |
| --- | --- | --- |
| Aislamiento entre usuarios (RLS de tablas y Storage) | `npm run test:security` | 22 pruebas, 22 pasan (dos ejecuciones seguidas) |
| Dependencias de producción | `npm run audit:prod` | 9 avisos (1 moderado, 8 altos), ninguno corregible sin una migración mayor. Análisis más abajo |
| Secretos en el repositorio | `rg` sobre archivos y sobre todo el historial git | Sin hallazgos |
| Revisión estática del Android | lectura de `AndroidManifest.xml` | 1 hallazgo corregido (`allowBackup`) |

## 1. Pruebas de integración contra Supabase (`test/security/rls.security.test.ts`)

Se ejecutan con una configuración de Jest aparte (`jest.security.config.cjs`, entorno `node`) porque hacen llamadas de red reales; por eso no forman parte de `npm test`. Cada ejecución:

1. Crea dos usuarios descartables (A y B, `security-test.*@example.com`; el registro no exige confirmación de correo).
2. A crea un evento con una imagen en el bucket privado `event-images`.
3. B y la clave anónima intentan leer, modificar y borrar lo de A.
4. Al terminar, cada usuario borra sus propias filas e imágenes.

Cada bloque incluye un control positivo (el dueño sí puede leer lo suyo), para que una prueba no pase "en vacío" si algo estuviera mal configurado.

| Área | Verificación | Resultado |
| --- | --- | --- |
| `events` | B no lee el evento de A por id; el listado de B solo contiene filas de B | pasa |
| `events` | B no puede actualizar ni borrar el evento de A (0 filas afectadas y el título no cambia) | pasa |
| `events` | B no puede insertar un evento con `user_id` de A (violación de política) | pasa |
| `events` | B no puede "regalar" su evento a A cambiando `user_id` | pasa |
| `events` | La clave anónima no lee ni inserta | pasa |
| `profiles` | Cada usuario solo ve su perfil; B no lee, actualiza ni borra el de A | pasa |
| `profiles` | La clave anónima no lee | pasa |
| Storage | B no puede firmar, descargar ni listar la carpeta de A | pasa |
| Storage | B no puede subir a la carpeta de A, ni sobrescribir ni borrar su imagen | pasa |
| Storage | La clave anónima no firma ni lista, y la URL pública del bucket no sirve el archivo (bucket privado) | pasa |
| Sesión | Un token de acceso alterado es rechazado (HTTP >= 400) | pasa |
| Sesión | Una contraseña incorrecta no abre sesión y devuelve el mensaje genérico de credenciales | pasa |

Evidencia: `docs/evidencias/security/rls-run-1.txt` (salida de Jest) y `reports/security-junit.xml` (JUnit, generado en cada ejecución).

Limitaciones:

- Los usuarios de Auth no se pueden borrar con la clave publicable (haría falta la `service_role`, que nunca debe estar en el repositorio ni en la app). Cada ejecución deja dos usuarios `security-test.*` sin datos asociados.
- Las pruebas dependen de que la confirmación de correo siga desactivada en el proyecto de Supabase.
- No se prueba limitación de tasa ni políticas de contraseña del servidor.

## 2. `npm audit --omit=dev`

Informe completo antes de cualquier cambio: `docs/evidencias/security/npm-audit-before.txt` y `.json`. `npm audit fix` (sin `--force`) no cambia nada: todos los arreglos exigen versiones mayores.

| Paquete | Severidad | Origen | Qué corrige `--force` | Decisión |
| --- | --- | --- | --- | --- |
| `react-router` / `react-router-dom` (6.30.6, la última 6.x) | alta / moderada | dependencia directa y de `@ionic/react-router` | saltar a la 7.x u 8.x, incompatible con `@ionic/react-router` 9 | Riesgo aceptado. Los avisos son de renderizado en servidor (`deserializeErrors`), de `redirect()` con rutas controladas por el atacante y de ReDoS en `matchPath` con URLs hostiles. La app no hace SSR, solo navega a rutas fijas o a UUID propios, y no declara enlaces profundos (el único `intent-filter` es el lanzador), así que una URL externa no llega al router |
| `@ionic/react`, `@ionic/react-router`, `@stencil/react-output-target`, `html-react-parser`, `html-dom-parser`, `htmlparser2`, `domutils` | alta | cadena transitiva de Ionic 9 | bajar a Ionic 8.8.21 (cambio mayor hacia atrás) | Riesgo aceptado. Son avisos de consumo excesivo de CPU al analizar documentos HTML muy anidados; la app no analiza HTML de terceros |

Se revisará de nuevo cuando Ionic publique una 9.x que actualice `html-react-parser`. Hay 36 avisos si se cuentan las dependencias de desarrollo; no se distribuyen en la app.

## 3. Secretos en el repositorio

- `rg` sobre los archivos versionados (excluyendo `node_modules`, `.env*` y lockfiles) buscando `service_role`, `sb_secret`, `sbp_`, JWT (`eyJ...`) y la palabra `secret`: sin coincidencias de código (solo un comentario de `.gitignore`).
- Se buscó también el valor real de la clave publicable en todo el historial de git (`git log --all -p`): 0 apariciones.
- `.env` y `e2e/.env` están en `.gitignore` y no están versionados (`git ls-files | rg "\.env"` solo muestra los `.env.example`).
- La app usa únicamente la clave publicable; la protección real está en las políticas RLS probadas arriba, no en esconder la clave (cualquier clave que viaja en una app móvil es extraíble).

## 4. Revisión estática de Android

| Hallazgo | Acción |
| --- | --- |
| `android:allowBackup="true"`: `adb backup` o la copia de seguridad en la nube podían extraer los datos locales (sesión y cola de sincronización en el almacenamiento de la app) | Corregido: `allowBackup="false"` en `android/app/src/main/AndroidManifest.xml` |
| Sin `intent-filter` de enlaces profundos; la actividad exportada es solo el lanzador | Sin cambios |
| Sin `usesCleartextTraffic`; Capacitor sirve la app por `https://localhost` y todas las APIs usadas son HTTPS | Sin cambios |
| Depuración del WebView: solo en compilaciones debug (así lo usan Appium y los scripts de rendimiento) | Se debe publicar siempre una compilación release |
