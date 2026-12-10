/* Mesas y menús del Paso del Ecuador: lógica del servidor.
 *
 * Código común a Apps Script (producción) y a herramientas/dev.mjs (pruebas en local).
 * No usa ninguna API de Google: todo lo que toca el exterior llega en el entorno E.
 *
 *   E.db.leer(tabla)            -> copia de las filas (objetos con las columnas de COLUMNAS)
 *   E.db.escribir(tabla, filas) -> sustituye la tabla entera
 *   E.correo(para, asunto, texto, html)
 *   E.cuotaCorreo()             -> correos que quedan hoy
 *   E.aleatorio()               -> cadena aleatoria larga (enlaces)
 *   E.hash(texto)               -> SHA-256 en hexadecimal
 *   E.ahora()                   -> Date
 *   E.adminHash                 -> SHA-256 de la clave de administración
 *
 * Toda petición es { accion, ...datos } y toda respuesta { ok: true, ... } u { ok: false, error }.
 */

var COLUMNAS = {
  Mesas: ['id', 'nombre', 'modalidad', 'preferencia', 'gradoPref', 'responsableId', 'numero', 'notas', 'max13', 'creada', 'actualizada'],
  Personas: ['id', 'mesaId', 'tipo', 'correo', 'nombre', 'apellidos', 'grado', 'curso', 'grupo', 'menuTipo', 'plato',
    'alergias', 'alergiasOtras', 'necesidades', 'telefono', 'completa', 'enlaceInvitado', 'creada', 'actualizada'],
  Enlaces: ['hash', 'tipo', 'ref', 'creado'],
  Envios: ['correo', 'fecha', 'motivo'],
  Censo: ['correo', 'nip', 'nombre', 'apellidos', 'grado', 'curso', 'grupo'],
  Config: ['clave', 'valor'],
};

var MODALIDADES = {
  completa: { min: 10, max: 12 },
  reducida: { min: 1, max: 6 },
};

var PREFERENCIAS = ['carrera', 'facultad', 'igual'];

var ALERGENOS = ['Gluten', 'Crustáceos', 'Huevo', 'Pescado', 'Cacahuete', 'Soja', 'Leche y lactosa',
  'Frutos de cáscara', 'Apio', 'Mostaza', 'Sésamo', 'Sulfitos', 'Altramuces', 'Moluscos'];

var GRADOS = ['Biotecnología', 'Física', 'Geología', 'Matemáticas', 'Óptica y Optometría', 'Química', 'FisMat'];

var MENUS_POR_DEFECTO = {
  "tipos": [
    {
      "id": "normal",
      "nombre": "Normal",
      "platos": [
        "Costillar de cerdo BBQ",
        "Lubina al horno"
      ],
      "detalle": "Copa de cava de bienvenida. Centros de mesa: mollete de langostinos y kimchi, rulo de cabra empanado con mermelada de tomate, croqueta cremosa de jamón y patatas revolconas con crispy bacon y cheddar. Entrante: canelón de pollo trufado con crema de boletus. Principal: costillar de cerdo BBQ con patatas a lo pobre, o lubina al horno con verduras de temporada salteadas. Postre: cremoso de lima y menta o cremoso tropical de mango y coco, el mismo para todos."
    },
    {
      "id": "vegano",
      "nombre": "Vegano",
      "platos": [
        "Cachopo vegano"
      ],
      "detalle": "Copa de cava de bienvenida. Centros de mesa: mini pita de green tuna, bao de pulled chicken, samosas de verduras y curry y tequeño de queso con mermelada de pimiento rojo. Entrante: moussaka vegetal con salsa de tomate. Principal: cachopo vegano con patatas. Postre: mochi de pistacho."
    },
    {
      "id": "halal",
      "nombre": "Halal",
      "platos": [
        "Lubina al horno"
      ],
      "detalle": "El menú normal con lubina al horno de plato principal. Se lo indicamos así al restaurante."
    }
  ]
};

var EVENTO_POR_DEFECTO = {
  nombre: 'Paso del Ecuador',
  fecha: '2027-02-20',
  lugar: 'Hábitat Sella',
};

var URL_BASE_POR_DEFECTO = 'https://cienzdel.github.io/mesas/';

var LIMITE_ENVIOS_DIA = 6;      // correos a una misma dirección en 24 h
var RESERVA_CUOTA = 20;         // correos que se guardan para la organización

/* ---------- utilidades ---------- */

