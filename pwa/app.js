const API_BASE = (() => {
  const host = window.location.hostname || "127.0.0.1";
  return `http://${host}:8000`;
})();

const state = {
  turnoActual: "almuerzo",
  precioDelivery: 0,
  menu: [],
  carrito: [], // [{ platillo_id, nombre, precio_referencia, cantidad, stock_disponible }]
  adminToken: sessionStorage.getItem("asados_admin_token") || "",
};

const el = {
  turnoBadge: document.getElementById("turno-badge"),
  menuGrid: document.getElementById("menu-grid"),
  carritoLista: document.getElementById("carrito-lista"),
  resumenTotales: document.getElementById("resumen-totales"),
  pedidoForm: document.getElementById("pedido-form"),
  tipoEntrega: document.getElementById("tipo_entrega"),
  latitud: document.getElementById("latitud_entrega"),
  longitud: document.getElementById("longitud_entrega"),
  btnGps: document.getElementById("btn-gps"),
  gpsEstado: document.getElementById("gps-estado"),
  btnEnviarPedido: document.getElementById("btn-enviar-pedido"),
  estadoPedido: document.getElementById("estado-pedido"),

  vistaCliente: document.getElementById("vista-cliente"),
  btnToggleAdmin: document.getElementById("btn-toggle-admin"),
  adminLoginBox: document.getElementById("admin-login-box"),
  adminLoginForm: document.getElementById("admin-login-form"),
  adminUsuario: document.getElementById("admin_usuario"),
  adminTokenInput: document.getElementById("admin_token"),
  btnVolverCliente: document.getElementById("btn-volver-cliente"),
  estadoLogin: document.getElementById("estado-login"),

  adminPanel: document.getElementById("admin-panel"),
  btnCerrarAdmin: document.getElementById("btn-cerrar-admin"),
  nuevoTurno: document.getElementById("nuevo_turno"),
  btnGuardarTurno: document.getElementById("btn-guardar-turno"),
  stockPlatilloId: document.getElementById("stock_platillo_id"),
  stockTurno: document.getElementById("stock_turno"),
  stockCantidad: document.getElementById("stock_cantidad"),
  btnRegistrarTanda: document.getElementById("btn-registrar-tanda"),
  estadoAdmin: document.getElementById("estado-admin"),
};

function mostrarMensaje(box, texto, esError = false) {
  if (!box) return;
  box.style.display = "block";
  box.style.borderColor = esError ? "#ff1e8a" : "#4cc9f0";
  box.textContent = texto;
}

function formatoDinero(valor) {
  return `$${Number(valor || 0).toFixed(2)}`;
}

async function cargarMenu() {
  try {
    const res = await fetch(`${API_BASE}/menu`);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = await res.json();
    state.turnoActual = data.turno_actual || "almuerzo";
    state.precioDelivery = Number(data.precio_delivery_actual || 0);
    state.menu = Array.isArray(data.platillos) ? data.platillos : [];

    if (el.turnoBadge) {
      el.turnoBadge.textContent = `Turno: ${state.turnoActual}`;
    }
    if (el.nuevoTurno) {
      el.nuevoTurno.value = state.turnoActual;
    }

    renderMenu();
    sincronizarCarritoConMenu();
    renderCarrito();
  } catch (err) {
    if (el.turnoBadge) {
      el.turnoBadge.textContent = "Turno: sin conexión";
    }
    if (el.menuGrid) {
      el.menuGrid.innerHTML = `<div class="msg-estado">No se pudo cargar el menú desde ${API_BASE}/menu (${err.message}). Verifica que FastAPI esté corriendo.</div>`;
    }
  }
}

