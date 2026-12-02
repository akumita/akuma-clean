/**
 * AKUMA CLEAN — Conector de la tienda web (v2).
 *
 * Proyecto de Apps Script APARTE de tu panel de gestión (no modifica su código).
 *  - LEE: Productos, Config y Pedidos (para el historial de cada cliente).
 *  - AGREGA (nunca borra ni edita filas existentes, salvo el "tipoPrecio" del cliente cuando apruebas un mayorista):
 *      · Pedidos: una fila nueva por cada pedido web (origen = "web", estado = "nuevo"), con el mismo formato que tu panel.
 *      · Clientes: una fila nueva por cada cliente que se registra en la web (origen = "web").
 *  - Hojas propias: CuentasWeb (usuarios/contraseñas cifradas), WebFotos, PedidosWeb (copia de respaldo de cada pedido).
 *
 * Instalación y actualización: ver apps-script/LEEME.md
 */

const SHEET_ID = '1exnmU-WwGYitsY7mv4MZgaKes7vQYQLGVBzBU_DLD9A';   // planilla "Akuma Clean"
const LOGO_PDF_ID = '1DxnbggL12jt6CThFRTD2dpmf5e0zDiTC';            // "AKUMA CLEAN logo Vectorizado.pdf"

const CONFIG = {
  NEGOCIO: 'Akuma Clean',
  CATEGORIAS_OCULTAS: ['SALDO'],
  CATEGORIAS_SOLO_MAYORISTA: ['GRANEL'],   // solo las ven (y pueden pedir) los clientes con acceso mayorista
  RESPETAR_COLUMNA_WEB: false,   // true = solo productos con web = "si"
  OCULTAR_WEB_NO: false,         // true = esconder los que tienen web = "no"
  CARPETA_FOTOS: 'Akuma Clean - Fotos tienda',
  MINUTOS_CACHE: 5,
  HORAS_SESION_PANEL: 6,
  DIAS_SESION_CLIENTE: 30,
  AVISAR_POR_EMAIL: true,        // te llega un email por cada pedido web y cada solicitud mayorista
};

const H_CUENTAS = ['email', 'clienteId', 'nombre', 'hash', 'salt', 'google', 'verificado', 'creado', 'ultimoAcceso',
                   'mayorista', 'datosMayorista', 'sesiones'];
const H_FOTOS = ['codigo', 'url', 'fileId', 'fecha'];
const H_PEDWEB = ['fecha', 'id', 'numero', 'clienteId', 'nombre', 'email', 'tipoPrecio', 'entrega', 'direccion', 'itemsJSON', 'total', 'notas'];
const H_EXTRAS = ['codigo', 'oculto', 'destacado', 'oferta', 'ofertaHasta', 'descripcion', 'actualizado', 'sinStock'];
const H_WEBCONFIG = ['clave', 'valor'];
/** Ajustes de la tienda editables desde el panel (hoja WebConfig). */
const AJUSTES_DEFECTO = { aviso: '', abierta: 'si', mensajeCerrada: 'Por el momento no estamos tomando pedidos online. Escribinos por WhatsApp.',
                          minimoMinorista: 0, minimoMayorista: 0, horario: '' };

// ============================================================================
// ENTRADAS
// ============================================================================
function doGet(e) {
  const p = (e && e.parameter) || {};
  return responder_(() => {
    if (p.accion === 'catalogo') return catalogo_(null);
    if (p.accion === 'ping') return { ok: true, hora: new Date().toISOString(), version: 5 };
    throw new Error('Acción no soportada.');
  });
}

function doPost(e) {
  return responder_(() => {
    const b = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    switch (b.accion) {
      // Clientes
      case 'catalogo':        return catalogo_(cuentaOpcional_(b.sesion));
      case 'registrar':       return registrar_(b);
      case 'verificar':       return verificar_(b.email, b.codigo);
      case 'reenviarCodigo':  return enviarCodigo_(b.email, 'verificar');
      case 'ingresar':        return ingresar_(b.email, b.clave);
      case 'google':          return ingresarGoogle_(b.credencial);
      case 'olvide':          return enviarCodigo_(b.email, 'clave');
      case 'nuevaClave':      return nuevaClave_(b.email, b.codigo, b.clave);
      case 'yo':              return perfil_(cuenta_(b.sesion));
      case 'guardarPerfil':   return guardarPerfil_(cuenta_(b.sesion), b.datos);
      case 'pedirMayorista':  return pedirMayorista_(cuenta_(b.sesion), b.datos);
      case 'pedido':          return crearPedido_(cuenta_(b.sesion), b.pedido);
      case 'misPedidos':      return misPedidos_(cuenta_(b.sesion));
      case 'salir':           return salir_(b.sesion);
      case 'eliminarCuenta':  return eliminarCuenta_(cuenta_(b.sesion));
      // Panel (PIN)
      case 'login':           return login_(b.pin);
      case 'productos':       auth_(b.token); return productosPanel_();
      case 'subirFoto':       auth_(b.token); return subirFoto_(b.codigo, b.imagen);
      case 'quitarFoto':      auth_(b.token); return quitarFoto_(b.codigo);
      case 'solicitudes':     auth_(b.token); return solicitudes_();
      case 'resolverMayorista': auth_(b.token); return resolverMayorista_(b.email, b.aprobar);
      case 'logoDatos':       auth_(b.token); return logoDatos_();
      case 'resumen':         auth_(b.token); return resumen_();
      case 'pedidosWeb':      auth_(b.token); return pedidosWebPanel_(b.dias);
      case 'productosAdmin':  auth_(b.token); return productosAdmin_();
      case 'guardarExtra':    auth_(b.token); return guardarExtra_(b.codigo, b.campos);
      case 'guardarPrecio':   auth_(b.token); return guardarPrecio_(b.codigo, b.precios);
      case 'guardarExtrasLote': auth_(b.token); return guardarExtrasLote_(b.codigos, b.campos);
      case 'ajustes':         auth_(b.token); return ajustes_();
      case 'guardarAjustes':  auth_(b.token); return guardarAjustes_(b.ajustes);
      default: throw new Error('Acción no soportada.');
    }
  });
}

