/**
 * AKUMA CLEAN — Conector de la tienda web y del panel de fotos.
 *
 * Es un proyecto de Apps Script APARTE de tu panel de gestión: no lo modifica.
 *  - Solo LEE la hoja "Productos" de tu planilla.
 *  - Escribe únicamente en dos hojas propias que crea solo: "WebFotos" y "PedidosWeb".
 *  - Las fotos se guardan en la carpeta de Drive "Akuma Clean - Fotos tienda".
 *  Tus fórmulas, caja, pedidos e historial no se tocan.
 *
 * Instalación: ver apps-script/LEEME.md
 */

const SHEET_ID = '1exnmU-WwGYitsY7mv4MZgaKes7vQYQLGVBzBU_DLD9A';   // planilla "Akuma Clean"

const CONFIG = {
  HOJA_PRODUCTOS: 'Productos',
  CATEGORIAS_OCULTAS: ['SALDO'],     // categorías que nunca se muestran en la tienda
  RESPETAR_COLUMNA_WEB: false,       // true = solo productos con web = "si"; false = todos los activos con precio, salvo web = "no"
  OCULTAR_WEB_NO: false,             // true = esconder los que tienen web = "no" (cuando RESPETAR_COLUMNA_WEB es false)
  CARPETA_FOTOS: 'Akuma Clean - Fotos tienda',
  MINUTOS_CACHE: 5,
  HORAS_SESION: 6,
};

// ============================================================================
// ENTRADAS
// ============================================================================
function doGet(e) {
  const p = (e && e.parameter) || {};
  return responder(() => {
    if (p.accion === 'catalogo') return catalogo_();
    if (p.accion === 'ping') return { ok: true, hora: new Date().toISOString() };
    throw new Error('Acción no soportada.');
  });
}

function doPost(e) {
  return responder(() => {
    const b = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    switch (b.accion) {
      case 'pedido':     return crearPedido_(b.pedido);
      case 'login':      return login_(b.pin);
      case 'productos':  auth_(b.token); return productosPanel_();
      case 'subirFoto':  auth_(b.token); return subirFoto_(b.codigo, b.imagen);
      case 'quitarFoto': auth_(b.token); return quitarFoto_(b.codigo);
      default: throw new Error('Acción no soportada.');
    }
  });
}