function renderMenu() {
  if (!el.menuGrid) return;
  if (!state.menu.length) {
    el.menuGrid.innerHTML = `<div class="msg-estado">No hay platillos activos en este turno.</div>`;
    return;
  }

  el.menuGrid.innerHTML = state.menu
    .map((plato) => {
      const stock = Number(plato.stock_disponible ?? 0);
      const agotado = stock <= 0;
      const stockClase = agotado ? "stock-agotado" : stock <= 5 ? "stock-bajo" : "stock-ok";
      const stockTexto = agotado ? "Agotado" : `Disponibles: ${stock}`;
      const extras = [
        plato.cantidad_tortillas ? `${plato.cantidad_tortillas} tortillas` : null,
        plato.incluye_queso_toreado ? "Queso toreado" : null,
      ]
        .filter(Boolean)
        .join(" · ");

      return `
        <article class="card">
          <div>
            <div class="card-header">
              <h3 class="card-title">#${plato.id} · ${plato.nombre}</h3>
              <span class="precio-badge">${formatoDinero(plato.precio_actual)}</span>
            </div>
            <div class="card-meta" style="margin-top: 0.45rem;">
              ${plato.descripcion ? `<p>${plato.descripcion}</p>` : ""}
              ${extras ? `<p>${extras}</p>` : ""}
              <p class="${stockClase}">${stockTexto}</p>
            </div>
          </div>
          <button
            class="btn btn-fucsia"
            type="button"
            data-add-id="${plato.id}"
            ${agotado ? "disabled" : ""}
          >
            ${agotado ? "Sin existencia" : "Agregar al pedido"}
          </button>
        </article>
      `;
    })
    .join("");

  el.menuGrid.querySelectorAll("[data-add-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = Number(btn.getAttribute("data-add-id"));
      agregarAlCarrito(id);
    });
  });
}

function agregarAlCarrito(platilloId) {
  const plato = state.menu.find((p) => Number(p.id) === Number(platilloId));
  if (!plato) return;
  const stockMax = Number(plato.stock_disponible ?? 0);
  if (stockMax <= 0) return;

  const existente = state.carrito.find((item) => item.platillo_id === plato.id);
  if (existente) {
    if (existente.cantidad < stockMax) {
      existente.cantidad += 1;
    } else {
      mostrarMensaje(el.estadoPedido, `Solo hay ${stockMax} disponibles de ${plato.nombre}.`, true);
      return;
    }
  } else {
    state.carrito.push({
      platillo_id: plato.id,
      nombre: plato.nombre,
      precio_referencia: Number(plato.precio_actual || 0),
      cantidad: 1,
      stock_disponible: stockMax,
    });
  }
  renderCarrito();
}

function cambiarCantidad(platilloId, delta) {
  const idx = state.carrito.findIndex((i) => i.platillo_id === platilloId);
  if (idx === -1) return;
  const item = state.carrito[idx];
  const nuevaCant = item.cantidad + delta;

  if (nuevaCant <= 0) {
    state.carrito.splice(idx, 1);
  } else if (nuevaCant <= item.stock_disponible) {
    item.cantidad = nuevaCant;
  } else {
    mostrarMensaje(el.estadoPedido, `Stock máximo alcanzado para ${item.nombre}.`, true);
  }
  renderCarrito();
}

function sincronizarCarritoConMenu() {
  state.carrito = state.carrito
    .map((item) => {
      const fresco = state.menu.find((p) => Number(p.id) === Number(item.platillo_id));
      if (!fresco || Number(fresco.stock_disponible ?? 0) <= 0) return null;
      const stockMax = Number(fresco.stock_disponible);
      return {
        ...item,
        nombre: fresco.nombre,
        precio_referencia: Number(fresco.precio_actual || 0),
        stock_disponible: stockMax,
        cantidad: Math.min(item.cantidad, stockMax),
      };
    })
    .filter(Boolean);
}

function renderCarrito() {
  if (!el.carritoLista || !el.resumenTotales) return;

  if (!state.carrito.length) {
    el.carritoLista.innerHTML = `<p style="color: var(--text-secundario); font-size: 0.9rem;">Aún no has agregado platillos.</p>`;
    el.resumenTotales.innerHTML = "";
    return;
  }

  el.carritoLista.innerHTML = state.carrito
    .map(
      (item) => `
      <div class="carrito-item">
        <div>
          <strong>${item.nombre}</strong>
          <div style="font-size: 0.82rem; color: var(--text-secundario);">
            Ref.: ${formatoDinero(item.precio_referencia)} c/u
          </div>
        </div>
        <div style="display: flex; align-items: center; gap: 0.45rem;">
          <button class="btn btn-morado" type="button" data-dec="${item.platillo_id}">-</button>
          <span>${item.cantidad}</span>
          <button class="btn btn-morado" type="button" data-inc="${item.platillo_id}">+</button>
        </div>
      </div>
    `
    )
    .join("");

  el.carritoLista.querySelectorAll("[data-dec]").forEach((b) =>
    b.addEventListener("click", () => cambiarCantidad(Number(b.getAttribute("data-dec")), -1))
  );
  el.carritoLista.querySelectorAll("[data-inc]").forEach((b) =>
    b.addEventListener("click", () => cambiarCantidad(Number(b.getAttribute("data-inc")), 1))
  );

  const subtotalRef = state.carrito.reduce(
    (acc, item) => acc + item.precio_referencia * item.cantidad,
    0
  );
  const esDomicilio = el.tipoEntrega && el.tipoEntrega.value === "domicilio";
  const envioRef = esDomicilio ? state.precioDelivery : 0;
  const totalRef = subtotalRef + envioRef;

  el.resumenTotales.innerHTML = `
    <div style="margin-top: 0.65rem; font-size: 0.9rem; color: var(--text-secundario);">
      <div>Subtotal estimado: <strong>${formatoDinero(subtotalRef)}</strong></div>
      <div>Envío (${esDomicilio ? "a domicilio" : "para llevar"}): <strong>${formatoDinero(envioRef)}</strong></div>
    </div>
    <div class="total-fila">
      <span>Total estimado (confirmado en servidor)</span>
      <span>${formatoDinero(totalRef)}</span>
    </div>
  `;
}