function Fallo(mensaje) { this.mensaje = mensaje; }
function fallo(mensaje) { throw new Fallo(mensaje); }

function texto(v, max) {
  var s = (v === undefined || v === null) ? '' : String(v);
  s = s.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return s.slice(0, max || 200);
}

function normalizarCorreo(v) {
  var s = texto(v, 120).toLowerCase().replace(/\s/g, '');
  if (/^\d{5,7}$/.test(s)) return s + '@unizar.es';
  if (/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(s)) return s;
  return '';
}

function iso(d) { return d.toISOString(); }

function horasDesde(fechaIso, ahora) {
  var t = Date.parse(fechaIso);
  return isNaN(t) ? Infinity : (ahora.getTime() - t) / 3600000;
}

function nuevoId(prefijo, E) { return prefijo + E.aleatorio().slice(0, 10); }

function nombreCompleto(p) { return [p.nombre, p.apellidos].filter(Boolean).join(' '); }

function lista(s) { return s ? String(s).split(';').map(function (x) { return x.trim(); }).filter(Boolean) : []; }

/* ---------- acceso a datos con caché por petición ---------- */

function Datos(E) {
  this.E = E;
  this.cache = {};
  this.sucias = {};
}
Datos.prototype.t = function (tabla) {
  if (!this.cache[tabla]) this.cache[tabla] = this.E.db.leer(tabla);
  return this.cache[tabla];
};
Datos.prototype.marcar = function (tabla) { this.sucias[tabla] = true; };
Datos.prototype.poner = function (tabla, filas) { this.cache[tabla] = filas; this.sucias[tabla] = true; };
Datos.prototype.volcar = function () {
  for (var tabla in this.sucias) this.E.db.escribir(tabla, this.cache[tabla]);
  this.sucias = {};
};

Datos.prototype.config = function () {
  var c = {};
  this.t('Config').forEach(function (f) { c[f.clave] = f.valor; });
  var menus = MENUS_POR_DEFECTO, evento = EVENTO_POR_DEFECTO;
  try { if (c.menus) menus = JSON.parse(c.menus); } catch (e) { /* se queda el de por defecto */ }
  try { if (c.evento) evento = JSON.parse(c.evento); } catch (e) { /* idem */ }
  return {
    abierto: c.abierto !== 'no',
    plazo: c.plazo || '',
    menus: menus,
    evento: evento,
    urlBase: c.urlBase || URL_BASE_POR_DEFECTO,
    contacto: c.contacto || 'cienzdel@unizar.es',
  };
};
Datos.prototype.ponerConfig = function (clave, valor) {
  var filas = this.t('Config');
  var f = filas.filter(function (x) { return x.clave === clave; })[0];
  if (f) f.valor = valor; else filas.push({ clave: clave, valor: valor });
  this.marcar('Config');
};

Datos.prototype.censo = function (correo) {
  return this.t('Censo').filter(function (c) { return c.correo === correo; })[0] || null;
};
Datos.prototype.persona = function (id) {
  return this.t('Personas').filter(function (p) { return p.id === id; })[0] || null;
};
Datos.prototype.personaPorCorreo = function (correo) {
  return this.t('Personas').filter(function (p) { return p.tipo === 'ciencias' && p.correo === correo; })[0] || null;
};
Datos.prototype.mesa = function (id) {
  return this.t('Mesas').filter(function (m) { return m.id === id; })[0] || null;
};
Datos.prototype.miembros = function (mesaId) {
  return this.t('Personas').filter(function (p) { return p.mesaId === mesaId; });
};

/* ---------- enlaces ---------- */

function crearEnlace(D, tipo, ref) {
  var token = D.E.aleatorio();
  D.t('Enlaces').push({ hash: D.E.hash(token), tipo: tipo, ref: ref, creado: iso(D.E.ahora()) });
  D.marcar('Enlaces');
  return token;
}

function urlEnlace(D, token) { return D.config().urlBase + '#t=' + token; }

// Los enlaces de acceso de un correo pasan a apuntar a su persona (y al revés al quitarla).
function reasignarEnlaces(D, deTipo, deRef, aTipo, aRef) {
  var cambia = false;
  D.t('Enlaces').forEach(function (e) {
    if (e.tipo === deTipo && e.ref === deRef) { e.tipo = aTipo; e.ref = aRef; cambia = true; }
  });
  if (cambia) D.marcar('Enlaces');
}

