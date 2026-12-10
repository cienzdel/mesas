// Pruebas de servidor/api.js sin Google:  node herramientas/pruebas.mjs
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { cargarApi, censoFalso } from './comun.mjs';

const { procesar } = await cargarApi();
const hash = (s) => createHash('sha256').update(String(s)).digest('hex');

function nuevoEntorno() {
  const tablas = { Censo: censoFalso(), Config: [] };
  const correos = [];
  let reloj = Date.parse('2026-12-03T10:00:00Z');
  const E = {
    db: { leer: (t) => structuredClone(tablas[t] || []), escribir: (t, f) => { tablas[t] = structuredClone(f); } },
    correo: (para, asunto, texto) => correos.push({ para, asunto, token: (texto.match(/#t=(\w+)/) || [])[1] }),
    cuotaCorreo: () => 1500,
    aleatorio: () => randomBytes(24).toString('hex'),
    hash, ahora: () => new Date(reloj), adminHash: hash('dev'),
  };
  const api = (q) => JSON.parse(JSON.stringify(procesar(structuredClone(q), E)));
  return { E, tablas, correos, api, avanzar: (h) => { reloj += h * 3600000; } };
}

let n = 0;
function prueba(nombre, fn) { fn(); n++; console.log('ok', nombre); }

prueba('pedir enlace: misma respuesta dentro y fuera del censo, y sólo escribe al censo', () => {
  const { api, correos } = nuevoEntorno();
  const a = api({ accion: 'pedirEnlace', correo: '900001' });
  const b = api({ accion: 'pedirEnlace', correo: '123456@unizar.es' });
  assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort());
  assert.equal(correos.length, 1);
  assert.equal(correos[0].para, '900001@unizar.es');
  assert.ok(!JSON.stringify(a).includes('Lucía'));
});

prueba('límite de envíos por correo', () => {
  const { api, correos } = nuevoEntorno();
  for (let i = 0; i < 10; i++) api({ accion: 'pedirEnlace', correo: '900001' });
  assert.equal(correos.length, 6);
});

function conMesa(modalidad = 'completa') {
  const ctx = nuevoEntorno();
  ctx.api({ accion: 'pedirEnlace', correo: '900001' });
  const t = ctx.correos.at(-1).token;
  const acc = ctx.api({ accion: 'yo', t });
  assert.equal(acc.vista, 'acceso');
  const extra = modalidad === 'reducida' ? { preferencia: 'carrera', gradoPref: 'Física' } : {};
  const r = ctx.api({ accion: 'crearMesa', t, modalidad, nombre: 'Los de 2º', ...extra });
  assert.equal(r.ok, true, r.error);
  return { ...ctx, t, r };
}

prueba('crear mesa: el responsable entra con el mismo enlace', () => {
  const { api, t, r } = conMesa();
  assert.equal(r.vista, 'persona');
  assert.equal(r.responsable, true);
  assert.equal(r.mesa.total, 1);
  assert.equal(r.mesa.estado, 'faltan');
  assert.equal(api({ accion: 'yo', t }).vista, 'persona');
  assert.equal(api({ accion: 'crearMesa', t, modalidad: 'completa' }).ok, false);
});

prueba('añadir de Ciencias: censo, duplicados y otra mesa', () => {
  const { api, t, correos } = conMesa();
  let r = api({ accion: 'anadirCiencias', t, correo: '900002' });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.mesa.total, 2);
  assert.equal(correos.at(-1).para, '900002@unizar.es');
  assert.match(api({ accion: 'anadirCiencias', t, correo: '900002' }).error, /ya está en tu mesa/);
  assert.match(api({ accion: 'anadirCiencias', t, correo: '555555' }).error, /no está en la lista/);
  // La persona añadida entra con su enlace y no puede crear otra mesa.
  const t2 = correos.at(-1).token;
  const v = api({ accion: 'yo', t: t2 });
  assert.equal(v.responsable, false);
  assert.equal(v.miembros.find((m) => m.yo).nombre.startsWith('Javier'), true);
  assert.equal(v.miembros.some((m) => 'correo' in m), false, 'quien no es responsable no ve correos');
  // Otra persona con mesa propia no puede añadir a 900002.
  api({ accion: 'pedirEnlace', correo: '900003' });
  const t3 = correos.at(-1).token;
  api({ accion: 'crearMesa', t: t3, modalidad: 'completa' });
  assert.match(api({ accion: 'anadirCiencias', t: t3, correo: '900002' }).error, /otra mesa/);
});

prueba('un enlace de acceso antiguo lleva a la mesa a la que te han añadido', () => {
  const { api, t, correos } = conMesa();
  api({ accion: 'pedirEnlace', correo: '900004' });
  const viejo = correos.at(-1).token;
  api({ accion: 'anadirCiencias', t, correo: '900004' });
  const v = api({ accion: 'yo', t: viejo });
  assert.equal(v.vista, 'persona');
  assert.equal(v.mesa.total, 2);
});

prueba('invitados: enlace para el responsable, datos propios y validación', () => {
  const { api, t } = conMesa();
  const r = api({ accion: 'anadirInvitado', t, nombre: 'Andrés', apellidos: 'Pérez Moreno' });
  assert.equal(r.ok, true, r.error);
  const inv = r.miembros.find((m) => m.id === r.nuevo);
  assert.match(inv.enlace, /#t=\w+$/);
  const ti = inv.enlace.split('#t=')[1];
  let v = api({ accion: 'yo', t: ti });
  assert.equal(v.yo.tipo, 'invitado');
  assert.equal(v.miembros.some((m) => m.enlace), false, 'el invitado no ve enlaces de otros');
  assert.match(api({ accion: 'guardarDatos', t: ti, datos: { menuTipo: 'normal', plato: 'Costillar de cerdo BBQ', telefono: '12' } }).error, /teléfono/);
  assert.match(api({ accion: 'guardarDatos', t: ti, datos: { menuTipo: 'normal', plato: 'Pizza', telefono: '600000000' } }).error, /plato/);
  v = api({ accion: 'guardarDatos', t: ti, datos: { nombre: 'Andrés', apellidos: 'Pérez Moreno', menuTipo: 'vegano', plato: 'Cachopo vegano',
    telefono: '+34 600 000 000', alergias: ['Gluten', 'Veneno'], alergiasOtras: 'kiwi', necesidades: 'Silla de ruedas' } });
  assert.equal(v.ok, true, v.error);
  assert.deepEqual(v.yo.alergias, ['Gluten']);
  assert.equal(v.yo.completa, true);
  // El responsable no ve alergias ni necesidades de los demás.
  const resp = api({ accion: 'yo', t });
  assert.ok(!JSON.stringify(resp).includes('kiwi'));
  assert.ok(!JSON.stringify(resp).includes('Silla'));
});

prueba('límites: grupo reducido de 6 y mesa completa de 12', () => {
  const { api, t } = conMesa('reducida');
  for (let i = 0; i < 5; i++) assert.equal(api({ accion: 'anadirInvitado', t, nombre: 'Inv' + i }).ok, true);
  assert.match(api({ accion: 'anadirInvitado', t, nombre: 'Sobra' }).error, /grupo reducido/);
  const c = api({ accion: 'editarMesa', t, modalidad: 'completa' });
  assert.equal(c.mesa.max, 12);
  for (let i = 0; i < 6; i++) api({ accion: 'anadirInvitado', t, nombre: 'Más' + i });
  assert.match(api({ accion: 'anadirInvitado', t, nombre: 'Trece' }).error, /llena/);
  assert.match(api({ accion: 'editarMesa', t, modalidad: 'reducida', preferencia: 'igual' }).error, /como máximo/);
});

prueba('quitar: el de Ciencias recupera un enlace de acceso; el invitado pierde el suyo', () => {
  const { api, t, correos } = conMesa();
  let r = api({ accion: 'anadirCiencias', t, correo: '900005' });
  const t5 = correos.at(-1).token;
  const id5 = r.miembros.find((m) => m.correo === '900005@unizar.es').id;
  r = api({ accion: 'anadirInvitado', t, nombre: 'Nuria' });
  const inv = r.miembros.find((m) => m.id === r.nuevo);
  api({ accion: 'quitarPersona', t, id: id5 });
  api({ accion: 'quitarPersona', t, id: inv.id });
  assert.equal(api({ accion: 'yo', t: t5 }).vista, 'acceso');
  assert.equal(api({ accion: 'yo', t: inv.enlace.split('#t=')[1] }).ok, false);
  assert.match(api({ accion: 'quitarPersona', t, id: r.yo.id }).error, /No puedes quitarte/);
});

prueba('sólo el responsable cambia la mesa', () => {
  const { api, t, correos } = conMesa();
  api({ accion: 'anadirCiencias', t, correo: '900006' });
  const t6 = correos.at(-1).token;
  assert.match(api({ accion: 'anadirInvitado', t: t6, nombre: 'X' }).error, /Sólo quien creó/);
});

prueba('plazo cerrado: se puede ver, no cambiar', () => {
  const { api, t } = conMesa();
  api({ accion: 'adminConfig', clave: 'dev', plazo: '2026-12-04T00:00:00+01:00' });
  assert.equal(api({ accion: 'anadirInvitado', t, nombre: 'A' }).ok, true);
  const ctx = conMesa();
  ctx.api({ accion: 'adminConfig', clave: 'dev', abierto: false });
  assert.match(ctx.api({ accion: 'anadirInvitado', t: ctx.t, nombre: 'A' }).error, /plazo/);
  assert.equal(ctx.api({ accion: 'yo', t: ctx.t }).ok, true);
});

prueba('administración: clave, número de mesa y 13', () => {
  const { api, t } = conMesa();
  assert.equal(api({ accion: 'admin', clave: 'mal' }).ok, false);
  let a = api({ accion: 'admin', clave: 'dev' });
  assert.equal(a.mesas.length, 1);
  assert.equal(a.censo, 40);
  a = api({ accion: 'adminMesa', clave: 'dev', id: a.mesas[0].id, numero: '7', max13: true });
  assert.equal(a.mesas[0].numero, '7');
  assert.equal(a.mesas[0].max, 13);
  assert.equal(api({ accion: 'yo', t }).mesa.max, 13);
});

prueba('administración: grupo reducido de 7 con permiso', () => {
  const { api, t } = conMesa('reducida');
  let a = api({ accion: 'admin', clave: 'dev' });
  assert.equal(a.mesas[0].max, 6);
  for (let i = 1; i <= 5; i++) assert.equal(api({ accion: 'anadirInvitado', t, nombre: 'Inv' + i, apellidos: 'Prueba' }).ok, true);
  assert.match(api({ accion: 'anadirInvitado', t, nombre: 'Inv6', apellidos: 'Prueba' }).error, /6 personas como máximo/);
  a = api({ accion: 'adminMesa', clave: 'dev', id: a.mesas[0].id, max13: true });
  assert.equal(a.mesas[0].max, 7);
  assert.equal(api({ accion: 'anadirInvitado', t, nombre: 'Inv6', apellidos: 'Prueba' }).ok, true);
  assert.match(api({ accion: 'anadirInvitado', t, nombre: 'Inv7', apellidos: 'Prueba' }).error, /7 personas como máximo/);
});

prueba('ninguna respuesta pública devuelve el censo', () => {
  const { api } = nuevoEntorno();
  const p = JSON.stringify(api({ accion: 'publico' }));
  assert.ok(!p.includes('@unizar.es') || p.includes('cienzdel@unizar.es'));
  assert.ok(!p.includes('900001'));
  assert.equal(api({ accion: 'cargarCenso', filas: [] }).ok, false);
});

prueba('subir el censo actualiza la carrera de quien ya está apuntado', () => {
  const { api, tablas } = conMesa();
  const filas = tablas.Censo.map((c) => (c.correo === '900001@unizar.es' ? { ...c, grado: 'FisMat' } : c));
  const r = api({ accion: 'cargarCenso', clave: 'dev', filas });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.personasActualizadas, 1);
  assert.equal(tablas.Personas.find((p) => p.correo === '900001@unizar.es').grado, 'FisMat');
});

prueba('el responsable que se queda solo puede borrar la mesa', () => {
  const { api, t } = conMesa();
  const r = api({ accion: 'borrarMesa', t });
  assert.equal(r.vista, 'acceso');
  assert.equal(api({ accion: 'admin', clave: 'dev' }).mesas.length, 0);
});

console.log(`\n${n} pruebas superadas`);
