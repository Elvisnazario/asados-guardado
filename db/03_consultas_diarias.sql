-- ============================================================================
-- CONSULTAS Y OPERACIONES DIARIAS: ASADOS GUARDADO
-- Incluye: menu segun turno, tandas/ajustes de stock y descuento seguro.
-- ============================================================================

-- 1. Consultar menu activo con la guarnicion correspondiente al turno actual
SELECT
    p.id,
    p.nombre,
    c.turno_actual,
    CASE
        WHEN c.turno_actual = 'cena' THEN p.guarnicion_cena
        ELSE p.guarnicion_almuerzo
    END AS guarnicion_del_turno,
    p.cantidad_tortillas,
    p.incluye_queso_toreado,
    p.precio_actual,
    p.stock_disponible
FROM platillos p
CROSS JOIN configuracion_operativa c
WHERE c.id = 1
  AND p.activo_en_menu = TRUE
ORDER BY p.id;

-- 2. Cambiar turno operativo ('almuerzo' <-> 'cena') y/o actualizar delivery
UPDATE configuracion_operativa
SET turno_actual = 'cena',
    actualizado_en = NOW()
WHERE id = 1;

-- 3. Agregar una tanda nueva en el mismo dia (ej. +5 platos en turno cena)
BEGIN;
    UPDATE platillos
    SET stock_disponible = stock_disponible + 5,
        actualizado_en = NOW()
    WHERE id = 5 -- Carne asada (ejemplo)
    RETURNING id, nombre, stock_disponible;

    INSERT INTO movimientos_stock (platillo_id, turno, cantidad_agregada, nota)
    VALUES (5, 'cena', 5, 'Tanda adicional de cena');
COMMIT;

-- 4. Ajustar stock por faltante real o desfase de conteo (ej. poner en 0)
BEGIN;
    UPDATE platillos
    SET stock_disponible = 0,
        actualizado_en = NOW()
    WHERE id = 5
    RETURNING id, nombre, stock_disponible;

    INSERT INTO movimientos_stock (platillo_id, turno, cantidad_agregada, nota)
    VALUES (5, 'reabastecimiento', 0, 'Cierre manual / ajuste por existencia real');
COMMIT;

-- 5. Descuento seguro de stock ante pedido concurrente (bloqueo de fila)
BEGIN;
    SELECT id, nombre, stock_disponible, precio_actual
    FROM platillos
    WHERE id = 1
      AND activo_en_menu = TRUE
    FOR UPDATE;

    -- Si hay stock suficiente (ej. descontar 2 unidades):
    UPDATE platillos
    SET stock_disponible = stock_disponible - 2,
        actualizado_en = NOW()
    WHERE id = 1
      AND stock_disponible >= 2
    RETURNING id, nombre, stock_disponible;
COMMIT;