function borrarEnlaces(D, tipo, ref) {
  var antes = D.t('Enlaces').length;
  var quedan = D.t('Enlaces').filter(function (e) { return !(e.tipo === tipo && e.ref === ref); });
  if (quedan.length !== antes) D.poner('Enlaces', quedan);
}

// Devuelve { persona } o { acceso: filaCenso } para un token, o falla.
function identificar(D, token) {
  token = texto(token, 200);
  if (!token) fallo('Falta el enlace. Pide uno nuevo con tu correo.');
  var h = D.E.hash(token);
  var e = D.t('Enlaces').filter(function (x) { return x.hash === h; })[0];
  if (!e) fallo('Este enlace ya no vale. Pide uno nuevo con tu correo de Unizar.');
  if (e.tipo === 'persona') {
    var p = D.persona(e.ref);
    if (!p) fallo('Este enlace ya no vale. Pide uno nuevo con tu correo de Unizar.');
    return { persona: p };
  }
  // Enlace de acceso: si mientras tanto alguien le ha añadido a una mesa, pasa a esa persona.
  var ya = D.personaPorCorreo(e.ref);
  if (ya) { reasignarEnlaces(D, 'acceso', e.ref, 'persona', ya.id); return { persona: ya }; }
  var c = D.censo(e.ref);
  if (!c) fallo('Tu correo ya no figura en la lista del Paso del Ecuador. Escríbenos a cienzdel@unizar.es.');
  return { acceso: c };
}

/* ---------- reglas de mesa ---------- */

function limites(mesa) {
  var l = MODALIDADES[mesa.modalidad] || MODALIDADES.completa;
  // max13 = plaza extra aprobada a mano por la organización: 13 en mesa completa, 7 en grupo reducido.
  var max = l.max + (mesa.max13 === 'si' ? 1 : 0);
  return { min: l.min, max: max };
}

function resumenMesa(D, mesa) {
  var ms = D.miembros(mesa.id);
  var l = limites(mesa);
  var completas = ms.filter(function (p) { return p.completa === 'si'; }).length;
  var invitados = ms.filter(function (p) { return p.tipo === 'invitado'; }).length;
  var estado = ms.length < l.min ? 'faltan' : (ms.length > l.max ? 'sobran' : (completas < ms.length ? 'pendientes' : 'lista'));
  return {
    id: mesa.id, nombre: mesa.nombre, modalidad: mesa.modalidad, preferencia: mesa.preferencia, gradoPref: mesa.gradoPref,
    numero: mesa.numero, min: l.min, max: l.max, total: ms.length, invitados: invitados, ciencias: ms.length - invitados,
    completas: completas, estado: estado,
  };
}

function abierto(D) {
  var c = D.config();
  if (!c.abierto) return false;
  if (c.plazo && D.E.ahora().getTime() > Date.parse(c.plazo)) return false;
  return true;
}

function exigirAbierto(D) {
  if (!abierto(D)) fallo('El plazo para cambiar las mesas está cerrado. Si necesitas algo, escríbenos a ' + D.config().contacto + '.');
}

/* ---------- correo ---------- */

function puedeEnviar(D, correo) {
  var ahora = D.E.ahora();
  var recientes = D.t('Envios').filter(function (x) { return x.correo === correo && horasDesde(x.fecha, ahora) < 24; });
  if (recientes.length >= LIMITE_ENVIOS_DIA) return false;
  if (D.E.cuotaCorreo() <= RESERVA_CUOTA) fallo('Hoy ya se han enviado demasiados correos. Vuelve a intentarlo mañana o escríbenos a cienzdel@unizar.es.');
  return true;
}

function registrarEnvio(D, correo, motivo) {
  var ahora = D.E.ahora();
  // Se guardan sólo los de las últimas 48 h: es para limitar, no un registro.
  var filas = D.t('Envios').filter(function (x) { return horasDesde(x.fecha, ahora) < 48; });
  filas.push({ correo: correo, fecha: iso(ahora), motivo: motivo });
  D.poner('Envios', filas);
}

function escaparHtml(s) {
  return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
}

function fechaEvento(c) {
  var meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var p = String(c.evento.fecha || '').split('-');
  return p.length === 3 ? (+p[2]) + ' de ' + meses[+p[1] - 1] : '';
}

