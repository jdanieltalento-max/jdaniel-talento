# JDaniel · Talento

Panel de seguimiento de postulaciones para la vacante de producción de contenido digital.

## Funciones

- Registrar candidatos y adjuntar su CV en PDF.
- Buscar y filtrar por estado o segmento.
- Anotar fortalezas del CV, habilidades y seguimiento.
- Registrar preguntas de candidatos, respuestas y pendientes.
- Importar archivos CSV y correos .eml con adjuntos PDF compatibles.
- Guardar y compartir respaldos cifrados.

## Abrir en local

Desde esta carpeta ejecuta `python3 -m http.server 8000` y abre
`http://localhost:8000`. El navegador necesita Web Crypto e IndexedDB.
En producción utiliza HTTPS.

## Uso

1. Crea una contraseña de al menos 12 caracteres y abre el espacio.
2. Añade candidatos o importa un CSV con encabezados como
   `nombre,correo,fuente,estado,fecha,fortalezas,segmento,habilidades,notas`.
   La fecha usa el formato AAAA-MM-DD. Los estados y segmentos deben coincidir
   con las opciones del panel. Los campos distintos de nombre son opcionales.
3. Para correos, descarga las postulaciones originales como archivos .eml e
   impórtalas. Se reconoce el remitente y se adjunta el primer PDF compatible.
   Las notificaciones automáticas de plataformas se omiten cuando se identifica
   su remitente. Revisa los datos importados y añade manualmente los faltantes.
4. Abre cada ficha para registrar fortalezas, habilidades y segmento.
5. En Preguntas de candidatos, registra las consultas y su respuesta.
6. Guarda un respaldo cifrado y compártelo con Daniel. Daniel debe abrir la
   misma web, escribir la contraseña del respaldo y elegir Importar respaldo.
   Comparte la contraseña por un canal distinto.

## GitHub Pages

Sube el contenido de esta carpeta a un repositorio. En Settings → Pages,
selecciona Deploy from a branch, la rama principal y la carpeta raíz. GitHub
mostrará la dirección HTTPS cuando termine la publicación. La disponibilidad
de Pages para repositorios privados depende del plan de GitHub.

## Privacidad y límites

El código no incluye postulaciones. Los datos se cifran con AES-GCM de 256 bits
y una clave derivada mediante PBKDF2 antes de guardarse en IndexedDB o exportarse.
La contraseña y los datos abiertos permanecen en memoria durante la sesión.
Bloquea el espacio al terminar y utiliza un dispositivo de confianza.

Cada navegador conserva su propia copia. Para compartir cambios, exporta un
respaldo nuevo e impórtalo en el otro navegador. Importar reemplaza la copia
local después de confirmarlo. No hay sincronización automática con Gmail,
Indeed, LinkedIn, Computrabajo ni Facebook. Tampoco hay cuentas de usuario
centrales. Conserva respaldos seguros antes de reemplazar datos.

No subas CV, correos, contraseñas ni respaldos con datos personales al repositorio.
La contraseña no se puede recuperar desde la aplicación.
