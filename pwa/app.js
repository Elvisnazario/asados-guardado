const API_BASE = `${window.location.protocol}//${window.location.hostname}:8002`;

const state = {
  menu: null,
  carrito: [],
  ultimoPedido: null,
  adminToken: sessionStorage.getItem("asados_admin_token") || "",
  toastTimer: null,
  periodoReporte: "hoy",
  fechaConsulta: "",
};

const el = {
  toastCarrito: document.getElementById("toast-carrito"),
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
  seguimientoPedido: document.getElementById("seguimiento-pedido"),

  vistaCliente: document.getElementById("vista-cliente"),
  btnToggleAdmin: document.getElementById("btn-toggle-admin"),
  adminLoginBox: document.getElementById("admin-login-box"),
  adminLoginForm: document.getElementById("admin-login-form"),
  adminUsuario: document.getElementById("admin_usuario"),
  adminTokenInput: document.getElementById("admin_token"),
  btnVolverCliente: document.getElementById("btn-volver-cliente"),
  estadoLogin: document.getElementById("estado-login"),

  adminPanel: document.getElementById("admin-panel"),
  btnRefrescarAdmin: document.getElementById("btn-refrescar-admin"),
  btnCerrarAdmin: document.getElementById("btn-cerrar-admin"),
  adminNotificaciones: document.getElementById("admin-notificaciones"),
  nuevoTurno: document.getElementById("nuevo_turno"),
  btnGuardarTurno: document.getElementById("btn-guardar-turno"),
  stockPlatilloId: document.getElementById("stock_platillo_id"),
  stockMovimiento: document.getElementById("stock_turno"),
  stockModo: document.getElementById("stock_modo"),
  stockCantidad: document.getElementById("stock_cantidad"),
  stockNota: document.getElementById("stock_nota"),
  btnGuardarStock: document.getElementById("btn-registrar-tanda"),
  ventaPresencialPlatillo: document.getElementById("venta_presencial_platillo"),
  ventaPresencialCantidad: document.getElementById("venta_presencial_cantidad"),
  ventaPresencialNota: document.getElementById("venta_presencial_nota"),
  btnRegistrarVentaPresencial: document.getElementById("btn-registrar-venta-presencial"),
  precioPlatilloId: document.getElementById("precio_platillo_id"),
  nuevoPrecioPlatillo: document.getElementById("nuevo_precio_platillo"),
  btnGuardarPrecio: document.getElementById("btn-guardar-precio"),
  estadoAdmin: document.getElementById("estado-admin"),
  filtroFechaAdmin: document.getElementById("filtro_fecha_admin"),
  btnConsultarFecha: document.getElementById("btn-consultar-fecha"),
  reporteVentas: document.getElementById("admin-reporte-ventas"),
  tituloPedidosAdmin: document.getElementById("titulo-pedidos-admin"),
  pedidosLista: document.getElementById("admin-pedidos-lista"),
};