function correoEnlace(D, para, asunto, parrafos, url, boton) {
  var pie = 'Consejo de Estudiantes de la Facultad de Ciencias · Universidad de Zaragoza';
  var textoPlano = parrafos.join('\n\n') + '\n\n' + boton + ': ' + url +
    '\n\nEl enlace es personal: no lo reenvíes. Si no esperabas este correo, ignóralo.\n\n' + pie;
  var html = '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1d2230;max-width:560px">' +
    parrafos.map(function (p) { return '<p style="margin:0 0 14px">' + escaparHtml(p) + '</p>'; }).join('') +
    '<p style="margin:20px 0"><a href="' + escaparHtml(url) + '" style="display:inline-block;background:#122562;color:#ffffff;' +
    'text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold">' + escaparHtml(boton) + '</a></p>' +
    '<p style="margin:0 0 14px;font-size:13px;color:#5b6274">Si el botón no funciona, copia esta dirección en el navegador:<br>' +
    escaparHtml(url) + '</p>' +
    '<p style="margin:0 0 14px;font-size:13px;color:#5b6274">El enlace es personal: no lo reenvíes. Si no esperabas este correo, ignóralo.</p>' +
    '<p style="margin:24px 0 0;font-size:12px;color:#5b6274">' + escaparHtml(pie) + '</p></div>';
  D.E.correo(para, asunto, textoPlano, html);
}

/* ---------- vistas ---------- */

function vistaPublica(D) {
  var c = D.config();
  return {
    evento: c.evento, abierto: abierto(D), plazo: c.plazo, menus: c.menus, alergenos: ALERGENOS, grados: GRADOS,
    modalidades: MODALIDADES, contacto: c.contacto,
  };
}

function vistaPersona(D, p) {
  var mesa = D.mesa(p.mesaId);
  if (!mesa) fallo('Tu mesa ya no existe. Pide un enlace nuevo con tu correo.');
  var esResp = mesa.responsableId === p.id;
  var miembros = D.miembros(mesa.id).map(function (m) {
    var v = {
      id: m.id, tipo: m.tipo, nombre: nombreCompleto(m), grado: m.tipo === 'ciencias' ? m.grado : '',
      completa: m.completa === 'si', responsable: m.id === mesa.responsableId, yo: m.id === p.id,
    };
    if (esResp && m.tipo === 'invitado' && m.enlaceInvitado) v.enlace = urlEnlace(D, m.enlaceInvitado);
    if (esResp && m.tipo === 'ciencias') v.correo = m.correo;
    return v;
  });
  return {
    vista: 'persona',
    yo: {
      id: p.id, tipo: p.tipo, nombre: p.nombre, apellidos: p.apellidos, grado: p.grado, correo: p.tipo === 'ciencias' ? p.correo : '',
      menuTipo: p.menuTipo, plato: p.plato, alergias: lista(p.alergias), alergiasOtras: p.alergiasOtras,
      necesidades: p.necesidades, telefono: p.telefono, completa: p.completa === 'si',
    },
    responsable: esResp,
    mesa: resumenMesa(D, mesa),
    miembros: miembros,
    nombreResponsable: nombreCompleto(D.persona(mesa.responsableId) || {}),
    publico: vistaPublica(D),
  };
}

function vistaAcceso(D, c) {
  return { vista: 'acceso', censo: { nombre: c.nombre, apellidos: c.apellidos, grado: c.grado, correo: c.correo }, publico: vistaPublica(D) };
}

/* ---------- acciones públicas ---------- */

var acciones = {};

acciones.publico = function (D) { return vistaPublica(D); };

acciones.pedirEnlace = function (D, q) {
  var correo = normalizarCorreo(q.correo);
  if (!correo) fallo('Escribe tu correo de Unizar (por ejemplo, 812345@unizar.es) o tu NIP.');
  // La respuesta es la misma esté o no en la lista, para no revelar quién está.
  var respuesta = { correo: correo };
  var c = D.censo(correo);
  if (!c) return respuesta;
  if (!puedeEnviar(D, correo)) return respuesta;
  var cfg = D.config();
  var p = D.personaPorCorreo(correo);
  var token, parrafos, boton;
  if (p) {
    token = crearEnlace(D, 'persona', p.id);
    parrafos = ['Hola, ' + c.nombre + ':', 'Aquí tienes tu enlace para ver tu mesa del ' + cfg.evento.nombre +
      ' y cambiar tu menú, tus alergias o tu teléfono.'];
    boton = 'Ver mi mesa';
  } else {
    token = crearEnlace(D, 'acceso', correo);
    parrafos = ['Hola, ' + c.nombre + ':', 'Con este enlace puedes crear tu mesa para la cena del ' + cfg.evento.nombre +
      ' (' + fechaEvento(cfg) + ', ' + cfg.evento.lugar + '). Si alguien de tu grupo ya la ha creado, pídele que te añada con tu correo de Unizar: te llegará otro correo.'];
    boton = 'Crear mi mesa';
  }
  correoEnlace(D, correo, 'Tu enlace para las mesas del ' + cfg.evento.nombre, parrafos, urlEnlace(D, token), boton);
  registrarEnvio(D, correo, p ? 'persona' : 'acceso');
  return respuesta;
};

