# Conector de la tienda (Apps Script) — versión 2

Es un proyecto **aparte** de tu panel de gestión. **No modifica su código.**

| Qué hace en tu planilla | Detalle |
|---|---|
| **Lee** | Productos, Config, Pedidos (para el historial de cada cliente) |
| **Agrega filas** en `Pedidos` | Una por pedido web, con `origen = web` y `estado = nuevo`, en el mismo formato que tu panel → aparece para preparar |
| **Agrega filas** en `Clientes` | Una por cliente que se registra (`origen = web`, `tipoPrecio = minorista`) |
| **Edita** | Solo el `tipoPrecio` de un cliente cuando apruebas o quitas el acceso mayorista |
| **Hojas propias** | `CuentasWeb` (usuarios; las contraseñas se guardan cifradas, nunca en texto), `WebFotos`, `PedidosWeb` (copia de respaldo de cada pedido), `WebExtras` (ocultos, destacados, ofertas, descripciones), `WebConfig` (aviso, pausa, pedido mínimo, horario) |

No toca tus fórmulas, la caja, el stock ni los pedidos existentes. El stock se sigue descontando desde tu panel cuando preparas o entregas el pedido, como siempre.

## Actualizar a la versión 2 (unos 3 minutos)

1. Abre el proyecto **Akuma Tienda** en [script.google.com](https://script.google.com).
2. Reemplaza todo el contenido por el nuevo `Tienda.gs` y guarda.
3. Elige **`setup`** → **▶ Ejecutar** → **acepta los permisos nuevos**: enviar emails, conectarse a servicios externos (para "Entrar con Google" y convertir el logo) y Drive.
   - En el registro tiene que aparecer **"Logo: https://…"**. Si dice que no pudo, sube el logo desde el panel → pestaña Logo.
4. **Implementar → Gestionar implementaciones → ✏️ (lápiz) → Versión: Nueva versión → Implementar.**
   - **No hagas una "Nueva implementación"**: cambiaría la URL. Tiene que ser una nueva **versión** de la misma.

La tienda detecta sola la versión 2 y activa las cuentas. Mientras no actualices, sigue funcionando como hasta ahora.

## Mayoristas

- **Precios:** los minoristas los ve cualquiera. Los mayoristas, solo los clientes con `tipoPrecio = mayorista`.
- **Solicitudes:** el cliente las pide desde **Mi cuenta → Solicitar precios mayoristas** y te llega un **email**.
- **Aprobar**, de cualquiera de estas dos formas:
  - En el **panel de la tienda** (`…/panel-fotos.html`) → pestaña **Mayoristas** → **Aprobar**. El cliente recibe un email.
  - En tu panel de siempre, editando el cliente y poniendo tipo de precio **mayorista**.
- **Mínimo de compra:** se toma de la columna `minMayorista` de Productos. Se le avisa al cliente, pero no bloquea el pedido.

## "Entrar con Google" (opcional, unos 10 minutos)

1. Entra en [console.cloud.google.com](https://console.cloud.google.com), crea un proyecto llamado "Akuma Tienda" y ve a **APIs y servicios → Pantalla de consentimiento de OAuth**.
   - Tipo **Externo**, nombre "Akuma Clean", tu email.
   - Publícala ("En producción").
2. Ve a **Credenciales → Crear credenciales → ID de cliente de OAuth → Aplicación web**.
   - En **Orígenes de JavaScript autorizados** agrega `https://akumita.github.io`.
3. Copia el **ID de cliente** (termina en `.apps.googleusercontent.com`):
   - Ponlo en `config.js` → `googleClientId` (o pídele a Claude que lo suba).
   - Ponlo también en el conector: **Configuración del proyecto → Propiedades del script → `GOOGLE_CLIENT_ID`**.

## Si algo no anda

- **Los emails con códigos no llegan:** revisa spam. El límite de Gmail es de unos 100 emails por día.
- **El pedido no aparece en tu panel:** mira la hoja `PedidosWeb`. Ahí queda siempre la copia, con el número de pedido.

## Panel de la tienda (`…/panel-fotos.html`)

| Pestaña | Para qué |
|---|---|
| 🏠 Inicio | Pedidos web de hoy y de la semana, por preparar, clientes nuevos, solicitudes mayoristas, más vendidos |
| 📦 Pedidos | Pedidos web con cliente, productos y total. WhatsApp o email al cliente y hoja de preparación para imprimir. El **estado se cambia en tu panel de siempre**, así se descuenta el stock |
| 🛍️ Productos | Ocultar o mostrar en la web, ⭐ destacar, precio de oferta con vencimiento y descripción |
| 👥 Clientes | Registrados en la web; dar o quitar acceso mayorista |
| 📷 Fotos | Sacar o subir la foto de cada producto (se recorta y se le pone tu logo) |
| ⚙️ Ajustes | Pausar pedidos, aviso arriba de la tienda, horario, pedido mínimo, logo, cartel con QR para imprimir |
