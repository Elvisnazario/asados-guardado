const API_BASE = (() => {
  const override =
    window.__APP_CONFIG__?.API_BASE ??
    document.querySelector('meta[name="api-base"]')?.content?.trim();

  if (override !== undefined && override !== "") {
    return String(override).replace(/\/+$/, "");
  }

  const { protocol, hostname, port } = window.location;
  const isLocal = hostname === "localhost" || hostname === "127.0.0.1";

  if (isLocal && port && port !== "80" && port !== "443") {
    return `${protocol}//${hostname}:8002`;
  }

  return "";
})();
const STORAGE_DEVICE_ID_KEY = "asados_device_id_v1";
const STORAGE_ACTIVE_ORDER_KEY = "asados_active_order_id_v1";

let dispositivoMemoria = "";
let pedidoActivoMemoria = null;

function obtenerIdDispositivo() {
  if (dispositivoMemoria && dispositivoMemoria.length >= 6) {
    return dispositivoMemoria;
  }
  let id = "";
  try {
    id = localStorage.getItem(STORAGE_DEVICE_ID_KEY) || "";
  } catch {
    id = "";
  }
  if (!id || id.length < 6) {
    const rand =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `disp-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
    id = rand;
    try {
      localStorage.setItem(STORAGE_DEVICE_ID_KEY, id);
    } catch {
      // Continuar con identificador en memoria si el almacenamiento está restringido
    }
  }
  dispositivoMemoria = id;
  return id;
}

function guardarPedidoActivoDispositivo(pedidoId) {
  if (pedidoId != null) {
    pedidoActivoMemoria = Number(pedidoId);
    try {
      localStorage.setItem(STORAGE_ACTIVE_ORDER_KEY, String(pedidoId));
    } catch {
      // Ignorar error de almacenamiento
    }
  }
}

function obtenerPedidoActivoDispositivo() {
  if (pedidoActivoMemoria && pedidoActivoMemoria > 0) {
    return pedidoActivoMemoria;
  }
  let raw = "";
  try {
    raw = localStorage.getItem(STORAGE_ACTIVE_ORDER_KEY) || "";
  } catch {
    raw = "";
  }
  const num = Number(raw);
  return Number.isInteger(num) && num > 0 ? num : null;
}

function parsearMontoNoNegativo(valorInput) {
  const texto = String(valorInput ?? "").trim().replace(",", ".");
  if (!texto) return { valido: false, monto: 0 };
  if (!/^\d+(\.\d{1,2})?$/.test(texto)) {
    return { valido: false, monto: 0 };
  }
  const monto = Number(texto);
  if (!Number.isFinite(monto) || monto < 0) {
    return { valido: false, monto: 0 };
  }
  return { valido: true, monto: Number(monto.toFixed(2)) };
}

function parsearCoordenada(valorInput, min, max) {
  const texto = String(valorInput ?? "").trim().replace(",", ".");
  if (!texto) return { valido: false, valor: 0 };
  const num = Number(texto);
  if (!Number.isFinite(num) || num < min || num > max) {
    return { valido: false, valor: 0 };
  }
  return { valido: true, valor: Number(num.toFixed(6)) };
}

function tienePrecioValido(plato) {
  if (!plato) return false;
  if (typeof plato.precio_valido === "boolean") {
    return plato.precio_valido;
  }
  const num = Number(plato.precio_base ?? plato.precio_actual);
  return Number.isFinite(num) && num > 0;
}

const state = {
  deviceId: obtenerIdDispositivo(),
  menu: null,
  carrito: [],
  ultimoPedido: null,
  adminToken: sessionStorage.getItem("asados_admin_token") || "",
  toastTimer: null,
  periodoReporte: "hoy",
  fechaConsulta: "",
  pedidosAdminCache: [],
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
  btnManualUsuario: document.getElementById("btn-manual-usuario"),
  manualUsuarioBox: document.getElementById("manual-usuario-box"),
  btnRefrescarAdmin: document.getElementById("btn-refrescar-admin"),
  btnCerrarAdmin: document.getElementById("btn-cerrar-admin"),
  estadoRefrescoAdmin: document.getElementById("estado-refresco-admin"),
  adminNotificaciones: document.getElementById("admin-notificaciones"),
  nuevoTurno: document.getElementById("nuevo_turno"),
  btnGuardarTurno: document.getElementById("btn-guardar-turno"),
  estadoTurno: document.getElementById("estado-turno"),
  stockPlatilloId: document.getElementById("stock_platillo_id"),
  stockMovimiento: document.getElementById("stock_turno"),
  stockModo: document.getElementById("stock_modo"),
  stockCantidad: document.getElementById("stock_cantidad"),
  stockNota: document.getElementById("stock_nota"),
  btnGuardarStock: document.getElementById("btn-registrar-tanda"),
  estadoStock: document.getElementById("estado-stock"),
  ventaPresencialPlatillo: document.getElementById("venta_presencial_platillo"),
  ventaPresencialCantidad: document.getElementById("venta_presencial_cantidad"),
  ventaPresencialNota: document.getElementById("venta_presencial_nota"),
  btnRegistrarVentaPresencial: document.getElementById("btn-registrar-venta-presencial"),
  estadoVentaPresencial: document.getElementById("estado-venta-presencial"),
  precioPlatilloId: document.getElementById("precio_platillo_id"),
  nuevoPrecioPlatillo: document.getElementById("nuevo_precio_platillo"),
  btnGuardarPrecio: document.getElementById("btn-guardar-precio"),
  estadoPrecio: document.getElementById("estado-precio"),

  ofertaPlatilloId: document.getElementById("oferta_platillo_id"),
  ofertaDescuentoPct: document.getElementById("oferta_descuento_pct"),
  btnAplicarOferta: document.getElementById("btn-aplicar-oferta"),
  btnQuitarOferta: document.getElementById("btn-quitar-oferta"),
  estadoOferta: document.getElementById("estado-oferta"),

  cfgDeliveryHabilitado: document.getElementById("cfg_delivery_habilitado"),
  cfgPrecioDelivery: document.getElementById("cfg_precio_delivery"),
  cfgRadioMetros: document.getElementById("cfg_radio_metros"),
  cfgLatitudCentro: document.getElementById("cfg_latitud_centro"),
  cfgLongitudCentro: document.getElementById("cfg_longitud_centro"),
  cfgWhatsappContacto: document.getElementById("cfg_whatsapp_contacto"),
  btnGpsCentroAdmin: document.getElementById("btn-gps-centro-admin"),
  btnGuardarConfigDelivery: document.getElementById("btn-guardar-config-delivery"),
  estadoDeliveryAdmin: document.getElementById("estado-delivery-admin"),

  passActualAdmin: document.getElementById("pass_actual_admin"),
  passNuevaAdmin: document.getElementById("pass_nueva_admin"),
  btnCambiarPassword: document.getElementById("btn-cambiar-password"),
  estadoPasswordAdmin: document.getElementById("estado-password-admin"),
  btnResetearSistema: document.getElementById("btn-resetear-sistema"),
  estadoResetSistema: document.getElementById("estado-reset-sistema"),

  filtroFechaAdmin: document.getElementById("filtro_fecha_admin"),
  btnConsultarFecha: document.getElementById("btn-consultar-fecha"),
  estadoReporte: document.getElementById("estado-reporte"),
  reporteVentas: document.getElementById("admin-reporte-ventas"),
  tituloPedidosAdmin: document.getElementById("titulo-pedidos-admin"),
  estadoPedidosAdmin: document.getElementById("estado-pedidos-admin"),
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

function traducirCampo(campo) {
  const mapa = {
    identificador_dispositivo: "identificador del dispositivo",
    nombre_completo: "nombre completo",
    telefono: "teléfono",
    direccion_texto: "dirección",
    consentimiento_datos: "consentimiento de datos",
    tipo_entrega: "tipo de entrega",
    precio_actual: "precio",
    cantidad: "cantidad",
    platillo_id: "platillo",
    turno_actual: "turno",
    estado_actual: "estado",
    latitud_entrega: "latitud de entrega",
    longitud_entrega: "longitud de entrega",
    latitud_centro: "latitud centro",
    longitud_centro: "longitud centro",
    radio_metros_permitido: "radio en metros",
    precio_delivery_actual: "tarifa de envío",
    descuento_porcentaje: "porcentaje de descuento",
    password_actual: "contraseña actual",
    password_nueva: "nueva contraseña",
  };
  return mapa[campo] || campo;
}

function traducirMensajeIngles(msg) {
  const limpio = String(msg ?? "").trim();
  const lower = limpio.toLowerCase();

  if (lower === "field required") return "campo obligatorio";
  if (lower.includes("input should be greater than 0")) return "debe ser mayor que 0";
  if (lower.includes("input should be greater than or equal to 0")) return "no puede ser negativo";
  if (lower.includes("string should have at least")) return "el texto es demasiado corto";
  if (lower.includes("string should have at most")) return "el texto es demasiado largo";
  if (lower.includes("input should be a valid number") || lower.includes("not a valid number")) {
    return "debe ser un número válido";
  }
  if (lower.includes("failed to fetch") || lower.includes("networkerror") || lower.includes("load failed")) {
    return "No se pudo conectar con el servidor. Verifica la conexión o que el servicio esté activo.";
  }
  return limpio;
}

function mostrarToastTemporal(mensaje, duracionMs = 3400, esError = false) {
  if (!el.toastCarrito) return;
  el.toastCarrito.textContent = String(mensaje ?? "");
  el.toastCarrito.classList.toggle("error", Boolean(esError));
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

function mostrarMensaje(contenedor, mensaje, esError = false, mostrarToast = true) {
  const texto = traducirMensajeIngles(mensaje);
  if (contenedor) {
    contenedor.style.display = "block";
    contenedor.textContent = texto;
    contenedor.classList.toggle("error", Boolean(esError));
  }
  if (mostrarToast && texto) {
    mostrarToastTemporal(texto, 3400, esError);
  }
}

function formatearErrorApi(data, status) {
  const fallback = `No se pudo completar la operación (código ${status}).`;
  if (!data || data.detail == null) return fallback;

  if (typeof data.detail === "string") {
    return traducirMensajeIngles(data.detail) || fallback;
  }

  if (Array.isArray(data.detail)) {
    const partes = data.detail.map((item) => {
      if (typeof item === "string") return traducirMensajeIngles(item);
      const rawCampo = Array.isArray(item?.loc) ? String(item.loc[item.loc.length - 1] || "") : "";
      const campo = traducirCampo(rawCampo);
      const msg = traducirMensajeIngles(item?.msg || "");
      return campo ? `${campo}: ${msg}` : msg;
    });
    return partes.join(" | ") || fallback;
  }

  if (typeof data.detail === "object") {
    return traducirMensajeIngles(data.detail.msg || data.detail.detail || "");
  }

  return traducirMensajeIngles(data.detail) || fallback;
}

function normalizarTelefonoWhatsApp(rawTelefono) {
  const digitos = String(rawTelefono ?? "").replace(/\D/g, "");
  if (!digitos) return "";
  if (digitos.length === 8) {
    return `503${digitos}`;
  }
  return digitos;
}

function obtenerDestinoWhatsAppAdmin() {
  const desdeInput = normalizarTelefonoWhatsApp(el.cfgWhatsappContacto?.value);
  if (desdeInput) return desdeInput;
  const desdeMenu = normalizarTelefonoWhatsApp(state.menu?.whatsapp_contacto);
  return desdeMenu;
}

function construirTextoWhatsAppAdmin(pedido) {
  const lat = pedido?.latitud_entrega;
  const lon = pedido?.longitud_entrega;
  const tieneGps =
    lat !== null &&
    lat !== undefined &&
    lon !== null &&
    lon !== undefined &&
    Number.isFinite(Number(lat)) &&
    Number.isFinite(Number(lon));

  const itemsTexto = (pedido?.items || [])
    .map(
      (it) =>
        `- ${it.nombre_platillo || it.nombre} x${it.cantidad} (${formatoDinero(
          it.subtotal_linea ?? Number(it.precio_unitario || 0) * Number(it.cantidad || 0)
        )})`
    )
    .join("\n");

  const lineas = [
    `*Pedido #${pedido?.id ?? pedido?.pedido_id ?? ""} — Asados Guardado*`,
    `Estado: ${pedido?.estado_actual || "pendiente"}`,
    `Cliente: ${pedido?.nombre_completo || "-"}`,
    `Teléfono cliente: ${pedido?.telefono || "-"}`,
    `Entrega: ${pedido?.tipo_entrega || "-"}`,
    `Hora: ${pedido?.rango_estimado_texto || "Lo antes posible"}`,
    `Dirección: ${pedido?.direccion_entrega || pedido?.direccion_texto || "-"}`,
    itemsTexto ? `Detalle:\n${itemsTexto}` : "",
    `Total: ${formatoDinero(pedido?.total_pagar || 0)}`,
  ];

  if (tieneGps) {
    lineas.push(`Ubicación GPS (Google Maps): https://www.google.com/maps?q=${Number(lat)},${Number(lon)}`);
  } else if (pedido?.tipo_entrega === "para_llevar") {
    lineas.push("Modalidad: Para llevar (sin envío a domicilio)");
  }

  return lineas.filter(Boolean).join("\n");
}