acciones.yo = function (D, q) {
  var who = identificar(D, q.t);
  return who.persona ? vistaPersona(D, who.persona) : vistaAcceso(D, who.acceso);
};

function datosMesa(q, actual) {
  var modalidad = MODALIDADES[q.modalidad] ? q.modalidad : '';
  if (!modalidad) fallo('Elige si sois una mesa completa o un grupo reducido.');
  var preferencia = '', gradoPref = '';
  if (modalidad === 'reducida') {
    preferencia = PREFERENCIAS.indexOf(q.preferencia) >= 0 ? q.preferencia : '';
    if (!preferencia) fallo('Dinos con quién preferís compartir la mesa.');
    if (preferencia === 'carrera') {
      gradoPref = GRADOS.indexOf(q.gradoPref) >= 0 ? q.gradoPref : '';
      if (!gradoPref) fallo('Elige la carrera con la que preferís sentaros.');
    }
  }
  return { modalidad: modalidad, preferencia: preferencia, gradoPref: gradoPref, nombre: texto(q.nombre, 60) || (actual ? actual.nombre : '') };
}

acciones.crearMesa = function (D, q) {
  exigirAbierto(D);
  var who = identificar(D, q.t);
  if (who.persona) fallo('Ya estás en una mesa. Si quieres cambiarte, pide a quien la creó que te quite.');
  var c = who.acceso;
  var dm = datosMesa(q);
  var ahora = iso(D.E.ahora());
  var mesa = {
    id: nuevoId('m', D.E), nombre: dm.nombre, modalidad: dm.modalidad, preferencia: dm.preferencia, gradoPref: dm.gradoPref,
    responsableId: '', numero: '', notas: '', max13: '', creada: ahora, actualizada: ahora,
  };
  var p = nuevaPersonaCiencias(D, c, mesa.id);
  mesa.responsableId = p.id;
  D.t('Mesas').push(mesa); D.marcar('Mesas');
  reasignarEnlaces(D, 'acceso', c.correo, 'persona', p.id);
  return vistaPersona(D, p);
};

function nuevaPersonaCiencias(D, c, mesaId) {
  var ahora = iso(D.E.ahora());
  var p = {
    id: nuevoId('p', D.E), mesaId: mesaId, tipo: 'ciencias', correo: c.correo, nombre: c.nombre, apellidos: c.apellidos,
    grado: c.grado, curso: c.curso, grupo: c.grupo, menuTipo: '', plato: '', alergias: '', alergiasOtras: '', necesidades: '',
    telefono: '', completa: '', enlaceInvitado: '', creada: ahora, actualizada: ahora,
  };
  D.t('Personas').push(p); D.marcar('Personas');
  return p;
}

acciones.guardarDatos = function (D, q) {
  exigirAbierto(D);
  var who = identificar(D, q.t);
  if (!who.persona) fallo('Primero crea tu mesa o pide que te añadan a una.');
  var p = who.persona;
  var d = q.datos || {};
  var menus = D.config().menus;
  var tipo = (menus.tipos || []).filter(function (x) { return x.id === d.menuTipo; })[0];
  if (!tipo) fallo('Elige el tipo de menú.');
  var plato = (tipo.platos || []).indexOf(d.plato) >= 0 ? d.plato : '';
  if (!plato) fallo('Elige el plato principal.');
  var tel = texto(d.telefono, 30);
  if (!/^\+?[\d ()-]{9,20}$/.test(tel) || tel.replace(/\D/g, '').length < 9) fallo('Escribe un teléfono de contacto válido.');
  var alergias = (Array.isArray(d.alergias) ? d.alergias : []).filter(function (a) { return ALERGENOS.indexOf(a) >= 0; });
  if (p.tipo === 'invitado') {
    var nombre = texto(d.nombre, 60), apellidos = texto(d.apellidos, 80);
    if (!nombre || !apellidos) fallo('Escribe tu nombre y tus apellidos, tal y como saldrán en la lista.');
    p.nombre = nombre; p.apellidos = apellidos;
  }
  p.menuTipo = tipo.id; p.plato = plato; p.telefono = tel;
  p.alergias = alergias.join('; ');
  p.alergiasOtras = texto(d.alergiasOtras, 200);
  p.necesidades = texto(d.necesidades, 300);
  p.completa = 'si';
  p.actualizada = iso(D.E.ahora());
  D.marcar('Personas');
  tocarMesa(D, p.mesaId);
  return vistaPersona(D, p);
};