function responder_(fn) {
  let out;
  try { out = { ok: true, data: fn() }; }
  catch (err) { out = { ok: false, error: err.message }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/** Ejecutar desde el editor al instalar y cada vez que se actualiza este archivo (pide los permisos nuevos). */
function setup() {
  hojaPropia_('CuentasWeb', H_CUENTAS);
  hojaPropia_('WebFotos', H_FOTOS);
  hojaPropia_('PedidosWeb', H_PEDWEB);
  hojaPropia_('WebExtras', H_EXTRAS);
  hojaPropia_('WebConfig', H_WEBCONFIG);
  carpetaFotos_();
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('PIN_FOTOS')) {
    const pin = String(Math.floor(100000 + Math.random() * 900000));
    props.setProperty('PIN_FOTOS', pin);
    Logger.log('PIN del panel: ' + pin);
  } else {
    Logger.log('PIN del panel: el mismo de antes (Propiedades del script > PIN_FOTOS)');
  }
  try { Logger.log('Logo: ' + importarLogo()); } catch (err) { Logger.log('Logo: no se pudo importar automáticamente (' + err.message + '). Súbelo desde el panel > Logo.'); }
  // Toca MailApp para que el permiso de enviar emails quede autorizado
  Logger.log('Emails disponibles hoy: ' + MailApp.getRemainingDailyQuota());
  Logger.log('Listo. Productos visibles: ' + catalogo_(null).productos.length);
}

// ============================================================================
// CATÁLOGO (minorista para todos; mayorista solo para clientes aprobados)
// ============================================================================
function catalogo_(cuenta) {
  const mayorista = !!(cuenta && esMayorista_(cuenta));
  const clave = 'catalogo_' + (mayorista ? 'may' : 'min');
  const cache = CacheService.getScriptCache();
  const enCache = cache.get(clave);
  if (enCache) return JSON.parse(enCache);
  const fotos = mapaFotos_();
  const extras = mapaExtras_();
  const extrasVisibles = {};
  const productos = leerTabla_('Productos').filter(p => visibleParaCliente_(p, mayorista) && !(extras[clave_(p)] || {}).oculto).map(p => {
    const k = clave_(p);
    const fila = [k, String(p.nombre), String(p.categoria), String(p.presentacion || ''), String(p.unidad || ''),
                  num_(p.precioMinorista), fotos[k] || ''];
    if (mayorista) fila.push(num_(p.precioMayorista) > 0 ? num_(p.precioMayorista) : num_(p.precioMinorista), num_(p.minMayorista));
    const x = extras[k];
    if (x) {
      const oferta = ofertaVigente_(x, num_(p.precioMinorista));
      if (x.destacado || oferta || x.descripcion || x.sinStock) extrasVisibles[k] = { d: x.destacado ? 1 : 0, o: oferta || 0, t: x.descripcion || '', s: x.sinStock ? 1 : 0 };
    }
    return fila;
  });
  const aj = ajustes_();
  const data = {
    actualizado: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm'),
    origen: 'vivo', mayorista, logo: fotos.__logo__ || '', productos, extras: extrasVisibles,
    tienda: { aviso: aj.aviso, abierta: esSi_(aj.abierta), mensajeCerrada: aj.mensajeCerrada, horario: aj.horario,
              minimo: num_(mayorista ? aj.minimoMayorista : aj.minimoMinorista) },
  };
  try { cache.put(clave, JSON.stringify(data), CONFIG.MINUTOS_CACHE * 60); } catch (e) {}
  return data;
}

function visible_(p) {
  if (!esSi_(p.activo) || num_(p.precioMinorista) <= 0) return false;
  if (CONFIG.CATEGORIAS_OCULTAS.indexOf(String(p.categoria).toUpperCase()) >= 0) return false;
  const web = String(p.web || '').trim().toLowerCase();
  if (CONFIG.RESPETAR_COLUMNA_WEB) return web === 'si' || web === 'sí';
  if (CONFIG.OCULTAR_WEB_NO && web === 'no') return false;
  return true;
}

/** Además de visible_: las categorías mayoristas (ej. GRANEL) solo para clientes aprobados. */
function visibleParaCliente_(p, mayorista) {
  if (!visible_(p)) return false;
  return mayorista || CONFIG.CATEGORIAS_SOLO_MAYORISTA.indexOf(String(p.categoria).toUpperCase()) < 0;
}

function clave_(p) { return String(p.codigo || p.id || '').trim(); }

// ============================================================================
// CUENTAS DE CLIENTES
// ============================================================================
function registrar_(b) {
  const email = normEmail_(b.email);
  const nombre = limpiar_(b.nombre, 100);
  const clave = String(b.clave || '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new Error('Escribí un email válido.');
  if (!nombre) throw new Error('Escribí tu nombre.');
  if (clave.length < 6) throw new Error('La contraseña debe tener al menos 6 caracteres.');
  return conLock_(() => {
    const t = tablaCuentas_();
    const ex = t.filas.find(c => c.email === email);
    if (ex && esSi_(ex.verificado) && ex.hash) throw new Error('Ya existe una cuenta con ese email. Ingresá o recuperá tu contraseña.');
    const salt = Utilities.getUuid();
    const pendiente = { nombre, hash: hashClave_(clave, salt), salt, telefono: limpiar_(b.telefono, 40) };
    // La contraseña recién se aplica al confirmar el código enviado a ese email (así nadie puede apropiarse de un email ajeno)
    CacheService.getScriptCache().put('pend_' + email, JSON.stringify(pendiente), 900);
    if (!ex) agregarFila_(t, { email, nombre, verificado: 'no', creado: new Date(), mayorista: 'no', sesiones: '[]',
                               datosMayorista: JSON.stringify({ telefono: pendiente.telefono }) });
    enviarCodigoSinLock_(email, 'verificar');
    return { verificar: true, email };
  });
}

function verificar_(email, codigo) {
  email = normEmail_(email);
  validarCodigo_(email, 'verificar', codigo);
  return conLock_(() => {
    const t = tablaCuentas_();
    const c = t.filas.find(x => x.email === email);
    if (!c) throw new Error('No encontramos la cuenta.');
    const cambios = { verificado: 'si' };
    const pend = parseJson_(CacheService.getScriptCache().get('pend_' + email), null);
    if (pend) {
      Object.assign(cambios, { hash: pend.hash, salt: pend.salt, nombre: c.nombre || pend.nombre });
      CacheService.getScriptCache().remove('pend_' + email);
    }
    if (!cambios.hash && !c.hash && !c.google) throw new Error('El registro venció. Volvé a crear la cuenta.');
    actualizarFila_(t, c, cambios);
    return sesionNueva_(email);
  });
}

function ingresar_(email, clave) {
  email = normEmail_(email);
  const c = tablaCuentas_().filas.find(x => x.email === email);
  if (!c || !c.hash || hashClave_(String(clave || ''), c.salt) !== c.hash) {
    Utilities.sleep(800);
    throw new Error(c && c.google && !c.hash ? 'Esa cuenta entra con Google. Usá el botón "Entrar con Google".' : 'Email o contraseña incorrectos.');
  }
  return conLock_(() => sesionNueva_(email));
}

/** "Entrar con Google": verifica el token con Google y crea/vincula la cuenta por email. */
function ingresarGoogle_(credencial) {
  const clientId = PropertiesService.getScriptProperties().getProperty('GOOGLE_CLIENT_ID');
  if (!clientId) throw new Error('El acceso con Google todavía no está configurado.');
  const r = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(credencial || ''), { muteHttpExceptions: true });
  const t = JSON.parse(r.getContentText() || '{}');
  if (r.getResponseCode() !== 200 || t.aud !== clientId || String(t.email_verified) !== 'true') throw new Error('No se pudo verificar tu cuenta de Google.');
  const email = normEmail_(t.email);
  return conLock_(() => {
    const tab = tablaCuentas_();
    const c = tab.filas.find(x => x.email === email);
    if (c) actualizarFila_(tab, c, { google: t.sub, verificado: 'si', nombre: c.nombre || t.name || email });
    else agregarFila_(tab, { email, nombre: limpiar_(t.name || email, 100), google: t.sub, verificado: 'si', creado: new Date(), mayorista: 'no', sesiones: '[]' });
    return sesionNueva_(email);
  });
}

function nuevaClave_(email, codigo, clave) {
  email = normEmail_(email);
  if (String(clave || '').length < 6) throw new Error('La contraseña debe tener al menos 6 caracteres.');
  validarCodigo_(email, 'clave', codigo);
  return conLock_(() => {
    const t = tablaCuentas_();
    const c = t.filas.find(x => x.email === email);
    if (!c) throw new Error('No encontramos la cuenta.');
    const salt = Utilities.getUuid();
    actualizarFila_(t, c, { hash: hashClave_(String(clave), salt), salt, verificado: 'si', sesiones: '[]' });
    return sesionNueva_(email);
  });
}

/** Crea la sesión y, si hace falta, el cliente en la hoja Clientes de tu panel. Llamar dentro de conLock_. */
function sesionNueva_(email) {
  const t = tablaCuentas_();
  const c = t.filas.find(x => x.email === email);
  let clienteId = c.clienteId;
  const primeraVez = !clienteId;
  if (!clienteId || !leerTabla_('Clientes').some(x => String(x.id) === String(clienteId))) clienteId = vincularCliente_(c);
  if (primeraVez) {
    const cli = leerTabla_('Clientes').find(x => String(x.id) === String(clienteId)) || {};
    const yaMay = String(cli.tipoPrecio).toLowerCase() === 'mayorista';
    avisar_('Nuevo cliente en la tienda: ' + (cli.nombre || c.nombre || email),
      ['Se registró ' + (cli.nombre || c.nombre || '') + ' (' + email + ')' + (cli.telefono ? ' · Tel: ' + cli.telefono : ''),
       yaMay ? 'Ya figuraba en tu panel como MAYORISTA: ve esos precios.' : 'Ve precios minoristas.',
       '', yaMay ? '' : 'Para darle acceso mayorista (y a granel): panel de la tienda > Clientes > "Dar acceso mayorista", o poné tipo de precio "mayorista" en tu panel.']);
  }
  const token = Utilities.getUuid() + Utilities.getUuid();
  const sesiones = parseJson_(c.sesiones, []).filter(s => s.v > Date.now()).slice(-4);
  sesiones.push({ h: sha_(token), v: Date.now() + CONFIG.DIAS_SESION_CLIENTE * 86400000 });
  actualizarFila_(t, c, { clienteId, sesiones: JSON.stringify(sesiones), ultimoAcceso: new Date() });
  return { sesion: token };
}

/** Busca un cliente del panel con ese email; si no hay, lo crea (origen "web", minorista). */
function vincularCliente_(c) {
  const sh = hoja_('Clientes');
  const tabla = leerTabla_('Clientes');
  const ex = tabla.find(x => normEmail_(x.email) === c.email);
  if (ex) return String(ex.id);
  const extra = parseJson_(c.datosMayorista, {});
  const id = nuevoId_();
  agregarPorEncabezado_(sh, {
    id, nombre: c.nombre || c.email, telefono: extra.telefono || '', direccion: extra.direccion || '', localidad: extra.localidad || '',
    zonaId: '', distanciaKm: 0, tipoPrecio: 'minorista', limiteCredito: 0, notas: 'Cuenta creada en la tienda web',
    activo: 'si', creado: new Date().toISOString(), email: c.email, origen: 'web',
  });
  return id;
}

function cuenta_(sesion) {
  const c = cuentaOpcional_(sesion);
  if (!c) throw new Error('SESION_CLIENTE');
  return c;
}

function cuentaOpcional_(sesion) {
  if (!sesion) return null;
  const h = sha_(String(sesion));
  const ahora = Date.now();
  return tablaCuentas_().filas.find(c => c.sesiones && parseJson_(c.sesiones, []).some(s => s.h === h && s.v > ahora)) || null;
}

function salir_(sesion) {
  const c = cuentaOpcional_(sesion);
  if (c) conLock_(() => {
    const t = tablaCuentas_();
    const fila = t.filas.find(x => x.email === c.email);
    actualizarFila_(t, fila, { sesiones: JSON.stringify(parseJson_(fila.sesiones, []).filter(s => s.h !== sha_(String(sesion)))) });
  });
  return true;
}

/**
 * Borra la cuenta web (usuario, contraseña cifrada, sesiones y datos de solicitud mayorista).
 * Los pedidos y la ficha del cliente en tu panel se conservan como registro comercial; se anota la baja en la ficha.
 */
function eliminarCuenta_(c) {
  conLock_(() => {
    const t = tablaCuentas_();
    const fila = t.filas.find(x => x.email === c.email);
    if (fila) t.sh.deleteRow(fila._fila);
    const cli = leerTabla_('Clientes').find(x => String(x.id) === String(c.clienteId));
    if (cli) actualizarPorEncabezado_(hoja_('Clientes'), cli._fila, {
      notas: [String(cli.notas || ''), 'Cuenta web eliminada por el cliente el ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy')].filter(String).join(' · '),
    });
  });
  avisar_('Un cliente eliminó su cuenta web: ' + (c.nombre || c.email), ['Email: ' + c.email, 'Sus pedidos y su ficha siguen en tu panel.']);
  return true;
}