function enviarPedidoPorWhatsAppAdmin(pedidoId) {
  const pedido = (state.pedidosAdminCache || []).find((p) => Number(p.id) === Number(pedidoId));
  const avisoFila = document.getElementById(`estado-pedido-fila-${pedidoId}`) || el.estadoPedidosAdmin;

  if (!pedido) {
    mostrarMensaje(avisoFila, "No se encontraron los datos del pedido para enviar por WhatsApp.", true, true);
    return;
  }

  const destinoAdmin = obtenerDestinoWhatsAppAdmin();
  if (!destinoAdmin) {
    mostrarMensaje(
      avisoFila,
      "Configurá primero el número en 'WhatsApp destino (administración)' dentro de Zona a domicilio.",
      true,
      true
    );
    return;
  }

  const texto = construirTextoWhatsAppAdmin(pedido);
  const urlWa = `https://wa.me/${destinoAdmin}?text=${encodeURIComponent(texto)}`;
  window.open(urlWa, "_blank", "noopener,noreferrer");
  mostrarMensaje(avisoFila, `Abriendo WhatsApp hacia el destino ${destinoAdmin} con el detalle del pedido #${pedidoId}.`, false, false);
}

function poblarSelectoresPlatillos(platillos) {
  const selects = [
    el.stockPlatilloId,
    el.ventaPresencialPlatillo,
    el.precioPlatilloId,
    el.ofertaPlatilloId,
  ].filter(Boolean);
  if (!selects.length) return;

  const lista = Array.isArray(platillos) ? platillos : [];
  selects.forEach((sel) => {
    const prevVal = sel.value;
    sel.innerHTML = lista
      .map((p) => {
        const base = Number(p.precio_base ?? p.precio_actual ?? 0);
        const infoOferta = p.oferta_activa ? ` · OFERTA -${Number(p.descuento_porcentaje || 0)}%` : "";
        const infoPrecio = tienePrecioValido(p) ? formatoDinero(base) : "Sin precio";
        return `<option value="${escaparHtml(p.id)}">${escaparHtml(p.nombre)} (disp: ${escaparHtml(
          p.stock_disponible ?? 0
        )} · ${infoPrecio}${infoOferta})</option>`;
      })
      .join("");
    if (prevVal && lista.some((p) => String(p.id) === String(prevVal))) {
      sel.value = prevVal;
    }
  });

  if (el.precioPlatilloId && el.nuevoPrecioPlatillo && lista.length) {
    const seleccionado = lista.find((p) => String(p.id) === String(el.precioPlatilloId.value));
    if (seleccionado && document.activeElement !== el.nuevoPrecioPlatillo) {
      const base = Number(seleccionado.precio_base ?? seleccionado.precio_actual ?? 0);
      el.nuevoPrecioPlatillo.value = base > 0 ? base.toFixed(2) : "0.00";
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

  const disponibles = platillos.filter((p) => {
    const precioOk = tienePrecioValido(p);
    const stock = Number(p.stock_disponible || 0);
    return precioOk && stock > 0;
  });

  if (!disponibles.length) {
    el.menuGrid.innerHTML = `<p class="card-meta">No hay platillos disponibles con precio válido en este momento.</p>`;
    return;
  }

  el.menuGrid.innerHTML = disponibles
    .map((plato) => {
      const imagenSrc = escaparHtml(plato.imagen_url || "./logo-asados.png");
      const stock = Number(plato.stock_disponible || 0);
      const stockClase = stock <= 3 ? "stock-bajo" : "stock-ok";
      const extras = [];
      if (plato.cantidad_tortillas) extras.push(`${escaparHtml(plato.cantidad_tortillas)} tortillas`);
      if (plato.incluye_queso_toreado) extras.push("Queso toreado");

      const esOferta = Boolean(plato.oferta_activa) && Number(plato.descuento_porcentaje || 0) > 0;
      const precioBase = Number(plato.precio_base ?? plato.precio_actual ?? 0);
      const precioActual = Number(plato.precio_actual ?? 0);
      const pct = Number(plato.descuento_porcentaje || 0);

      const precioHtml = esOferta
        ? `<div class="precio-bloque">
             <span class="precio-anterior">${formatoDinero(precioBase)}</span>
             <span class="descuento-tag">-${pct}% desc.</span>
             <span class="precio-badge precio-badge-oferta">${formatoDinero(precioActual)}</span>
           </div>`
        : `<div class="precio-bloque">
             <span class="precio-badge">${formatoDinero(precioActual)}</span>
           </div>`;

      return `
        <article class="card ${esOferta ? "card-oferta" : ""}">
          <div>
            ${esOferta ? `<div class="badge-oferta-dia">Oferta especial del día</div>` : ""}
            <img
              src="${imagenSrc}"
              alt="${escaparHtml(plato.nombre)}"
              class="plato-img"
              onerror="this.onerror=null;this.src='./logo-asados.png';"
            />
            <div class="card-header">
              <div class="card-title">${escaparHtml(plato.nombre)}</div>
              ${precioHtml}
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
          >
            Agregar al pedido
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
  if (!plato || !tienePrecioValido(plato)) return;

  const stockMax = Number(plato.stock_disponible || 0);
  if (stockMax <= 0) return;

  const precioUnit = Number(plato.precio_actual || 0);
  const existente = state.carrito.find((item) => Number(item.platillo_id) === Number(platilloId));
  let cantidadEnPedido = 1;
  if (existente) {
    if (existente.cantidad < stockMax) {
      existente.cantidad += 1;
    }
    existente.precio_unitario = precioUnit;
    cantidadEnPedido = existente.cantidad;
  } else {
    state.carrito.push({
      platillo_id: Number(plato.id),
      nombre: plato.nombre,
      precio_unitario: precioUnit,
      cantidad: 1,
      stock_disponible: stockMax,
    });
  }

  renderCarrito();
  mostrarToastTemporal(
    `Agregado: "${plato.nombre}" (${cantidadEnPedido} en el pedido). Puedes ajustar cantidad en "Tu pedido".`,
    3000,
    false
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
    <div style="display: flex; gap: 0.5rem; margin-top: 0.75rem; flex-wrap: wrap;">
      <button id="btn-refrescar-pedido-cliente" type="button" class="btn btn-morado">Actualizar estado</button>
      ${
        !yaCerrado
          ? `<button id="btn-cliente-finalizar" type="button" class="btn btn-celeste">Ya recibí mi pedido (solicitar finalizar)</button>
             <button id="btn-cliente-cancelar" type="button" class="btn btn-morado">Solicitar cancelar pedido</button>`
          : ""
      }
    </div>
    <div id="estado-seguimiento-cliente" class="msg-estado aviso-inline" style="display: none;"></div>
  `;

  const btnRef = document.getElementById("btn-refrescar-pedido-cliente");
  const btnFin = document.getElementById("btn-cliente-finalizar");
  const btnCan = document.getElementById("btn-cliente-cancelar");
  if (btnRef) {
    btnRef.addEventListener("click", () => consultarPedidoDeEsteDispositivo(ped.pedido_id, true));
  }
  if (btnFin) {
    btnFin.addEventListener("click", () => enviarSolicitudCliente(ped.pedido_id, "solicitud_finalizar"));
  }
  if (btnCan) {
    btnCan.addEventListener("click", () => enviarSolicitudCliente(ped.pedido_id, "solicitud_cancelar"));
  }
}

async function consultarPedidoDeEsteDispositivo(pedidoId, mostrarAvisoManual = false) {
  if (!pedidoId) return;
  const devId = obtenerIdDispositivo();
  const avisoSeg = document.getElementById("estado-seguimiento-cliente");
  try {
    const params = new URLSearchParams({ identificador_dispositivo: devId });
    const res = await fetch(`${API_BASE}/pedidos/${pedidoId}?${params.toString()}`, {
      cache: "no-store",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 404) {
        pedidoActivoMemoria = null;
        try {
          localStorage.removeItem(STORAGE_ACTIVE_ORDER_KEY);
        } catch {
          // Ignorar
        }
        state.ultimoPedido = null;
        renderSeguimientoPedido();
      }
      if (mostrarAvisoManual) {
        mostrarMensaje(avisoSeg, formatearErrorApi(data, res.status), true, true);
      }
      return;
    }
    state.ultimoPedido = {
      ...(state.ultimoPedido || {}),
      pedido_id: data.pedido_id,
      estado_actual: data.estado_actual,
      solicitud_cliente: data.solicitud_cliente,
      total_pagar: data.total_pagar,
      tipo_entrega: data.tipo_entrega,
      direccion_texto: data.direccion_entrega,
      rango_estimado_texto: data.rango_estimado_texto,
      latitud_entrega: data.latitud_entrega,
      longitud_entrega: data.longitud_entrega,
      nombre_completo: data.nombre_completo,
      telefono: data.telefono,
    };
    guardarPedidoActivoDispositivo(data.pedido_id);
    renderSeguimientoPedido();
    if (mostrarAvisoManual) {
      const avisoActualizado = document.getElementById("estado-seguimiento-cliente");
      mostrarMensaje(
        avisoActualizado,
        `Estado actualizado del pedido #${data.pedido_id}: ${data.estado_actual}.`,
        false,
        true
      );
    }
  } catch (err) {
    if (mostrarAvisoManual) {
      mostrarMensaje(avisoSeg, traducirMensajeIngles(err.message), true, true);
    }
  }
}

async function enviarSolicitudCliente(pedidoId, tipoSolicitud) {
  const devId = obtenerIdDispositivo();
  try {
    const res = await fetch(`${API_BASE}/pedidos/${pedidoId}/solicitud`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identificador_dispositivo: devId,
        solicitud: tipoSolicitud,
      }),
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
      false,
      true
    );
  } catch (err) {
    mostrarMensaje(el.estadoPedido, traducirMensajeIngles(err.message), true, true);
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
    if (el.cfgWhatsappContacto && !el.cfgWhatsappContacto.value && data.whatsapp_contacto) {
      el.cfgWhatsappContacto.value = data.whatsapp_contacto;
    }
    renderMenu();
    renderCarrito();
  } catch (err) {
    if (el.menuGrid) {
      el.menuGrid.innerHTML = `<p class="card-meta">No se pudo cargar el menú: ${escaparHtml(
        traducirMensajeIngles(err.message)
      )}</p>`;
    }
  }
}

function solicitarUbicacion() {
  if (!navigator.geolocation) {
    if (el.gpsEstado) {
      el.gpsEstado.textContent = "Este navegador no soporta ubicación GPS.";
    }
    return;
  }

  if (el.gpsEstado) {
    el.gpsEstado.textContent = "Obteniendo ubicación GPS...";
  }

  navigator.geolocation.getCurrentPosition(
    (pos) => {
      if (el.latitud) el.latitud.value = pos.coords.latitude.toFixed(6);
      if (el.longitud) el.longitud.value = pos.coords.longitude.toFixed(6);
      if (el.gpsEstado) {
        el.gpsEstado.textContent = `Ubicación GPS lista (${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}).`;
      }
    },
    (err) => {
      if (el.latitud) el.latitud.value = "";
      if (el.longitud) el.longitud.value = "";
      if (el.gpsEstado) {
        const avisoSeguro =
          !window.isSecureContext && window.location.hostname !== "localhost"
            ? " En HTTP sin SSL el navegador bloquea el GPS; al subir a HTTPS en la nube funcionará directo."
            : "";
        el.gpsEstado.textContent = `No se pudo obtener el GPS (${err?.message || "permiso denegado"}).${avisoSeguro}`;
      }
    },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
  );
}

async function manejarEnvioPedido(event) {
  event.preventDefault();
  if (!el.pedidoForm) return;

  if (!state.carrito.length) {
    mostrarMensaje(el.estadoPedido, "Agrega al menos un platillo antes de confirmar el pedido.", true, true);
    return;
  }

  const devId = obtenerIdDispositivo();
  state.deviceId = devId;

  const formData = new FormData(el.pedidoForm);
  const tipoEntrega = String(formData.get("tipo_entrega") || "domicilio");
  const latRaw = el.latitud && el.latitud.value ? Number(el.latitud.value) : NaN;
  const lonRaw = el.longitud && el.longitud.value ? Number(el.longitud.value) : NaN;
  const latVal = Number.isFinite(latRaw) && latRaw >= -90 && latRaw <= 90 ? latRaw : null;
  const lonVal = Number.isFinite(lonRaw) && lonRaw >= -180 && lonRaw <= 180 ? lonRaw : null;

  if (tipoEntrega === "domicilio" && (latVal === null || lonVal === null)) {
    mostrarMensaje(
      el.estadoPedido,
      "Para pedidos a domicilio es obligatoria la ubicación GPS dentro de la zona de cobertura.",
      true,
      true
    );
    return;
  }

  const horaIngresada = String(formData.get("rango_estimado_texto") || "").trim();
  const esLoAntesPosible =
    !horaIngresada || horaIngresada.toLowerCase() === "lo antes posible";

  const horaExactaMatch = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(horaIngresada)
    ? (horaIngresada.length === 5 ? `${horaIngresada}:00` : horaIngresada)
    : null;

  const detalleHoraPromesa = esLoAntesPosible
    ? "Lo antes posible"
    : `Hora solicitada: ${horaIngresada}`;

  const nombreCliente = String(formData.get("nombre_completo") || "").trim();
  const telefonoCliente = String(formData.get("telefono") || "").trim();
  const direccionCliente = String(formData.get("direccion_texto") || "").trim();
  const itemsSnapshot = state.carrito.map((item) => ({
    platillo_id: item.platillo_id,
    nombre: item.nombre,
    precio_unitario: item.precio_unitario,
    cantidad: item.cantidad,
  }));

  const payload = {
    identificador_dispositivo: devId,
    nombre_completo: nombreCliente,
    telefono: telefonoCliente,
    tipo_entrega: tipoEntrega,
    direccion_texto: direccionCliente,
    rango_estimado_texto: detalleHoraPromesa,
    hora_deseada: horaExactaMatch,
    latitud_entrega: latVal,
    longitud_entrega: lonVal,
    consentimiento_datos: Boolean(formData.get("consentimiento_datos")),
    items: itemsSnapshot.map((item) => ({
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
    if (el.gpsEstado) {
      el.gpsEstado.textContent = "Obligatoria para pedidos a domicilio dentro de la zona de cobertura.";
    }

    guardarPedidoActivoDispositivo(data.pedido_id);
    state.ultimoPedido = {
      pedido_id: data.pedido_id,
      estado_actual: data.estado_actual || "pendiente",
      solicitud_cliente: "ninguna",
      total_pagar: data.total_pagar,
      tipo_entrega: tipoEntrega,
      direccion_texto: direccionCliente,
      rango_estimado_texto: detalleHoraPromesa,
      latitud_entrega: latVal,
      longitud_entrega: lonVal,
      nombre_completo: nombreCliente,
      telefono: telefonoCliente,
      items: itemsSnapshot,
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
      false,
      true
    );
    await cargarMenu();
  } catch (err) {
    mostrarMensaje(el.estadoPedido, traducirMensajeIngles(err.message), true, true);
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
    mostrarMensaje(el.estadoLogin, mensajeError, true, true);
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
  await cargarDatosAdmin(false);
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
    mostrarMensaje(el.estadoLogin, "Ingresa usuario y contraseña de administrador.", true, true);
    return;
  }
  try {
    await validarTokenYEntrar(token);
  } catch (err) {
    state.adminToken = "";
    sessionStorage.removeItem("asados_admin_token");
    mostrarLoginAdmin(traducirMensajeIngles(err.message));
  }
}

function cerrarSesionAdmin() {
  state.adminToken = "";
  sessionStorage.removeItem("asados_admin_token");
  if (el.adminTokenInput) el.adminTokenInput.value = "";
  if (el.manualUsuarioBox) el.manualUsuarioBox.style.display = "none";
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
  const items = rep.por_platillo || [];
  const totalVentas = Number(rep.ventas_periodo || 0);
  const ventasPresenciales = Number(rep.ventas_presenciales || 0);
  const ventasPedidos =
    rep.ventas_pedidos != null
      ? Number(rep.ventas_pedidos)
      : Math.max(0, Number((totalVentas - ventasPresenciales).toFixed(2)));

  const filasHtml = items.length
    ? items
        .map(
          (p) => `
          <tr>
            <td>${escaparHtml(p.nombre)}</td>
            <td class="num">${escaparHtml(p.unidades_vendidas)}</td>
            <td class="num">${formatoDinero(p.total_vendido)}</td>
          </tr>
        `
        )
        .join("")
    : `<tr><td colspan="3">Sin ventas en este período.</td></tr>`;

  el.reporteVentas.innerHTML = `
    <div>
      <strong>Período: ${escaparHtml(rep.etiqueta_periodo)}</strong>
    </div>
    <div style="margin-top: 0.35rem;">
      Ventas por pedidos: <strong>${formatoDinero(ventasPedidos)}</strong> ·
      Ventas presenciales: <strong>${formatoDinero(ventasPresenciales)}</strong> ·
      <strong>Total ventas (pedidos + presenciales): ${formatoDinero(totalVentas)}</strong>
    </div>
    <div style="margin-top: 0.3rem;">
      Pedidos válidos: <strong>${rep.pedidos_validos}</strong> ·
      Finalizados: <strong>${rep.pedidos_finalizados}</strong> ·
      Pendientes: <strong>${rep.pedidos_pendientes}</strong> ·
      Cancelados: <strong>${rep.pedidos_cancelados}</strong>
    </div>
    <div class="tabla-reporte-wrap">
      <table class="tabla-reporte">
        <thead>
          <tr>
            <th>Platillo</th>
            <th class="num">Porciones</th>
            <th class="num">Total</th>
          </tr>
        </thead>
        <tbody>
          ${filasHtml}
        </tbody>
      </table>
    </div>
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
      mostrarMensaje(el.adminNotificaciones, `Notificaciones (${notificaciones.length}): ${resumen}`, false, false);
    } else {
      el.adminNotificaciones.style.display = "none";
    }
  }

  if (!el.pedidosLista) return;
  const pedidos = Array.isArray(data.pedidos) ? data.pedidos : [];
  state.pedidosAdminCache = pedidos;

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
      const linkMaps =
        p.latitud_entrega != null && p.longitud_entrega != null
          ? `<div style="margin-top: 0.25rem;"><a href="https://www.google.com/maps?q=${escaparHtml(
              p.latitud_entrega
            )},${escaparHtml(p.longitud_entrega)}" target="_blank" rel="noopener noreferrer" style="color: var(--celeste);">Ver ubicación GPS en Google Maps</a></div>`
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
            ${linkMaps}
            ${avisoCliente}
            <div style="margin-top: 0.35rem;">${itemsHtml}</div>
          </div>
          <div style="display: flex; gap: 0.5rem; margin-top: 0.65rem; flex-wrap: wrap;">
            <button type="button" class="btn btn-fucsia btn-wa-admin" data-id="${p.id}">Enviar info / GPS por WhatsApp</button>
            ${
              puedeAccionar
                ? `<button type="button" class="btn btn-celeste btn-estado-pedido" data-id="${p.id}" data-estado="finalizado">Finalizar pedido</button>
                   <button type="button" class="btn btn-morado btn-estado-pedido" data-id="${p.id}" data-estado="cancelado">Cancelar pedido</button>`
                : ""
            }
          </div>
          <div id="estado-pedido-fila-${p.id}" class="msg-estado aviso-inline" style="display: none;"></div>
        </article>
      `;
    })
    .join("");

  el.pedidosLista.querySelectorAll(".btn-wa-admin").forEach((btn) => {
    btn.addEventListener("click", () => {
      const pedidoId = Number(btn.getAttribute("data-id"));
      enviarPedidoPorWhatsAppAdmin(pedidoId);
    });
  });

  el.pedidosLista.querySelectorAll(".btn-estado-pedido").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const pedidoId = Number(btn.getAttribute("data-id"));
      const estado = btn.getAttribute("data-estado");
      await cambiarEstadoPedido(pedidoId, estado);
    });
  });
}

async function cambiarEstadoPedido(pedidoId, estadoActual) {
  const avisoFila = document.getElementById(`estado-pedido-fila-${pedidoId}`) || el.estadoPedidosAdmin;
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
    await cargarMenu();
    await cargarDatosAdmin(false);
    const avisoActualizado =
      document.getElementById(`estado-pedido-fila-${pedidoId}`) || el.estadoPedidosAdmin;
    mostrarMensaje(avisoActualizado, `Pedido #${pedidoId} marcado como ${estadoActual}.`, false, true);
  } catch (err) {
    mostrarMensaje(avisoFila, traducirMensajeIngles(err.message), true, true);
  }
}

async function cargarConfigDeliveryAdmin() {
  if (!state.adminToken) return;
  try {
    const res = await fetch(`${API_BASE}/admin/configuracion-delivery`, {
      headers: { "X-Admin-Token": state.adminToken },
      cache: "no-store",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(formatearErrorApi(data, res.status));
    }
    if (el.cfgDeliveryHabilitado) {
      el.cfgDeliveryHabilitado.value = data.delivery_habilitado ? "true" : "false";
    }
    if (el.cfgPrecioDelivery && document.activeElement !== el.cfgPrecioDelivery) {
      el.cfgPrecioDelivery.value = Number(data.precio_delivery_actual || 0).toFixed(2);
    }
    if (el.cfgRadioMetros && document.activeElement !== el.cfgRadioMetros) {
      el.cfgRadioMetros.value = String(data.radio_metros_permitido || 1500);
    }
    if (el.cfgLatitudCentro && document.activeElement !== el.cfgLatitudCentro) {
      el.cfgLatitudCentro.value = String(data.latitud_centro ?? 13.9929);
    }
    if (el.cfgLongitudCentro && document.activeElement !== el.cfgLongitudCentro) {
      el.cfgLongitudCentro.value = String(data.longitud_centro ?? -89.6415);
    }
    if (el.cfgWhatsappContacto && document.activeElement !== el.cfgWhatsappContacto) {
      el.cfgWhatsappContacto.value = data.whatsapp_contacto || state.menu?.whatsapp_contacto || "";
    }
  } catch (err) {
    mostrarMensaje(el.estadoDeliveryAdmin, traducirMensajeIngles(err.message), true, false);
  }
}

function capturarGpsComoCentroAdmin() {
  if (!navigator.geolocation) {
    mostrarMensaje(el.estadoDeliveryAdmin, "Este navegador no soporta ubicación GPS.", true, true);
    return;
  }
  mostrarMensaje(el.estadoDeliveryAdmin, "Obteniendo ubicación GPS actual...", false, false);
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      if (el.cfgLatitudCentro) el.cfgLatitudCentro.value = pos.coords.latitude.toFixed(6);
      if (el.cfgLongitudCentro) el.cfgLongitudCentro.value = pos.coords.longitude.toFixed(6);
      mostrarMensaje(
        el.estadoDeliveryAdmin,
        `Coordenadas capturadas (${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}). Toca "Guardar zona de domicilio" para aplicarlas.`,
        false,
        true
      );
    },
    (err) => {
      const avisoSeguro =
        !window.isSecureContext && window.location.hostname !== "localhost"
          ? " En HTTP sin SSL el navegador bloquea el GPS; al subir a HTTPS en la nube funcionará directo."
          : "";
      mostrarMensaje(
        el.estadoDeliveryAdmin,
        `No se pudo obtener la ubicación GPS para el centro (${err?.message || "permiso denegado"}).${avisoSeguro}`,
        true,
        true
      );
    },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
  );
}

async function manejarGuardarConfigDelivery() {
  if (!state.adminToken) {
    mostrarMensaje(el.estadoDeliveryAdmin, "Sesión no iniciada.", true, true);
    return;
  }

  const habilitado = el.cfgDeliveryHabilitado?.value === "true";
  const precioParsed = parsearMontoNoNegativo(el.cfgPrecioDelivery?.value);
  const radioNum = Number(el.cfgRadioMetros?.value);
  const latParsed = parsearCoordenada(el.cfgLatitudCentro?.value, -90, 90);
  const lonParsed = parsearCoordenada(el.cfgLongitudCentro?.value, -180, 180);
  const waVal = String(el.cfgWhatsappContacto?.value || "").trim();

  if (!precioParsed.valido) {
    mostrarMensaje(el.estadoDeliveryAdmin, "Ingresa una tarifa de envío válida (0 o mayor).", true, true);
    return;
  }
  if (!Number.isFinite(radioNum) || radioNum < 50 || radioNum > 50000) {
    mostrarMensaje(el.estadoDeliveryAdmin, "Ingresa un radio válido entre 50 y 50,000 metros.", true, true);
    return;
  }
  if (!latParsed.valido || !lonParsed.valido) {
    mostrarMensaje(el.estadoDeliveryAdmin, "Ingresa latitud y longitud válidas para el centro.", true, true);
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/admin/configuracion-delivery`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "X-Admin-Token": state.adminToken,
      },
      body: JSON.stringify({
        delivery_habilitado: habilitado,
        precio_delivery_actual: precioParsed.monto,
        radio_metros_permitido: Math.round(radioNum),
        latitud_centro: latParsed.valor,
        longitud_centro: lonParsed.valor,
        whatsapp_contacto: waVal || null,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(formatearErrorApi(data, res.status));
    }
    await cargarMenu();
    await cargarConfigDeliveryAdmin();
    mostrarMensaje(
      el.estadoDeliveryAdmin,
      `Zona guardada: centro (${data.latitud_centro}, ${data.longitud_centro}), radio ${data.radio_metros_permitido} m, envío ${formatoDinero(
        data.precio_delivery_actual
      )}.`,
      false,
      true
    );
  } catch (err) {
    mostrarMensaje(el.estadoDeliveryAdmin, traducirMensajeIngles(err.message), true, true);
  }
}

async function cargarDatosAdmin(mostrarAvisoRefresco = false) {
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
    await cargarConfigDeliveryAdmin();

    if (mostrarAvisoRefresco) {
      mostrarMensaje(
        el.estadoRefrescoAdmin,
        `Datos actualizados (${dataVentas.etiqueta_periodo || state.periodoReporte}).`,
        false,
        true
      );
    }
  } catch (err) {
    mostrarMensaje(el.estadoRefrescoAdmin, traducirMensajeIngles(err.message), true, true);
  }
}

async function manejarGuardarTurno() {
  if (!state.adminToken) {
    mostrarMensaje(el.estadoTurno, "Sesión no iniciada.", true, true);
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
    await cargarMenu();
    await cargarDatosAdmin(false);
    mostrarMensaje(
      el.estadoTurno,
      `Turno cambiado a "${data.turno_actual || turno}". Porciones reiniciadas a 0 para este turno.`,
      false,
      true
    );
  } catch (err) {
    mostrarMensaje(el.estadoTurno, traducirMensajeIngles(err.message), true, true);
  }
}

async function manejarGuardarStock() {
  if (!state.adminToken) {
    mostrarMensaje(el.estadoStock, "Sesión no iniciada.", true, true);
    return;
  }
  const platilloId = Number(el.stockPlatilloId?.value || 0);
  const tipoMovimiento = el.stockMovimiento?.value || "almuerzo";
  const modo = el.stockModo?.value || "sumar";
  const cantidad = Number(el.stockCantidad?.value || 0);
  const nota = String(el.stockNota?.value || "").trim();

  if (!platilloId || !Number.isFinite(cantidad) || cantidad < 0) {
    mostrarMensaje(el.estadoStock, "Selecciona un platillo y una cantidad válida.", true, true);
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
    await cargarMenu();
    await cargarDatosAdmin(false);
    mostrarMensaje(
      el.estadoStock,
      `Actualizado "${data.platillo?.nombre}". Disponibles ahora: ${data.platillo?.stock_disponible}.`,
      false,
      true
    );
  } catch (err) {
    mostrarMensaje(el.estadoStock, traducirMensajeIngles(err.message), true, true);
  }
}

async function manejarVentaPresencial() {
  if (!state.adminToken) {
    mostrarMensaje(el.estadoVentaPresencial, "Sesión no iniciada.", true, true);
    return;
  }
  const platilloId = Number(el.ventaPresencialPlatillo?.value || 0);
  const cantidad = Number(el.ventaPresencialCantidad?.value || 0);
  const nota = String(el.ventaPresencialNota?.value || "").trim();

  if (!platilloId || !Number.isInteger(cantidad) || cantidad <= 0) {
    mostrarMensaje(el.estadoVentaPresencial, "Selecciona un platillo y una cantidad mayor a cero.", true, true);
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
    await cargarMenu();
    await cargarDatosAdmin(false);
    mostrarMensaje(
      el.estadoVentaPresencial,
      `Venta presencial registrada: ${cantidad} de "${data.platillo?.nombre}" por ${formatoDinero(
        data.total_venta
      )}. Disponibles ahora: ${data.platillo?.stock_disponible}.`,
      false,
      true
    );
  } catch (err) {
    mostrarMensaje(el.estadoVentaPresencial, traducirMensajeIngles(err.message), true, true);
  }
}

async function manejarGuardarPrecio() {
  if (!state.adminToken) {
    mostrarMensaje(el.estadoPrecio, "Sesión no iniciada.", true, true);
    return;
  }
  const platilloId = Number(el.precioPlatilloId?.value || 0);
  const parsed = parsearMontoNoNegativo(el.nuevoPrecioPlatillo?.value);

  if (!platilloId || !parsed.valido) {
    mostrarMensaje(
      el.estadoPrecio,
      "Ingresa un precio válido igual o mayor que $0.00 (solo números, sin letras ni negativos).",
      true,
      true
    );
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/admin/platillos/${platilloId}/precio`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "X-Admin-Token": state.adminToken,
      },
      body: JSON.stringify({ precio_actual: parsed.monto }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(formatearErrorApi(data, res.status));
    }
    await cargarMenu();
    await cargarDatosAdmin(false);
    mostrarMensaje(
      el.estadoPrecio,
      `Precio de "${data.platillo?.nombre}" actualizado a ${formatoDinero(data.platillo?.precio_actual)}.`,
      false,
      true
    );
  } catch (err) {
    mostrarMensaje(el.estadoPrecio, traducirMensajeIngles(err.message), true, true);
  }
}