function escaparHtml(valor) {
  return String(valor ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatoDinero(monto) {
  const num = Number(monto || 0);
  return `$${num.toFixed(2)}`;
}

function formatearFechaHora(isoStr) {
  if (!isoStr) return "-";
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return String(isoStr);
  return dt.toLocaleString("es-SV", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function mostrarToastTemporal(mensaje, duracionMs = 3000) {
  if (!el.toastCarrito) return;
  el.toastCarrito.textContent = String(mensaje ?? "");
  el.toastCarrito.style.display = "block";
  if (state.toastTimer) {
    clearTimeout(state.toastTimer);
  }
  state.toastTimer = setTimeout(() => {
    if (el.toastCarrito) {
      el.toastCarrito.style.display = "none";
    }
  }, duracionMs);
}

function mostrarMensaje(contenedor, mensaje, esError = false) {
  if (!contenedor) return;
  contenedor.style.display = "block";
  contenedor.textContent = String(mensaje ?? "");
  contenedor.classList.toggle("error", Boolean(esError));
}

function limpiarTextoError(texto) {
  const raw = String(texto ?? "").trim();
  if (!raw) return "No se pudo completar la operación. Intenta de nuevo.";
  const lower = raw.toLowerCase();
  if (
    lower.includes("failed to fetch") ||
    lower.includes("networkerror") ||
    lower.includes("fetch resource") ||
    lower.includes("load failed")
  ) {
    return "No se pudo conectar con el servidor. Verifica la red o que el servicio esté activo.";
  }
  return raw;
}

function formatearErrorApi(data, status) {
  const fallback = `No se pudo procesar la solicitud (${status}).`;
  if (!data || data.detail == null) return fallback;

  if (typeof data.detail === "string") {
    return limpiarTextoError(data.detail) || fallback;
  }

  if (Array.isArray(data.detail)) {
    const partes = data.detail.map((item) => {
      if (typeof item === "string") return limpiarTextoError(item);
      const campo = Array.isArray(item?.loc) ? item.loc.slice(1).join(".") : "";
      const msg = limpiarTextoError(item?.msg || JSON.stringify(item));
      return campo ? `${campo}: ${msg}` : msg;
    });
    return partes.join(" | ") || fallback;
  }

  if (typeof data.detail === "object") {
    return limpiarTextoError(data.detail.msg || data.detail.detail || JSON.stringify(data.detail));
  }

  return limpiarTextoError(data.detail);
}

function poblarSelectoresPlatillos(platillos) {
  const selects = [el.stockPlatilloId, el.ventaPresencialPlatillo, el.precioPlatilloId].filter(Boolean);
  if (!selects.length) return;

  const lista = Array.isArray(platillos) ? platillos : [];
  selects.forEach((sel) => {
    const prevVal = sel.value;
    sel.innerHTML = lista
      .map(
        (p) =>
          `<option value="${escaparHtml(p.id)}">${escaparHtml(p.nombre)} (disp: ${escaparHtml(
            p.stock_disponible ?? 0
          )} · ${formatoDinero(p.precio_actual)})</option>`
      )
      .join("");
    if (prevVal && lista.some((p) => String(p.id) === String(prevVal))) {
      sel.value = prevVal;
    }
  });

  if (el.precioPlatilloId && el.nuevoPrecioPlatillo && lista.length) {
    const seleccionado = lista.find((p) => String(p.id) === String(el.precioPlatilloId.value));
    if (seleccionado && document.activeElement !== el.nuevoPrecioPlatillo) {
      el.nuevoPrecioPlatillo.value = Number(seleccionado.precio_actual || 0).toFixed(2);
    }
  }
}

function renderMenu() {
  if (!el.menuGrid || !state.menu) return;

  if (el.turnoBadge) {
    el.turnoBadge.textContent = `Turno: ${state.menu.turno_actual || "almuerzo"}`;
  }

  const platillos = Array.isArray(state.menu.platillos) ? state.menu.platillos : [];
  poblarSelectoresPlatillos(platillos);

  if (!platillos.length) {
    el.menuGrid.innerHTML = `<p class="card-meta">No hay platillos disponibles en este momento.</p>`;
    return;
  }

  el.menuGrid.innerHTML = platillos
    .map((plato) => {
      const imagenSrc = escaparHtml(plato.imagen_url || "/logo-asados.png");
      const stock = Number(plato.stock_disponible || 0);
      const stockClase = stock <= 0 ? "stock-agotado" : stock <= 3 ? "stock-bajo" : "stock-ok";
      const extras = [];
      if (plato.cantidad_tortillas) extras.push(`${escaparHtml(plato.cantidad_tortillas)} tortillas`);
      if (plato.incluye_queso_toreado) extras.push("Queso toreado");

      return `
        <article class="card">
          <div>
            <img
              src="${imagenSrc}"
              alt="${escaparHtml(plato.nombre)}"
              class="plato-img"
              onerror="this.onerror=null;this.src='/logo-asados.png';"
            />
            <div class="card-header">
              <div class="card-title">${escaparHtml(plato.nombre)}</div>
              <span class="precio-badge">${formatoDinero(plato.precio_actual)}</span>
            </div>
            <div class="card-meta" style="margin-top: 0.35rem;">
              ${extras.length ? `<div>${extras.join(" · ")}</div>` : ""}
              ${plato.guarnicion_actual ? `<div><em>${escaparHtml(plato.guarnicion_actual)}</em></div>` : ""}
              <div class="${stockClase}">Disponibles: ${escaparHtml(stock)}</div>
            </div>
          </div>
          <button
            type="button"
            class="btn btn-fucsia btn-agregar"
            data-id="${escaparHtml(plato.id)}"
            ${stock <= 0 ? "disabled" : ""}
          >
            ${stock <= 0 ? "Agotado" : "Agregar al pedido"}
          </button>
        </article>
      `;
    })
    .join("");

  el.menuGrid.querySelectorAll(".btn-agregar").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = Number(btn.getAttribute("data-id"));
      agregarAlCarrito(id);
    });
  });
}

