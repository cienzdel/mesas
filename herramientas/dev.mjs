// Servidor de pruebas en local: sirve la web y emula el Apps Script con servidor/api.js.
// Datos en memoria (con un censo inventado), correos impresos en la consola y en GET /__correos.
//
//   node herramientas/dev.mjs [puerto]        -> http://localhost:8787  (clave de organización: dev)
//
// La web detecta localhost y llama a /api en vez de al Apps Script.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createHash, randomBytes } from 'node:crypto';
import { join, extname, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarApi, censoFalso } from './comun.mjs';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const puerto = Number(process.argv[2]) || 8787;
const { procesar } = await cargarApi();

let tablas = { Censo: censoFalso(), Config: [] };
const correos = [];
const hash = (s) => createHash('sha256').update(String(s)).digest('hex');
const E = {
  db: {
    leer: (t) => JSON.parse(JSON.stringify(tablas[t] || [])),
    escribir: (t, filas) => { tablas[t] = JSON.parse(JSON.stringify(filas)); },
  },
  correo: (para, asunto, texto) => {
    const url = (texto.match(/https?:\/\/\S+#t=\w+/) || [''])[0].replace(/^https:\/\/cienzdel\.github\.io\/mesas\//, `http://localhost:${puerto}/`);
    correos.push({ para, asunto, url, fecha: new Date().toISOString() });
    console.log(`\n[correo] ${para} · ${asunto}\n         ${url}`);
  },
  cuotaCorreo: () => 1500 - correos.length,
  aleatorio: () => randomBytes(24).toString('hex'),
  hash,
  ahora: () => new Date(),
  adminHash: hash('dev'),
};

const tipos = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.png': 'image/png' };

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://local');
  if (req.method === 'POST' && url.pathname === '/api') {
    let cuerpo = '';
    for await (const trozo of req) cuerpo += trozo;
    let r;
    try { r = procesar(JSON.parse(cuerpo), E); } catch (e) { console.error(e); r = { ok: false, error: 'Error del servidor de pruebas.' }; }
    await new Promise((ok) => setTimeout(ok, 250)); // latencia parecida a la de Apps Script
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify(r));
  }
  if (url.pathname === '/__correos') {
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify(correos));
  }
  if (url.pathname === '/__reiniciar') {
    tablas = { Censo: censoFalso(), Config: [] }; correos.length = 0;
    res.writeHead(204); return res.end();
  }
  if (url.pathname === '/__censo') {
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify(tablas.Censo.slice(0, 12)));
  }
  let ruta = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
  if (!ruta || ruta.endsWith('\\') || ruta.endsWith('/')) ruta += 'index.html';
  if (ruta.startsWith('..') || /^(servidor|herramientas|\.git)/.test(ruta)) { res.writeHead(404); return res.end(); }
  try {
    const datos = await readFile(join(raiz, ruta));
    res.writeHead(200, { 'content-type': tipos[extname(ruta)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(datos);
  } catch { res.writeHead(404); res.end('No encontrado'); }
}).listen(puerto, () => console.log(`Mesas en local: http://localhost:${puerto}  (clave de organización: dev)`));
