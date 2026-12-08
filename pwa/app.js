const API_BASE = window.localStorage.getItem("ASADOS_API_URL") || "http://127.0.0.1:8000";

let menuData = null;
let carrito = [];

const menuGrid = document.getElementById("menu-grid");
const turnoBadge = document.getElementById("turno-badge");
const carritoLista = document.getElementById("carrito-lista");
const resumenTotales = document.getElementById("resumen-totales");
const estadoPedido = document.getElementById("estado-pedido");
const pedidoForm = document.getElementById("pedido-form");
const tipoEntregaSelect = document.getElementById("tipo_entrega");
const gpsBox = document.getElementById("gps-box");
const adminPanel = document.getElementById("admin-panel");
const estadoAdmin = document.getElementById("estado-admin");

function getDeviceId() {
  let id = window.localStorage.getItem("asados_device_id");
  if (!id) {
    id = "dev-" + Math.random().toString(36).slice(2, 12);
    window.localStorage.setItem("asados_device_id", id);
  }
  return id;
}

function mostrarMensaje(el, texto) {
  el.style.display = "block";
  el.textContent = texto;
}

async function cargarMenu() {
  try {
    const res = await fetch(`${API_BASE}/menu`);
    if (!res.ok) throw new Error(`Error HTTP ${res.status}`);
    menuData = await res.json();
    turnoBadge.textContent = `Turno: ${menuData.turno_actual}`;
    document.getElementById("nuevo_turno").value = menuData.turno_actual;
    renderMenu();
    renderCarrito();
  } catch (err) {
    mostrarMensaje(estadoPedido, `No se pudo cargar el menú: ${err.message}`);
  }
}

function renderMenu() {
  menuGrid.innerHTML = "";
  if (!menuData || !menuData.platillos.length) {
    menuGrid.innerHTML = `<p class="card-meta">No hay platillos activos en este momento.</p>`;
    return;
  }

  menuData.platillos.forEach((plato) => {
    const agotado = plato.stock_disponible <= 0;
    const bajo = plato.stock_disponible > 0 && plato.stock_disponible <= 4;
    const stockClass = agotado ? "stock-agotado" : bajo ? "stock-bajo" : "stock-ok";
    const stockTexto = agotado ? "Agotado" : `Disponibles: ${plato.stock_disponible}`;

    const extras = [
      `Guarnición: ${plato.guarnicion_actual}`,
      `Tortillas: ${plato.cantidad_tortillas}`,
      plato.incluye_queso_toreado ? "Incluye queso toreado" : null,
    ].filter(Boolean);

    const card = document.createElement("article");
    card.className = "card";
    card.innerHTML = `
      <div>
        <div class="card-header">
          <h3 class="card-title">${plato.nombre}</h3>
          <span class="precio-badge">$${Number(plato.precio_actual).toFixed(2)}</span>
        </div>
        <div class="card-meta" style="margin-top: 0.5rem;">
          ${extras.map((e) => `<span>${e}</span>`).join("")}
          <span class="${stockClass}">${stockTexto}</span>
        </div>
      </div>
      <button class="btn btn-rosado" type="button" ${agotado ? "disabled" : ""} data-id="${plato.id}">
        ${agotado ? "Sin stock" : "Agregar al pedido"}
      </button>
    `;

    const btn = card.querySelector("button");
    if (btn && !agotado) {
      btn.addEventListener("click", () => agregarAlCarrito(plato));
    }
    menuGrid.appendChild(card);
  });
}

function agregarAlCarrito(plato) {
  const existente = carrito.find((item) => item.platillo_id === plato.id);
  const cantidadActual = existente ? existente.cantidad : 0;
  if (cantidadActual + 1 > plato.stock_disponible) {
    mostrarMensaje(estadoPedido, `Solo quedan ${plato.stock_disponible} porciones de ${plato.nombre}.`);
    return;
  }
  if (existente) {
    existente.cantidad += 1;
  } else {
    carrito.push({
      platillo_id: plato.id,
      nombre: plato.nombre,
      precio: Number(plato.precio_actual),
      cantidad: 1,
    });
  }
  renderCarrito();
}

function quitarDelCarrito(platilloId) {
  carrito = carrito.filter((item) => item.platillo_id !== platilloId);
  renderCarrito();
}

function renderCarrito() {
  if (!carrito.length) {
    carritoLista.innerHTML = `<p style="color: var(--text-secundario); font-size: 0.9rem;">Aún no has agregado platillos.</p>`;
    resumenTotales.innerHTML = "";
    return;
  }

  carritoLista.innerHTML = carrito
    .map(
      (item) => `
      <div class="carrito-item">
        <div>
          <strong>${item.nombre}</strong>
          <div style="font-size: 0.85rem; color: var(--text-secundario);">
            ${item.cantidad} x $${item.precio.toFixed(2)} = $${(item.cantidad * item.precio).toFixed(2)}
          </div>
        </div>
        <button class="btn btn-morado" type="button" data-remove="${item.platillo_id}" style="padding: 0.35rem 0.65rem; font-size: 0.82rem;">
          Quitar
        </button>
      </div>
    `
    )
    .join("");

  carritoLista.querySelectorAll("[data-remove]").forEach((btn) => {
    btn.addEventListener("click", () => quitarDelCarrito(Number(btn.dataset.remove)));
  });

  const subtotal = carrito.reduce((acc, item) => acc + item.cantidad * item.precio, 0);
  const esDomicilio = tipoEntregaSelect.value === "domicilio";
  const delivery = esDomicilio && menuData ? Number(menuData.precio_delivery_actual) : 0;
  const total = subtotal + delivery;

  resumenTotales.innerHTML = `
    <div style="margin-top: 0.6rem; font-size: 0.92rem; color: var(--text-secundario); display: flex; justify-content: space-between;">
      <span>Subtotal</span>
      <span>$${subtotal.toFixed(2)}</span>
    </div>
    <div style="font-size: 0.92rem; color: var(--celeste); display: flex; justify-content: space-between;">
      <span>Envío (${esDomicilio ? "Domicilio" : "Para llevar"})</span>
      <span>$${delivery.toFixed(2)}</span>
    </div>
    <div class="total-fila">
      <span>Total a pagar</span>
      <span>$${total.toFixed(2)}</span>
    </div>
  `;
}