function agregarAlCarrito(platilloId) {
  const platillos = state.menu?.platillos || [];
  const plato = platillos.find((p) => Number(p.id) === Number(platilloId));
  if (!plato) return;

  const stockMax = Number(plato.stock_disponible || 0);
  if (stockMax <= 0) return;

  const existente = state.carrito.find((item) => Number(item.platillo_id) === Number(platilloId));
  let cantidadEnPedido = 1;
  if (existente) {
    if (existente.cantidad < stockMax) {
      existente.cantidad += 1;
    }
    cantidadEnPedido = existente.cantidad;
  } else {
    state.carrito.push({
      platillo_id: Number(plato.id),
      nombre: plato.nombre,
      precio_unitario: Number(plato.precio_actual || 0),
      cantidad: 1,
      stock_disponible: stockMax,
    });
  }

  renderCarrito();
  mostrarToastTemporal(
    `Agregado: "${plato.nombre}" (${cantidadEnPedido} en el pedido). Puedes ajustar cantidad en "Tu pedido".`,
    3000
  );
  if (el.carritoLista) {
    el.carritoLista.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
}

function cambiarCantidadCarrito(platilloId, delta) {
  const idx = state.carrito.findIndex((item) => Number(item.platillo_id) === Number(platilloId));
  if (idx === -1) return;

  const nuevaCant = state.carrito[idx].cantidad + delta;
  if (nuevaCant <= 0) {
    state.carrito.splice(idx, 1);
  } else if (nuevaCant <= state.carrito[idx].stock_disponible) {
    state.carrito[idx].cantidad = nuevaCant;
  }

  renderCarrito();
}

function renderCarrito() {
  if (!el.carritoLista || !el.resumenTotales) return;

  if (!state.carrito.length) {
    el.carritoLista.innerHTML = `<p class="card-meta">Aún no has agregado platillos.</p>`;
    el.resumenTotales.innerHTML = "";
    return;
  }

  el.carritoLista.innerHTML = state.carrito
    .map(
      (item) => `
      <div class="carrito-item">
        <div>
          <strong>${escaparHtml(item.nombre)}</strong>
          <div class="card-meta">${formatoDinero(item.precio_unitario)} c/u</div>
        </div>
        <div style="display: flex; align-items: center; gap: 0.45rem;">
          <button type="button" class="btn btn-morado btn-qty" data-id="${item.platillo_id}" data-delta="-1">-</button>
          <span>${item.cantidad}</span>
          <button type="button" class="btn btn-morado btn-qty" data-id="${item.platillo_id}" data-delta="1">+</button>
          <strong>${formatoDinero(item.precio_unitario * item.cantidad)}</strong>
        </div>
      </div>
    `
    )
    .join("");

  el.carritoLista.querySelectorAll(".btn-qty").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = Number(btn.getAttribute("data-id"));
      const delta = Number(btn.getAttribute("data-delta"));
      cambiarCantidadCarrito(id, delta);
    });
  });

  const subtotal = state.carrito.reduce(
    (acc, item) => acc + Number(item.precio_unitario || 0) * Number(item.cantidad || 0),
    0
  );
  const tipoEntrega = el.tipoEntrega ? el.tipoEntrega.value : "domicilio";
  const deliveryHabilitado = Boolean(state.menu?.delivery_habilitado);
  const costoDelivery =
    tipoEntrega === "domicilio" && deliveryHabilitado
      ? Number(state.menu?.precio_delivery_actual || 0)
      : 0;
  const totalEstimado = subtotal + costoDelivery;

  el.resumenTotales.innerHTML = `
    <div class="card-meta" style="margin-top: 0.6rem;">
      <div>Subtotal estimado: <strong>${formatoDinero(subtotal)}</strong></div>
      ${
        tipoEntrega === "domicilio"
          ? `<div>Envío (a domicilio): <strong>${formatoDinero(costoDelivery)}</strong></div>`
          : ""
      }
    </div>
    <div class="total-fila">
      <span>Total estimado (confirmado en servidor):</span>
      <span>${formatoDinero(totalEstimado)}</span>
    </div>
  `;
}

function renderSeguimientoPedido() {
  if (!el.seguimientoPedido) return;
  const ped = state.ultimoPedido;
  if (!ped) {
    el.seguimientoPedido.style.display = "none";
    return;
  }

  const yaCerrado = ped.estado_actual === "finalizado" || ped.estado_actual === "cancelado";
  const textoSolicitud =
    ped.solicitud_cliente && ped.solicitud_cliente !== "ninguna"
      ? `<div>Solicitud enviada a administración: <strong>${escaparHtml(ped.solicitud_cliente)}</strong></div>`
      : "";

  el.seguimientoPedido.style.display = "block";
  el.seguimientoPedido.innerHTML = `
    <h3 class="section-title" style="margin-top: 0;">Estado de tu pedido #${escaparHtml(ped.pedido_id)}</h3>
    <div class="card-meta">
      <div>Estado actual: <strong>${escaparHtml(ped.estado_actual)}</strong> · Total: <strong>${formatoDinero(
        ped.total_pagar
      )}</strong></div>
      ${textoSolicitud}
    </div>
    ${
      !yaCerrado
        ? `<div style="display: flex; gap: 0.5rem; margin-top: 0.75rem; flex-wrap: wrap;">
             <button id="btn-cliente-finalizar" type="button" class="btn btn-celeste">Ya recibí mi pedido (solicitar finalizar)</button>
             <button id="btn-cliente-cancelar" type="button" class="btn btn-morado">Solicitar cancelar pedido</button>
           </div>`
        : ""
    }
  `;

  const btnFin = document.getElementById("btn-cliente-finalizar");
  const btnCan = document.getElementById("btn-cliente-cancelar");
  if (btnFin) {
    btnFin.addEventListener("click", () => enviarSolicitudCliente(ped.pedido_id, "solicitud_finalizar"));
  }
  if (btnCan) {
    btnCan.addEventListener("click", () => enviarSolicitudCliente(ped.pedido_id, "solicitud_cancelar"));
  }
}