async function manejarOfertaEspecial(activar) {
  if (!state.adminToken) {
    mostrarMensaje(el.estadoOferta, "Sesión no iniciada.", true, true);
    return;
  }
  const platilloId = Number(el.ofertaPlatilloId?.value || 0);
  const pctRaw = Number(el.ofertaDescuentoPct?.value || 0);

  if (!platilloId) {
    mostrarMensaje(el.estadoOferta, "Selecciona un platillo.", true, true);
    return;
  }
  if (activar && (!Number.isFinite(pctRaw) || pctRaw <= 0 || pctRaw > 90)) {
    mostrarMensaje(el.estadoOferta, "Ingresa un porcentaje de descuento entre 1% y 90%.", true, true);
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/admin/platillos/oferta`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "X-Admin-Token": state.adminToken,
      },
      body: JSON.stringify({
        platillo_id: platilloId,
        oferta_activa: activar,
        descuento_porcentaje: activar ? pctRaw : 0,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(formatearErrorApi(data, res.status));
    }
    await cargarMenu();
    await cargarDatosAdmin(false);
    const nombrePlato = data.platillo?.nombre || "Platillo";
    if (activar) {
      mostrarMensaje(
        el.estadoOferta,
        `Oferta especial del día activada en "${nombrePlato}" (-${pctRaw}%): ahora ${formatoDinero(
          data.platillo?.precio_actual
        )} (antes ${formatoDinero(data.platillo?.precio_base)}).`,
        false,
        true
      );
    } else {
      mostrarMensaje(el.estadoOferta, `Oferta especial retirada de "${nombrePlato}".`, false, true);
    }
  } catch (err) {
    mostrarMensaje(el.estadoOferta, traducirMensajeIngles(err.message), true, true);
  }
}

async function manejarCambiarPassword() {
  if (!state.adminToken) {
    mostrarMensaje(el.estadoPasswordAdmin, "Sesión no iniciada.", true, true);
    return;
  }
  const actual = String(el.passActualAdmin?.value || "");
  const nueva = String(el.passNuevaAdmin?.value || "");
  if (!actual || nueva.length < 6) {
    mostrarMensaje(
      el.estadoPasswordAdmin,
      "Ingresa tu contraseña actual y una nueva contraseña de al menos 6 caracteres.",
      true,
      true
    );
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/admin/seguridad/cambiar-password`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Admin-Token": state.adminToken,
      },
      body: JSON.stringify({
        password_actual: actual,
        password_nueva: nueva,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(formatearErrorApi(data, res.status));
    }
    state.adminToken = nueva;
    sessionStorage.setItem("asados_admin_token", nueva);
    if (el.passActualAdmin) el.passActualAdmin.value = "";
    if (el.passNuevaAdmin) el.passNuevaAdmin.value = "";
    mostrarMensaje(el.estadoPasswordAdmin, data.mensaje || "Contraseña actualizada.", false, true);
  } catch (err) {
    mostrarMensaje(el.estadoPasswordAdmin, traducirMensajeIngles(err.message), true, true);
  }
}

