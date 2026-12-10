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

// Crea una mesa con el NIP dado y la llena hasta n personas (de la lista desde desde, y si no hay más, invitados).
function montar(ctx, nip, modalidad, n, extra = {}, desde = null) {
  ctx.api({ accion: 'pedirEnlace', correo: String(nip) });
  const t = ctx.correos.at(-1).token;
  const r = ctx.api({ accion: 'crearMesa', t, modalidad, ...extra });
  assert.equal(r.ok, true, r.error);
  for (let i = 1; i < n; i++) {
    const x = desde ? ctx.api({ accion: 'anadirCiencias', t, correo: String(desde + i - 1) })
      : ctx.api({ accion: 'anadirInvitado', t, nombre: 'Inv' + nip + '_' + i, apellidos: 'Prueba' });
    assert.equal(x.ok, true, x.error);
  }
  return t;
}

prueba('propuesta: una mesa completa de 9 se completa con un grupo reducido', () => {
  const ctx = nuevoEntorno();
  montar(ctx, 900001, 'completa', 9);                                                        // Física, 9
  montar(ctx, 900007, 'reducida', 3, { preferencia: 'carrera', gradoPref: 'Física' });      // 3, quiere Física
  montar(ctx, 900002, 'reducida', 2, { preferencia: 'carrera', gradoPref: 'Matemáticas' }); // 2, quiere Mates
  const a = ctx.api({ accion: 'admin', clave: 'dev' });
  const anf = a.propuesta.find((x) => x.anfitriona);
  assert.ok(anf, 'la mesa de 9 entra como anfitriona');
  assert.equal(anf.total, 12);
  assert.equal(anf.grupos.length, 1);
  assert.equal(anf.grupos[0].total, 3);
  assert.ok(a.propuesta.some((x) => !x.anfitriona && x.total === 2 && !x.llega));
  // Aplicarla: mismo número para las dos.
  const ids = anf.anfitriona.ids.concat(anf.grupos.map((g) => g.id));
  const r = ctx.api({ accion: 'adminJuntar', clave: 'dev', ids });
  assert.equal(r.ok, true, r.error);
  const numeros = new Set(r.mesas.filter((m) => ids.includes(m.id)).map((m) => m.numero));
  assert.deepEqual([...numeros], ['1']);
  assert.ok(!r.propuesta.some((x) => x.anfitriona), 'ya no falta nadie en esa mesa');
});

prueba('propuesta: una mesa de 8 con número propio vuelve al cómputo', () => {
  const ctx = nuevoEntorno();
  montar(ctx, 900001, 'completa', 8);
  montar(ctx, 900008, 'reducida', 2, { preferencia: 'igual' });
  let a = ctx.api({ accion: 'admin', clave: 'dev' });
  const ocho = a.mesas.find((m) => m.total === 8);
  ctx.api({ accion: 'adminMesa', clave: 'dev', id: ocho.id, numero: '5' });
  a = ctx.api({ accion: 'admin', clave: 'dev' });
  const anf = a.propuesta.find((x) => x.anfitriona);
  assert.equal(anf.numero, '5');
  assert.equal(anf.total, 10);
  const r = ctx.api({ accion: 'adminJuntar', clave: 'dev', ids: anf.anfitriona.ids.concat(anf.grupos.map((g) => g.id)) });
  assert.equal(r.numero, '5');
});

prueba('propuesta: una mesa completa que aún se está montando no se completa', () => {
  const ctx = nuevoEntorno();
  montar(ctx, 900001, 'completa', 3);
  montar(ctx, 900008, 'reducida', 4, { preferencia: 'igual' });
  const a = ctx.api({ accion: 'admin', clave: 'dev' });
  assert.ok(!a.propuesta.some((x) => x.anfitriona));
});