function tocarMesa(D, mesaId) {
  var m = D.mesa(mesaId);
  if (m) { m.actualizada = iso(D.E.ahora()); D.marcar('Mesas'); }
}

/* ---------- acciones del responsable ---------- */

function comoResponsable(D, q) {
  exigirAbierto(D);
  var who = identificar(D, q.t);
  if (!who.persona) fallo('Primero crea tu mesa.');
  var mesa = D.mesa(who.persona.mesaId);
  if (!mesa || mesa.responsableId !== who.persona.id) fallo('Sólo quien creó la mesa puede cambiarla.');
  return { p: who.persona, mesa: mesa };
}

function hayHueco(D, mesa) {
  if (D.miembros(mesa.id).length >= limites(mesa).max) {
    fallo(mesa.modalidad === 'reducida'
      ? 'Un grupo reducido es de ' + limites(mesa).max + ' personas como máximo. Si sois más, cambiad a mesa completa.'
      : 'La mesa ya está llena (' + limites(mesa).max + ' personas).');
  }
}

acciones.editarMesa = function (D, q) {
  var r = comoResponsable(D, q);
  var dm = datosMesa(q, r.mesa);
  var prueba = { modalidad: dm.modalidad, max13: r.mesa.max13 };
  var n = D.miembros(r.mesa.id).length;
  if (n > limites(prueba).max) fallo('Sois ' + n + ': para ser grupo reducido tenéis que ser ' + limites(prueba).max + ' como máximo.');
  r.mesa.modalidad = dm.modalidad; r.mesa.preferencia = dm.preferencia; r.mesa.gradoPref = dm.gradoPref; r.mesa.nombre = dm.nombre;
  r.mesa.actualizada = iso(D.E.ahora());
  D.marcar('Mesas');
  return vistaPersona(D, r.p);
};

acciones.anadirCiencias = function (D, q) {
  var r = comoResponsable(D, q);
  var correo = normalizarCorreo(q.correo);
  if (!correo) fallo('Escribe su correo de Unizar o su NIP.');
  var c = D.censo(correo);
  if (!c) fallo('Ese correo no está en la lista del Paso del Ecuador (2.º y excepciones). Añádelo como invitado.');
  var ya = D.personaPorCorreo(correo);
  if (ya) fallo(ya.mesaId === r.mesa.id ? c.nombre + ' ya está en tu mesa.' : c.nombre + ' ya está en otra mesa. Tiene que salir de ella antes.');
  hayHueco(D, r.mesa);
  if (!puedeEnviar(D, correo)) fallo('Hoy ya hemos escrito demasiadas veces a ese correo. Prueba mañana.');
  var p = nuevaPersonaCiencias(D, c, r.mesa.id);
  reasignarEnlaces(D, 'acceso', correo, 'persona', p.id);
  var token = crearEnlace(D, 'persona', p.id);
  var cfg = D.config();
  correoEnlace(D, correo, nombreCompleto(r.p) + ' te ha añadido a su mesa del ' + cfg.evento.nombre, [
    'Hola, ' + c.nombre + ':',
    nombreCompleto(r.p) + ' te ha añadido a su mesa para la cena del ' + cfg.evento.nombre + ' (' + fechaEvento(cfg) + ', ' + cfg.evento.lugar + ').',
    'Entra para elegir tu menú y decirnos si tienes alguna alergia o necesitas algo para la cena. Tardas un minuto.',
  ], urlEnlace(D, token), 'Elegir mi menú');
  registrarEnvio(D, correo, 'anadido');
  tocarMesa(D, r.mesa.id);
  return vistaPersona(D, r.p);
};