function responder(fn) {
  let out;
  try { out = { ok: true, data: fn() }; }
  catch (err) { out = { ok: false, error: err.message }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/** Ejecutar UNA vez desde el editor: crea las hojas propias, la carpeta de fotos y el PIN del panel de fotos. */
function setup() {
  hojaPropia_('WebFotos', ['codigo', 'url', 'fileId', 'fecha']);
  hojaPropia_('PedidosWeb', ['fecha', 'id', 'nombre', 'telefono', 'entrega', 'direccion', 'itemsJSON', 'total', 'notas', 'estado']);
  carpetaFotos_();
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('PIN_FOTOS')) {
    const pin = String(Math.floor(100000 + Math.random() * 900000));
    props.setProperty('PIN_FOTOS', pin);
    Logger.log('PIN del panel de fotos: ' + pin + '  (cámbialo en Configuración del proyecto > Propiedades del script > PIN_FOTOS)');
  }
  Logger.log('Listo. Productos visibles en la tienda: ' + catalogo_().productos.length);
}

// ============================================================================
// CATÁLOGO
// ============================================================================
function catalogo_() {
  const cache = CacheService.getScriptCache();
  const enCache = cache.get('catalogo');
  if (enCache) return JSON.parse(enCache);
  const fotos = mapaFotos_();
  const productos = leerProductos_().filter(visible_).map(p => [
    clave_(p), String(p.nombre), String(p.categoria), String(p.presentacion || ''), String(p.unidad || ''),
    num_(p.precioMinorista), fotos[clave_(p)] || '',
  ]);
  const data = { actualizado: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm'), origen: 'vivo', productos };
  try { cache.put('catalogo', JSON.stringify(data), CONFIG.MINUTOS_CACHE * 60); } catch (e) {}
  return data;
}

function visible_(p) {
  if (!esSi_(p.activo)) return false;
  if (num_(p.precioMinorista) <= 0) return false;
  if (CONFIG.CATEGORIAS_OCULTAS.indexOf(String(p.categoria).toUpperCase()) >= 0) return false;
  const web = String(p.web || '').trim().toLowerCase();
  if (CONFIG.RESPETAR_COLUMNA_WEB) return web === 'si' || web === 'sí';
  if (CONFIG.OCULTAR_WEB_NO && web === 'no') return false;
  return true;
}

/** Lee "Productos" por nombre de encabezado (no depende del orden de columnas). Solo lectura. */
function leerProductos_() {
  const sh = SpreadsheetApp.openById(SHEET_ID).getSheetByName(CONFIG.HOJA_PRODUCTOS);
  if (!sh) throw new Error('No encuentro la hoja ' + CONFIG.HOJA_PRODUCTOS);
  const vals = sh.getDataRange().getValues();
  const head = vals.shift().map(String);
  return vals.filter(r => r.some(c => c !== '')).map(r => {
    const o = {};
    head.forEach((h, i) => { o[h] = r[i]; });
    return o;
  });
}

function clave_(p) { return String(p.codigo || p.id || '').trim(); }

// ============================================================================
// PEDIDOS DESDE LA TIENDA (se guardan en "PedidosWeb"; además el cliente te escribe por WhatsApp)
// ============================================================================
function crearPedido_(ped) {
  ped = ped || {};
  const nombre = limpiar_(ped.nombre, 100);
  if (!nombre) throw new Error('Falta el nombre.');
  const porClave = {};
  leerProductos_().filter(visible_).forEach(p => { porClave[clave_(p)] = p; });
  const items = [];
  (ped.items || []).slice(0, 80).forEach(it => {
    const p = porClave[String(it.codigo)];
    const n = Math.min(Math.floor(num_(it.cantidad)), 999);
    if (!p || n <= 0) return;
    items.push({ codigo: clave_(p), nombre: String(p.nombre), cantidad: n, precio: num_(p.precioMinorista) });
  });
  if (!items.length) throw new Error('El pedido está vacío.');
  const total = items.reduce((s, i) => s + i.cantidad * i.precio, 0);
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sh = hojaPropia_('PedidosWeb', ['fecha', 'id', 'nombre', 'telefono', 'entrega', 'direccion', 'itemsJSON', 'total', 'notas', 'estado']);
    const props = PropertiesService.getScriptProperties();
    const n = Number(props.getProperty('SEQ_PEDIDO_WEB') || 0) + 1;
    props.setProperty('SEQ_PEDIDO_WEB', String(n));
    const id = 'W-' + String(n).padStart(4, '0');
    sh.appendRow([new Date(), id, nombre, limpiar_(ped.telefono, 40), ped.entrega === 'ENVIO' ? 'ENVIO' : 'RETIRO',
      limpiar_(ped.direccion, 200), JSON.stringify(items), total, limpiar_(ped.notas, 500), 'NUEVO']);
    return { id, total };
  } finally {
    lock.releaseLock();
  }
}

// ============================================================================
// PANEL DE FOTOS (protegido con PIN)
// ============================================================================
function login_(pin) {
  const real = PropertiesService.getScriptProperties().getProperty('PIN_FOTOS');
  if (!real) throw new Error('Falta ejecutar setup() en el editor.');
  if (String(pin || '').trim() !== real) { Utilities.sleep(1200); throw new Error('PIN incorrecto.'); }
  const token = Utilities.getUuid();
  CacheService.getScriptCache().put('ses_' + token, '1', CONFIG.HORAS_SESION * 3600);
  return { token };
}

function auth_(token) {
  if (!token || !CacheService.getScriptCache().get('ses_' + token)) throw new Error('SESION_VENCIDA');
}

/** Todos los productos activos (también los sin precio) con su foto, para el panel. */
function productosPanel_() {
  const fotos = mapaFotos_();
  return leerProductos_().filter(p => esSi_(p.activo) && clave_(p) && CONFIG.CATEGORIAS_OCULTAS.indexOf(String(p.categoria).toUpperCase()) < 0)
    .map(p => ({ codigo: clave_(p), nombre: String(p.nombre), categoria: String(p.categoria), precio: num_(p.precioMinorista), foto: fotos[clave_(p)] || '' }));
}

/** imagen = "data:image/jpeg;base64,..." (el panel ya la achicó y le puso el logo). */
function subirFoto_(codigo, imagen) {
  codigo = String(codigo || '').trim();
  const m = String(imagen || '').match(/^data:(image\/(jpeg|png|webp));base64,(.+)$/);
  if (!codigo || !m) throw new Error('Foto inválida.');
  const bytes = Utilities.base64Decode(m[3]);
  if (bytes.length > 4 * 1024 * 1024) throw new Error('La foto pesa demasiado (máx. 4 MB).');
  const blob = Utilities.newBlob(bytes, m[1], codigo.replace(/[^\w-]/g, '_') + '.' + (m[2] === 'jpeg' ? 'jpg' : m[2]));
  const file = carpetaFotos_().createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  const url = 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1000';

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sh = hojaPropia_('WebFotos', ['codigo', 'url', 'fileId', 'fecha']);
    const vals = sh.getDataRange().getValues();
    let fila = -1;
    for (let i = 1; i < vals.length; i++) if (String(vals[i][0]) === codigo) { fila = i + 1; break; }
    if (fila > 0) {
      const viejo = String(sh.getRange(fila, 3).getValue());
      sh.getRange(fila, 1, 1, 4).setValues([[codigo, url, file.getId(), new Date()]]);
      if (viejo) try { DriveApp.getFileById(viejo).setTrashed(true); } catch (e) {}
    } else {
      sh.appendRow([codigo, url, file.getId(), new Date()]);
    }
  } finally {
    lock.releaseLock();
  }
  CacheService.getScriptCache().remove('catalogo');
  return { url };
}

