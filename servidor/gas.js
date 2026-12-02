/* Mesas y menús del Paso del Ecuador: adaptador de Apps Script.
 *
 * Proyecto de Apps Script de la cuenta cienzdel@unizar.es con dos archivos: api.gs (= api.js) y gas.gs (= este).
 * Implantación: «Aplicación web», ejecutar como «Yo», acceso «Cualquier usuario». Ver README.md.
 *
 * Los datos viven en una hoja de cálculo privada de cienzdel@ (sin compartir), cuyo id se guarda
 * en la propiedad del script HOJA. El censo está en su pestaña Censo y no sale nunca entero.
 */

function doPost(e) {
  var peticion;
  try { peticion = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'Petición no válida.' }); }
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return json_({ ok: false, error: 'Hay mucha gente a la vez. Espera unos segundos y vuelve a intentarlo.' });
  try {
    return json_(procesar(peticion, entorno_()));
  } catch (err) {
    console.error(err && err.stack || err);
    return json_({ ok: false, error: 'Algo ha fallado en el servidor. Vuelve a intentarlo; si sigue, escríbenos a cienzdel@unizar.es.' });
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

function doGet() {
  return json_({ ok: true, servicio: 'mesas-paso-ecuador' });
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function entorno_() {
  var props = PropertiesService.getScriptProperties();
  var libro = SpreadsheetApp.openById(props.getProperty('HOJA'));
  return {
    db: {
      leer: function (tabla) { return leerTabla_(libro, tabla); },
      escribir: function (tabla, filas) { escribirTabla_(libro, tabla, filas); },
    },
    correo: function (para, asunto, texto, html) {
      MailApp.sendEmail({ to: para, subject: asunto, body: texto, htmlBody: html, name: 'Consejo de Estudiantes de Ciencias', replyTo: 'cienzdel@unizar.es' });
    },
    cuotaCorreo: function () { return MailApp.getRemainingDailyQuota(); },
    aleatorio: function () { return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''); },
    hash: hash_,
    ahora: function () { return new Date(); },
    adminHash: props.getProperty('ADMIN_HASH') || '',
  };
}

function hash_(s) {
  var b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8);
  return b.map(function (x) { return ('0' + (x & 0xff).toString(16)).slice(-2); }).join('');
}

function hoja_(libro, tabla) {
  var h = libro.getSheetByName(tabla);
  if (!h) {
    h = libro.insertSheet(tabla);
    h.getRange(1, 1, 1, COLUMNAS[tabla].length).setValues([COLUMNAS[tabla]]).setFontWeight('bold');
    h.setFrozenRows(1);
  }
  return h;
}

function leerTabla_(libro, tabla) {
  var h = hoja_(libro, tabla);
  var n = h.getLastRow();
  if (n < 2) return [];
  var cols = COLUMNAS[tabla];
  var valores = h.getRange(2, 1, n - 1, cols.length).getDisplayValues();
  return valores.filter(function (f) { return f.some(function (v) { return v !== ''; }); }).map(function (f) {
    var o = {};
    cols.forEach(function (c, i) { o[c] = f[i]; });
    return o;
  });
}

function escribirTabla_(libro, tabla, filas) {
  var h = hoja_(libro, tabla);
  var cols = COLUMNAS[tabla];
  var n = h.getLastRow();
  if (n > 1) h.getRange(2, 1, n - 1, cols.length).clearContent();
  if (!filas.length) return;
  var valores = filas.map(function (o) { return cols.map(function (c) { return o[c] === undefined || o[c] === null ? '' : String(o[c]); }); });
  var rango = h.getRange(2, 1, valores.length, cols.length);
  rango.setNumberFormat('@');
  rango.setValues(valores);
}

/* ---------- puesta en marcha (se ejecutan a mano desde el editor) ---------- */

// Crea la hoja privada con sus pestañas y una clave de organización nueva, que sale en el registro de ejecución.
function preparar() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('HOJA');
  var libro = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.create('Mesas Paso del Ecuador 2027 (privado, no compartir)');
  props.setProperty('HOJA', libro.getId());
  Object.keys(COLUMNAS).forEach(function (t) { hoja_(libro, t); });
  var sobra = libro.getSheetByName('Hoja 1') || libro.getSheetByName('Sheet1');
  if (sobra && libro.getSheets().length > 1) libro.deleteSheet(sobra);
  if (!props.getProperty('ADMIN_HASH')) nuevaClave();
  console.log('Hoja: ' + libro.getUrl());
}

// Genera una clave de organización nueva (invalida la anterior) y la muestra en el registro.
function nuevaClave() {
  var clave = Utilities.getUuid().replace(/-/g, '').slice(0, 20);
  PropertiesService.getScriptProperties().setProperty('ADMIN_HASH', hash_(clave));
  console.log('Clave de organización: ' + clave);
}

// Pide los permisos de correo y hoja la primera vez.
function probarPermisos() {
  console.log('Correos que quedan hoy: ' + MailApp.getRemainingDailyQuota());
  console.log(SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('HOJA')).getName());
}
