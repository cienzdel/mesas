# Mesas y menús · Paso del Ecuador

Formulario del Consejo de Estudiantes de la Facultad de Ciencias (Universidad de Zaragoza) para montar las
mesas de la cena del Paso del Ecuador (Hábitat Sella, 20 de febrero de 2027) y recoger el menú, las alergias,
las necesidades y el teléfono de cada persona, tal como los pide el restaurante.

**Web:** https://cienzdel.github.io/mesas/ · **Organización:** https://cienzdel.github.io/mesas/#admin

## Cómo funciona

- Sólo quien está en la **lista del Paso del Ecuador** (quienes pudieron votar el sitio, LimeSurvey 902801: 2.º y las
  excepciones añadidas entonces) pide su enlace con el correo de Unizar o el NIP y le llega un enlace personal (sin
  contraseñas ni inicio de sesión). La respuesta es la misma esté o no en la lista. Los demás, sean o no de Ciencias,
  van como invitados.
- Con el enlace crea la mesa: **completa** (10 a 12, 13 si la organización lo permite) o **grupo reducido**
  (1 a 6, 7 si la organización lo permite, con preferencia para juntarlo con otro grupo).
- Añade por correo o NIP a quien esté en la lista (le llega su propio enlace) y a los
  invitados por nombre (la web le da un enlace para cada uno, que reenvía por WhatsApp).
- Cada persona rellena lo suyo: menú y plato, alergias (los 14 alérgenos y «otras»), necesidades y teléfono.
  Quien gestiona la mesa ve nombres y quién ha completado sus datos, no las alergias ni las necesidades.
- Una mesa completa que se queda en 7, 8 o 9 puede seguir añadiendo gente, pero ve un aviso: si al cerrar el plazo no
  llega a 10, se la completa con un grupo reducido (Sella sólo admite mesas de 10 a 12).
- La organización entra en `#admin` con la clave: ve todo, numera las mesas (mismo número = misma mesa de
  Sella), cierra el plazo, cambia los menús y exporta el CSV con las columnas de la hoja de Sella. Además:
  - **Mesas por completar**: propuesta automática que completa las mesas de menos de 10 (con número, o completas de
    7 a 9) con grupos reducidos según su preferencia de carrera, y junta entre sí los grupos que sobran.
    «Aplicar» pone el mismo número a todas.
  - **Recordatorios**: «Recordar» en cada fila sin datos, o a todos los pendientes de una vez (en tandas de 15; no
    repite a quien la organización escribió en las últimas 20 h). Los invitados no tienen correo: el aviso le llega
    a quien gestiona su mesa. El correo va con la franja «Recordatorio de la organización» y el plazo.
  - **Página pública** `#estado-publico` para el restaurante, sin datos personales (mesas por número o letra y
    carreras, propuesta, recuento de menús y de alergias): desactivada, instantánea («Datos a 10/12/26 a las 20:30»)
    o automática.

## Piezas

| Archivo | Qué es |
|---|---|
| `index.html`, `estilo.css`, `app.js`, `config.js` | La web (GitHub Pages, sin dependencias ni compilación) |
| `servidor/api.js` | Toda la lógica, sin APIs de Google (se prueba en Node) |
| `servidor/gas.js`, `servidor/appsscript.json` | Adaptador de Apps Script: hoja de cálculo, correo y `doPost` |
| `herramientas/dev.mjs` | Servidor local con censo inventado: `node herramientas/dev.mjs` → http://localhost:8787 (clave `dev`) |
| `herramientas/pruebas.mjs` | Pruebas de la lógica: `node herramientas/pruebas.mjs` |
| `herramientas/subir_censo.py` | Sube la lista del Paso a la hoja privada (cruzada con el censo para grado, curso y grupo) |

## Datos personales

- La lista y el censo **nunca** están en este repositorio ni en la web: la lista vive sólo en la pestaña `Censo` de una hoja privada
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
4. Subir la lista (desde `03_Actividades/Paso_del_Ecuador/salida/`):
   `python herramientas/subir_censo.py --url URL --clave CLAVE --censo NIP_censo_ciencias_2026.csv participantes_902801.csv recursos_*.csv anadidos_*.csv`
   (con `prueba_840878.csv` para probar; `--quitar CORREO` para dejar a alguien fuera).
5. En `#admin`: plazo, menús definitivos (quitar `"provisional": true`).

Al cambiar el código: pegar `api.js` + `gas.js` en `Código.gs` y «Gestionar implementaciones → Editar → Versión nueva»
(la URL no cambia).