async function enviarSolicitudCliente(pedidoId, tipoSolicitud) {
  try {
    const res = await fetch(`${API_BASE}/pedidos/${pedidoId}/solicitud`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ solicitud: tipoSolicitud }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(formatearErrorApi(data, res.status));
    }
    state.ultimoPedido = {
      ...(state.ultimoPedido || {}),
      pedido_id: pedidoId,
      estado_actual: data.estado_actual,
      solicitud_cliente: data.solicitud_cliente,
    };
    renderSeguimientoPedido();
    mostrarMensaje(
      el.estadoPedido,
      `Aviso enviado a la administradora para el pedido #${pedidoId} (${data.solicitud_cliente}).`,
      false
    );
  } catch (err) {
    mostrarMensaje(el.estadoPedido, limpiarTextoError(err.message), true);
  }
}

async function cargarMenu() {
  try {
    const res = await fetch(`${API_BASE}/menu`, { cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(formatearErrorApi(data, res.status));
    }
    state.menu = data;
    if (el.nuevoTurno && data.turno_actual) {
      el.nuevoTurno.value = data.turno_actual;
    }
    if (el.stockMovimiento && data.turno_actual) {
      el.stockMovimiento.value = data.turno_actual;
    }
    renderMenu();
    renderCarrito();
  } catch (err) {
    if (el.menuGrid) {
      el.menuGrid.innerHTML = `<p class="card-meta">No se pudo cargar el menú: ${escaparHtml(limpiarTextoError(err.message))}</p>`;
    }
  }
}

function solicitarUbicacion() {
  if (!navigator.geolocation) {
    if (el.gpsEstado) {
      el.gpsEstado.textContent = "No se pudo obtener la ubicación. Escribe tu dirección en la zona de cobertura.";
    }
    return;
  }

  if (el.gpsEstado) {
    el.gpsEstado.textContent = "Obteniendo ubicación...";
  }

  navigator.geolocation.getCurrentPosition(
    (pos) => {
      if (el.latitud) el.latitud.value = pos.coords.latitude.toFixed(6);
      if (el.longitud) el.longitud.value = pos.coords.longitude.toFixed(6);
      if (el.gpsEstado) {
        el.gpsEstado.textContent = `Ubicación lista (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}).`;
      }
    },
    () => {
      if (el.latitud) el.latitud.value = "";
      if (el.longitud) el.longitud.value = "";
      if (el.gpsEstado) {
        el.gpsEstado.textContent = "No se pudo obtener la ubicación. Escribe tu dirección en la zona de cobertura.";
      }
    },
    { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
  );
}

async function manejarEnvioPedido(event) {
  event.preventDefault();
  if (!el.pedidoForm) return;

  if (!state.carrito.length) {
    mostrarMensaje(el.estadoPedido, "Agrega al menos un platillo antes de confirmar el pedido.", true);
    return;
  }

  const formData = new FormData(el.pedidoForm);
  const latRaw = el.latitud && el.latitud.value ? Number(el.latitud.value) : NaN;
  const lonRaw = el.longitud && el.longitud.value ? Number(el.longitud.value) : NaN;
  const latVal = Number.isFinite(latRaw) && latRaw >= -90 && latRaw <= 90 ? latRaw : null;
  const lonVal = Number.isFinite(lonRaw) && lonRaw >= -180 && lonRaw <= 180 ? lonRaw : null;

  const horaIngresada = String(formData.get("rango_estimado_texto") || "").trim();
  const esLoAntesPosible =
    !horaIngresada || horaIngresada.toLowerCase() === "lo antes posible";

  const horaExactaMatch = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(horaIngresada)
    ? (horaIngresada.length === 5 ? `${horaIngresada}:00` : horaIngresada)
    : null;

  const detalleHoraPromesa = esLoAntesPosible
    ? "Lo antes posible"
    : `Hora solicitada: ${horaIngresada}`;

  const payload = {
    nombre_completo: String(formData.get("nombre_completo") || "").trim(),
    telefono: String(formData.get("telefono") || "").trim(),
    tipo_entrega: String(formData.get("tipo_entrega") || "domicilio"),
    direccion_texto: String(formData.get("direccion_texto") || "").trim(),
    rango_estimado_texto: detalleHoraPromesa,
    hora_deseada: horaExactaMatch,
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
      throw new Error(formatearErrorApi(data, res.status));
    }

    state.carrito = [];
    renderCarrito();
    el.pedidoForm.reset();
    if (el.latitud) el.latitud.value = "";
    if (el.longitud) el.longitud.value = "";
    if (el.gpsEstado) el.gpsEstado.textContent = "Necesaria para validar cobertura de envío a domicilio.";

    state.ultimoPedido = {
      pedido_id: data.pedido_id,
      estado_actual: data.estado_actual || "pendiente",
      solicitud_cliente: "ninguna",
      total_pagar: data.total_pagar,
    };
    renderSeguimientoPedido();

    const textoHora = esLoAntesPosible
      ? "Entrega: lo antes posible."
      : `Hora solicitada: ${horaIngresada}.`;

    mostrarMensaje(
      el.estadoPedido,
      `Pedido realizado exitosamente (#${data.pedido_id}). Estado: ${state.ultimoPedido.estado_actual}. Total confirmado: ${formatoDinero(
        data.total_pagar
      )}. ${textoHora}`,
      false
    );
    await cargarMenu();
  } catch (err) {
    mostrarMensaje(el.estadoPedido, limpiarTextoError(err.message), true);
  } finally {
    if (el.btnEnviarPedido) el.btnEnviarPedido.disabled = false;
  }
}

function mostrarVistaCliente() {
  if (el.vistaCliente) el.vistaCliente.style.display = "block";
  if (el.adminLoginBox) el.adminLoginBox.style.display = "none";
  if (el.adminPanel) el.adminPanel.style.display = "none";
}

function mostrarLoginAdmin(mensajeError = "") {
  if (el.vistaCliente) el.vistaCliente.style.display = "none";
  if (el.adminLoginBox) el.adminLoginBox.style.display = "block";
  if (el.adminPanel) el.adminPanel.style.display = "none";
  if (mensajeError) {
    mostrarMensaje(el.estadoLogin, mensajeError, true);
  } else if (el.estadoLogin) {
    el.estadoLogin.style.display = "none";
  }
}

async function validarTokenYEntrar(token) {
  const res = await fetch(`${API_BASE}/admin/sesion`, {
    headers: { "X-Admin-Token": token },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(formatearErrorApi(data, res.status));
  }
  state.adminToken = token;
  sessionStorage.setItem("asados_admin_token", token);
  if (el.vistaCliente) el.vistaCliente.style.display = "none";
  if (el.adminLoginBox) el.adminLoginBox.style.display = "none";
  if (el.adminPanel) el.adminPanel.style.display = "block";
  await cargarDatosAdmin();
}

async function abrirFlujoAdmin() {
  if (state.adminToken) {
    try {
      await validarTokenYEntrar(state.adminToken);
      return;
    } catch {
      state.adminToken = "";
      sessionStorage.removeItem("asados_admin_token");
    }
  }
  mostrarLoginAdmin();
}

async function manejarLoginAdmin(event) {
  event.preventDefault();
  const usuario = String(el.adminUsuario?.value || "").trim();
  const token = String(el.adminTokenInput?.value || "").trim();
  if (!usuario || !token) {
    mostrarMensaje(el.estadoLogin, "Ingresa usuario y contraseña/token de administrador.", true);
    return;
  }
  try {
    await validarTokenYEntrar(token);
  } catch (err) {
    state.adminToken = "";
    sessionStorage.removeItem("asados_admin_token");
    mostrarLoginAdmin(limpiarTextoError(err.message));
  }
}

function cerrarSesionAdmin() {
  state.adminToken = "";
  sessionStorage.removeItem("asados_admin_token");
  if (el.adminTokenInput) el.adminTokenInput.value = "";
  mostrarLoginAdmin();
}

function actualizarBotonesPeriodo() {
  document.querySelectorAll(".btn-periodo").forEach((btn) => {
    const p = btn.getAttribute("data-periodo");
    const activo = p === state.periodoReporte;
    btn.classList.toggle("btn-fucsia", activo);
    btn.classList.toggle("btn-morado", !activo);
  });
}

function renderReporteVentas(rep) {
  if (!el.reporteVentas) return;
  const filas = (rep.por_platillo || [])
    .map(
      (p) =>
        `<li>${escaparHtml(p.nombre)}: <strong>${escaparHtml(
          p.unidades_vendidas
        )}</strong> porciones · <strong>${formatoDinero(p.total_vendido)}</strong></li>`
    )
    .join("");

  el.reporteVentas.innerHTML = `
    <div>
      <strong>Período: ${escaparHtml(rep.etiqueta_periodo)}</strong> ·
      <strong>Total ventas: ${formatoDinero(rep.ventas_periodo)}</strong>
    </div>
    <div style="margin-top: 0.3rem;">
      Pedidos válidos: <strong>${rep.pedidos_validos}</strong> ·
      Finalizados: <strong>${rep.pedidos_finalizados}</strong> ·
      Pendientes: <strong>${rep.pedidos_pendientes}</strong> ·
      Cancelados: <strong>${rep.pedidos_cancelados}</strong> ·
      Ventas presenciales: <strong>${formatoDinero(rep.ventas_presenciales)}</strong>
    </div>
    <ul style="margin-top: 0.5rem; padding-left: 1.2rem;">${filas || "<li>Sin ventas en este período.</li>"}</ul>
  `;
}

function renderPedidosAdmin(data) {
  if (el.tituloPedidosAdmin && data.fecha_filtro) {
    el.tituloPedidosAdmin.textContent = `Pedidos del día (${data.fecha_filtro})`;
  }

  const notificaciones = data.notificaciones || [];
  if (el.adminNotificaciones) {
    if (notificaciones.length) {
      const resumen = notificaciones
        .map(
          (n) =>
            `Pedido #${n.pedido_id} (${n.cliente}) — estado: ${n.estado_actual}${
              n.solicitud_cliente !== "ninguna" ? ` [${n.solicitud_cliente}]` : ""
            }`
        )
        .join(" | ");
      mostrarMensaje(el.adminNotificaciones, `Notificaciones (${notificaciones.length}): ${resumen}`, false);
    } else {
      el.adminNotificaciones.style.display = "none";
    }
  }

  if (!el.pedidosLista) return;
  const pedidos = data.pedidos || [];
  if (!pedidos.length) {
    el.pedidosLista.innerHTML = `<p class="card-meta">No hay pedidos registrados en la fecha consultada.</p>`;
    return;
  }

  el.pedidosLista.innerHTML = pedidos
    .map((p) => {
      const itemsHtml = (p.items || [])
        .map(
          (it) =>
            `<div>• ${escaparHtml(it.nombre_platillo)} x${escaparHtml(it.cantidad)} (${formatoDinero(
              it.subtotal_linea
            )})</div>`
        )
        .join("");
      const puedeAccionar = p.estado_actual !== "finalizado" && p.estado_actual !== "cancelado";
      const avisoCliente =
        p.solicitud_cliente && p.solicitud_cliente !== "ninguna"
          ? `<div style="margin-top: 0.25rem;"><strong>Aviso del cliente:</strong> ${escaparHtml(
              p.solicitud_cliente
            )} — ${escaparHtml(p.motivo_solicitud_cliente || "")}</div>`
          : "";
      return `
        <article class="card" style="margin-bottom: 0.75rem;">
          <div class="card-header">
            <div class="card-title">Pedido #${escaparHtml(p.id)} · ${escaparHtml(p.nombre_completo)} (${escaparHtml(
              p.telefono
            )})</div>
            <span class="precio-badge">${escaparHtml(p.estado_actual)} · ${formatoDinero(p.total_pagar)}</span>
          </div>
          <div class="card-meta" style="margin-top: 0.35rem;">
            <div>Fecha: <strong>${escaparHtml(formatearFechaHora(p.creado_en))}</strong> · Turno: <strong>${escaparHtml(
              p.turno_pedido
            )}</strong> · Entrega: <strong>${escaparHtml(p.tipo_entrega)}</strong></div>
            <div>Hora: ${escaparHtml(p.rango_estimado_texto || "Lo antes posible")} · Dirección: ${escaparHtml(
              p.direccion_entrega || "-"
            )}</div>
            ${avisoCliente}
            <div style="margin-top: 0.35rem;">${itemsHtml}</div>
          </div>
          ${
            puedeAccionar
              ? `<div style="display: flex; gap: 0.5rem; margin-top: 0.65rem; flex-wrap: wrap;">
                   <button type="button" class="btn btn-celeste btn-estado-pedido" data-id="${p.id}" data-estado="finalizado">Finalizar pedido</button>
                   <button type="button" class="btn btn-fucsia btn-estado-pedido" data-id="${p.id}" data-estado="cancelado">Cancelar pedido</button>
                 </div>`
              : ""
          }
        </article>
      `;
    })
    .join("");

  el.pedidosLista.querySelectorAll(".btn-estado-pedido").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const pedidoId = Number(btn.getAttribute("data-id"));
      const estado = btn.getAttribute("data-estado");
      await cambiarEstadoPedido(pedidoId, estado);
    });
  });
}