function quitarFoto_(codigo) {
  const sh = hojaPropia_('WebFotos', ['codigo', 'url', 'fileId', 'fecha']);
  const vals = sh.getDataRange().getValues();
  for (let i = vals.length - 1; i >= 1; i--) {
    if (String(vals[i][0]) === String(codigo)) {
      try { DriveApp.getFileById(String(vals[i][2])).setTrashed(true); } catch (e) {}
      sh.deleteRow(i + 1);
    }
  }
  CacheService.getScriptCache().remove('catalogo');
  return true;
}

function mapaFotos_() {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  const sh = ss.getSheetByName('WebFotos');
  const m = {};
  if (!sh) return m;
  sh.getDataRange().getValues().slice(1).forEach(r => { if (r[0] && r[1]) m[String(r[0])] = String(r[1]); });
  return m;
}

// ============================================================================
// UTILIDADES
// ============================================================================
/** Devuelve la hoja propia; la crea si no existe. Nunca toca otras hojas. */
function hojaPropia_(nombre, encabezados) {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  let sh = ss.getSheetByName(nombre);
  if (!sh) {
    sh = ss.insertSheet(nombre);
    sh.getRange(1, 1, 1, encabezados.length).setValues([encabezados]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function carpetaFotos_() {
  const it = DriveApp.getFoldersByName(CONFIG.CARPETA_FOTOS);
  return it.hasNext() ? it.next() : DriveApp.createFolder(CONFIG.CARPETA_FOTOS);
}

function num_(v) {
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  const n = Number(String(v == null ? '' : v).replace(/\./g, '').replace(',', '.'));
  return isFinite(n) ? n : 0;
}

function esSi_(v) { return v === true || /^(si|sí|true|1|x)$/i.test(String(v).trim()); }

function limpiar_(v, max) {
  const s = String(v == null ? '' : v).trim().slice(0, max || 200);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}