function clientePanel_(c) {
  return leerTabla_('Clientes').find(x => String(x.id) === String(c.clienteId)) || null;
}

/** Mayorista = el cliente tiene tipoPrecio "mayorista" en tu panel (lo cambias tú o con el botón Aprobar). */
function esMayorista_(c) {
  const cli = clientePanel_(c);
  return !!cli && String(cli.tipoPrecio).toLowerCase() === 'mayorista';
}

function perfil_(c) {
  const cli = clientePanel_(c) || {};
  const may = String(cli.tipoPrecio).toLowerCase() === 'mayorista';
  return {
    email: c.email, nombre: cli.nombre || c.nombre, telefono: String(cli.telefono || ''), direccion: String(cli.direccion || ''),
    localidad: String(cli.localidad || ''), google: !!c.google,
    mayorista: may ? 'aprobado' : (c.mayorista === 'pendiente' || c.mayorista === 'rechazado' ? c.mayorista : 'no'),
  };
}

function guardarPerfil_(c, d) {
  d = d || {};
  return conLock_(() => {
    const sh = hoja_('Clientes');
    const cli = leerTabla_('Clientes').find(x => String(x.id) === String(c.clienteId));
    if (!cli) throw new Error('No encontramos tu ficha de cliente.');
    actualizarPorEncabezado_(sh, cli._fila, {
      nombre: limpiar_(d.nombre, 100) || cli.nombre, telefono: limpiar_(d.telefono, 40),
      direccion: limpiar_(d.direccion, 200), localidad: limpiar_(d.localidad, 80),
    });
    return perfil_(c);
  });
}