async function cambiarEstadoPedido(pedidoId, estadoActual) {
  try {
    const res = await fetch(`${API_BASE}/admin/pedidos/${pedidoId}/estado`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "X-Admin-Token": state.adminToken,
      },
      body: JSON.stringify({ estado_actual: estadoActual }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(formatearErrorApi(data, res.status));
    }
    if (state.ultimoPedido && Number(state.ultimoPedido.pedido_id) === Number(pedidoId)) {
      state.ultimoPedido.estado_actual = estadoActual;
      state.ultimoPedido.solicitud_cliente = "ninguna";
      renderSeguimientoPedido();
    }
    mostrarMensaje(el.estadoAdmin, `Pedido #${pedidoId} marcado como ${estadoActual}.`, false);
    await cargarMenu();
    await cargarDatosAdmin();
  } catch (err) {
    mostrarMensaje(el.estadoAdmin, limpiarTextoError(err.message), true);
  }
}

async function cargarDatosAdmin() {
  if (!state.adminToken) return;
  actualizarBotonesPeriodo();

  const paramsVentas = new URLSearchParams({ periodo: state.periodoReporte });
  if (state.periodoReporte === "fecha" && state.fechaConsulta) {
    paramsVentas.set("fecha", state.fechaConsulta);
  }

  const paramsPedidos = new URLSearchParams();
  if (state.fechaConsulta) {
    paramsPedidos.set("fecha", state.fechaConsulta);
  }

  try {
    const [resPedidos, resVentas] = await Promise.all([
      fetch(`${API_BASE}/admin/pedidos?${paramsPedidos.toString()}`, {
        headers: { "X-Admin-Token": state.adminToken },
        cache: "no-store",
      }),
      fetch(`${API_BASE}/admin/reportes/ventas?${paramsVentas.toString()}`, {
        headers: { "X-Admin-Token": state.adminToken },
        cache: "no-store",
      }),
    ]);

    const dataPedidos = await resPedidos.json().catch(() => ({}));
    const dataVentas = await resVentas.json().catch(() => ({}));

    if (!resPedidos.ok) throw new Error(formatearErrorApi(dataPedidos, resPedidos.status));
    if (!resVentas.ok) throw new Error(formatearErrorApi(dataVentas, resVentas.status));

    renderPedidosAdmin(dataPedidos);
    renderReporteVentas(dataVentas);
  } catch (err) {
    mostrarMensaje(el.estadoAdmin, limpiarTextoError(err.message), true);
  }
}