function obtenerUbicacionGps() {
  if (!navigator.geolocation) {
    mostrarMensaje(el.estadoPedido, "Este dispositivo no soporta geolocalización.", true);
    return;
  }
  if (el.gpsEstado) el.gpsEstado.textContent = "Obteniendo ubicación...";

  navigator.geolocation.getCurrentPosition(
    (pos) => {
      if (el.latitud) el.latitud.value = pos.coords.latitude.toFixed(6);
      if (el.longitud) el.longitud.value = pos.coords.longitude.toFixed(6);
      if (el.gpsEstado) {
        el.gpsEstado.textContent = "Ubicación adjuntada para envío.";
      }
    },
    (err) => {
      if (el.gpsEstado) {
        el.gpsEstado.textContent = `No se pudo obtener GPS (${err.message}). Puedes continuar con tu dirección.`;
      }
    },
    { enableHighAccuracy: true, timeout: 10000 }
  );
}

async function enviarPedido(event) {
  event.preventDefault();
  if (!state.carrito.length) {
    mostrarMensaje(el.estadoPedido, "Agrega al menos un platillo antes de confirmar el pedido.", true);
    return;
  }

  const formData = new FormData(el.pedidoForm);
  const latVal = el.latitud && el.latitud.value ? Number(el.latitud.value) : null;
  const lonVal = el.longitud && el.longitud.value ? Number(el.longitud.value) : null;

  // Nunca se envían precios desde el cliente: solo platillo_id y cantidad.
  const payload = {
    nombre_completo: String(formData.get("nombre_completo") || "").trim(),
    telefono: String(formData.get("telefono") || "").trim(),
    tipo_entrega: String(formData.get("tipo_entrega") || "domicilio"),
    direccion_texto: String(formData.get("direccion_texto") || "").trim(),
    rango_estimado_texto: String(formData.get("rango_estimado_texto") || "").trim() || null,
    hora_deseada: String(formData.get("rango_estimado_texto") || "").trim() || null,
    latitud_entrega: latVal,
    longitud_entrega: lonVal,
    consentimiento_datos: Boolean(formData.get("consentimiento_datos")),
    items: state.carrito.map((item) => ({
      platillo_id: item.platillo_id,
      cantidad: item.cantidad,
    })),
  };

  if (el.btnEnviarPedido) el.btnEnviarPedido.disabled = true;

  try {
    const res = await fetch(`${API_BASE}/pedidos`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.detail || `Error al procesar pedido (${res.status})`);
    }

    state.carrito = [];
    renderCarrito();
    el.pedidoForm.reset();
    if (el.latitud) el.latitud.value = "";
    if (el.longitud) el.longitud.value = "";
    if (el.gpsEstado) el.gpsEstado.textContent = "Opcional para validar cobertura de envío.";

    mostrarMensaje(
      el.estadoPedido,
      `Pedido #${data.pedido_id} registrado (${data.estado_actual}). Total oficial servidor: ${formatoDinero(data.total_pagar)}.`
    );
    await cargarMenu();
  } catch (err) {
    mostrarMensaje(el.estadoPedido, err.message, true);
  } finally {
    if (el.btnEnviarPedido) el.btnEnviarPedido.disabled = false;
  }
}

function mostrarVistaCliente() {
  if (el.vistaCliente) el.vistaCliente.style.display = "block";
  if (el.adminLoginBox) el.adminLoginBox.style.display = "none";
  if (el.adminPanel) el.adminPanel.style.display = "none";
}