acciones.anadirInvitado = function (D, q) {
  var r = comoResponsable(D, q);
  var nombre = texto(q.nombre, 60), apellidos = texto(q.apellidos, 80);
  if (!nombre) fallo('Escribe al menos el nombre de la persona invitada.');
  hayHueco(D, r.mesa);
  var ahora = iso(D.E.ahora());
  var token = D.E.aleatorio();
  var p = {
    id: nuevoId('p', D.E), mesaId: r.mesa.id, tipo: 'invitado', correo: '', nombre: nombre, apellidos: apellidos,
    grado: '', curso: '', grupo: '', menuTipo: '', plato: '', alergias: '', alergiasOtras: '', necesidades: '', telefono: '',
    completa: '', enlaceInvitado: token, creada: ahora, actualizada: ahora,
  };
  D.t('Personas').push(p); D.marcar('Personas');
  D.t('Enlaces').push({ hash: D.E.hash(token), tipo: 'persona', ref: p.id, creado: ahora }); D.marcar('Enlaces');
  tocarMesa(D, r.mesa.id);
  var v = vistaPersona(D, r.p);
  v.nuevo = p.id;
  return v;
};

acciones.quitarPersona = function (D, q) {
  var r = comoResponsable(D, q);
  var p = D.persona(texto(q.id, 40));
  if (!p || p.mesaId !== r.mesa.id) fallo('Esa persona no está en tu mesa.');
  if (p.id === r.p.id) fallo('No puedes quitarte a ti: eres quien ha creado la mesa.');
  quitar(D, p);
  tocarMesa(D, r.mesa.id);
  return vistaPersona(D, r.p);
};

function quitar(D, p) {
  D.poner('Personas', D.t('Personas').filter(function (x) { return x.id !== p.id; }));
  if (p.tipo === 'ciencias') reasignarEnlaces(D, 'persona', p.id, 'acceso', p.correo);
  else borrarEnlaces(D, 'persona', p.id);
}

acciones.reenviar = function (D, q) {
  var r = comoResponsable(D, q);
  var p = D.persona(texto(q.id, 40));
  if (!p || p.mesaId !== r.mesa.id || p.tipo !== 'ciencias') fallo('Sólo se puede reenviar el correo a personas de la lista del Paso de tu mesa.');
  if (!puedeEnviar(D, p.correo)) fallo('Hoy ya le hemos escrito demasiadas veces. Prueba mañana.');
  var token = crearEnlace(D, 'persona', p.id);
  var cfg = D.config();
  correoEnlace(D, p.correo, 'Recuerda elegir tu menú para el ' + cfg.evento.nombre, [
    'Hola, ' + p.nombre + ':',
    nombreCompleto(r.p) + ' te recuerda que falta tu menú para la cena del ' + cfg.evento.nombre + ' (' + fechaEvento(cfg) + ').',
  ], urlEnlace(D, token), 'Elegir mi menú');
  registrarEnvio(D, p.correo, 'recordatorio');
  return vistaPersona(D, r.p);
};

acciones.borrarMesa = function (D, q) {
  var r = comoResponsable(D, q);
  if (D.miembros(r.mesa.id).length > 1) fallo('Quita primero al resto de personas de la mesa.');
  quitar(D, r.p);
  D.poner('Mesas', D.t('Mesas').filter(function (m) { return m.id !== r.mesa.id; }));
  return vistaAcceso(D, D.censo(r.p.correo) || { nombre: r.p.nombre, apellidos: r.p.apellidos, grado: r.p.grado, correo: r.p.correo });
};

/* ---------- administración ---------- */

function comoAdmin(D, q) {
  var clave = texto(q.clave, 200);
  if (!clave || !D.E.adminHash || D.E.hash(clave) !== D.E.adminHash) fallo('Clave de organización incorrecta.');
}

acciones.admin = function (D, q) {
  comoAdmin(D, q);
  var mesas = D.t('Mesas').map(function (m) {
    var r = resumenMesa(D, m);
    r.notas = m.notas; r.max13 = m.max13 === 'si'; r.creada = m.creada; r.actualizada = m.actualizada;
    r.responsable = nombreCompleto(D.persona(m.responsableId) || {});
    r.personas = D.miembros(m.id).map(function (p) {
      return {
        id: p.id, tipo: p.tipo, nombre: p.nombre, apellidos: p.apellidos, correo: p.correo, grado: p.grado, curso: p.curso, grupo: p.grupo,
        menuTipo: p.menuTipo, plato: p.plato, alergias: lista(p.alergias), alergiasOtras: p.alergiasOtras, necesidades: p.necesidades,
        telefono: p.telefono, completa: p.completa === 'si', responsable: p.id === m.responsableId,
      };
    });
    return r;
  });
  var c = D.config();
  return { mesas: mesas, censo: D.t('Censo').length, config: { abierto: c.abierto, plazo: c.plazo, menus: c.menus, evento: c.evento }, publico: vistaPublica(D), cuota: D.E.cuotaCorreo() };
};

