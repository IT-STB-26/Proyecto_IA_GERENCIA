# Pantalla compartida de Rankings

La pantalla compartida es de lectura, solo para los top 10 de Pelado y Descabezado y la actividad actual de salas. No concede una sesión normal ni permisos de otros módulos. Los nombres de los diez empleados y sus libras son visibles a quien tenga el enlace y el código.

## Publicación

1. Publicar frontend y backend nuevos. El dominio público aprobado es `https://gerencia.esfseafood.com`; la API desplegada utiliza `https://api.esfseafood.com/api` (o `/api` con el proxy Docker).
2. Definir en backend `RANKINGS_SHARE_ORIGIN=https://gerencia.esfseafood.com`. No se usa el encabezado Host del visitante para generar enlaces. Mantener el dominio web en `CORS_ORIGIN` si API y web tienen orígenes distintos, con credenciales habilitadas y sin comodines.
3. Ejecutar `npm run migrate` en backend (versiones 22 a 25; la 24 añade el enlace corto y la 25 hace que los enlaces no dependan de quien los creó). La migración solo añade tablas de enlaces y dispositivos a la base de autenticación. En el entorno local de este proyecto ya se aplicó la versión 22; no se creó ningún enlace real.
4. Publicar mediante HTTPS tanto el dominio web como el de API y redirigir HTTP a HTTPS. Los dos dominios pertenecen al mismo sitio `esfseafood.com`, necesario para sus cookies SameSite=Strict. No trasladar la API a un dominio de terceros sin revisar esta arquitectura.
5. En el alojamiento estático Render, añadir **antes** de la regla SPA general: Rewrite `/compartido/rankings/*` → `/rankings.html`. Este HTML no carga fuentes ni recursos externos. Si se conserva el fallback a index.html, la aplicación reconoce igualmente la ruta compartida sin consultar la sesión normal y aplica su política de contenido, pero se recomienda el HTML dedicado.
6. Excluir `/api/shared/rankings/*` y `/api/rankings-shares*` de cualquier caché CDN; conservar el `private, no-store` que devuelve la API.
7. Configurar los siguientes encabezados en el hosting estático para `/compartido/rankings/*` (Nginx del repositorio ya los incluye):

```
Cache-Control: private, no-store, max-age=0
Referrer-Policy: no-referrer
X-Robots-Tag: noindex, nofollow, noarchive
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Permissions-Policy: camera=(), microphone=(), geolocation=()
Content-Security-Policy: default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data:; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self' https://api.esfseafood.com
```

## Uso

Quien tenga el permiso «Generar códigos de acceso» abre Rankings → Compartir pantalla → Crear enlace. La lista de enlaces es única y compartida: cualquiera con el permiso puede ver todos, generar un código nuevo o revocarlos. El enlace es corto (`/compartido/rankings/K7MP3X`, seis caracteres sin I, O, 0 ni 1, sin distinguir mayúsculas); no es secreto, la protección está en el código. El código generado se muestra únicamente en esa operación y puede copiarse por separado del enlace. No se recupera desde la base; puede reemplazarse por uno nuevo.

El enlace no tiene fecha de vencimiento. Cada navegador introduce el código una vez y recibe una cookie propia HttpOnly, Secure y SameSite=Strict, limitada a ese enlace y a las rutas de la API compartida. La cookie dura un año sin uso y se renueva al consultar la pantalla; la autorización del servidor no tiene vencimiento automático. Borrar cookies, bloquear la pantalla o revocar el enlace obliga a autorizar nuevamente. El código vence a las 24 horas; generar uno nuevo no desconecta los televisores ya autorizados. Los navegadores también pueden eliminar cookies por sus propias políticas.

Revocar invalida todo el enlace. Los enlaces son del equipo: si quien lo creó pierde el permiso, es dado de baja o se borra, el enlace y sus televisores siguen funcionando (el autor queda vacío). Para crear, generar códigos o revocar sí se exige el permiso vigente. No se cachean decisiones de autorización: cada lectura valida el dispositivo y su enlace antes de servir los datos, aunque estos estén cacheados. La pantalla comprueba el acceso cada 30 segundos y los datos se agregan en caché por cinco minutos.

## Controles y alcance

- Códigos aleatorios de 8 caracteres (formato K7MP-3XQ9, sin I, O, 0 ni 1, sin distinguir mayúsculas), válidos 24 horas, guardados solo mediante bcrypt; tokens de dispositivo aleatorios guardados solo como hash SHA-256. Los valores en claro no se incluyen en URLs, consultas SQL interpoladas ni listados de enlaces.
- Gestión exclusiva para usuarios autenticados con Rankings y «Generar códigos de acceso» (o administradores), revalidada en cada operación, y encabezado específico para mutaciones; el acceso compartido jamás se acepta como sesión del dashboard.
- Intentos limitados por red y enlace, tamaño de JSON compartido máximo 1 KB y errores sin cuerpos, códigos, SQL ni detalles internos. Los limitadores son locales al proceso; para varias réplicas se debe añadir un almacén compartido compatible antes de escalar.
- Único recurso compartido: snapshot del día, sin parámetros de fecha, sala ni SQL. Solo lectura y proyección explícita; no devuelve IDs de empleados, pagos, detalles de planilla ni datos de otros módulos.
- Mantener el código privado. Una persona que conozca enlace y código puede autorizar otro navegador; no equivale a identificar individualmente a un usuario. No existe garantía de riesgo cero ni es posible retirar datos que ya fueron vistos o capturados.

Referencia: [OWASP REST Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html).

Validación: `npm run build` en ambas carpetas; desde backend, `RANKINGS_SHARING_SQL_TEST=true node --test tests/rankings-sharing*.test.cjs tests/rankings-room-activity.test.cjs tests/rankings.test.cjs`. La prueba SQL utiliza una transacción y revierte usuarios y enlaces de prueba.