function pedirMayorista_(c, d) {
  d = d || {};
  const datos = { comercio: limpiar_(d.comercio, 100), cuit: limpiar_(d.cuit, 20), rubro: limpiar_(d.rubro, 80),
                  telefono: limpiar_(d.telefono, 40), direccion: limpiar_(d.direccion, 200), localidad: limpiar_(d.localidad, 80) };
  if (!datos.comercio || !datos.telefono) throw new Error('Completá el nombre del comercio y un teléfono.');
  conLock_(() => {
    const t = tablaCuentas_();
    actualizarFila_(t, t.filas.find(x => x.email === c.email), { mayorista: 'pendiente', datosMayorista: JSON.stringify(datos) });
  });
  avisar_('Solicitud de precios mayoristas: ' + datos.comercio,
    ['Cliente: ' + (c.nombre || '') + ' (' + c.email + ')', 'Comercio: ' + datos.comercio, 'CUIT: ' + datos.cuit, 'Rubro: ' + datos.rubro,
     'Teléfono: ' + datos.telefono, 'Dirección: ' + datos.direccion + ' ' + datos.localidad, '',
     'Para aprobar: entrá al panel de la tienda > Mayoristas, o cambiá su tipo de precio a "mayorista" en tu panel.']);
  return perfil_(Object.assign(c, { mayorista: 'pendiente' }));
}

// ============================================================================
// PEDIDOS: entran a la hoja Pedidos de tu panel
// ============================================================================
function crearPedido_(c, ped) {
  ped = ped || {};
  const cli = clientePanel_(c);
  if (!cli) throw new Error('No encontramos tu ficha de cliente. Volvé a ingresar.');
  const mayorista = String(cli.tipoPrecio).toLowerCase() === 'mayorista';
  const aj = ajustes_();
  if (!esSi_(aj.abierta)) throw new Error(aj.mensajeCerrada || 'Por el momento no estamos tomando pedidos online.');
  const extras = mapaExtras_();
  const prods = {};
  leerTabla_('Productos').filter(p => visibleParaCliente_(p, mayorista) && !(extras[clave_(p)] || {}).oculto).forEach(p => { prods[clave_(p)] = p; });
  const items = [];
  (ped.items || []).slice(0, 100).forEach(it => {
    const p = prods[String(it.codigo)];
    const n = Math.min(num_(it.cantidad), 9999);
    if (!p || n <= 0 || (extras[clave_(p)] || {}).sinStock) return;
    const oferta = mayorista ? 0 : ofertaVigente_(extras[clave_(p)], num_(p.precioMinorista));
    const precio = mayorista && num_(p.precioMayorista) > 0 ? num_(p.precioMayorista) : (oferta || num_(p.precioMinorista));
    items.push({ productoId: String(p.id), nombre: String(p.nombre), presentacion: String(p.presentacion || ''), unidad: String(p.unidad || 'u'),
                 cantidad: n, precio, costo: num_(p.costo) });
  });
  if (!items.length) throw new Error('El pedido está vacío.');
  const subtotal = items.reduce((s, i) => s + i.cantidad * i.precio, 0);
  const minimo = num_(mayorista ? aj.minimoMayorista : aj.minimoMinorista);
  if (minimo > 0 && subtotal < minimo) throw new Error('El pedido mínimo es de $' + minimo + '. Tu pedido suma $' + subtotal + '.');
  const costoTotal = items.reduce((s, i) => s + i.cantidad * i.costo, 0);
  const entrega = ped.entrega === 'ENVIO' ? 'Envío a: ' + limpiar_(ped.direccion, 200) : 'Retira en el local';
  const notas = ['[Pedido web]', entrega, limpiar_(ped.telefono, 40) ? 'Tel: ' + limpiar_(ped.telefono, 40) : '', limpiar_(ped.notas, 500)].filter(String).join(' · ');
  const ahora = new Date().toISOString();
  const res = conLock_(() => {
    const sh = hoja_('Pedidos');
    const pedidos = leerTabla_('Pedidos');
    const numero = pedidos.reduce((m, p) => Math.max(m, num_(p.numero)), 0) + 1;
    const id = nuevoId_();
    agregarPorEncabezado_(sh, {
      id, numero, clienteId: String(cli.id), clienteNombre: String(cli.nombre), tipoPrecio: mayorista ? 'mayorista' : 'minorista',
      items: JSON.stringify(items), subtotal, descuentoPct: 0, descuento: 0, envio: 0, envioManual: 'no', total: subtotal, costoTotal,
      pagado: 0, estado: 'nuevo', stockDescontado: 'no', zonaId: cli.zonaId || '', distanciaKm: num_(cli.distanciaKm), fechaEntrega: '',
      notas, creadoPor: 'web', creado: ahora, actualizado: ahora,
      historial: JSON.stringify([{ f: ahora, u: 'Tienda web', a: 'Creó el pedido desde la tienda web' }]),
      cotizacion: num_(config_('dolarCostos')), origen: 'web',
    });
    agregarPorEncabezado_(hojaPropia_('PedidosWeb', H_PEDWEB), {
      fecha: new Date(), id, numero, clienteId: String(cli.id), nombre: String(cli.nombre), email: c.email,
      tipoPrecio: mayorista ? 'mayorista' : 'minorista', entrega: ped.entrega === 'ENVIO' ? 'ENVIO' : 'RETIRO',
      direccion: limpiar_(ped.direccion, 200), itemsJSON: JSON.stringify(items), total: subtotal, notas,
    });
    return { id, numero, total: subtotal, fecha: ahora };
  });
  avisar_('Nuevo pedido web N° ' + res.numero + ' — ' + cli.nombre + ' — $' + subtotal,
    ['Cliente: ' + cli.nombre + ' (' + c.email + ')' + (mayorista ? ' · MAYORISTA' : ''), entrega, ''].concat(
      items.map(i => '• ' + i.cantidad + ' × ' + i.nombre + ' — $' + (i.cantidad * i.precio))).concat(['', 'Total: $' + subtotal, 'Ya está en tu panel, en Pedidos (estado "nuevo").']));
  return res;
}