async function manejarResetearSistema() {
  if (!state.adminToken) {
    mostrarMensaje(el.estadoResetSistema, "Sesión no iniciada.", true, true);
    return;
  }
  const confirmacionTexto = window.prompt(
    'Esto borrará todos los pedidos, ventas, movimientos de stock y clientes de prueba, y dejará el stock y los precios en $0.00.\n\nEscribí RESETEAR para confirmar:'
  );
  if (confirmacionTexto !== "RESETEAR") {
    mostrarMensaje(el.estadoResetSistema, "Reseteo cancelado.", false, true);
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/admin/sistema/resetear`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Admin-Token": state.adminToken,
      },
      body: JSON.stringify({ confirmacion: "RESETEAR" }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(formatearErrorApi(data, res.status));
    }
    state.carrito = [];
    state.ultimoPedido = null;
    renderCarrito();
    renderSeguimientoPedido();
    await cargarMenu();
    await cargarDatosAdmin(false);
    mostrarMensaje(el.estadoResetSistema, data.mensaje || "Sistema reseteado desde cero.", false, true);
  } catch (err) {
    mostrarMensaje(el.estadoResetSistema, traducirMensajeIngles(err.message), true, true);
  }
}

function alternarManualUsuario() {
  if (!el.manualUsuarioBox) return;
  const visible = el.manualUsuarioBox.style.display === "block";
  el.manualUsuarioBox.style.display = visible ? "none" : "block";
}

function registrarEventos() {
  if (el.btnToggleAdmin) el.btnToggleAdmin.addEventListener("click", abrirFlujoAdmin);
  if (el.btnVolverCliente) el.btnVolverCliente.addEventListener("click", mostrarVistaCliente);
  if (el.adminLoginForm) el.adminLoginForm.addEventListener("submit", manejarLoginAdmin);
  if (el.btnManualUsuario) el.btnManualUsuario.addEventListener("click", alternarManualUsuario);
  if (el.btnRefrescarAdmin) {
    el.btnRefrescarAdmin.addEventListener("click", () => cargarDatosAdmin(true));
  }
  if (el.btnCerrarAdmin) el.btnCerrarAdmin.addEventListener("click", cerrarSesionAdmin);
  if (el.btnGuardarTurno) el.btnGuardarTurno.addEventListener("click", manejarGuardarTurno);
  if (el.btnGuardarStock) el.btnGuardarStock.addEventListener("click", manejarGuardarStock);
  if (el.btnRegistrarVentaPresencial) {
    el.btnRegistrarVentaPresencial.addEventListener("click", manejarVentaPresencial);
  }
  if (el.btnGuardarPrecio) el.btnGuardarPrecio.addEventListener("click", manejarGuardarPrecio);
  if (el.btnAplicarOferta) {
    el.btnAplicarOferta.addEventListener("click", () => manejarOfertaEspecial(true));
  }
  if (el.btnQuitarOferta) {
    el.btnQuitarOferta.addEventListener("click", () => manejarOfertaEspecial(false));
  }
  if (el.btnGpsCentroAdmin) el.btnGpsCentroAdmin.addEventListener("click", capturarGpsComoCentroAdmin);
  if (el.btnGuardarConfigDelivery) {
    el.btnGuardarConfigDelivery.addEventListener("click", manejarGuardarConfigDelivery);
  }
  if (el.btnCambiarPassword) el.btnCambiarPassword.addEventListener("click", manejarCambiarPassword);
  if (el.btnResetearSistema) el.btnResetearSistema.addEventListener("click", manejarResetearSistema);

  if (el.precioPlatilloId && el.nuevoPrecioPlatillo) {
    el.precioPlatilloId.addEventListener("change", () => {
      const lista = state.menu?.platillos || [];
      const sel = lista.find((p) => String(p.id) === String(el.precioPlatilloId.value));
      if (sel) {
        const base = Number(sel.precio_base ?? sel.precio_actual ?? 0);
        el.nuevoPrecioPlatillo.value = base > 0 ? base.toFixed(2) : "0.00";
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
      await cargarDatosAdmin(false);
      mostrarMensaje(el.estadoReporte, `Mostrando reporte: ${state.periodoReporte}.`, false, true);
    });
  });

  if (el.btnConsultarFecha && el.filtroFechaAdmin) {
    el.btnConsultarFecha.addEventListener("click", async () => {
      const val = String(el.filtroFechaAdmin.value || "").trim();
      if (!val) {
        mostrarMensaje(el.estadoReporte, "Elige una fecha en el selector antes de consultar.", true, true);
        return;
      }
      state.fechaConsulta = val;
      state.periodoReporte = "fecha";
      await cargarDatosAdmin(false);
      mostrarMensaje(el.estadoReporte, `Consultando fecha ${val}.`, false, true);
    });
  }

  if (el.btnGps) el.btnGps.addEventListener("click", solicitarUbicacion);
  if (el.tipoEntrega) el.tipoEntrega.addEventListener("change", renderCarrito);
  if (el.pedidoForm) el.pedidoForm.addEventListener("submit", manejarEnvioPedido);
}

registrarEventos();
cargarMenu();
const pedidoPrevioId = obtenerPedidoActivoDispositivo();
if (pedidoPrevioId) {
  consultarPedidoDeEsteDispositivo(pedidoPrevioId);
}

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}