function abrirFlujoAdmin() {
  if (el.vistaCliente) el.vistaCliente.style.display = "none";
  if (state.adminToken) {
    if (el.adminLoginBox) el.adminLoginBox.style.display = "none";
    if (el.adminPanel) el.adminPanel.style.display = "block";
  } else {
    if (el.adminLoginBox) el.adminLoginBox.style.display = "block";
    if (el.adminPanel) el.adminPanel.style.display = "none";
  }
}

async function iniciarSesionAdmin(event) {
  event.preventDefault();
  const token = (el.adminTokenInput ? el.adminTokenInput.value : "").trim();
  if (!token) {
    mostrarMensaje(el.estadoLogin, "Ingresa el token de administrador.", true);
    return;
  }

  // Validamos el token contra un endpoint protegido del backend antes de mostrar el panel
  try {
    const res = await fetch(`${API_BASE}/admin/turno`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Admin-Token": token,
      },
      body: JSON.stringify({ turno_actual: state.turnoActual }),
    });
    if (!res.ok) {
      throw new Error("Credenciales o token de administrador inválidos.");
    }
    state.adminToken = token;
    sessionStorage.setItem("asados_admin_token", token);
    if (el.adminTokenInput) el.adminTokenInput.value = "";
    if (el.adminLoginBox) el.adminLoginBox.style.display = "none";
    if (el.adminPanel) el.adminPanel.style.display = "block";
    mostrarMensaje(el.estadoAdmin, "Sesión de administrador verificada.");
  } catch (err) {
    mostrarMensaje(el.estadoLogin, err.message, true);
  }
}

function cerrarSesionAdmin() {
  state.adminToken = "";
  sessionStorage.removeItem("asados_admin_token");
  mostrarVistaCliente();
}

async function aplicarTurnoAdmin() {
  if (!state.adminToken) {
    abrirFlujoAdmin();
    return;
  }
  const turno = el.nuevoTurno ? el.nuevoTurno.value : "almuerzo";
  try {
    const res = await fetch(`${API_BASE}/admin/turno`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Admin-Token": state.adminToken,
      },
      body: JSON.stringify({ turno_actual: turno }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.detail || `Error ${res.status}`);
    }
    mostrarMensaje(el.estadoAdmin, `Turno activo actualizado a: ${data.turno_actual}`);
    await cargarMenu();
  } catch (err) {
    mostrarMensaje(el.estadoAdmin, err.message, true);
  }
}

async function registrarTandaAdmin() {
  if (!state.adminToken) {
    abrirFlujoAdmin();
    return;
  }
  const platilloId = Number(el.stockPlatilloId ? el.stockPlatilloId.value : 1);
  const turno = el.stockTurno ? el.stockTurno.value : "reabastecimiento";
  const cantidad = Number(el.stockCantidad ? el.stockCantidad.value : 0);

  try {
    const res = await fetch(`${API_BASE}/admin/stock/tanda`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Admin-Token": state.adminToken,
      },
      body: JSON.stringify({
        platillo_id: platilloId,
        turno,
        cantidad_agregada: cantidad,
        nota: "Ajuste desde PWA Admin",
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.detail || `Error ${res.status}`);
    }
    mostrarMensaje(
      el.estadoAdmin,
      `Stock actualizado: ${data.nombre || `Platillo #${platilloId}`} -> ${data.stock_disponible} disponibles.`
    );
    await cargarMenu();
  } catch (err) {
    mostrarMensaje(el.estadoAdmin, err.message, true);
  }
}

if (el.tipoEntrega) {
  el.tipoEntrega.addEventListener("change", renderCarrito);
}
if (el.btnGps) {
  el.btnGps.addEventListener("click", obtenerUbicacionGps);
}
if (el.pedidoForm) {
  el.pedidoForm.addEventListener("submit", enviarPedido);
}
if (el.btnToggleAdmin) {
  el.btnToggleAdmin.addEventListener("click", abrirFlujoAdmin);
}
if (el.btnVolverCliente) {
  el.btnVolverCliente.addEventListener("click", mostrarVistaCliente);
}
if (el.adminLoginForm) {
  el.adminLoginForm.addEventListener("submit", iniciarSesionAdmin);
}
if (el.btnCerrarAdmin) {
  el.btnCerrarAdmin.addEventListener("click", cerrarSesionAdmin);
}
if (el.btnGuardarTurno) {
  el.btnGuardarTurno.addEventListener("click", aplicarTurnoAdmin);
}
if (el.btnRegistrarTanda) {
  el.btnRegistrarTanda.addEventListener("click", registrarTandaAdmin);
}

renderCarrito();
cargarMenu();