function misPedidos_(c) {
  const cli = clientePanel_(c);
  if (!cli) return [];
  return leerTabla_('Pedidos').filter(p => String(p.clienteId) === String(cli.id)).reverse().slice(0, 60).map(p => ({
    numero: num_(p.numero), fecha: p.creado instanceof Date ? p.creado.toISOString() : String(p.creado), estado: String(p.estado),
    origen: String(p.origen || ''), tipoPrecio: String(p.tipoPrecio || ''), subtotal: num_(p.subtotal), descuento: num_(p.descuento),
    envio: num_(p.envio), total: num_(p.total), pagado: num_(p.pagado), notas: String(p.notas || '').replace(/^\[Pedido web\] · /, ''),
    items: parseJson_(p.items, []).map(i => ({ nombre: i.nombre, presentacion: i.presentacion, unidad: i.unidad, cantidad: i.cantidad, precio: i.precio })),
  }));
}

// ============================================================================
// PANEL DE LA TIENDA (PIN): fotos, logo y aprobación de mayoristas
// ============================================================================
function login_(pin) {
  const real = PropertiesService.getScriptProperties().getProperty('PIN_FOTOS');
  if (!real) throw new Error('Falta ejecutar setup() en el editor.');
  if (String(pin || '').trim() !== real) { Utilities.sleep(1200); throw new Error('PIN incorrecto.'); }
  const token = Utilities.getUuid();
  CacheService.getScriptCache().put('ses_' + token, '1', CONFIG.HORAS_SESION_PANEL * 3600);
  return { token };
}

function auth_(token) {
  if (!token || !CacheService.getScriptCache().get('ses_' + token)) throw new Error('SESION_VENCIDA');
}

function productosPanel_() {
  const fotos = mapaFotos_();
  return {
    logo: fotos.__logo__ || '',
    productos: leerTabla_('Productos').filter(p => esSi_(p.activo) && clave_(p) && CONFIG.CATEGORIAS_OCULTAS.indexOf(String(p.categoria).toUpperCase()) < 0)
      .map(p => ({ codigo: clave_(p), nombre: String(p.nombre), categoria: String(p.categoria), precio: num_(p.precioMinorista), foto: fotos[clave_(p)] || '' })),
  };
}

/** Todos los clientes registrados en la web (los que pidieron acceso mayorista, primero). */
function solicitudes_() {
  const clientes = {};
  leerTabla_('Clientes').forEach(c => { clientes[String(c.id)] = c; });
  const orden = { pendiente: 0, no: 1, rechazado: 2, aprobado: 3 };
  return tablaCuentas_().filas.filter(c => esSi_(c.verificado)).map(c => {
    const cli = clientes[c.clienteId] || {};
    const may = String(cli.tipoPrecio).toLowerCase() === 'mayorista';
    return { email: c.email, nombre: cli.nombre || c.nombre, telefono: String(cli.telefono || ''), creado: c.creado,
             datos: parseJson_(c.datosMayorista, {}), estado: may ? 'aprobado' : (c.mayorista === 'pendiente' || c.mayorista === 'rechazado' ? c.mayorista : 'no') };
  }).sort((a, b) => orden[a.estado] - orden[b.estado] || String(b.creado).localeCompare(String(a.creado)));
}

/** Aprobar = poner tipoPrecio "mayorista" al cliente en tu hoja Clientes (lo único que se edita de tu panel). */
function resolverMayorista_(email, aprobar) {
  email = normEmail_(email);
  conLock_(() => {
    const t = tablaCuentas_();
    const c = t.filas.find(x => x.email === email);
    if (!c) throw new Error('Cuenta no encontrada.');
    const cli = leerTabla_('Clientes').find(x => String(x.id) === String(c.clienteId));
    if (cli) actualizarPorEncabezado_(hoja_('Clientes'), cli._fila, { tipoPrecio: aprobar ? 'mayorista' : 'minorista' });
    actualizarFila_(t, c, { mayorista: aprobar ? 'aprobado' : 'rechazado' });
  });
  CacheService.getScriptCache().removeAll(['catalogo_may', 'catalogo_min']);
  if (aprobar) {
    try {
      MailApp.sendEmail({ to: email, name: CONFIG.NEGOCIO, subject: 'Ya tenés acceso a precios mayoristas en ' + CONFIG.NEGOCIO,
        htmlBody: '<p>¡Hola! Tu cuenta fue aprobada: al ingresar a la tienda vas a ver los precios mayoristas.</p>' });
    } catch (e) {}
  }
  return solicitudes_();
}

/** imagen = "data:image/...;base64,..." (el panel ya la recortó y le puso el logo). codigo "__logo__" = logo del negocio. */
function subirFoto_(codigo, imagen) {
  codigo = String(codigo || '').trim();
  const m = String(imagen || '').match(/^data:(image\/(jpeg|png|webp));base64,(.+)$/);
  if (!codigo || !m) throw new Error('Imagen inválida.');
  const bytes = Utilities.base64Decode(m[3]);
  if (bytes.length > 4 * 1024 * 1024) throw new Error('La imagen pesa demasiado (máx. 4 MB).');
  const nombre = codigo.replace(/[^\w-]/g, '_') + '.' + (m[2] === 'jpeg' ? 'jpg' : m[2]);
  return guardarImagen_(codigo, Utilities.newBlob(bytes, m[1], nombre));
}

function guardarImagen_(codigo, blob) {
  const file = carpetaFotos_().createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  const url = 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1000';
  conLock_(() => {
    const sh = hojaPropia_('WebFotos', H_FOTOS);
    const vals = sh.getDataRange().getValues();
    let fila = -1;
    for (let i = 1; i < vals.length; i++) if (String(vals[i][0]) === codigo) { fila = i + 1; break; }
    if (fila > 0) {
      const viejo = String(vals[fila - 1][2]);
      sh.getRange(fila, 1, 1, 4).setValues([[codigo, url, file.getId(), new Date()]]);
      if (viejo) try { DriveApp.getFileById(viejo).setTrashed(true); } catch (e) {}
    } else {
      sh.appendRow([codigo, url, file.getId(), new Date()]);
    }
  });
  CacheService.getScriptCache().removeAll(['catalogo_may', 'catalogo_min']);
  return { url };
}