prueba('recordatorios de la organización: a la persona y al responsable por sus invitados', () => {
  const ctx = nuevoEntorno();
  montar(ctx, 900001, 'completa', 3, {}, 900002);       // responsable + 900002 + 900003, nadie con datos
  const t2 = montar(ctx, 900010, 'reducida', 2, { preferencia: 'igual' }); // responsable + 1 invitado
  ctx.api({ accion: 'guardarDatos', t: t2, datos: { menuTipo: 'normal', plato: 'Lubina al horno', telefono: '600000000' } });
  let a = ctx.api({ accion: 'admin', clave: 'dev' });
  assert.equal(a.recordatorios.total, 4); // 3 de la primera mesa + el responsable de la segunda por su invitado
  const invitado = a.mesas.flatMap((m) => m.personas).find((p) => p.tipo === 'invitado');
  const antes = ctx.correos.length;
  const r = ctx.api({ accion: 'adminRecordar', clave: 'dev', ids: [invitado.id] });
  assert.equal(r.ok, true, r.error);
  assert.equal(ctx.correos.length, antes + 1);
  assert.equal(ctx.correos.at(-1).para, '900010@unizar.es');
  assert.match(ctx.correos.at(-1).asunto, /^Recordatorio de la organización: faltan datos en tu mesa/);
  // Todos: el responsable de la segunda ya está recordado; quedan 3.
  const todos = ctx.api({ accion: 'adminRecordar', clave: 'dev', todos: true });
  assert.equal(todos.enviados, 3);
  assert.equal(todos.quedan, 0);
  assert.match(ctx.correos.at(-1).asunto, /falta tu menú/);
  assert.equal(ctx.api({ accion: 'adminRecordar', clave: 'dev', todos: true }).enviados, 0);
  a = ctx.api({ accion: 'admin', clave: 'dev' });
  assert.equal(a.recordatorios.sinRecordar, 0);
  ctx.avanzar(21);
  assert.equal(ctx.api({ accion: 'admin', clave: 'dev' }).recordatorios.sinRecordar, 4);
  // El enlace del recordatorio vale.
  assert.equal(ctx.api({ accion: 'yo', t: ctx.correos.at(-1).token }).vista, 'persona');
});

prueba('recordar a todos va por tandas', () => {
  const ctx = nuevoEntorno();
  montar(ctx, 900001, 'completa', 12, {}, 900002);
  montar(ctx, 900013, 'completa', 10, {}, 900014);
  const r1 = ctx.api({ accion: 'adminRecordar', clave: 'dev', todos: true });
  assert.equal(r1.enviados, 15);
  assert.equal(r1.quedan, 7);
  const r2 = ctx.api({ accion: 'adminRecordar', clave: 'dev', todos: true });
  assert.equal(r2.enviados, 7);
  assert.equal(r2.quedan, 0);
});

prueba('estado público: apagado, instantánea y automático, sin datos personales', () => {
  const ctx = nuevoEntorno();
  const t = montar(ctx, 900001, 'completa', 9, {}, 900002);
  montar(ctx, 900020, 'reducida', 2, { preferencia: 'carrera', gradoPref: 'Física' });
  ctx.api({ accion: 'guardarDatos', t, datos: { menuTipo: 'normal', plato: 'Lubina al horno', telefono: '600123456', alergias: ['Gluten'], alergiasOtras: 'kiwi' } });
  assert.deepEqual(ctx.api({ accion: 'estadoPublico' }), { activo: false, ok: true });
  const todos = ['cifras', 'mesas', 'propuesta', 'menus', 'alergias'];
  assert.equal(ctx.api({ accion: 'adminPublico', clave: 'dev', modo: 'instantanea', bloques: todos }).ok, true);
  const e = ctx.api({ accion: 'estadoPublico' });
  assert.equal(e.activo, true);
  assert.equal(e.datos.cifras.personas, 11);
  assert.equal(e.datos.mesas.length, 2);
  assert.deepEqual(e.datos.mesas[0].composicion.map((c) => c.grado).sort(), ['Biotecnología', 'Física', 'Geología', 'Matemáticas', 'Química', 'Óptica y Optometría'].sort());
  assert.equal(e.datos.menus.filas.find((f) => f.plato === 'Lubina al horno').n, 1);
  assert.deepEqual(e.datos.alergias.filas, [{ alergeno: 'Gluten', n: 1 }]);
  assert.equal(e.datos.propuesta[0].total, 11);
  const s = JSON.stringify(e);
  for (const prohibido of ['unizar.es', '900001', 'Lucía', 'Martín', '600123456', 'kiwi', ctx.tablas.Mesas[0].id]) assert.ok(!s.includes(prohibido), prohibido);
  // La instantánea no cambia sola; el modo automático sí.
  montar(ctx, 900030, 'reducida', 1, { preferencia: 'igual' });
  assert.equal(ctx.api({ accion: 'estadoPublico' }).datos.cifras.personas, 11);
  ctx.api({ accion: 'adminPublico', clave: 'dev', modo: 'auto', bloques: ['cifras'] });
  const auto = ctx.api({ accion: 'estadoPublico' });
  assert.equal(auto.datos.cifras.personas, 12);
  assert.equal(auto.datos.mesas, undefined);
  assert.equal(ctx.api({ accion: 'adminPublico', clave: 'mal', modo: 'no', bloques: [] }).ok, false);
  ctx.api({ accion: 'adminPublico', clave: 'dev', modo: 'no', bloques: ['cifras'] });
  assert.equal(ctx.api({ accion: 'estadoPublico' }).activo, false);
});

console.log(`\n${n} pruebas superadas`);