async function manejarGuardarTurno() {
  if (!state.adminToken) {
    mostrarMensaje(el.estadoAdmin, "Sesión no iniciada.", true);
    return;
  }
  const turno = el.nuevoTurno?.value || "almuerzo";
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
      throw new Error(formatearErrorApi(data, res.status));
    }
    mostrarMensaje(
      el.estadoAdmin,
      `Turno cambiado a "${data.turno_actual || turno}". Las porciones disponibles de los platillos se iniciaron en 0 para cargar las de este turno.`,
      false
    );
    await cargarMenu();
    await cargarDatosAdmin();
  } catch (err) {
    mostrarMensaje(el.estadoAdmin, limpiarTextoError(err.message), true);
  }
}

async function manejarGuardarStock() {
  if (!state.adminToken) {
    mostrarMensaje(el.estadoAdmin, "Sesión no iniciada.", true);
    return;
  }
  const platilloId = Number(el.stockPlatilloId?.value || 0);
  const tipoMovimiento = el.stockMovimiento?.value || "almuerzo";
  const modo = el.stockModo?.value || "sumar";
  const cantidad = Number(el.stockCantidad?.value || 0);
  const nota = String(el.stockNota?.value || "").trim();

  if (!platilloId || !Number.isFinite(cantidad) || cantidad < 0) {
    mostrarMensaje(el.estadoAdmin, "Selecciona un platillo y una cantidad válida.", true);
    return;
  }

  const body = {
    platillo_id: platilloId,
    turno: tipoMovimiento,
    cantidad_agregada: modo === "restar" ? -Math.abs(cantidad) : Math.abs(cantidad),
    nuevo_stock_exacto: modo === "exacto" ? Math.abs(cantidad) : null,
    nota: nota || null,
  };

  try {
    const res = await fetch(`${API_BASE}/admin/stock/tanda`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Admin-Token": state.adminToken,
      },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(formatearErrorApi(data, res.status));
    }
    mostrarMensaje(
      el.estadoAdmin,
      `Actualizado "${data.platillo?.nombre}". Disponibles ahora: ${data.platillo?.stock_disponible}.`,
      false
    );
    await cargarMenu();
    await cargarDatosAdmin();
  } catch (err) {
    mostrarMensaje(el.estadoAdmin, limpiarTextoError(err.message), true);
  }
}

