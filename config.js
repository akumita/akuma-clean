// Configuración de la tienda. Es lo único que hace falta tocar.
window.AKUMA = {
  negocio: 'Akuma Clean',
  lema: 'Limpieza, bazar y tecnología',
  whatsapp: '5491160331552',          // con código de país, sin + ni espacios
  telefonoVisible: '11 6033-1552',
  moneda: 'ARS',
  locale: 'es-AR',
  // URL /exec del conector (apps-script/Tienda.gs). Vacía = la tienda usa datos/catalogo.json (copia fija).
  api: 'https://script.google.com/macros/s/AKfycbwnnn2WuXxoNQqSDo34P2hr0UHoCyevXV6VeSvCydlvJxe6QNnjOszEIiwuk63ubIJr/exec',
  // ID de cliente OAuth de Google para "Entrar con Google" (vacío = botón oculto). Ver apps-script/LEEME.md
  googleClientId: '',
};