acciones.adminMesa = function (D, q) {
  comoAdmin(D, q);
  var m = D.mesa(texto(q.id, 40));
  if (!m) fallo('No existe esa mesa.');
  if (q.numero !== undefined) {
    var n = texto(q.numero, 6);
    if (n && !/^\d{1,3}$/.test(n)) fallo('El número de mesa tiene que ser un número.');
    m.numero = n;
  }
  if (q.notas !== undefined) m.notas = texto(q.notas, 300);
  if (q.max13 !== undefined) m.max13 = q.max13 ? 'si' : '';
  m.actualizada = iso(D.E.ahora());
  D.marcar('Mesas');
  return acciones.admin(D, q);
};

acciones.adminQuitar = function (D, q) {
  comoAdmin(D, q);
  var p = D.persona(texto(q.id, 40));
  if (!p) fallo('No existe esa persona.');
  var m = D.mesa(p.mesaId);
  if (m && m.responsableId === p.id) {
    var otros = D.miembros(m.id).filter(function (x) { return x.id !== p.id && x.tipo === 'ciencias'; });
    if (otros.length) { m.responsableId = otros[0].id; D.marcar('Mesas'); }
    else {
      D.miembros(m.id).forEach(function (x) { if (x.id !== p.id) quitar(D, x); });
      D.poner('Mesas', D.t('Mesas').filter(function (x) { return x.id !== m.id; }));
    }
  }
  quitar(D, p);
  return acciones.admin(D, q);
};

acciones.adminConfig = function (D, q) {
  comoAdmin(D, q);
  if (q.abierto !== undefined) D.ponerConfig('abierto', q.abierto ? 'si' : 'no');
  if (q.plazo !== undefined) {
    var pl = texto(q.plazo, 40);
    if (pl && isNaN(Date.parse(pl))) fallo('El plazo no es una fecha válida.');
    D.ponerConfig('plazo', pl);
  }
  if (q.menus !== undefined) {
    var m = q.menus;
    var ok = m && Array.isArray(m.tipos) && m.tipos.length && m.tipos.every(function (t) {
      return t && t.id && t.nombre && Array.isArray(t.platos) && t.platos.length;
    });
    if (!ok) fallo('Los menús no tienen el formato esperado.');
    D.ponerConfig('menus', JSON.stringify(m));
  }
  return acciones.admin(D, q);
};

acciones.cargarCenso = function (D, q) {
  comoAdmin(D, q);
  var filas = Array.isArray(q.filas) ? q.filas : [];
  var vistos = {};
  var limpias = [];
  filas.forEach(function (f) {
    var correo = normalizarCorreo(f.correo);
    if (!correo || vistos[correo]) return;
    vistos[correo] = true;
    limpias.push({
      correo: correo, nip: texto(f.nip, 10), nombre: texto(f.nombre, 60), apellidos: texto(f.apellidos, 80),
      grado: texto(f.grado, 60), curso: texto(f.curso, 10), grupo: texto(f.grupo, 20),
    });
  });
  if (limpias.length < 10) fallo('La lista parece vacía; no la cambio.');
  D.poner('Censo', limpias);
  // Quien ya está apuntado toma la carrera, el curso y el grupo de la lista nueva.
  var porCorreo = {};
  limpias.forEach(function (c) { porCorreo[c.correo] = c; });
  var actualizadas = 0;
  D.t('Personas').forEach(function (p) {
    var c = p.tipo === 'ciencias' ? porCorreo[p.correo] : null;
    if (!c) return;
    var cambia = false;
    ['grado', 'curso', 'grupo'].forEach(function (k) {
      if (c[k] && p[k] !== c[k]) { p[k] = c[k]; cambia = true; }
    });
    if (cambia) actualizadas++;
  });
  if (actualizadas) D.marcar('Personas');
  return { censo: limpias.length, personasActualizadas: actualizadas };
};

/* ---------- punto de entrada ---------- */

function procesar(peticion, E) {
  var D = new Datos(E);
  try {
    var accion = peticion && acciones.hasOwnProperty(peticion.accion) ? acciones[peticion.accion] : null;
    if (!accion) fallo('Acción desconocida.');
    var r = accion(D, peticion);
    D.volcar();
    r.ok = true;
    return r;
  } catch (e) {
    if (e instanceof Fallo) return { ok: false, error: e.mensaje };
    throw e;
  }
}