async function manejarVentaPresencial() {
  if (!state.adminToken) {
    mostrarMensaje(el.estadoAdmin, "Sesión no iniciada.", true);
    return;
  }
  const platilloId = Number(el.ventaPresencialPlatillo?.value || 0);
  const cantidad = Number(el.ventaPresencialCantidad?.value || 0);
  const nota = String(el.ventaPresencialNota?.value || "").trim();

  if (!platilloId || !Number.isInteger(cantidad) || cantidad <= 0) {
    mostrarMensaje(el.estadoAdmin, "Selecciona un platillo y una cantidad mayor a cero.", true);
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/admin/ventas/presencial`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Admin-Token": state.adminToken,
      },
      body: JSON.stringify({
        platillo_id: platilloId,
        cantidad,
        nota: nota || null,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(formatearErrorApi(data, res.status));
    }
    mostrarMensaje(
      el.estadoAdmin,
      `Venta presencial registrada: ${cantidad} de "${data.platillo?.nombre}" por ${formatoDinero(
        data.total_venta
      )}. Disponibles ahora: ${data.platillo?.stock_disponible}.`,
      false
    );
    await cargarMenu();
    await cargarDatosAdmin();
  } catch (err) {
    mostrarMensaje(el.estadoAdmin, limpiarTextoError(err.message), true);
  }
}

async function manejarGuardarPrecio() {
  if (!state.adminToken) {
    mostrarMensaje(el.estadoAdmin, "Sesión no iniciada.", true);
    return;
  }
  const platilloId = Number(el.precioPlatilloId?.value || 0);
  const precio = Number(el.nuevoPrecioPlatillo?.value);

  if (!platilloId || !Number.isFinite(precio) || precio < 0) {
    mostrarMensaje(el.estadoAdmin, "Selecciona un platillo e ingresa un precio válido.", true);
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/admin/platillos/${platilloId}/precio`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "X-Admin-Token": state.adminToken,
      },
      body: JSON.stringify({ precio_actual: precio }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(formatearErrorApi(data, res.status));
    }
    mostrarMensaje(
      el.estadoAdmin,
      `Precio de "${data.platillo?.nombre}" actualizado a ${formatoDinero(data.platillo?.precio_actual)}.`,
      false
    );
    await cargarMenu();
    await cargarDatosAdmin();
  } catch (err) {
    mostrarMensaje(el.estadoAdmin, limpiarTextoError(err.message), true);
  }
}

