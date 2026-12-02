# Mesas y menús · Paso del Ecuador

Formulario del Consejo de Estudiantes de la Facultad de Ciencias (Universidad de Zaragoza) para montar las
mesas de la cena del Paso del Ecuador (Hábitat Sella, 20 de febrero de 2027) y recoger el menú, las alergias,
las necesidades y el teléfono de cada persona, tal como los pide el restaurante.

**Web:** https://cienzdel.github.io/mesas/ · **Organización:** https://cienzdel.github.io/mesas/#admin

## Cómo funciona

- Quien es de Ciencias escribe su correo de Unizar o su NIP. Si está en el censo de la Facultad, le llega un
  enlace personal (sin contraseñas ni inicio de sesión). La respuesta es la misma esté o no en el censo.
- Con el enlace crea la mesa: **completa** (10 a 12, 13 si la organización lo permite) o **grupo reducido**
  (1 a 6, con preferencia para juntarlo con otro grupo).
- Añade a la gente de Ciencias por correo o NIP (se comprueba en el censo y les llega su propio enlace) y a los
  invitados por nombre (la web le da un enlace para cada uno, que reenvía por WhatsApp).
- Cada persona rellena lo suyo: menú y plato, alergias (los 14 alérgenos y «otras»), necesidades y teléfono.
  Quien gestiona la mesa ve nombres y quién ha completado sus datos, no las alergias ni las necesidades.
- La organización entra en `#admin` con la clave: ve todo, numera las mesas (mismo número = misma mesa de
  Sella, así se juntan los grupos reducidos), cierra el plazo, cambia los menús y exporta el CSV con las
  columnas de la hoja de Sella.

## Piezas

| Archivo | Qué es |
|---|---|
| `index.html`, `estilo.css`, `app.js`, `config.js` | La web (GitHub Pages, sin dependencias ni compilación) |
| `servidor/api.js` | Toda la lógica, sin APIs de Google (se prueba en Node) |
| `servidor/gas.js`, `servidor/appsscript.json` | Adaptador de Apps Script: hoja de cálculo, correo y `doPost` |
| `herramientas/dev.mjs` | Servidor local con censo inventado: `node herramientas/dev.mjs` → http://localhost:8787 (clave `dev`) |
| `herramientas/pruebas.mjs` | Pruebas de la lógica: `node herramientas/pruebas.mjs` |
| `herramientas/subir_censo.py` | Sube el censo a la hoja privada |

## Datos personales

- El censo **nunca** está en este repositorio ni en la web: vive sólo en la pestaña `Censo` de una hoja privada
  de la cuenta cienzdel@unizar.es, sin compartir. `.gitignore` excluye `*.csv` y `*.xlsx`.
- Ninguna respuesta pública devuelve datos del censo. Los enlaces se guardan cifrados (SHA-256) en la hoja.
- El enlace llega en `#t=…` (el fragmento no viaja al servidor de Pages); la web lo guarda en el navegador y lo
  quita de la barra de direcciones para que nadie comparta su enlace copiando la URL.
- Hay que borrar la hoja cuando pase la cena.

## Puesta en marcha (cuenta cienzdel@unizar.es)

1. Proyecto «Mesas Paso del Ecuador 2027» en script.google.com: `Código.gs` = `servidor/api.js` seguido de
   `servidor/gas.js`, y el manifiesto `appsscript.json` (Configuración → «Mostrar el archivo de manifiesto»).
2. Ejecutar `preparar` una vez: crea la hoja privada y escribe la **clave de organización** en el registro.
3. Implementar → Nueva implementación → Aplicación web, ejecutar como «Yo», acceso «Cualquier usuario».
   Copiar la URL en `config.js`.
4. Subir el censo:
   `python herramientas/subir_censo.py --url URL --clave CLAVE NIP_censo_ciencias_2026.csv [altas.csv …]`
5. En `#admin`: plazo, menús definitivos (quitar `"provisional": true`).

Al cambiar el código: pegar `api.js` + `gas.js` en `Código.gs` y «Gestionar implementaciones → Editar → Versión nueva»
(la URL no cambia).