function quitarFoto_(codigo) {
  conLock_(() => {
    const sh = hojaPropia_('WebFotos', H_FOTOS);
    const vals = sh.getDataRange().getValues();
    for (let i = vals.length - 1; i >= 1; i--) {
      if (String(vals[i][0]) === String(codigo)) {
        try { DriveApp.getFileById(String(vals[i][2])).setTrashed(true); } catch (e) {}
        sh.deleteRow(i + 1);
      }
    }
  });
  CacheService.getScriptCache().removeAll(['catalogo_may', 'catalogo_min']);
  return true;
}

// ---------- Inicio (resumen) ----------
function resumen_() {
  const tz = Session.getScriptTimeZone();
  const dia = d => Utilities.formatDate(new Date(d), tz, 'yyyy-MM-dd');
  const hoy = dia(new Date());
  const hace7 = Date.now() - 7 * 86400000;
  const web = leerTabla_('Pedidos').filter(p => String(p.origen) === 'web' && String(p.estado) !== 'cancelado');
  const semana = web.filter(p => new Date(p.creado).getTime() >= hace7);
  const cuentas = tablaCuentas_().filas.filter(c => esSi_(c.verificado));
  const fotos = mapaFotos_();
  const activos = leerTabla_('Productos').filter(visible_);
  const porProducto = {};
  semana.forEach(p => parseJson_(p.items, []).forEach(i => {
    const x = porProducto[i.nombre] = porProducto[i.nombre] || { nombre: i.nombre, cantidad: 0, total: 0 };
    x.cantidad += num_(i.cantidad); x.total += num_(i.cantidad) * num_(i.precio);
  }));
  return {
    hoy: { pedidos: web.filter(p => dia(p.creado) === hoy).length, total: web.filter(p => dia(p.creado) === hoy).reduce((s, p) => s + num_(p.total), 0) },
    semana: { pedidos: semana.length, total: semana.reduce((s, p) => s + num_(p.total), 0) },
    porPreparar: web.filter(p => ['nuevo', 'preparacion', 'listo'].indexOf(String(p.estado)) >= 0).length,
    clientes: cuentas.length,
    clientesNuevos: cuentas.filter(c => new Date(c.creado).getTime() >= hace7).length,
    solicitudes: cuentas.filter(c => c.mayorista === 'pendiente').length,
    sinFoto: activos.filter(p => !fotos[clave_(p)]).length,
    productos: activos.length,
    masVendidos: Object.keys(porProducto).map(k => porProducto[k]).sort((a, b) => b.cantidad - a.cantidad).slice(0, 5),
    tiendaAbierta: esSi_(ajustes_().abierta),
  };
}

// ---------- Pedidos web (solo lectura: el estado se cambia en tu panel) ----------
function pedidosWebPanel_(dias) {
  const desde = Date.now() - (num_(dias) || 30) * 86400000;
  const cuentas = {};
  tablaCuentas_().filas.forEach(c => { if (c.clienteId) cuentas[c.clienteId] = c.email; });
  const clientes = {};
  leerTabla_('Clientes').forEach(c => { clientes[String(c.id)] = c; });
  return leerTabla_('Pedidos').filter(p => String(p.origen) === 'web' && new Date(p.creado).getTime() >= desde).reverse().map(p => {
    const cli = clientes[String(p.clienteId)] || {};
    return { numero: num_(p.numero), fecha: String(p.creado), estado: String(p.estado), cliente: String(p.clienteNombre),
             telefono: String(cli.telefono || ''), email: cuentas[String(p.clienteId)] || String(cli.email || ''), direccion: [cli.direccion, cli.localidad].filter(String).join(', '),
             tipoPrecio: String(p.tipoPrecio), total: num_(p.total), pagado: num_(p.pagado), notas: String(p.notas || ''),
             items: parseJson_(p.items, []).map(i => ({ nombre: i.nombre, presentacion: i.presentacion, cantidad: i.cantidad, precio: i.precio })) };
  });
}

// ---------- Productos: visibilidad, destacados, ofertas y descripción (hoja propia WebExtras) ----------
function mapaExtras_() {
  const sh = ss_().getSheetByName('WebExtras');
  const m = {};
  if (!sh) return m;
  const vals = sh.getDataRange().getValues();
  const head = vals.shift().map(String);
  vals.forEach(r => {
    const o = {};
    head.forEach((h, i) => { o[h] = r[i]; });
    if (!o.codigo) return;
    m[String(o.codigo)] = { oculto: esSi_(o.oculto), destacado: esSi_(o.destacado), oferta: num_(o.oferta),
                            ofertaHasta: o.ofertaHasta ? new Date(o.ofertaHasta) : null, descripcion: String(o.descripcion || ''), sinStock: esSi_(o.sinStock) };
  });
  return m;
}

/** Precio de oferta si está cargado, es menor al de lista y no venció. */
function ofertaVigente_(x, precioLista) {
  if (!x || !x.oferta || x.oferta >= precioLista) return 0;
  if (x.ofertaHasta && !isNaN(x.ofertaHasta) && x.ofertaHasta.getTime() + 86400000 < Date.now()) return 0;
  return x.oferta;
}

function productosAdmin_() {
  const fotos = mapaFotos_();
  const extras = mapaExtras_();
  return leerTabla_('Productos').filter(p => esSi_(p.activo) && clave_(p) && CONFIG.CATEGORIAS_OCULTAS.indexOf(String(p.categoria).toUpperCase()) < 0).map(p => {
    const k = clave_(p);
    const x = extras[k] || {};
    return { codigo: k, nombre: String(p.nombre), categoria: String(p.categoria), precio: num_(p.precioMinorista), precioMayorista: num_(p.precioMayorista),
             foto: fotos[k] || '', soloMayorista: CONFIG.CATEGORIAS_SOLO_MAYORISTA.indexOf(String(p.categoria).toUpperCase()) >= 0,
             oculto: !!x.oculto, destacado: !!x.destacado, oferta: x.oferta || 0,
             ofertaHasta: x.ofertaHasta && !isNaN(x.ofertaHasta) ? Utilities.formatDate(x.ofertaHasta, Session.getScriptTimeZone(), 'yyyy-MM-dd') : '',
             ofertaVigente: !!ofertaVigente_(x, num_(p.precioMinorista)), descripcion: x.descripcion || '', sinStock: !!x.sinStock };
  });
}