tipoEntregaSelect.addEventListener("change", () => {
  gpsBox.style.display = tipoEntregaSelect.value === "domicilio" ? "grid" : "none";
  renderCarrito();
});

document.getElementById("btn-gps").addEventListener("click", () => {
  if (!navigator.geolocation) {
    mostrarMensaje(estadoPedido, "Este navegador no soporta geolocalización.");
    return;
  }
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      document.getElementById("latitud_entrega").value = pos.coords.latitude.toFixed(6);
      document.getElementById("longitud_entrega").value = pos.coords.longitude.toFixed(6);
      mostrarMensaje(estadoPedido, "Ubicación GPS obtenida.");
    },
    (err) => {
      mostrarMensaje(estadoPedido, `No se pudo obtener GPS: ${err.message}`);
    }
  );
});

pedidoForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!carrito.length) {
    mostrarMensaje(estadoPedido, "Agrega al menos un platillo antes de enviar el pedido.");
    return;
  }

  const esDomicilio = tipoEntregaSelect.value === "domicilio";
  const latVal = document.getElementById("latitud_entrega").value;
  const lonVal = document.getElementById("longitud_entrega").value;

  const payload = {
    identificador_dispositivo: getDeviceId(),
    nombre_completo: document.getElementById("nombre_completo").value.trim(),
    telefono: document.getElementById("telefono").value.trim(),
    direccion_texto: document.getElementById("direccion_texto").value.trim(),
    consentimiento_datos: document.getElementById("consentimiento_datos").checked,
    tipo_entrega: tipoEntregaSelect.value,
    rango_estimado_texto: document.getElementById("rango_estimado_texto").value.trim() || null,
    direccion_entrega: esDomicilio ? document.getElementById("direccion_texto").value.trim() : null,
    latitud_entrega: esDomicilio && latVal !== "" ? Number(latVal) : null,
    longitud_entrega: esDomicilio && lonVal !== "" ? Number(lonVal) : null,
    items: carrito.map((item) => ({
      platillo_id: item.platillo_id,
      cantidad: item.cantidad,
    })),
  };

  try {
    const res = await fetch(`${API_BASE}/pedidos`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.detail || `Error HTTP ${res.status}`);
    }
    carrito = [];
    mostrarMensaje(
      estadoPedido,
      `Pedido #${data.pedido_id} registrado (${data.estado_actual}). Total: $${Number(data.total_pagar).toFixed(2)}`
    );
    await cargarMenu();
  } catch (err) {
    mostrarMensaje(estadoPedido, `Error al crear pedido: ${err.message}`);
  }
});

document.getElementById("btn-toggle-admin").addEventListener("click", () => {
  adminPanel.style.display = adminPanel.style.display === "none" ? "block" : "none";
});

document.getElementById("btn-guardar-turno").addEventListener("click", async () => {
  const token = document.getElementById("admin_token").value.trim();
  const turno = document.getElementById("nuevo_turno").value;
  try {
    const res = await fetch(`${API_BASE}/admin/turno`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Admin-Token": token,
      },
      body: JSON.stringify({ turno_actual: turno }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || `Error HTTP ${res.status}`);
    mostrarMensaje(estadoAdmin, `Turno actualizado a '${data.turno_actual}'.`);
    await cargarMenu();
  } catch (err) {
    mostrarMensaje(estadoAdmin, `Error al cambiar turno: ${err.message}`);
  }
});

document.getElementById("btn-registrar-tanda").addEventListener("click", async () => {
  const token = document.getElementById("admin_token").value.trim();
  const platilloId = Number(document.getElementById("stock_platillo_id").value);
  const turno = document.getElementById("stock_turno").value;
  const cantidad = Number(document.getElementById("stock_cantidad").value);

  try {
    const res = await fetch(`${API_BASE}/admin/stock/tanda`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Admin-Token": token,
      },
      body: JSON.stringify({
        platillo_id: platilloId,
        turno,
        cantidad_agregada: cantidad,
        nota: "Tanda desde panel PWA",
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || `Error HTTP ${res.status}`);
    mostrarMensaje(
      estadoAdmin,
      `Stock de '${data.platillo.nombre}' ahora es ${data.platillo.stock_disponible} (delta ${data.delta_aplicado}).`
    );
    await cargarMenu();
  } catch (err) {
    mostrarMensaje(estadoAdmin, `Error en tanda: ${err.message}`);
  }
});

cargarMenu();
