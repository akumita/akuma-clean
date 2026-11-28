# Akuma Clean · Tienda online

Catálogo para clientes de **Akuma Clean**: limpieza, bazar y tecnología, con pedidos por WhatsApp.

- **Tienda:** https://akumita.github.io/akuma-clean/
- **Panel de fotos** (solo con PIN): https://akumita.github.io/akuma-clean/panel-fotos.html
- **App para Android:** en la pestaña *Releases* → `apk-latest` → `AkumaClean.apk`

## Cómo está armado

| Parte | Dónde vive | Qué hace |
|---|---|---|
| Tienda (`index.html`) | GitHub Pages | Muestra el catálogo, busca, arma el pedido y lo manda por WhatsApp. Se instala como app y funciona sin señal con lo último que vio. |
| Conector (`apps-script/Tienda.gs`) | Apps Script **aparte** | Lee la hoja Productos de la planilla. Guarda fotos y pedidos web en hojas propias (`WebFotos`, `PedidosWeb`). |
| Panel de gestión | Apps Script de siempre | **No se modifica.** Fórmulas, caja e historial siguen ahí. |
| `datos/catalogo.json` | GitHub | Copia fija de precios para cuando el conector no está configurado. |

Este repositorio **no contiene datos de clientes, ventas, costos ni claves**.

## Tareas comunes

- **Cambiar precios o productos:** desde el panel de siempre. Con el conector configurado, la tienda se actualiza sola.
- **Fotos:** `panel-fotos.html` desde el celular.
- **Nueva versión del APK:** *Actions* → **APK** → *Run workflow*. Unos 5 minutos después queda en *Releases*.
- **Conectar la planilla:** ver [apps-script/LEEME.md](apps-script/LEEME.md) y poner la URL en `config.js`.