function guardarExtra_(codigo, campos) {
  codigo = String(codigo || '').trim();
  if (!codigo) throw new Error('Falta el producto.');
  campos = campos || {};
  conLock_(() => {
    const sh = hojaPropia_('WebExtras', H_EXTRAS);
    const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
    const vals = sh.getDataRange().getValues();
    let fila = -1;
    for (let i = 1; i < vals.length; i++) if (String(vals[i][0]) === codigo) { fila = i + 1; break; }
    const actual = {};
    if (fila > 0) head.forEach((h, i) => { actual[h] = vals[fila - 1][i]; });
    const nuevo = Object.assign({ codigo }, actual);
    if ('oculto' in campos) nuevo.oculto = campos.oculto ? 'si' : '';
    if ('destacado' in campos) nuevo.destacado = campos.destacado ? 'si' : '';
    if ('sinStock' in campos) nuevo.sinStock = campos.sinStock ? 'si' : '';
    if ('oferta' in campos) nuevo.oferta = num_(campos.oferta) > 0 ? num_(campos.oferta) : '';
    if ('ofertaHasta' in campos) nuevo.ofertaHasta = campos.ofertaHasta ? new Date(String(campos.ofertaHasta) + 'T12:00:00') : '';
    if ('descripcion' in campos) nuevo.descripcion = limpiar_(campos.descripcion, 600);
    nuevo.actualizado = new Date();
    const fil = head.map(h => (nuevo[h] === undefined || nuevo[h] === null) ? '' : nuevo[h]);
    if (fila > 0) sh.getRange(fila, 1, 1, head.length).setValues([fil]); else sh.appendRow(fil);
  });
  CacheService.getScriptCache().removeAll(['catalogo_may', 'catalogo_min']);
  return productosAdmin_().find(p => p.codigo === codigo);
}


/** Cambia el precio minorista y/o mayorista de un producto en la hoja Productos del panel (solo esas celdas y "actualizado"). */
function guardarPrecio_(codigo, precios) {
  codigo = String(codigo || '').trim();
  precios = precios || {};
  const cambios = {};
  ['precioMinorista', 'precioMayorista'].forEach(k => {
    if (!(k in precios)) return;
    const v = Number(precios[k]);
    if (!isFinite(v) || v < 0 || v > 100000000) throw new Error('Precio inválido.');
    cambios[k] = Math.round(v * 100) / 100;
  });
  if (!codigo || !Object.keys(cambios).length) throw new Error('Faltan datos del precio.');
  conLock_(() => {
    const p = leerTabla_('Productos').find(x => clave_(x) === codigo);
    if (!p) throw new Error('Producto no encontrado.');
    cambios.actualizado = new Date().toISOString();
    actualizarPorEncabezado_(hoja_('Productos'), p._fila, cambios);
  });
  CacheService.getScriptCache().removeAll(['catalogo_may', 'catalogo_min']);
  return productosAdmin_().find(p => p.codigo === codigo);
}

/** Oculta/muestra o marca sin stock/con stock varios productos de una vez (hoja propia WebExtras). */
function guardarExtrasLote_(codigos, campos) {
  codigos = [...new Set((codigos || []).map(c => String(c).trim()).filter(Boolean))].slice(0, 500);
  campos = campos || {};
  const cambios = {};
  ['oculto', 'sinStock'].forEach(k => { if (k in campos) cambios[k] = campos[k] ? 'si' : ''; });
  if (!codigos.length || !Object.keys(cambios).length) throw new Error('Elegí productos y una acción.');
  conLock_(() => {
    const sh = hojaPropia_('WebExtras', H_EXTRAS);
    const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
    const vals = sh.getDataRange().getValues().map(r => head.map((_, j) => r[j] === undefined ? '' : r[j]));
    const filaDe = {};
    for (let i = 1; i < vals.length; i++) filaDe[String(vals[i][0])] = i;
    const nuevas = [];
    codigos.forEach(c => {
      let r;
      if (c in filaDe) r = vals[filaDe[c]]; else { r = head.map(() => ''); r[head.indexOf('codigo')] = c; nuevas.push(r); }
      Object.keys(cambios).forEach(k => { const j = head.indexOf(k); if (j >= 0) r[j] = cambios[k]; });
      const ja = head.indexOf('actualizado'); if (ja >= 0) r[ja] = new Date();
    });
    if (vals.length > 1) sh.getRange(2, 1, vals.length - 1, head.length).setValues(vals.slice(1));
    if (nuevas.length) sh.getRange(sh.getLastRow() + 1, 1, nuevas.length, head.length).setValues(nuevas);
  });
  CacheService.getScriptCache().removeAll(['catalogo_may', 'catalogo_min']);
  return productosAdmin_();
}
// ---------- Ajustes de la tienda (hoja propia WebConfig) ----------
function ajustes_() {
  const sh = ss_().getSheetByName('WebConfig');
  const a = Object.assign({}, AJUSTES_DEFECTO);
  if (sh) sh.getDataRange().getValues().slice(1).forEach(r => { if (r[0] && String(r[0]) in AJUSTES_DEFECTO) a[String(r[0])] = r[1]; });
  return a;
}

function guardarAjustes_(nuevos) {
  nuevos = nuevos || {};
  conLock_(() => {
    const sh = hojaPropia_('WebConfig', H_WEBCONFIG);
    const vals = sh.getDataRange().getValues();
    Object.keys(AJUSTES_DEFECTO).forEach(k => {
      if (!(k in nuevos)) return;
      let v = nuevos[k];
      if (k === 'abierta') v = v ? 'si' : 'no';
      else if (k.indexOf('minimo') === 0) v = Math.max(0, num_(v));
      else v = limpiar_(v, 300);
      let fila = -1;
      for (let i = 1; i < vals.length; i++) if (String(vals[i][0]) === k) { fila = i + 1; break; }
      if (fila > 0) sh.getRange(fila, 2).setValue(v); else { sh.appendRow([k, v]); vals.push([k, v]); }
    });
  });
  CacheService.getScriptCache().removeAll(['catalogo_may', 'catalogo_min']);
  return ajustes_();
}

/** El logo como data URL (el panel lo necesita así para estamparlo en las fotos). */
function logoDatos_() {
  const sh = ss_().getSheetByName('WebFotos');
  const fila = sh ? sh.getDataRange().getValues().find(r => String(r[0]) === '__logo__') : null;
  if (!fila) return { dataUrl: '' };
  const blob = DriveApp.getFileById(String(fila[2])).getBlob();
  return { dataUrl: 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes()) };
}

/** Convierte el logo vectorial (PDF de tu Drive) en imagen y lo publica para la tienda. */
function importarLogo() {
  const token = ScriptApp.getOAuthToken();
  const meta = JSON.parse(UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + LOGO_PDF_ID + '?fields=thumbnailLink,name',
    { headers: { Authorization: 'Bearer ' + token } }).getContentText());
  if (!meta.thumbnailLink) throw new Error('Drive no generó vista previa del PDF');
  const url = meta.thumbnailLink.replace(/=s\d+$/, '=s1200');
  const blob = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + token } }).getBlob().setName('logo-akuma-clean.png');
  return guardarImagen_('__logo__', blob).url;
}

