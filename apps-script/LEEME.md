# Conector de la tienda (Apps Script)

Es un proyecto **aparte** de tu panel de gestión. No lo modifica.

**Lo que hace:**
- Lee la hoja `Productos` de tu planilla "Akuma Clean". Solo lectura.
- Guarda fotos y pedidos web en hojas propias, `WebFotos` y `PedidosWeb`, que crea solo.
- Las fotos van a la carpeta de Drive **"Akuma Clean - Fotos tienda"**.

**Lo que no toca:** fórmulas, caja, pedidos del panel, clientes ni historial.

Sin el conector la tienda también funciona: muestra la copia fija `datos/catalogo.json`. El conector suma precios siempre al día, fotos y registro de pedidos.

## Instalación (una sola vez, unos 5 minutos)

1. Entra en [script.google.com](https://script.google.com) → **Nuevo proyecto** y ponle de nombre **Akuma Tienda**.
2. Borra lo que trae, pega el contenido de `Tienda.gs` y guarda.
3. Arriba elige la función **`setup`** → **▶ Ejecutar** → acepta los permisos (planillas y Drive). En el **Registro de ejecución** aparece el **PIN del panel de fotos**: anótalo.
4. **Implementar → Nueva implementación → ⚙️ Aplicación web**
   - Ejecutar como: **Yo**
   - Quién tiene acceso: **Cualquier usuario**
   - **Implementar** → copia la URL que termina en `/exec`.
5. Pega esa URL en `config.js`, en `api: '...'`, y sube el cambio a GitHub (o pídele a Claude que lo haga).

## Uso diario

- **Precios, productos y stock**: se siguen cargando en tu panel de siempre. La tienda los toma solos, con hasta 5 minutos de demora.
- **Qué productos se ven**: los activos con precio de venta mayor a 0. Se puede cambiar en `CONFIG`:
  - `RESPETAR_COLUMNA_WEB: true` → solo se ven los que tienen `web = si` en tu planilla.
  - `OCULTAR_WEB_NO: true` → se esconden los que tienen `web = no`.
- **Fotos**: entra a `…/panel-fotos.html` desde el celular, ingresa el PIN, toca un producto y saca la foto. Se recorta, se le pone tu logo y se sube sola. Con el botón **Mi logo** cargas tu logo en PNG.
- **Pedidos web**: llegan por WhatsApp como siempre y además quedan anotados en la hoja `PedidosWeb`, con número W-0001, W-0002…

Si cambias `Tienda.gs`: **Implementar → Gestionar implementaciones → ✏️ → Nueva versión**, para que la URL no cambie.
