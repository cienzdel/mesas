/* Mesas y menús · Paso del Ecuador. Cliente sin dependencias.
 * Vistas: portada (pedir enlace), acceso (crear mesa), persona (mi mesa y mis datos), organización (#admin).
 * El enlace mágico llega como #t=…: se guarda en este navegador y se borra de la barra de direcciones,
 * para que nadie comparta su enlace personal copiando la URL. */
(function () {
  'use strict';

  var LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  var API = LOCAL ? '/api' : window.MESAS_API;
  var CLAVE_TOKEN = 'mesas.enlace';
  var CLAVE_ADMIN = 'mesas.organizacion';

  var app = document.getElementById('app');
  var anuncio = document.getElementById('anuncio');
  var botonSalir = document.getElementById('salir');

  var estado = { token: '', publico: null, datos: null, editando: false, ultimoInvitado: '', admin: null };

  /* ---------- utilidades ---------- */

  function h(etiqueta, atributos) {
    var el = document.createElement(etiqueta);
    var a = atributos || {};
    for (var k in a) {
      var v = a[k];
      if (v === undefined || v === null || v === false) continue;
      if (k === 'clase') el.className = v;
      else if (k === 'texto') el.textContent = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    }
    for (var i = 2; i < arguments.length; i++) anadir(el, arguments[i]);
    return el;
  }
  function anadir(el, hijo) {
    if (hijo === undefined || hijo === null || hijo === false) return;
    if (Array.isArray(hijo)) { hijo.forEach(function (x) { anadir(el, x); }); return; }
    el.appendChild(typeof hijo === 'string' || typeof hijo === 'number' ? document.createTextNode(String(hijo)) : hijo);
  }

  var RUTAS = {
    calendario: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
    lugar: 'M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0zM12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    reloj: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
    check: 'M20 6 9 17l-5-5',
    copiar: 'M9 9h11a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V10a1 1 0 0 1 1-1zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1',
    compartir: 'M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13',
    abajo: 'm6 9 6 6 6-6',
    correo: 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM22 6l-10 7L2 6',
    descargar: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
  };
  function icono(nombre, clase) {
    var ns = 'http://www.w3.org/2000/svg';
    var s = document.createElementNS(ns, 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
    s.setAttribute('stroke-width', '1.75'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
    s.setAttribute('aria-hidden', 'true');
    if (clase) s.setAttribute('class', clase);
    var p = document.createElementNS(ns, 'path'); p.setAttribute('d', RUTAS[nombre]); s.appendChild(p);
    return s;
  }

  function anunciar(t) { anuncio.textContent = ''; setTimeout(function () { anuncio.textContent = t; }, 30); }

  var temporizadorNota = 0;
  function nota(t) {
    var vieja = document.querySelector('.nota'); if (vieja) vieja.remove();
    var n = h('div', { clase: 'nota', role: 'status', texto: t });
    document.body.appendChild(n);
    clearTimeout(temporizadorNota);
    temporizadorNota = setTimeout(function () { n.remove(); }, 3200);
  }

  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  function fechaLarga(iso) {
    var p = String(iso || '').split('-');
    if (p.length !== 3) return '';
    var d = new Date(+p[0], +p[1] - 1, +p[2]);
    return DIAS[d.getDay()] + ' ' + d.getDate() + ' de ' + MESES[d.getMonth()];
  }
  function plazoTexto(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d)) return '';
    var hora = d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0');
    return DIAS[d.getDay()] + ' ' + d.getDate() + ' de ' + MESES[d.getMonth()] + ', a las ' + hora;
  }
  function iniciales(nombre) {
    var w = String(nombre || '').trim().split(/\s+/).filter(Boolean);
    return w.length ? (w[0][0] + (w[1] ? w[1][0] : '')).toUpperCase() : '';
  }
  function plural(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }

  /* ---------- API ---------- */

  function llamar(accion, datos) {
    var cuerpo = Object.assign({ accion: accion }, datos || {});
    return fetch(API, { method: 'POST', body: JSON.stringify(cuerpo), redirect: 'follow' })
      .then(function (r) { if (!r.ok) throw new Error('http'); return r.json(); })
      .catch(function () { return { ok: false, error: 'No hemos podido conectar. Revisa tu conexión y vuelve a intentarlo.', red: true }; });
  }

  // Ejecuta una acción con el botón en espera y el error junto al formulario.
  function enviar(boton, cajaError, accion, datos) {
    if (boton) { boton.setAttribute('aria-busy', 'true'); boton.disabled = true; }
    if (cajaError) { cajaError.hidden = true; cajaError.textContent = ''; }
    return llamar(accion, datos).then(function (r) {
      if (boton) { boton.removeAttribute('aria-busy'); boton.disabled = false; }
      if (!r.ok && cajaError) {
        cajaError.textContent = r.error; cajaError.hidden = false;
        cajaError.scrollIntoView({ block: 'nearest' });
        anunciar(r.error);
      }
      return r;
    });
  }

  function cajaError() { return h('div', { clase: 'aviso error', role: 'alert', hidden: true }); }

  /* ---------- arranque y navegación ---------- */

  function pintar(nodos, foco) {
    app.textContent = '';
    var envoltura = h('div', { clase: 'vista-entra' }, nodos);
    app.appendChild(envoltura);
    window.scrollTo(0, 0);
    var destino = foco || app.querySelector('h1');
    if (destino) { destino.setAttribute('tabindex', '-1'); destino.focus({ preventScroll: true }); }
  }

  function arrancar() {
    var hash = location.hash;
    var m = /^#t=([A-Za-z0-9_-]{20,})$/.exec(hash);
    if (m) {
      try { localStorage.setItem(CLAVE_TOKEN, m[1]); } catch (e) { /* modo privado */ }
      estado.token = m[1];
      history.replaceState(null, '', location.pathname);
    } else {
      try { estado.token = localStorage.getItem(CLAVE_TOKEN) || ''; } catch (e) { estado.token = ''; }
    }
    if (hash === '#admin') return vistaAdminEntrada();
    if (hash === '#privacidad') return cargarPublico().then(vistaPrivacidad);
    if (estado.token) return cargarYo();
    return cargarPublico().then(function () { vistaPortada(); });
  }

  window.addEventListener('hashchange', function () {
    if (location.hash === '#privacidad') cargarPublico().then(vistaPrivacidad);
    else if (location.hash === '#admin') vistaAdminEntrada();
    else if (location.hash === '' || location.hash === '#') arrancar();
    else if (/^#t=/.test(location.hash)) arrancar();
  });

  botonSalir.addEventListener('click', function () {
    try { localStorage.removeItem(CLAVE_TOKEN); sessionStorage.removeItem(CLAVE_ADMIN); } catch (e) { /* nada */ }
    estado.token = ''; estado.datos = null; estado.admin = null;
    botonSalir.hidden = true;
    history.replaceState(null, '', location.pathname);
    cargarPublico().then(function () { vistaPortada(); });
  });

  function cargarPublico() {
    if (estado.publico) return Promise.resolve(estado.publico);
    return llamar('publico').then(function (r) {
      if (r.ok) estado.publico = r;
      return estado.publico || r;
    });
  }

  function cargarYo() {
    return llamar('yo', { t: estado.token }).then(function (r) {
      if (!r.ok) {
        if (!r.red) { try { localStorage.removeItem(CLAVE_TOKEN); } catch (e) { /* nada */ } estado.token = ''; }
        return cargarPublico().then(function () { vistaPortada(r.error); });
      }
      aplicar(r);
    });
  }

  function aplicar(r) {
    if (r.publico) estado.publico = r.publico;
    estado.datos = r;
    botonSalir.hidden = false;
    if (r.vista === 'acceso') vistaAcceso(r);
    else vistaPersona(r);
  }

  /* ---------- la mesa dibujada ---------- */

  function dibujoMesa(op) {
    var ns = 'http://www.w3.org/2000/svg';
    var asientos = op.asientos;
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 360 360');
    svg.setAttribute('class', 'mesa-dibujo');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', op.etiqueta);
    function el(tag, at) { var e = document.createElementNS(ns, tag); for (var k in at) e.setAttribute(k, at[k]); svg.appendChild(e); return e; }
    el('circle', { cx: 180, cy: 180, r: 112, class: 'tablero' });
    el('circle', { cx: 180, cy: 180, r: 100, class: 'mantel' });
    var n = asientos.length;
    asientos.forEach(function (a, i) {
      var ang = (-90 + i * (360 / n)) * Math.PI / 180;
      var x = 180 + 146 * Math.cos(ang), y = 180 + 146 * Math.sin(ang);
      el('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: 21, class: 'silla ' + a.clase });
      if (a.texto) {
        var t = el('text', { x: x.toFixed(1), y: y.toFixed(1), class: 'inicial ' + (a.clase === 'lista' ? 'sobre-lista' : 'sobre-pendiente') });
        t.textContent = a.texto;
      }
    });
    var c = el('text', { x: 180, y: 188, class: 'cifra' }); c.textContent = op.cifra;
    var d = el('text', { x: 180, y: 214, class: 'cifra-de' }); d.textContent = op.pie;
    return svg;
  }

  function leyenda(conOtro) {
    return h('ul', { clase: 'leyenda' },
      h('li', null, h('i', { clase: 'lista', 'aria-hidden': 'true' }), 'Con sus datos'),
      h('li', null, h('i', { clase: 'pendiente', 'aria-hidden': 'true' }), 'Faltan sus datos'),
      h('li', null, h('i', { clase: 'libre', 'aria-hidden': 'true' }), 'Sitio libre'),
      conOtro ? h('li', null, h('i', { clase: 'otro', 'aria-hidden': 'true' }), 'Otro grupo') : null);
  }

  /* ---------- portada ---------- */

  function datosEvento(pub) {
    var ev = pub.evento || {};
    return h('div', { clase: 'datos-evento' },
      ev.fecha ? h('span', null, icono('calendario'), fechaLarga(ev.fecha).replace(/^./, function (c) { return c.toUpperCase(); }) + ' de ' + ev.fecha.slice(0, 4)) : null,
      ev.lugar ? h('span', null, icono('lugar'), ev.lugar) : null,
      pub.plazo && pub.abierto ? h('span', null, icono('reloj'), 'Mesas hasta el ' + plazoTexto(pub.plazo)) : null);
  }

  function vistaPortada(errorPrevio) {
    var pub = estado.publico;
    if (!pub || pub.ok === false) {
      return pintar([h('h1', { texto: 'Mesas del Paso del Ecuador' }),
        h('div', { clase: 'aviso error', role: 'alert', style: 'margin-top: var(--e-6)' }, h('p', { texto: (pub && pub.error) || 'No hemos podido cargar la página. Recarga en un momento.' }))]);
    }
    var ev = pub.evento || {};
    var error = cajaError();
    var campo = h('input', { type: 'text', id: 'correo', name: 'correo', autocomplete: 'email', inputmode: 'email', required: true,
      placeholder: '812345@unizar.es', spellcheck: 'false', autocapitalize: 'off', 'aria-describedby': 'correo-ayuda' });
    var boton = h('button', { type: 'submit', clase: 'boton' }, 'Recibir mi enlace');
    var formulario = h('form', { novalidate: true, onsubmit: function (e) {
      e.preventDefault();
      if (!campo.value.trim()) { campo.setAttribute('aria-invalid', 'true'); campo.focus(); return; }
      campo.removeAttribute('aria-invalid');
      enviar(boton, error, 'pedirEnlace', { correo: campo.value }).then(function (r) { if (r.ok) vistaEnviado(r.correo); });
    } },
      h('label', { clase: 'etiqueta', for: 'correo', texto: 'Tu correo de Unizar o tu NIP' }),
      h('div', { clase: 'en-linea' }, campo, boton),
      h('span', { clase: 'ayuda', id: 'correo-ayuda', texto: 'Te mandamos un enlace personal a tu correo de la Universidad. No hace falta contraseña.' }),
      error);

    var cerrado = !pub.abierto ? h('div', { clase: 'aviso ambar', style: 'margin-top: var(--e-6)' },
      h('p', null, h('strong', { texto: 'El plazo para montar las mesas está cerrado. ' }), 'Con tu enlace aún puedes ver tu mesa y tus datos.')) : null;

    var ejemplo = [];
    for (var i = 0; i < 12; i++) ejemplo.push(i < 7 ? { clase: 'lista', texto: ['LM', 'JS', 'MR', 'PN', 'EG', 'DI', 'SL'][i] } : (i < 10 ? { clase: 'pendiente', texto: ['HB', 'IC', 'AP'][i - 7] } : { clase: 'libre' }));

    pintar([
      errorPrevio ? h('div', { clase: 'aviso ambar', role: 'alert', style: 'margin-bottom: var(--e-6)' }, h('p', { texto: errorPrevio })) : null,
      h('section', { clase: 'portada' },
        h('div', null,
          h('p', { clase: 'antetitulo', texto: 'Cena del ' + (ev.nombre || 'Paso del Ecuador') }),
          h('h1', { texto: 'Monta tu mesa y elige tu menú' }),
          datosEvento(pub),
          h('p', { clase: 'entradilla', texto: 'Quien sea de Ciencias crea la mesa y añade a su gente. Cada persona elige después su menú y nos cuenta si tiene alergias o necesita algo para la cena.' }),
          cerrado || formulario),
        h('figure', { clase: 'visual', style: 'margin: 0; display: block' },
          dibujoMesa({ asientos: ejemplo, cifra: '10', pie: 'de 12 personas', etiqueta: 'Ejemplo de mesa: 10 de 12 personas, 7 con sus datos y 3 pendientes' }),
          leyenda(false))),

      h('section', { clase: 'seccion', 'aria-labelledby': 'como' },
        h('h2', { id: 'como', texto: 'Cómo funciona' }),
        h('ol', { clase: 'pasos' },
          h('li', null, h('h3', { texto: 'Pide tu enlace' }), h('p', { texto: 'Con tu correo de Unizar. Comprobamos que estás en el censo de la Facultad de Ciencias y te llega en un minuto.' })),
          h('li', null, h('h3', { texto: 'Crea la mesa' }), h('p', { texto: 'Añade a la gente de Ciencias con su correo: les llega su propio enlace. A los invitados les mandas tú un enlace por WhatsApp.' })),
          h('li', null, h('h3', { texto: 'Cada uno, su menú' }), h('p', { texto: 'Cada persona elige su menú y nos dice si tiene alergias o necesita, por ejemplo, un sitio accesible.' })))),

      h('section', { clase: 'seccion', 'aria-labelledby': 'mesas' },
        h('h2', { id: 'mesas', texto: 'Dos formas de venir' }),
        h('div', { clase: 'dos-columnas' },
          h('div', { clase: 'tarjeta' }, h('h3', { texto: 'Mesa completa' }),
            h('p', { clase: 'meta', style: 'margin-top: var(--e-1)', texto: 'De 10 a 12 personas' }),
            h('p', { style: 'margin-top: var(--e-3); font-size: var(--t-ui); color: var(--texto-2)', texto: 'Os sentáis juntos. Basta con que una persona de la mesa sea de Ciencias; el resto pueden ser invitados.' })),
          h('div', { clase: 'tarjeta', style: 'margin-top: 0' }, h('h3', { texto: 'Grupo reducido' }),
            h('p', { clase: 'meta', style: 'margin-top: var(--e-1)', texto: 'De 1 a 6 personas' }),
            h('p', { style: 'margin-top: var(--e-3); font-size: var(--t-ui); color: var(--texto-2)', texto: 'Completamos vuestra mesa con otro grupo. Nos decís si preferís gente de vuestra carrera o de cualquier grado.' })))),

      h('section', { clase: 'seccion', 'aria-labelledby': 'dudas' },
        h('h2', { id: 'dudas', texto: 'Dudas frecuentes' }),
        h('div', { clase: 'preguntas' },
          pregunta('No soy de Ciencias. ¿Cómo me apunto?', 'Pide a alguien de Ciencias que te añada a su mesa como invitado: te pasará un enlace para que elijas tu menú.'),
          pregunta('No me llega el correo', 'Mira en «Spam» o «Correo no deseado» de tu correo de Unizar. Si escribiste tu NIP, el correo va a NIP@unizar.es. Si en 10 minutos no ha llegado, escríbenos a ' + (pub.contacto || 'cienzdel@unizar.es') + '.'),
          pregunta('Alguien de mi grupo ya ha creado la mesa', 'No crees otra: pídele que te añada con tu correo de Unizar. Te llegará un correo con tu enlace.'),
          pregunta('¿Quién ve mis alergias o necesidades?', 'Sólo tú y la organización del Consejo, que se las pasa al restaurante. Quien gestiona tu mesa ve tu nombre y si has rellenado tus datos, nada más.'),
          pregunta('¿Y las entradas?', 'Esto sólo organiza las mesas y los menús. Las entradas se compran aparte, cuando salgan.'))),
    ]);
  }

  function pregunta(q, a) {
    return h('details', null, h('summary', null, q, icono('abajo')), h('div', null, h('p', { texto: a })));
  }

  function vistaEnviado(correo) {
    var pub = estado.publico || {};
    pintar([
      h('div', { clase: 'prosa' },
        h('p', { clase: 'antetitulo', texto: 'Cena del ' + ((pub.evento || {}).nombre || 'Paso del Ecuador') }),
        h('h1', { texto: 'Mira tu correo' }),
        h('p', { clase: 'entradilla' }, 'Si ', h('strong', { texto: correo }), ' está en el censo de la Facultad de Ciencias, te acabamos de mandar un enlace. Ábrelo en este móvil u ordenador para seguir.'),
        h('div', { clase: 'aviso info', style: 'margin-top: var(--e-6)' },
          h('p', { texto: 'Tarda un minuto en llegar. Si no lo ves, mira en «Spam» o «Correo no deseado».' }),
          h('p', { texto: 'Si no eres de Ciencias, no te llegará nada: pide a alguien de Ciencias que te añada a su mesa como invitado.' })),
        h('div', { clase: 'acciones', style: 'margin-top: var(--e-6)' },
          h('button', { type: 'button', clase: 'boton secundario', onclick: function () { vistaPortada(); } }, 'Usar otro correo'))),
    ]);
  }

  function vistaPrivacidad() {
    var pub = estado.publico || {};
    pintar([h('div', { clase: 'prosa' },
      h('h1', { texto: 'Tus datos' }),
      h('div', { clase: 'pila', style: 'margin-top: var(--e-5)' },
        h('p', { texto: 'Organiza las mesas el Consejo de Estudiantes de la Facultad de Ciencias de la Universidad de Zaragoza (' + (pub.contacto || 'cienzdel@unizar.es') + ').' }),
        h('p', { texto: 'Pedimos sólo lo que el restaurante necesita para la cena: nombre y apellidos, carrera, menú, alergias o intolerancias, un teléfono de contacto y, si hace falta, alguna necesidad para la cena (por ejemplo, un sitio accesible). Para las personas de Ciencias usamos el censo de la Facultad sólo para comprobar el correo y saber la carrera.' }),
        h('p', { texto: 'Las alergias y necesidades las ven sólo la persona interesada y la organización, que las pasa al restaurante. Quien gestiona una mesa ve los nombres y si cada persona ha completado sus datos.' }),
        h('p', { texto: 'Los datos se guardan en una hoja privada de la cuenta del Consejo y se borran cuando pase la cena. Puedes cambiar o borrar los tuyos cuando quieras con tu enlace, o escribiéndonos.' })),
      h('p', { style: 'margin-top: var(--e-6)' }, h('a', { href: '#', onclick: function (e) { e.preventDefault(); history.replaceState(null, '', location.pathname); arrancar(); } }, 'Volver')))]);
  }

  /* ---------- crear mesa ---------- */

  function camposMesa(pub, actual, prefijo) {
    actual = actual || {};
    var mod = actual.modalidad || '';
    function radio(nombre, valor, marcado, titulo, detalle) {
      return h('label', { clase: 'opcion' },
        h('input', { type: 'radio', name: prefijo + nombre, value: valor, checked: marcado || false, required: true }),
        h('span', { clase: 'caja' }, h('span', { clase: 'titulo', texto: titulo }), detalle ? h('span', { clase: 'detalle', texto: detalle }) : null));
    }
    var preferencias = h('div', { clase: 'subbloque', hidden: mod !== 'reducida' });
    var selectGrado = h('select', { name: prefijo + 'grado', id: prefijo + 'grado' },
      h('option', { value: '', texto: 'Elige la carrera' }),
      (pub.grados || []).map(function (g) { return h('option', { value: g, selected: actual.gradoPref === g || false, texto: g }); }));
    var campoGrado = h('label', { clase: 'campo', hidden: actual.preferencia !== 'carrera' }, h('span', { clase: 'etiqueta', texto: '¿De qué carrera?' }), selectGrado);
    var segPref = function (valor, texto) {
      return h('label', { clase: 'segmento' }, h('input', { type: 'radio', name: prefijo + 'pref', value: valor, checked: actual.preferencia === valor || false }), h('span', null, texto));
    };
    anadir(preferencias, [
      h('fieldset', null, h('legend', { texto: '¿Con quién preferís compartir la mesa?' }),
        h('div', { clase: 'segmentos' }, segPref('carrera', 'Gente de una carrera'), segPref('facultad', 'Cualquiera de la facultad'), segPref('igual', 'Nos da igual'))),
      campoGrado,
      h('p', { clase: 'meta', texto: 'Es una preferencia: lo intentamos, pero depende de cuántos grupos reducidos haya.' }),
    ]);
    var lim = pub.modalidades || { completa: { min: 10, max: 12 }, reducida: { min: 1, max: 6 } };
    var fs = h('fieldset', { onchange: function (e) {
      if (e.target.name === prefijo + 'modalidad') preferencias.hidden = e.target.value !== 'reducida';
      if (e.target.name === prefijo + 'pref') campoGrado.hidden = e.target.value !== 'carrera';
    } },
      h('legend', { texto: '¿Cuántos sois?' }),
      h('div', { clase: 'opciones' },
        radio('modalidad', 'completa', mod === 'completa', 'Mesa completa', 'De ' + lim.completa.min + ' a ' + lim.completa.max + ' personas, os sentáis juntos'),
        radio('modalidad', 'reducida', mod === 'reducida', 'Grupo reducido', 'De ' + lim.reducida.min + ' a ' + lim.reducida.max + ' personas, os juntamos con otro grupo')),
      preferencias);
    var nombre = h('label', { clase: 'campo' },
      h('span', { clase: 'etiqueta', texto: 'Nombre de la mesa (opcional)' }),
      h('span', { clase: 'ayuda', texto: 'Para reconoceros en la lista. Por ejemplo, «Físicos de 2.º».' }),
      h('input', { type: 'text', name: prefijo + 'nombre', maxlength: '60', value: actual.nombre || '' }));
    return { nodos: [fs, nombre], leer: function (form) {
      var f = new FormData(form);
      return { modalidad: f.get(prefijo + 'modalidad') || '', preferencia: f.get(prefijo + 'pref') || '', gradoPref: f.get(prefijo + 'grado') || '', nombre: f.get(prefijo + 'nombre') || '' };
    } };
  }

  function vistaAcceso(r) {
    var pub = estado.publico || {};
    var c = r.censo;
    var error = cajaError();
    var boton = h('button', { type: 'submit', clase: 'boton', disabled: !pub.abierto }, 'Crear la mesa');
    var campos = camposMesa(pub, null, 'n-');
    var form = h('form', { clase: 'tarjeta', novalidate: true, onsubmit: function (e) {
      e.preventDefault();
      enviar(boton, error, 'crearMesa', Object.assign({ t: estado.token }, campos.leer(form))).then(function (x) {
        if (x.ok) { estado.editando = true; aplicar(x); nota('Mesa creada. Ahora, tu menú.'); }
      });
    } }, campos.nodos, h('div', { clase: 'acciones', style: 'margin-top: var(--e-6)' }, boton), error);

    pintar([
      h('div', { clase: 'prosa', style: 'margin-bottom: var(--e-8)' },
        h('p', { clase: 'antetitulo', texto: c.nombre + ' ' + c.apellidos + (c.grado ? ' · ' + c.grado : '') }),
        h('h1', { texto: 'Crea tu mesa' }),
        h('p', { clase: 'entradilla' }, '¿Alguien de tu grupo ya la ha creado? Entonces no hagas nada: pídele que te añada con tu correo, ',
          h('strong', { texto: c.correo }), ', y te llegará tu enlace.')),
      !pub.abierto ? h('div', { clase: 'aviso ambar', style: 'margin-bottom: var(--e-6)' }, h('p', { texto: 'El plazo para montar las mesas está cerrado.' })) : null,
      h('div', { style: 'max-width: 720px' }, form),
    ]);
  }

  /* ---------- mi mesa ---------- */

  function etiquetaModalidad(m) {
    if (m.modalidad === 'reducida') {
      var pref = m.preferencia === 'carrera' ? ', mejor con gente de ' + m.gradoPref : (m.preferencia === 'facultad' ? ', con cualquiera de la facultad' : '');
      return 'Grupo reducido, hasta ' + m.max + pref;
    }
    return 'Mesa completa, de ' + m.min + ' a ' + m.max;
  }

  function textoEstado(m) {
    if (m.estado === 'faltan') return { clase: 'pendiente', texto: 'Faltan ' + plural(m.min - m.total, 'persona', 'personas') + ' para llegar a ' + m.min };
    if (m.estado === 'sobran') return { clase: 'error', texto: 'Sobran ' + plural(m.total - m.max, 'persona', 'personas') };
    if (m.estado === 'pendientes') return { clase: 'pendiente', texto: 'Faltan los datos de ' + plural(m.total - m.completas, 'persona', 'personas') };
    return { clase: 'ok', texto: m.modalidad === 'reducida' ? 'Grupo listo. Os asignamos mesa nosotros' : 'Mesa lista' };
  }

  function asientosDe(r) {
    var m = r.mesa;
    var total = m.modalidad === 'reducida' ? 12 : m.max;
    var a = r.miembros.map(function (p) { return { clase: p.completa ? 'lista' : 'pendiente', texto: iniciales(p.nombre) }; });
    for (var i = a.length; i < total; i++) a.push({ clase: i < m.max ? 'libre' : 'otro' });
    return a;
  }

  function vistaPersona(r) {
    var pub = estado.publico || {};
    var m = r.mesa;
    var est = textoEstado(m);
    var cerrado = !pub.abierto;
    var titulo = m.nombre || ('Mesa de ' + r.nombreResponsable);

    var cabeza = h('div', { clase: 'cabeza-pagina' },
      h('div', null,
        h('p', { clase: 'antetitulo', texto: 'Cena del ' + ((pub.evento || {}).nombre || 'Paso del Ecuador') + ((pub.evento || {}).fecha ? ' · ' + fechaLarga(pub.evento.fecha) : '') }),
        h('h1', { texto: titulo }),
        h('div', { clase: 'meta-mesa' },
          h('span', { texto: etiquetaModalidad(m) }),
          m.numero ? h('span', { texto: 'Mesa n.º ' + m.numero }) : null,
          !r.responsable ? h('span', { texto: 'La gestiona ' + r.nombreResponsable }) : null)));

    var aside = h('aside', { 'aria-label': 'Resumen de la mesa' },
      h('div', { clase: 'tarjeta' },
        dibujoMesa({ asientos: asientosDe(r), cifra: String(m.total), pie: m.modalidad === 'reducida' ? 'de ' + m.max + ' en vuestro grupo' : 'de ' + m.max + ' personas',
          etiqueta: m.total + ' de ' + m.max + ' personas; ' + m.completas + ' con sus datos' }),
        h('div', null,
          h('p', { clase: 'estado-mesa' }, h('span', { clase: 'estado ' + est.clase, texto: est.texto })),
          leyenda(m.modalidad === 'reducida'))));

    var principal = h('div', null,
      cerrado ? h('div', { clase: 'aviso ambar', style: 'margin-bottom: var(--e-6)' }, h('p', { texto: 'El plazo está cerrado: puedes ver la mesa, pero ya no cambiarla. Si necesitas algo, escríbenos a ' + (pub.contacto || 'cienzdel@unizar.es') + '.' })) : null,
      bloqueMisDatos(r, cerrado),
      bloquePersonas(r, cerrado),
      r.responsable && !cerrado ? bloqueAjustes(r) : null);

    pintar([cabeza, h('div', { clase: 'panel' }, principal, aside)]);
  }

  function nombreMenu(pub, tipo, plato) {
    var t = ((pub.menus || {}).tipos || []).filter(function (x) { return x.id === tipo; })[0];
    return t ? t.nombre + (plato ? ' · ' + plato : '') : '';
  }

  function bloqueMisDatos(r, cerrado) {
    var pub = estado.publico || {};
    var yo = r.yo;
    var abiertoForm = !cerrado && (!yo.completa || estado.editando);
    if (!abiertoForm) {
      var alergias = yo.alergias.concat(yo.alergiasOtras ? [yo.alergiasOtras] : []).join(', ');
      return h('section', { clase: 'tarjeta', 'aria-labelledby': 'mis-datos' },
        h('div', { clase: 'cabeza' }, h('h2', { id: 'mis-datos', texto: 'Tus datos' }),
          yo.completa ? h('span', { clase: 'estado ok', texto: 'Completos' }) : h('span', { clase: 'estado pendiente', texto: 'Sin rellenar' })),
        h('dl', { clase: 'resumen-datos' },
          h('dt', { texto: 'Nombre' }), h('dd', { texto: [yo.nombre, yo.apellidos].filter(Boolean).join(' ') }),
          h('dt', { texto: 'Menú' }), h('dd', { texto: nombreMenu(pub, yo.menuTipo, yo.plato) || 'Sin elegir' }),
          h('dt', { texto: 'Alergias' }), h('dd', { texto: alergias || 'Ninguna' }),
          h('dt', { texto: 'Necesidades' }), h('dd', { texto: yo.necesidades || 'Ninguna' }),
          h('dt', { texto: 'Teléfono' }), h('dd', { texto: yo.telefono || 'Sin poner' })),
        !cerrado ? h('div', { clase: 'acciones', style: 'margin-top: var(--e-5)' },
          h('button', { type: 'button', clase: 'boton secundario', onclick: function () { estado.editando = true; vistaPersona(estado.datos); enfocar('#mis-datos'); } }, 'Cambiar mis datos')) : null);
    }
    return formularioMisDatos(r);
  }

  function enfocar(sel) {
    var el = app.querySelector(sel);
    if (el) { el.setAttribute('tabindex', '-1'); el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  }

  function formularioMisDatos(r) {
    var pub = estado.publico || {};
    var yo = r.yo;
    var menus = (pub.menus || {}).tipos || [];
    var error = cajaError();
    var boton = h('button', { type: 'submit', clase: 'boton' }, yo.completa ? 'Guardar cambios' : 'Guardar mis datos');

    var nombreCampos = yo.tipo === 'invitado' ? h('div', { clase: 'fila-campos' },
      h('label', { clase: 'campo' }, h('span', { clase: 'etiqueta', texto: 'Nombre' }), h('input', { type: 'text', name: 'nombre', autocomplete: 'given-name', value: yo.nombre || '', required: true, maxlength: '60' })),
      h('label', { clase: 'campo' }, h('span', { clase: 'etiqueta', texto: 'Apellidos' }), h('input', { type: 'text', name: 'apellidos', autocomplete: 'family-name', value: yo.apellidos || '', required: true, maxlength: '80' })))
      : null;

    var platos = h('div', { clase: 'segmentos' });
    var campoPlato = h('fieldset', null, h('legend', { texto: 'Plato principal' }), platos);
    function pintarPlatos(tipoId, elegido) {
      platos.textContent = '';
      var t = menus.filter(function (x) { return x.id === tipoId; })[0];
      campoPlato.hidden = !t;
      if (!t) return;
      t.platos.forEach(function (p) {
        platos.appendChild(h('label', { clase: 'segmento' },
          h('input', { type: 'radio', name: 'plato', value: p, checked: (elegido === p || t.platos.length === 1) || false, required: true }),
          h('span', null, icono('check', 'marca-check'), p)));
      });
    }
    var tipos = h('fieldset', { onchange: function (e) { if (e.target.name === 'menuTipo') pintarPlatos(e.target.value, ''); } },
      h('legend', { texto: 'Menú' }),
      h('div', { clase: 'segmentos' }, menus.map(function (t) {
        return h('label', { clase: 'segmento' }, h('input', { type: 'radio', name: 'menuTipo', value: t.id, checked: yo.menuTipo === t.id || false, required: true }), h('span', null, icono('check', 'marca-check'), t.nombre));
      })),
      (pub.menus || {}).provisional ? h('span', { clase: 'ayuda', texto: 'Menús provisionales: si el restaurante los cambia, te avisaremos para que vuelvas a elegir.' }) : null);
    pintarPlatos(yo.menuTipo, yo.plato);

    function siNo(nombre, valor, legenda, detalle, contenido) {
      var sub = h('div', { clase: 'subbloque', hidden: !valor }, contenido);
      var fs = h('fieldset', { onchange: function (e) { if (e.target.name === nombre) { sub.hidden = e.target.value !== 'si'; } } },
        h('legend', { texto: legenda }),
        detalle ? h('span', { clase: 'ayuda', style: 'margin: calc(var(--e-1) * -1) 0 var(--e-2)', texto: detalle }) : null,
        h('div', { clase: 'segmentos' },
          h('label', { clase: 'segmento' }, h('input', { type: 'radio', name: nombre, value: 'no', checked: !valor }), h('span', null, 'No')),
          h('label', { clase: 'segmento' }, h('input', { type: 'radio', name: nombre, value: 'si', checked: !!valor }), h('span', null, 'Sí'))),
        sub);
      return fs;
    }
    var tieneAlergias = yo.alergias.length > 0 || !!yo.alergiasOtras;
    var alergias = siNo('tieneAlergias', tieneAlergias, '¿Alguna alergia o intolerancia?', null, [
      h('p', { clase: 'meta', texto: 'Marca las que tengas. Son los 14 alérgenos que el restaurante tiene que controlar.' }),
      h('div', { clase: 'casillas' }, (pub.alergenos || []).map(function (a) {
        return h('label', { clase: 'casilla' }, h('input', { type: 'checkbox', name: 'alergias', value: a, checked: yo.alergias.indexOf(a) >= 0 || false }), a);
      })),
      h('label', { clase: 'campo' }, h('span', { clase: 'etiqueta', texto: 'Otras' }),
        h('input', { type: 'text', name: 'alergiasOtras', maxlength: '200', value: yo.alergiasOtras || '', placeholder: 'Por ejemplo, kiwi o fructosa' })),
    ]);
    var necesidades = siNo('tieneNecesidades', !!yo.necesidades, '¿Necesitas algo para la cena?', 'Un sitio accesible, cerca de una salida, lejos de los altavoces…', [
      h('label', { clase: 'campo' }, h('span', { clase: 'etiqueta', texto: 'Cuéntanos qué necesitas' }),
        h('textarea', { name: 'necesidades', maxlength: '300', rows: '3', texto: yo.necesidades || '' })),
    ]);
    var telefono = h('label', { clase: 'campo' },
      h('span', { clase: 'etiqueta', texto: 'Teléfono de contacto' }),
      h('span', { clase: 'ayuda', texto: 'Lo pide el restaurante. Sólo lo ve la organización.' }),
      h('input', { type: 'tel', name: 'telefono', autocomplete: 'tel', inputmode: 'tel', value: yo.telefono || '', required: true, placeholder: '600 000 000', style: 'max-width: 280px' }));

    var form = h('form', { clase: 'tarjeta', novalidate: true, 'aria-labelledby': 'mis-datos', onsubmit: function (e) {
      e.preventDefault();
      var f = new FormData(form);
      var datos = {
        nombre: f.get('nombre'), apellidos: f.get('apellidos'), menuTipo: f.get('menuTipo') || '', plato: f.get('plato') || '',
        telefono: f.get('telefono') || '',
        alergias: f.get('tieneAlergias') === 'si' ? f.getAll('alergias') : [],
        alergiasOtras: f.get('tieneAlergias') === 'si' ? (f.get('alergiasOtras') || '') : '',
        necesidades: f.get('tieneNecesidades') === 'si' ? (f.get('necesidades') || '') : '',
      };
      enviar(boton, error, 'guardarDatos', { t: estado.token, datos: datos }).then(function (x) {
        if (x.ok) { estado.editando = false; aplicar(x); nota('Datos guardados'); enfocar('#mis-datos'); }
      });
    } },
      h('div', { clase: 'cabeza' }, h('h2', { id: 'mis-datos', texto: 'Tus datos' }),
        yo.tipo === 'ciencias' ? h('span', { clase: 'meta', texto: [yo.nombre, yo.apellidos].join(' ') + (yo.grado ? ' · ' + yo.grado : '') }) : null),
      !yo.completa ? h('p', { clase: 'meta', style: 'margin-bottom: var(--e-5)', texto: 'Falta tu menú. Tardas un minuto.' }) : null,
      nombreCampos ? [nombreCampos, h('div', { style: 'height: var(--e-5)' })] : null,
      tipos, campoPlato, alergias, necesidades, telefono,
      h('div', { clase: 'acciones', style: 'margin-top: var(--e-6)' }, boton,
        yo.completa ? h('button', { type: 'button', clase: 'boton texto', onclick: function () { estado.editando = false; vistaPersona(estado.datos); } }, 'Cancelar') : null),
      error);
    return form;
  }

  function copiar(texto) {
    var hecho = function () { nota('Enlace copiado'); };
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(texto).then(hecho, function () { copiarViejo(texto); hecho(); });
    copiarViejo(texto); hecho();
  }
  function copiarViejo(texto) {
    var t = h('textarea', { style: 'position:fixed;opacity:0' }); t.value = texto; document.body.appendChild(t); t.select();
    try { document.execCommand('copy'); } catch (e) { /* nada */ }
    t.remove();
  }
  function compartir(nombre, url) {
    var ev = (estado.publico || {}).evento || {};
    var texto = 'Hola, ' + nombre + '. Te he apuntado a mi mesa para la cena del ' + (ev.nombre || 'Paso del Ecuador') + '. Elige aquí tu menú (el enlace es sólo para ti): ';
    if (navigator.share) return navigator.share({ text: texto + url }).catch(function () { /* cancelado */ });
    copiar(texto + url);
  }

  function bloquePersonas(r, cerrado) {
    var m = r.mesa;
    var lista = h('ul', { clase: 'personas' }, r.miembros.map(function (p, i) { return filaPersona(r, p, i, cerrado); }));
    var hueco = m.total < m.max;
    var seccion = h('section', { clase: 'tarjeta', 'aria-labelledby': 'personas' },
      h('div', { clase: 'cabeza' }, h('h2', { id: 'personas', texto: 'Personas de la mesa' }), h('span', { clase: 'meta', texto: m.total + ' de ' + m.max })),
      lista,
      estado.ultimoInvitado ? panelEnlaceNuevo(r) : null,
      r.responsable && !cerrado ? (hueco ? formulariosAnadir(r) : h('p', { clase: 'meta', style: 'margin-top: var(--e-4)', texto: m.modalidad === 'reducida' ? 'Vuestro grupo está completo. Si sois más, cambiad a mesa completa en «Ajustes de la mesa».' : 'La mesa está llena.' })) : null,
      !r.responsable ? h('p', { clase: 'meta', style: 'margin-top: var(--e-4)', texto: 'Si hay que añadir o quitar a alguien, díselo a ' + r.nombreResponsable + '.' }) : null);
    return seccion;
  }

  function filaPersona(r, p, i, cerrado) {
    var botones = h('div', { clase: 'botones' });
    if (r.responsable && !cerrado && !p.yo) {
      if (p.tipo === 'invitado' && p.enlace) {
        botones.appendChild(h('button', { type: 'button', clase: 'boton texto', onclick: function () { compartir(p.nombre.split(' ')[0], p.enlace); } },
          icono(navigator.share ? 'compartir' : 'copiar'), navigator.share ? 'Enviar enlace' : 'Copiar enlace'));
      }
      if (p.tipo === 'ciencias' && !p.completa) {
        botones.appendChild(h('button', { type: 'button', clase: 'boton texto', onclick: function (e) {
          var b = e.currentTarget;
          enviar(b, null, 'reenviar', { t: estado.token, id: p.id }).then(function (x) { nota(x.ok ? 'Correo reenviado a ' + p.nombre.split(' ')[0] : x.error); });
        } }, icono('correo'), 'Recordar'));
      }
      botones.appendChild(botonQuitar(p));
    }
    var detalle = [];
    detalle.push(p.tipo === 'invitado' ? 'Invitado' : (p.grado || 'Ciencias'));
    if (p.responsable) detalle.push('Gestiona la mesa');
    if (p.yo) detalle.push('Tú');
    return h('li', { clase: 'persona' },
      h('span', { clase: 'sitio' + (p.completa ? ' lista' : ''), 'aria-hidden': 'true', texto: String(i + 1) }),
      h('div', { clase: 'quien' },
        h('div', { clase: 'nombre', texto: p.nombre || 'Sin nombre' }),
        h('div', { clase: 'detalle' }, detalle.map(function (d) { return h('span', { texto: d }); }),
          h('span', { clase: 'estado ' + (p.completa ? 'ok' : 'pendiente'), texto: p.completa ? 'Con sus datos' : (p.tipo === 'ciencias' && !p.yo ? 'Le hemos escrito' : 'Faltan sus datos') }))),
      botones.childNodes.length ? botones : null);
  }

  function botonQuitar(p) {
    var envoltura = h('span', { style: 'display: inline-flex; gap: var(--e-1)' });
    function normal() {
      envoltura.textContent = '';
      envoltura.appendChild(h('button', { type: 'button', clase: 'boton texto peligro', 'aria-label': 'Quitar a ' + p.nombre, onclick: confirmar }, 'Quitar'));
    }
    function confirmar() {
      envoltura.textContent = '';
      var si = h('button', { type: 'button', clase: 'boton texto peligro', onclick: function () {
        enviar(si, null, 'quitarPersona', { t: estado.token, id: p.id }).then(function (x) {
          if (x.ok) { estado.ultimoInvitado = ''; aplicar(x); nota(p.nombre.split(' ')[0] + ' ya no está en la mesa'); } else nota(x.error);
        });
      } }, '¿Quitar? Sí');
      envoltura.appendChild(si);
      envoltura.appendChild(h('button', { type: 'button', clase: 'boton texto', onclick: normal }, 'No'));
      si.focus();
    }
    normal();
    return envoltura;
  }

  function panelEnlaceNuevo(r) {
    var p = r.miembros.filter(function (x) { return x.id === estado.ultimoInvitado; })[0];
    if (!p || !p.enlace) return null;
    var nombre = p.nombre.split(' ')[0];
    var campo = h('input', { type: 'text', readonly: true, value: p.enlace, 'aria-label': 'Enlace de ' + p.nombre, onfocus: function (e) { e.target.select(); } });
    return h('div', { clase: 'aviso info enlace-nuevo', role: 'status' },
      h('p', null, h('strong', { texto: 'Pásale este enlace a ' + nombre + '. ' }), 'Con él elige su menú. Es sólo suyo: lo encuentras también en su fila.'),
      h('div', { clase: 'copia' }, campo,
        navigator.share ? h('button', { type: 'button', clase: 'boton', onclick: function () { compartir(nombre, p.enlace); } }, icono('compartir'), 'Enviar') : null,
        h('button', { type: 'button', clase: 'boton ' + (navigator.share ? 'secundario' : ''), onclick: function () { copiar(p.enlace); } }, icono('copiar'), 'Copiar')));
  }

  function formulariosAnadir(r) {
    var errorC = cajaError(), errorI = cajaError();
    var correo = h('input', { type: 'text', name: 'correo', inputmode: 'email', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'off', placeholder: '812345@unizar.es o NIP', 'aria-label': 'Correo de Unizar o NIP' });
    var botonC = h('button', { type: 'submit', clase: 'boton secundario' }, 'Añadir');
    var formC = h('form', { novalidate: true, onsubmit: function (e) {
      e.preventDefault();
      if (!correo.value.trim()) { correo.focus(); return; }
      enviar(botonC, errorC, 'anadirCiencias', { t: estado.token, correo: correo.value }).then(function (x) {
        if (x.ok) { estado.ultimoInvitado = ''; aplicar(x); nota('Añadido. Le hemos mandado un correo con su enlace'); enfocar('#personas'); }
      });
    } },
      h('h3', { texto: 'Alguien de Ciencias' }),
      h('p', { clase: 'meta', style: 'margin: var(--e-1) 0 var(--e-3)', texto: 'Le llega un correo con su enlace para elegir menú.' }),
      h('div', { clase: 'en-linea' }, correo, botonC), errorC);

    var nombre = h('input', { type: 'text', name: 'nombre', autocomplete: 'off', placeholder: 'Nombre', 'aria-label': 'Nombre', maxlength: '60' });
    var apellidos = h('input', { type: 'text', name: 'apellidos', autocomplete: 'off', placeholder: 'Apellidos', 'aria-label': 'Apellidos', maxlength: '80' });
    var botonI = h('button', { type: 'submit', clase: 'boton secundario' }, 'Añadir');
    var formI = h('form', { novalidate: true, onsubmit: function (e) {
      e.preventDefault();
      if (!nombre.value.trim()) { nombre.focus(); return; }
      enviar(botonI, errorI, 'anadirInvitado', { t: estado.token, nombre: nombre.value, apellidos: apellidos.value }).then(function (x) {
        if (x.ok) { estado.ultimoInvitado = x.nuevo; aplicar(x); enfocar('.enlace-nuevo'); }
      });
    } },
      h('h3', { texto: 'Una persona invitada' }),
      h('p', { clase: 'meta', style: 'margin: var(--e-1) 0 var(--e-3)', texto: 'De fuera de Ciencias. Te damos un enlace para que se lo pases.' }),
      h('div', { clase: 'fila-campos', style: 'grid-template-columns: repeat(auto-fit, minmax(140px, 1fr))' }, nombre, apellidos),
      h('div', { style: 'margin-top: var(--e-3)' }, botonI), errorI);

    return h('div', { clase: 'dos-columnas', style: 'margin-top: var(--e-6); padding-top: var(--e-6); border-top: var(--borde) solid var(--linea)' }, formC, formI);
  }

  function bloqueAjustes(r) {
    var pub = estado.publico || {};
    var m = r.mesa;
    var error = cajaError();
    var campos = camposMesa(pub, m, 'a-');
    var boton = h('button', { type: 'submit', clase: 'boton secundario' }, 'Guardar ajustes');
    var form = h('form', { novalidate: true, style: 'margin-top: var(--e-4)', onsubmit: function (e) {
      e.preventDefault();
      enviar(boton, error, 'editarMesa', Object.assign({ t: estado.token }, campos.leer(form))).then(function (x) { if (x.ok) { aplicar(x); nota('Mesa actualizada'); } });
    } }, campos.nodos, h('div', { clase: 'acciones', style: 'margin-top: var(--e-5)' }, boton), error);
    var borrar = null;
    if (m.total === 1) {
      var errorB = cajaError();
      var bb = h('button', { type: 'button', clase: 'boton texto peligro', onclick: function () {
        if (bb.dataset.confirmar !== 'si') { bb.dataset.confirmar = 'si'; bb.textContent = 'Pulsa otra vez para borrar la mesa'; return; }
        enviar(bb, errorB, 'borrarMesa', { t: estado.token }).then(function (x) { if (x.ok) { aplicar(x); nota('Mesa borrada'); } });
      } }, 'Borrar la mesa');
      borrar = h('div', { style: 'margin-top: var(--e-6); padding-top: var(--e-4); border-top: var(--borde) solid var(--linea)' },
        h('p', { clase: 'meta', style: 'margin-bottom: var(--e-2)', texto: 'Si os habéis apuntado en otra mesa, puedes borrar esta mientras estés sólo tú.' }), bb, errorB);
    }
    return h('section', { clase: 'tarjeta', 'aria-label': 'Ajustes de la mesa' },
      h('details', { clase: 'ajustes' }, h('summary', null, 'Ajustes de la mesa', icono('abajo')), form, borrar));
  }

  /* ---------- organización ---------- */

  function claveAdmin() { try { return sessionStorage.getItem(CLAVE_ADMIN) || ''; } catch (e) { return ''; } }

  function vistaAdminEntrada() {
    var clave = claveAdmin();
    if (clave) return cargarAdmin(clave);
    var error = cajaError();
    var campo = h('input', { type: 'password', id: 'clave', autocomplete: 'current-password', required: true });
    var boton = h('button', { type: 'submit', clase: 'boton' }, 'Entrar');
    pintar([h('div', { style: 'max-width: 420px' },
      h('h1', { texto: 'Organización' }),
      h('p', { clase: 'entradilla', texto: 'Para quien organiza la cena en el Consejo.' }),
      h('form', { clase: 'tarjeta', style: 'margin-top: var(--e-6)', onsubmit: function (e) {
        e.preventDefault();
        enviar(boton, error, 'admin', { clave: campo.value }).then(function (r) {
          if (r.ok) { try { sessionStorage.setItem(CLAVE_ADMIN, campo.value); } catch (x) { /* nada */ } estado.admin = r; vistaAdmin(); }
        });
      } }, h('label', { clase: 'etiqueta', for: 'clave', texto: 'Clave' }), campo, h('div', { style: 'margin-top: var(--e-4)' }, boton), error))]);
  }

  function cargarAdmin(clave) {
    pintar([h('p', { clase: 'cargando', texto: 'Cargando' })]);
    return llamar('admin', { clave: clave }).then(function (r) {
      if (!r.ok) { try { sessionStorage.removeItem(CLAVE_ADMIN); } catch (e) { /* nada */ } return vistaAdminEntrada(); }
      estado.admin = r; vistaAdmin();
    });
  }

  function accionAdmin(boton, error, accion, datos) {
    return enviar(boton, error, accion, Object.assign({ clave: claveAdmin() }, datos)).then(function (r) {
      if (r.ok) { estado.admin = r; vistaAdmin(); nota('Guardado'); }
      return r;
    });
  }

  function csv(filas) {
    return '﻿' + filas.map(function (f) {
      return f.map(function (v) { var s = String(v === undefined || v === null ? '' : v); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(';');
    }).join('\r\n');
  }
  function descargar(nombre, contenido) {
    var url = URL.createObjectURL(new Blob([contenido], { type: 'text/csv;charset=utf-8' }));
    var a = h('a', { href: url, download: nombre }); document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function filasPersonas(A) {
    var filas = [];
    A.mesas.forEach(function (m) { m.personas.forEach(function (p) { filas.push({ m: m, p: p }); }); });
    filas.sort(function (a, b) { return (+a.m.numero || 999) - (+b.m.numero || 999) || a.m.id.localeCompare(b.m.id) || (a.p.tipo === 'invitado') - (b.p.tipo === 'invitado'); });
    return filas;
  }

  function exportarSella(A) {
    var menus = A.config.menus.tipos || [];
    var nombreTipo = function (id) { var t = menus.filter(function (x) { return x.id === id; })[0]; return t ? t.nombre : ''; };
    var filas = [['Mesa', 'Nombre y apellidos', 'Tipo de menú', 'Plato principal', 'Alergias e intolerancias', 'Carrera', 'Grupo de carrera', 'Teléfono de contacto', 'Número de orden de compra', 'Necesidades (organización)']];
    filasPersonas(A).forEach(function (x) {
      var p = x.p, inv = p.tipo === 'invitado';
      filas.push([x.m.numero, [p.nombre, p.apellidos].filter(Boolean).join(' '), nombreTipo(p.menuTipo), p.plato,
        p.alergias.concat(p.alergiasOtras ? [p.alergiasOtras] : []).join(', '),
        inv ? 'Invitado' : p.grado, inv ? 'Invitado' : [p.curso, p.grupo].filter(Boolean).join(' '), p.telefono, '', p.necesidades]);
    });
    descargar('mesas-sella.csv', csv(filas));
  }

  function exportarTodo(A) {
    var filas = [['Mesa', 'Id mesa', 'Nombre de la mesa', 'Modalidad', 'Preferencia', 'Responsable', 'Tipo', 'Nombre', 'Apellidos', 'Correo', 'Carrera', 'Curso', 'Grupo',
      'Menú', 'Plato', 'Alergias', 'Otras alergias', 'Necesidades', 'Teléfono', 'Datos completos']];
    filasPersonas(A).forEach(function (x) {
      var m = x.m, p = x.p;
      filas.push([m.numero, m.id, m.nombre, m.modalidad, m.preferencia === 'carrera' ? 'carrera: ' + m.gradoPref : m.preferencia, p.responsable ? 'sí' : '',
        p.tipo, p.nombre, p.apellidos, p.correo, p.grado, p.curso, p.grupo, p.menuTipo, p.plato, p.alergias.join(', '), p.alergiasOtras, p.necesidades, p.telefono, p.completa ? 'sí' : 'no']);
    });
    descargar('mesas-completo.csv', csv(filas));
  }

  // Propuesta para juntar grupos reducidos sin número: por preferencia, llenando mesas de hasta 12.
  function propuestaGrupos(A) {
    var sueltos = A.mesas.filter(function (m) { return m.modalidad === 'reducida' && !m.numero; });
    var clave = function (m) { return m.preferencia === 'carrera' ? 'carrera:' + m.gradoPref : 'general'; };
    var cubos = {};
    sueltos.forEach(function (m) { (cubos[clave(m)] = cubos[clave(m)] || []).push(m); });
    var mesas = [];
    Object.keys(cubos).sort(function (a, b) { return a === 'general' ? 1 : b === 'general' ? -1 : a.localeCompare(b); }).forEach(function (k) {
      cubos[k].sort(function (a, b) { return b.total - a.total; }).forEach(function (m) {
        var hueco = mesas.filter(function (x) { return x.total + m.total <= 12 && (k === 'general' || x.clave === k || x.clave === 'general'); })[0];
        if (hueco) { hueco.grupos.push(m); hueco.total += m.total; }
        else mesas.push({ clave: k, grupos: [m], total: m.total });
      });
    });
    return mesas;
  }

  function vistaAdmin() {
    var A = estado.admin;
    var personas = filasPersonas(A);
    var invitados = personas.filter(function (x) { return x.p.tipo === 'invitado'; }).length;
    var pendientes = personas.filter(function (x) { return !x.p.completa; }).length;
    var menus = A.config.menus.tipos || [];

    var cifras = h('div', { clase: 'cifras' },
      [['Mesas y grupos', A.mesas.length], ['Personas', personas.length], ['De Ciencias', personas.length - invitados], ['Invitados', invitados],
        ['Faltan datos', pendientes], ['Correos que quedan hoy', A.cuota]].map(function (c) {
        return h('div', { clase: 'cifra' }, h('span', { clase: 'valor', texto: String(c[1]) }), h('span', { clase: 'rotulo', texto: c[0] }));
      }));

    // Ajustes
    var errorAj = cajaError();
    var plazoLocal = A.config.plazo ? new Date(new Date(A.config.plazo).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
    var campoPlazo = h('input', { type: 'datetime-local', value: plazoLocal, style: 'max-width: 260px' });
    var abierto = h('label', { clase: 'casilla', style: 'display: inline-flex' }, h('input', { type: 'checkbox', checked: A.config.abierto || false }), 'Inscripción abierta');
    var botonAj = h('button', { type: 'button', clase: 'boton secundario', onclick: function () {
      accionAdmin(botonAj, errorAj, 'adminConfig', { abierto: abierto.querySelector('input').checked, plazo: campoPlazo.value ? new Date(campoPlazo.value).toISOString() : '' });
    } }, 'Guardar');
    var errorMenus = cajaError();
    var textoMenus = h('textarea', { rows: '10', style: 'font-family: ui-monospace, Consolas, monospace; font-size: var(--t-meta)', texto: JSON.stringify(A.config.menus, null, 2) });
    var botonMenus = h('button', { type: 'button', clase: 'boton secundario', onclick: function () {
      var m; try { m = JSON.parse(textoMenus.value); } catch (e) { errorMenus.textContent = 'No es JSON válido.'; errorMenus.hidden = false; return; }
      accionAdmin(botonMenus, errorMenus, 'adminConfig', { menus: m });
    } }, 'Guardar menús');

    var ajustes = h('section', { clase: 'tarjeta' },
      h('div', { clase: 'cabeza' }, h('h2', { texto: 'Inscripción' }),
        h('div', { clase: 'acciones' },
          h('button', { type: 'button', clase: 'boton secundario', onclick: function () { exportarSella(A); } }, icono('descargar'), 'CSV para Sella'),
          h('button', { type: 'button', clase: 'boton texto', onclick: function () { exportarTodo(A); } }, icono('descargar'), 'CSV completo'))),
      h('div', { clase: 'acciones' }, abierto, h('label', null, h('span', { clase: 'etiqueta', texto: 'Plazo' }), campoPlazo), h('div', { style: 'align-self: flex-end' }, botonAj)),
      errorAj,
      h('details', { clase: 'ajustes', style: 'margin-top: var(--e-4)' }, h('summary', null, 'Menús', icono('abajo')),
        h('p', { clase: 'meta', style: 'margin-bottom: var(--e-2)', texto: 'tipos: id, nombre y platos. Quita «provisional» cuando sean los definitivos de Sella.' }),
        textoMenus, h('div', { style: 'margin-top: var(--e-3)' }, botonMenus), errorMenus));

    // Totales de menú
    var conteo = {};
    personas.forEach(function (x) { if (x.p.menuTipo) { var k = x.p.menuTipo + '|' + x.p.plato; conteo[k] = (conteo[k] || 0) + 1; } });
    var tablaMenus = h('section', { clase: 'tarjeta' }, h('h2', { texto: 'Menús elegidos' }),
      h('div', { clase: 'tabla-envoltorio' }, h('table', null,
        h('thead', null, h('tr', null, h('th', { texto: 'Menú' }), h('th', { texto: 'Plato' }), h('th', { clase: 'num', texto: 'Personas' }))),
        h('tbody', null, menus.map(function (t) {
          return t.platos.map(function (pl) { return h('tr', null, h('td', { texto: t.nombre }), h('td', { texto: pl }), h('td', { clase: 'num', texto: String(conteo[t.id + '|' + pl] || 0) })); });
        }), h('tr', null, h('td', { texto: 'Sin elegir' }), h('td'), h('td', { clase: 'num', texto: String(pendientes) }))))));

    // Avisos de salud y accesibilidad
    var avisos = personas.filter(function (x) { return x.p.alergias.length || x.p.alergiasOtras || x.p.necesidades; });
    var tablaAvisos = h('section', { clase: 'tarjeta' }, h('h2', { texto: 'Alergias y necesidades' }),
      avisos.length ? h('div', { clase: 'tabla-envoltorio' }, h('table', null,
        h('thead', null, h('tr', null, ['Mesa', 'Persona', 'Alergias', 'Necesidades'].map(function (t) { return h('th', { texto: t }); }))),
        h('tbody', null, avisos.map(function (x) {
          return h('tr', null, h('td', { texto: x.m.numero || '—' }), h('td', { texto: [x.p.nombre, x.p.apellidos].join(' ') }),
            h('td', { texto: x.p.alergias.concat(x.p.alergiasOtras ? [x.p.alergiasOtras] : []).join(', ') }), h('td', { clase: x.p.necesidades ? 'marca-alerta' : '', texto: x.p.necesidades }));
        })))) : h('p', { clase: 'meta', texto: 'Nadie ha indicado alergias ni necesidades todavía.' }));

    // Propuesta de agrupación
    var propuesta = propuestaGrupos(A);
    var bloquePropuesta = propuesta.length ? h('section', { clase: 'tarjeta' }, h('h2', { texto: 'Grupos reducidos sin mesa' }),
      h('p', { clase: 'meta', style: 'margin-bottom: var(--e-3)', texto: 'Propuesta automática según sus preferencias. Para juntarlos, pon el mismo número de mesa a cada grupo.' }),
      h('ol', { style: 'margin: 0; padding-left: var(--e-6)' }, propuesta.map(function (x) {
        return h('li', { style: 'margin-top: var(--e-2)' },
          h('strong', { texto: x.total + ' personas' }), ' · ' + (x.clave === 'general' ? 'sin preferencia de carrera' : x.clave.replace('carrera:', '')) + ': ',
          x.grupos.map(function (g) { return (g.nombre || 'Grupo de ' + g.responsable) + ' (' + g.total + ')'; }).join(' + '));
      }))) : null;

    // Mesas agrupadas por número
    var porNumero = {};
    A.mesas.forEach(function (m) { (porNumero[m.numero || ''] = porNumero[m.numero || ''] || []).push(m); });
    var numeros = Object.keys(porNumero).sort(function (a, b) { return a === '' ? -1 : b === '' ? 1 : (+a) - (+b); });
    var listaMesas = h('section', { 'aria-labelledby': 'lista-mesas', style: 'margin-top: var(--e-10)' },
      h('h2', { id: 'lista-mesas', texto: 'Mesas' }),
      numeros.map(function (n) {
        var grupo = porNumero[n];
        var total = grupo.reduce(function (s, m) { return s + m.total; }, 0);
        var aviso = n && (total > 12 + (grupo.some(function (m) { return m.max13; }) ? 1 : 0) || total < 10);
        return h('div', { clase: 'grupo-numero' },
          h('h3', null, n ? 'Mesa ' + n : 'Sin número', ' ', h('span', { clase: aviso ? 'marca-alerta' : 'meta', texto: '· ' + plural(total, 'persona', 'personas') + (aviso ? ' (fuera de 10 a 12)' : '') })),
          grupo.map(function (m) { return mesaAdmin(m); }));
      }));

    pintar([
      h('div', { clase: 'cabeza-pagina' }, h('div', null, h('p', { clase: 'antetitulo', texto: 'Organización' }), h('h1', { texto: 'Mesas del ' + ((A.config.evento || {}).nombre || 'Paso del Ecuador') }),
        h('div', { clase: 'meta-mesa' }, h('span', { texto: plural(A.censo, 'persona', 'personas') + ' en el censo' }))),
        h('div', { clase: 'acciones' },
          h('button', { type: 'button', clase: 'boton texto', onclick: function () { cargarAdmin(claveAdmin()); } }, 'Actualizar'),
          h('button', { type: 'button', clase: 'boton texto', onclick: function () { try { sessionStorage.removeItem(CLAVE_ADMIN); } catch (e) { /* nada */ } vistaAdminEntrada(); } }, 'Salir'))),
      cifras, ajustes, bloquePropuesta, tablaMenus, tablaAvisos, listaMesas,
    ]);
  }

  function mesaAdmin(m) {
    var error = cajaError();
    var numero = h('input', { type: 'text', inputmode: 'numeric', value: m.numero || '', 'aria-label': 'Número de mesa', clase: 'numero', placeholder: 'N.º',
      onclick: function (e) { e.stopPropagation(); }, onkeydown: function (e) { if (e.key === ' ' || e.key === 'Enter') e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); guardar(); } } });
    var notas = h('textarea', { rows: '2', maxlength: '300', 'aria-label': 'Notas internas', placeholder: 'Notas internas', texto: m.notas || '' });
    var max13 = h('label', { clase: 'casilla', style: 'display: inline-flex' }, h('input', { type: 'checkbox', checked: m.max13 || false }), 'Permitir 13');
    var boton = h('button', { type: 'button', clase: 'boton secundario', onclick: function () { guardar(); } }, 'Guardar');
    function guardar() { accionAdmin(boton, error, 'adminMesa', { id: m.id, numero: numero.value, notas: notas.value, max13: max13.querySelector('input').checked }); }
    var est = textoEstado(m);
    return h('details', { clase: 'tarjeta mesa-admin' },
      h('summary', null, numero,
        h('div', null, h('div', { style: 'font-weight: var(--peso-medio)', texto: (m.nombre || 'Mesa de ' + m.responsable) }),
          h('div', { clase: 'meta', texto: (m.modalidad === 'reducida' ? 'Grupo reducido' + (m.preferencia === 'carrera' ? ' · prefiere ' + m.gradoPref : m.preferencia === 'facultad' ? ' · cualquiera de la facultad' : ' · le da igual') : 'Mesa completa') + ' · ' + m.responsable })),
        h('span', { clase: 'estado ' + est.clase, texto: m.total + '/' + m.max + ' · ' + (m.estado === 'lista' ? 'lista' : est.texto.toLowerCase()) })),
      h('div', { clase: 'cuerpo' },
        h('div', { clase: 'tabla-envoltorio' }, h('table', null,
          h('thead', null, h('tr', null, ['Persona', 'Carrera', 'Menú', 'Alergias', 'Necesidades', 'Teléfono', ''].map(function (t) { return h('th', { texto: t }); }))),
          h('tbody', null, m.personas.map(function (p) {
            return h('tr', null,
              h('td', null, [p.nombre, p.apellidos].join(' '), p.responsable ? h('div', { clase: 'meta', texto: 'Responsable' }) : null, !p.completa ? h('div', { clase: 'estado pendiente', texto: 'Faltan datos' }) : null),
              h('td', { texto: p.tipo === 'invitado' ? 'Invitado' : p.grado + (p.curso ? ' · ' + p.curso : '') }),
              h('td', { texto: p.menuTipo ? p.menuTipo + ' · ' + p.plato : '' }),
              h('td', { texto: p.alergias.concat(p.alergiasOtras ? [p.alergiasOtras] : []).join(', ') }),
              h('td', { clase: p.necesidades ? 'marca-alerta' : '', texto: p.necesidades }),
              h('td', { texto: p.telefono }),
              h('td', null, botonQuitarAdmin(p)));
          })))),
        h('div', { clase: 'acciones', style: 'margin-top: var(--e-4)' }, h('div', { style: 'flex: 1; min-width: 220px' }, notas), max13, boton),
        error));
  }

  function botonQuitarAdmin(p) {
    var b = h('button', { type: 'button', clase: 'boton texto peligro', onclick: function () {
      if (b.dataset.confirmar !== 'si') { b.dataset.confirmar = 'si'; b.textContent = '¿Seguro?'; return; }
      accionAdmin(b, null, 'adminQuitar', { id: p.id }).then(function (r) { if (!r.ok) nota(r.error); });
    } }, 'Quitar');
    return b;
  }

  arrancar();
})();
