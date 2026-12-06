-- ============================================================================
-- DATOS SEMILLA INICIALES: ASADOS GUARDADO
-- Precios y delivery inician en 0.00; stock inicia en 0 hasta definir el dia.
-- ============================================================================

INSERT INTO configuracion_operativa (
    id,
    turno_actual,
    latitud_centro,
    longitud_centro,
    radio_metros_permitido,
    precio_delivery_actual,
    delivery_habilitado,
    whatsapp_contacto,
    aviso_privacidad_version
) VALUES (
    1,
    'almuerzo',
    13.9800000,
    -89.6000000,
    1500,
    0.00,
    TRUE,
    '+503 7904 6927',
    'v1.0'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO platillos (
    nombre,
    guarnicion_almuerzo,
    guarnicion_cena,
    cantidad_tortillas,
    incluye_queso_toreado,
    precio_actual,
    stock_disponible,
    activo_en_menu
) VALUES
    (
        'Pechuga a la plancha',
        'Chimol, arroz, jalapeno y cebollines',
        'Chimol, casamiento, jalapeno y cebollines',
        2,
        FALSE,
        0.00,
        0,
        TRUE
    ),
    (
        'Pescado frito',
        'Chimol, arroz, jalapeno y cebollines',
        'Chimol, casamiento, jalapeno y cebollines',
        2,
        FALSE,
        0.00,
        0,
        TRUE
    ),
    (
        'Mar y tierra',
        'Chimol, arroz, jalapeno y cebollines',
        'Chimol, casamiento, jalapeno y cebollines',
        3,
        FALSE,
        0.00,
        0,
        TRUE
    ),
    (
        'Camarones al ajillo',
        'Chimol, arroz, jalapeno y cebollines',
        'Chimol, casamiento, jalapeno y cebollines',
        2,
        FALSE,
        0.00,
        0,
        TRUE
    ),
    (
        'Carne asada',
        'Chimol, arroz, jalapeno y cebollines',
        'Chimol, casamiento, jalapeno y cebollines',
        2,
        FALSE,
        0.00,
        0,
        TRUE
    ),
    (
        'Carne salada',
        'Chimol, arroz, queso toreado, jalapeno y cebollines',
        'Chimol, casamiento, queso toreado, jalapeno y cebollines',
        2,
        TRUE,
        0.00,
        0,
        TRUE
    ),
    (
        'Pescado con camarones',
        'Chimol, arroz, jalapeno y cebollines',
        'Chimol, casamiento, jalapeno y cebollines',
        2,
        FALSE,
        0.00,
        0,
        TRUE
    )
ON CONFLICT (nombre) DO NOTHING;