function registrarEventos() {
  if (el.btnToggleAdmin) el.btnToggleAdmin.addEventListener("click", abrirFlujoAdmin);
  if (el.btnVolverCliente) el.btnVolverCliente.addEventListener("click", mostrarVistaCliente);
  if (el.adminLoginForm) el.adminLoginForm.addEventListener("submit", manejarLoginAdmin);
  if (el.btnRefrescarAdmin) el.btnRefrescarAdmin.addEventListener("click", cargarDatosAdmin);
  if (el.btnCerrarAdmin) el.btnCerrarAdmin.addEventListener("click", cerrarSesionAdmin);
  if (el.btnGuardarTurno) el.btnGuardarTurno.addEventListener("click", manejarGuardarTurno);
  if (el.btnGuardarStock) el.btnGuardarStock.addEventListener("click", manejarGuardarStock);
  if (el.btnRegistrarVentaPresencial) {
    el.btnRegistrarVentaPresencial.addEventListener("click", manejarVentaPresencial);
  }
  if (el.btnGuardarPrecio) el.btnGuardarPrecio.addEventListener("click", manejarGuardarPrecio);
  if (el.precioPlatilloId && el.nuevoPrecioPlatillo) {
    el.precioPlatilloId.addEventListener("change", () => {
      const lista = state.menu?.platillos || [];
      const sel = lista.find((p) => String(p.id) === String(el.precioPlatilloId.value));
      if (sel) {
        el.nuevoPrecioPlatillo.value = Number(sel.precio_actual || 0).toFixed(2);
      }
    });
  }

  document.querySelectorAll(".btn-periodo").forEach((btn) => {
    btn.addEventListener("click", async () => {
      state.periodoReporte = btn.getAttribute("data-periodo") || "hoy";
      if (state.periodoReporte === "hoy") {
        state.fechaConsulta = "";
        if (el.filtroFechaAdmin) el.filtroFechaAdmin.value = "";
      }
      await cargarDatosAdmin();
    });
  });

  if (el.btnConsultarFecha && el.filtroFechaAdmin) {
    el.btnConsultarFecha.addEventListener("click", async () => {
      const val = String(el.filtroFechaAdmin.value || "").trim();
      if (!val) {
        mostrarMensaje(el.estadoAdmin, "Elige una fecha en el selector antes de consultar.", true);
        return;
      }
      state.fechaConsulta = val;
      state.periodoReporte = "fecha";
      await cargarDatosAdmin();
    });
  }

  if (el.btnGps) el.btnGps.addEventListener("click", solicitarUbicacion);
  if (el.tipoEntrega) el.tipoEntrega.addEventListener("change", renderCarrito);
  if (el.pedidoForm) el.pedidoForm.addEventListener("submit", manejarEnvioPedido);
}

registrarEventos();
cargarMenu();
