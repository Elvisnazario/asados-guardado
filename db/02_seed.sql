INSERT INTO configuracion_operativa (
    id,
    turno_actual,
    delivery_habilitado,
    precio_delivery_actual,
    latitud_centro,
    longitud_centro,
    radio_metros_permitido,
    whatsapp_contacto
)
VALUES (
    1,
    'almuerzo',
    TRUE,
    1.50,
    13.992900,
    -89.641500,
    1500,
    '50370000000'
)
ON CONFLICT (id) DO UPDATE SET
    latitud_centro = EXCLUDED.latitud_centro,
    longitud_centro = EXCLUDED.longitud_centro,
    radio_metros_permitido = EXCLUDED.radio_metros_permitido,
    actualizado_en = NOW();

INSERT INTO platillos (
    id,
    nombre,
    guarnicion_almuerzo,
    guarnicion_cena,
    cantidad_tortillas,
    incluye_queso_toreado,
    precio_actual,
    stock_disponible,
    activo_en_menu,
    imagen_url
)
VALUES
    (1, 'Pechuga a la plancha', 'Arroz, ensalada fresca y frijoles', 'Frijoles, ensalada fresca y chirmol', 3, TRUE, 6.75, 0, TRUE, './img/pechuga-plancha.jpeg'),
    (2, 'Pescado frito', 'Arroz, ensalada fresca y frijoles', 'Frijoles, ensalada fresca y chirmol', 3, TRUE, 7.50, 0, TRUE, './img/pescado-frito.jpeg'),
    (3, 'Mar y tierra', 'Arroz, ensalada fresca y frijoles', 'Frijoles, ensalada fresca y chirmol', 3, TRUE, 8.50, 0, TRUE, './img/mar-y-tierra.jpeg'),
    (4, 'Camarones al ajillo', 'Arroz, ensalada fresca y frijoles', 'Frijoles, ensalada fresca y chirmol', 3, TRUE, 6.50, 0, TRUE, './img/camarones-ajillo.jpeg'),
    (5, 'Carne asada', 'Arroz, ensalada fresca y frijoles', 'Frijoles, ensalada fresca y chirmol', 3, TRUE, 6.50, 0, TRUE, './img/carne-asada.jpeg'),
    (6, 'Carne salada', 'Arroz, ensalada fresca y frijoles', 'Frijoles, ensalada fresca y chirmol', 3, TRUE, 6.50, 0, TRUE, './img/carne-salada.jpeg'),
    (7, 'Pescado con camarones', 'Arroz, ensalada fresca y frijoles', 'Frijoles, ensalada fresca y chirmol', 3, TRUE, 8.00, 0, TRUE, './img/pescado-camarones.jpeg')
ON CONFLICT (id) DO UPDATE SET
    imagen_url = EXCLUDED.imagen_url,
    actualizado_en = NOW();

SELECT setval(pg_get_serial_sequence('platillos', 'id'), COALESCE((SELECT MAX(id) FROM platillos), 1), true);