// ============================================================================
// CÓDIGOS POR EMAIL (verificación de cuenta y recuperación de contraseña)
// ============================================================================
function enviarCodigo_(email, tipo) {
  email = normEmail_(email);
  if (!tablaCuentas_().filas.some(c => c.email === email)) return { enviado: true };   // no revela si el email existe
  enviarCodigoSinLock_(email, tipo);
  return { enviado: true };
}

function enviarCodigoSinLock_(email, tipo) {
  const cache = CacheService.getScriptCache();
  const cont = 'cnt_' + email;
  const n = Number(cache.get(cont) || 0);
  if (n >= 5) throw new Error('Pediste demasiados códigos. Esperá una hora.');
  cache.put(cont, String(n + 1), 3600);
  const codigo = String(Math.floor(100000 + Math.random() * 900000));
  cache.put('cod_' + tipo + '_' + email, JSON.stringify({ h: sha_(codigo), i: 0 }), 900);
  MailApp.sendEmail({
    to: email, name: CONFIG.NEGOCIO,
    subject: codigo + (tipo === 'clave' ? ' es tu código para cambiar la contraseña' : ' es tu código para activar tu cuenta') + ' · ' + CONFIG.NEGOCIO,
    htmlBody: '<div style="font-family:sans-serif"><p>Tu código es:</p><p style="font-size:32px;font-weight:bold;letter-spacing:6px">' + codigo +
      '</p><p style="color:#666">Vence en 15 minutos. Si no lo pediste, ignorá este email.</p></div>',
  });
}

function validarCodigo_(email, tipo, codigo) {
  const cache = CacheService.getScriptCache();
  const k = 'cod_' + tipo + '_' + email;
  const raw = cache.get(k);
  if (!raw) throw new Error('El código venció. Pedí uno nuevo.');
  const o = JSON.parse(raw);
  if (o.i >= 5) { cache.remove(k); throw new Error('Demasiados intentos. Pedí un código nuevo.'); }
  if (sha_(String(codigo || '').replace(/\D/g, '')) !== o.h) { o.i++; cache.put(k, JSON.stringify(o), 900); throw new Error('Código incorrecto.'); }
  cache.remove(k);
}

// ============================================================================
// ACCESO A HOJAS
// ============================================================================
function ss_() { return SpreadsheetApp.openById(SHEET_ID); }

function hoja_(nombre) {
  const sh = ss_().getSheetByName(nombre);
  if (!sh) throw new Error('No encuentro la hoja ' + nombre);
  return sh;
}

/** Lee una hoja como objetos por nombre de encabezado (+ _fila). */
function leerTabla_(nombre) {
  const vals = hoja_(nombre).getDataRange().getValues();
  const head = vals.shift().map(String);
  const out = [];
  vals.forEach((r, i) => {
    if (!r.some(c => c !== '')) return;
    const o = { _fila: i + 2 };
    head.forEach((h, j) => { if (h) o[h] = r[j]; });
    out.push(o);
  });
  return out;
}

/** Agrega una fila respetando el orden de columnas de la hoja (las que no vienen quedan vacías). */
function agregarPorEncabezado_(sh, obj) {
  const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
  sh.appendRow(head.map(h => (obj[h] === undefined || obj[h] === null) ? '' : obj[h]));
}

/** Cambia solo las columnas indicadas de una fila existente. */
function actualizarPorEncabezado_(sh, fila, cambios) {
  const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
  Object.keys(cambios).forEach(k => {
    const col = head.indexOf(k) + 1;
    if (col > 0) sh.getRange(fila, col).setValue(cambios[k]);
  });
}

function tablaCuentas_() {
  const sh = hojaPropia_('CuentasWeb', H_CUENTAS);
  return { sh, filas: leerTabla_('CuentasWeb').map(c => Object.assign(c, { email: normEmail_(c.email), clienteId: String(c.clienteId || '') })) };
}
function agregarFila_(t, obj) { agregarPorEncabezado_(t.sh, obj); }
function actualizarFila_(t, fila, cambios) { actualizarPorEncabezado_(t.sh, fila._fila, cambios); Object.assign(fila, cambios); }

function hojaPropia_(nombre, encabezados) {
  const ss = ss_();
  let sh = ss.getSheetByName(nombre);
  if (!sh) {
    sh = ss.insertSheet(nombre);
    sh.getRange(1, 1, 1, encabezados.length).setValues([encabezados]).setFontWeight('bold');
    sh.setFrozenRows(1);
  } else {
    const head = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0].map(String);
    const faltan = encabezados.filter(h => head.indexOf(h) < 0);
    if (faltan.length) sh.getRange(1, head.filter(String).length + 1, 1, faltan.length).setValues([faltan]).setFontWeight('bold');
  }
  return sh;
}

function mapaFotos_() {
  const sh = ss_().getSheetByName('WebFotos');
  const m = {};
  if (sh) sh.getDataRange().getValues().slice(1).forEach(r => { if (r[0] && r[1]) m[String(r[0])] = String(r[1]); });
  return m;
}

function config_(clave) {
  const c = leerTabla_('Config').find(x => String(x.id) === clave);
  return c ? c.valor : '';
}

function carpetaFotos_() {
  const it = DriveApp.getFoldersByName(CONFIG.CARPETA_FOTOS);
  return it.hasNext() ? it.next() : DriveApp.createFolder(CONFIG.CARPETA_FOTOS);
}

function avisar_(asunto, lineas) {
  if (!CONFIG.AVISAR_POR_EMAIL) return;
  try {
    MailApp.sendEmail({ to: Session.getEffectiveUser().getEmail(), name: 'Tienda ' + CONFIG.NEGOCIO, subject: asunto,
      htmlBody: '<div style="font-family:sans-serif">' + lineas.map(l => html_(l)).join('<br>') + '</div>' });
  } catch (e) { console.error('Aviso por email: ' + e.message); }
}

// ============================================================================
// UTILIDADES
// ============================================================================
function conLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function nuevoId_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 20); }

function sha_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)
    .map(b => ((b + 256) % 256).toString(16).padStart(2, '0')).join('');
}

/** Contraseña con sal y 2000 vueltas de SHA-256 (nunca se guarda la contraseña). */
function hashClave_(clave, salt) {
  let h = salt + ':' + clave;
  for (let i = 0; i < 2000; i++) h = sha_(h + salt);
  return h;
}

function normEmail_(e) { return String(e || '').trim().toLowerCase(); }

function num_(v) {
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  const s = String(v == null ? '' : v).trim();
  const n = Number(/,\d{1,2}$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, ''));
  return isFinite(n) ? n : 0;
}

function esSi_(v) { return v === true || /^(si|sí|true|1|x)$/i.test(String(v).trim()); }

function parseJson_(s, d) { try { return JSON.parse(s); } catch (e) { return d; } }

function limpiar_(v, max) {
  const s = String(v == null ? '' : v).trim().slice(0, max || 200);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function html_(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
