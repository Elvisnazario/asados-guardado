-- ============================================================================
-- ESQUEMA BASE DE DATOS: ASADOS GUARDADO (v1.1)
-- Ubicación operativa: Ciudad Real, San Sebastián Salitrillo, Santa Ana, SV
-- Motor: PostgreSQL 16+
-- ============================================================================

-- 1. Administradora(s) con acceso privado
CREATE TABLE IF NOT EXISTS usuarios_admin (
    id SERIAL PRIMARY KEY,
    usuario VARCHAR(50) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    nombre_visible VARCHAR(100) NOT NULL,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Configuración operativa (turno activo, zona GPS, delivery y contacto)
CREATE TABLE IF NOT EXISTS configuracion_operativa (
    id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    turno_actual VARCHAR(20) NOT NULL DEFAULT 'almuerzo'
        CHECK (turno_actual IN ('almuerzo', 'cena')),
    latitud_centro NUMERIC(10, 7) NOT NULL DEFAULT 13.9800000,
    longitud_centro NUMERIC(10, 7) NOT NULL DEFAULT -89.6000000,
    radio_metros_permitido INTEGER NOT NULL DEFAULT 1500 CHECK (radio_metros_permitido > 0),
    precio_delivery_actual NUMERIC(8, 2) NOT NULL DEFAULT 0.00 CHECK (precio_delivery_actual >= 0),
    delivery_habilitado BOOLEAN NOT NULL DEFAULT TRUE,
    whatsapp_contacto VARCHAR(20) NOT NULL DEFAULT '+503 7904 6927',
    aviso_privacidad_version VARCHAR(20) NOT NULL DEFAULT 'v1.0',
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Catálogo de platillos con guarniciones diferenciadas y stock reabastecible
CREATE TABLE IF NOT EXISTS platillos (
    id SERIAL PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL UNIQUE,
    guarnicion_almuerzo TEXT NOT NULL,
    guarnicion_cena TEXT NOT NULL,
    cantidad_tortillas SMALLINT NOT NULL DEFAULT 2 CHECK (cantidad_tortillas > 0),
    incluye_queso_toreado BOOLEAN NOT NULL DEFAULT FALSE,
    precio_actual NUMERIC(8, 2) NOT NULL DEFAULT 0.00 CHECK (precio_actual >= 0),
    stock_disponible INTEGER NOT NULL DEFAULT 0 CHECK (stock_disponible >= 0),
    activo_en_menu BOOLEAN NOT NULL DEFAULT TRUE,
    imagen_url TEXT,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Historial de tandas / reabastecimiento de stock en el mismo día
CREATE TABLE IF NOT EXISTS movimientos_stock (
    id SERIAL PRIMARY KEY,
    platillo_id INTEGER NOT NULL REFERENCES platillos(id) ON DELETE CASCADE,
    turno VARCHAR(20) NOT NULL CHECK (turno IN ('almuerzo', 'cena', 'reabastecimiento')),
    cantidad_agregada INTEGER NOT NULL CHECK (cantidad_agregada <> 0),
    nota VARCHAR(150),
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Clientes frecuentes (datos reutilizables y editables + consentimiento legal)
CREATE TABLE IF NOT EXISTS clientes (
    id SERIAL PRIMARY KEY,
    identificador_dispositivo VARCHAR(100) UNIQUE,
    nombre_completo VARCHAR(120) NOT NULL,
    telefono VARCHAR(20) NOT NULL,
    direccion_texto TEXT NOT NULL,
    latitud NUMERIC(10, 7),
    longitud NUMERIC(10, 7),
    consentimiento_datos BOOLEAN NOT NULL DEFAULT FALSE CHECK (consentimiento_datos = TRUE),
    fecha_consentimiento TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Pedidos (sin pago en línea, validación de zona y margen de 30 min)
CREATE TABLE IF NOT EXISTS pedidos (
    id SERIAL PRIMARY KEY,
    cliente_id INTEGER NOT NULL REFERENCES clientes(id) ON DELETE RESTRICT,
    turno_pedido VARCHAR(20) NOT NULL DEFAULT 'almuerzo'
        CHECK (turno_pedido IN ('almuerzo', 'cena')),
    tipo_entrega VARCHAR(20) NOT NULL CHECK (tipo_entrega IN ('domicilio', 'para_llevar')),
    hora_deseada TIME,
    rango_estimado_texto VARCHAR(40),
    direccion_entrega TEXT,
    latitud_entrega NUMERIC(10, 7),
    longitud_entrega NUMERIC(10, 7),
    zona_gps_valida BOOLEAN NOT NULL DEFAULT TRUE,
    subtotal NUMERIC(8, 2) NOT NULL CHECK (subtotal >= 0),
    costo_delivery NUMERIC(8, 2) NOT NULL DEFAULT 0.00 CHECK (costo_delivery >= 0),
    total_pagar NUMERIC(8, 2) NOT NULL CHECK (total_pagar >= 0),
    estado_actual VARCHAR(30) NOT NULL DEFAULT 'pendiente'
        CHECK (estado_actual IN (
            'pendiente',
            'en_preparacion',
            'en_camino',
            'listo_para_retirar',
            'finalizado',
            'cancelado'
        )),
    solicitud_cliente VARCHAR(30) NOT NULL DEFAULT 'ninguna'
        CHECK (solicitud_cliente IN ('ninguna', 'solicitud_finalizar', 'solicitud_cancelar')),
    motivo_solicitud_cliente TEXT,
    requiere_revision_admin BOOLEAN NOT NULL DEFAULT TRUE,
    enviado_whatsapp BOOLEAN NOT NULL DEFAULT FALSE,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Detalle de cada pedido (congela precio y guarnición del turno)
CREATE TABLE IF NOT EXISTS detalle_pedidos (
    id SERIAL PRIMARY KEY,
    pedido_id INTEGER NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
    platillo_id INTEGER NOT NULL REFERENCES platillos(id) ON DELETE RESTRICT,
    cantidad INTEGER NOT NULL CHECK (cantidad > 0),
    precio_unitario_snapshot NUMERIC(8, 2) NOT NULL CHECK (precio_unitario_snapshot >= 0),
    guarnicion_snapshot TEXT NOT NULL,
    subtotal_linea NUMERIC(8, 2) NOT NULL CHECK (subtotal_linea >= 0),
    notas_cliente VARCHAR(200)
);

-- 8. Bitácora de eventos (auditoría: cliente solicita, administradora decide)
CREATE TABLE IF NOT EXISTS eventos_pedido (
    id SERIAL PRIMARY KEY,
    pedido_id INTEGER NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
    actor VARCHAR(20) NOT NULL CHECK (actor IN ('cliente', 'admin', 'sistema')),
    accion VARCHAR(40) NOT NULL,
    detalle TEXT,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- ÍNDICES PARA CONSULTAS RÁPIDAS DEL DÍA A DÍA
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_platillos_disponibilidad
    ON platillos (activo_en_menu, stock_disponible);

CREATE INDEX IF NOT EXISTS idx_movimientos_stock_fecha
    ON movimientos_stock (platillo_id, creado_en DESC);

CREATE INDEX IF NOT EXISTS idx_pedidos_estado_fecha
    ON pedidos (estado_actual, creado_en DESC);

CREATE INDEX IF NOT EXISTS idx_pedidos_revision_admin
    ON pedidos (requiere_revision_admin, creado_en DESC);

CREATE INDEX IF NOT EXISTS idx_eventos_pedido_id
    ON eventos_pedido (pedido_id, creado_en ASC);
