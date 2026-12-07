from datetime import time
from typing import Literal, Optional
from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
import os

from .db import calcular_distancia_metros, get_connection

app = FastAPI(title="Asados Guardado API", version="1.1.0")

cors_origins = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", "*").split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins or ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class TurnoPayload(BaseModel):
    turno_actual: Literal["almuerzo", "cena"]


class MovimientoStockPayload(BaseModel):
    platillo_id: int = Field(..., gt=0)
    turno: Literal["almuerzo", "cena", "reabastecimiento"]
    cantidad_agregada: int
    nuevo_stock_exacto: Optional[int] = Field(default=None, ge=0)
    nota: Optional[str] = Field(default=None, max_length=150)


class ItemPedidoPayload(BaseModel):
    platillo_id: int = Field(..., gt=0)
    cantidad: int = Field(..., gt=0)
    notas_cliente: Optional[str] = Field(default=None, max_length=200)


class CrearPedidoPayload(BaseModel):
    identificador_dispositivo: Optional[str] = Field(default=None, max_length=100)
    nombre_completo: str = Field(..., min_length=2, max_length=120)
    telefono: str = Field(..., min_length=6, max_length=20)
    direccion_texto: str = Field(..., min_length=3)
    consentimiento_datos: bool
    tipo_entrega: Literal["domicilio", "para_llevar"]
    hora_deseada: Optional[time] = None
    rango_estimado_texto: Optional[str] = Field(default=None, max_length=40)
    direccion_entrega: Optional[str] = None
    latitud_entrega: Optional[float] = Field(default=None, ge=-90, le=90)
    longitud_entrega: Optional[float] = Field(default=None, ge=-180, le=180)
    items: list[ItemPedidoPayload] = Field(..., min_length=1)


def verificar_admin(x_admin_token: Optional[str] = Header(default=None)):
    expected = os.getenv("ADMIN_TOKEN", "cambia_este_token_secreto")
    if not x_admin_token or x_admin_token != expected:
        raise HTTPException(status_code=401, detail="No autorizado")


@app.get("/health")
def health():
    return {"status": "ok", "servicio": "asados-guardado"}


@app.get("/menu")
def obtener_menu():
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM configuracion_operativa WHERE id = 1;")
            config = cur.fetchone()
            if not config:
                raise HTTPException(status_code=404, detail="Configuracion no encontrada")

            turno = config["turno_actual"]
            cur.execute(
                """
                SELECT
                    id,
                    nombre,
                    CASE
                        WHEN %s = 'cena' THEN guarnicion_cena
                        ELSE guarnicion_almuerzo
                    END AS guarnicion_actual,
                    cantidad_tortillas,
                    incluye_queso_toreado,
                    precio_actual,
                    stock_disponible,
                    activo_en_menu,
                    imagen_url
                FROM platillos
                WHERE activo_en_menu = TRUE
                ORDER BY id;
                """,
                (turno,),
            )
            platillos = cur.fetchall()

    return {
        "turno_actual": turno,
        "delivery_habilitado": config["delivery_habilitado"],
        "precio_delivery_actual": float(config["precio_delivery_actual"]),
        "radio_metros_permitido": config["radio_metros_permitido"],
        "whatsapp_contacto": config["whatsapp_contacto"],
        "platillos": platillos,
    }


@app.post("/admin/turno")
def cambiar_turno(payload: TurnoPayload, x_admin_token: Optional[str] = Header(default=None)):
    verificar_admin(x_admin_token)
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE configuracion_operativa
                SET turno_actual = %s, actualizado_en = NOW()
                WHERE id = 1
                RETURNING id, turno_actual, actualizado_en;
                """,
                (payload.turno_actual,),
            )
            updated = cur.fetchone()
        conn.commit()
    return updated


@app.post("/admin/stock/tanda")
def registrar_movimiento_stock(
    payload: MovimientoStockPayload, x_admin_token: Optional[str] = Header(default=None)
):
    verificar_admin(x_admin_token)
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, nombre, stock_disponible FROM platillos WHERE id = %s FOR UPDATE;",
                (payload.platillo_id,),
            )
            plato = cur.fetchone()
            if not plato:
                raise HTTPException(status_code=404, detail="Platillo no encontrado")

            stock_anterior = plato["stock_disponible"]
            if payload.nuevo_stock_exacto is not None:
                nuevo_stock = payload.nuevo_stock_exacto
                delta = nuevo_stock - stock_anterior
            else:
                nuevo_stock = stock_anterior + payload.cantidad_agregada
                delta = payload.cantidad_agregada

            if nuevo_stock < 0:
                raise HTTPException(
                    status_code=400, detail="El stock resultante no puede ser negativo"
                )

            cur.execute(
                """
                UPDATE platillos
                SET stock_disponible = %s, actualizado_en = NOW()
                WHERE id = %s
                RETURNING id, nombre, stock_disponible;
                """,
                (nuevo_stock, payload.platillo_id),
            )
            plato_actualizado = cur.fetchone()

            cur.execute(
                """
                INSERT INTO movimientos_stock (platillo_id, turno, cantidad_agregada, nota)
                VALUES (%s, %s, %s, %s)
                RETURNING id, creado_en;
                """,
                (payload.platillo_id, payload.turno, delta, payload.nota),
            )
            mov = cur.fetchone()
        conn.commit()

    return {
        "platillo": plato_actualizado,
        "delta_aplicado": delta,
        "movimiento_id": mov["id"],
    }


@app.post("/pedidos")
def crear_pedido(payload: CrearPedidoPayload):
    if not payload.consentimiento_datos:
        raise HTTPException(
            status_code=400,
            detail="Debe aceptar el consentimiento de datos para registrar el pedido",
        )

    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM configuracion_operativa WHERE id = 1;")
            config = cur.fetchone()
            if not config:
                raise HTTPException(status_code=500, detail="Configuracion no inicializada")

            turno_actual = config["turno_actual"]
            zona_gps_valida = True
            costo_delivery = 0.0

            if payload.tipo_entrega == "domicilio":
                if not config["delivery_habilitado"]:
                    raise HTTPException(
                        status_code=400, detail="El servicio a domicilio no esta disponible"
                    )
                if payload.latitud_entrega is None or payload.longitud_entrega is None:
                    raise HTTPException(
                        status_code=400,
                        detail="Se requiere ubicacion GPS para pedidos a domicilio",
                    )
                distancia = calcular_distancia_metros(
                    float(config["latitud_centro"]),
                    float(config["longitud_centro"]),
                    payload.latitud_entrega,
                    payload.longitud_entrega,
                )
                if distancia > config["radio_metros_permitido"]:
                    zona_gps_valida = False
                    raise HTTPException(
                        status_code=400,
                        detail=f"Direccion fuera de zona de cobertura ({distancia} m > {config['radio_metros_permitido']} m)",
                    )
                costo_delivery = float(config["precio_delivery_actual"])

            # Bloqueo transaccional por platillo para evitar condiciones de carrera
            items_resueltos = []
            subtotal = 0.0

            for item in payload.items:
                cur.execute(
                    """
                    SELECT
                        id,
                        nombre,
                        precio_actual,
                        stock_disponible,
                        activo_en_menu,
                        guarnicion_almuerzo,
                        guarnicion_cena
                    FROM platillos
                    WHERE id = %s
                    FOR UPDATE;
                    """,
                    (item.platillo_id,),
                )
                plato = cur.fetchone()
                if not plato or not plato["activo_en_menu"]:
                    conn.rollback()
                    raise HTTPException(
                        status_code=400,
                        detail=f"El platillo #{item.platillo_id} no esta disponible",
                    )

                if plato["stock_disponible"] < item.cantidad:
                    conn.rollback()
                    raise HTTPException(
                        status_code=409,
                        detail=f"Stock insuficiente para '{plato['nombre']}' (disponibles: {plato['stock_disponible']})",
                    )

                nuevo_stock = plato["stock_disponible"] - item.cantidad
                cur.execute(
                    """
                    UPDATE platillos
                    SET stock_disponible = %s, actualizado_en = NOW()
                    WHERE id = %s;
                    """,
                    (nuevo_stock, plato["id"]),
                )

                precio_unit = float(plato["precio_actual"])
                subtotal_linea = round(precio_unit * item.cantidad, 2)
                subtotal = round(subtotal + subtotal_linea, 2)
                guarnicion = (
                    plato["guarnicion_cena"]
                    if turno_actual == "cena"
                    else plato["guarnicion_almuerzo"]
                )

                items_resueltos.append(
                    {
                        "platillo_id": plato["id"],
                        "nombre": plato["nombre"],
                        "cantidad": item.cantidad,
                        "precio_unitario_snapshot": precio_unit,
                        "guarnicion_snapshot": guarnicion,
                        "subtotal_linea": subtotal_linea,
                        "notas_cliente": item.notas_cliente,
                    }
                )

            # Registrar o actualizar cliente frecuente
            if payload.identificador_dispositivo:
                cur.execute(
                    """
                    INSERT INTO clientes (
                        identificador_dispositivo,
                        nombre_completo,
                        telefono,
                        direccion_texto,
                        latitud,
                        longitud,
                        consentimiento_datos
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (identificador_dispositivo) DO UPDATE SET
                        nombre_completo = EXCLUDED.nombre_completo,
                        telefono = EXCLUDED.telefono,
                        direccion_texto = EXCLUDED.direccion_texto,
                        latitud = COALESCE(EXCLUDED.latitud, clientes.latitud),
                        longitud = COALESCE(EXCLUDED.longitud, clientes.longitud),
                        consentimiento_datos = EXCLUDED.consentimiento_datos,
                        actualizado_en = NOW()
                    RETURNING id;
                    """,
                    (
                        payload.identificador_dispositivo,
                        payload.nombre_completo,
                        payload.telefono,
                        payload.direccion_texto,
                        payload.latitud_entrega,
                        payload.longitud_entrega,
                        payload.consentimiento_datos,
                    ),
                )
            else:
                cur.execute(
                    """
                    INSERT INTO clientes (
                        nombre_completo,
                        telefono,
                        direccion_texto,
                        latitud,
                        longitud,
                        consentimiento_datos
                    )
                    VALUES (%s, %s, %s, %s, %s, %s)
                    RETURNING id;
                    """,
                    (
                        payload.nombre_completo,
                        payload.telefono,
                        payload.direccion_texto,
                        payload.latitud_entrega,
                        payload.longitud_entrega,
                        payload.consentimiento_datos,
                    ),
                )
            cliente_id = cur.fetchone()["id"]

            total_pagar = round(subtotal + costo_delivery, 2)
            direccion_final = (
                payload.direccion_entrega
                if payload.tipo_entrega == "domicilio" and payload.direccion_entrega
                else payload.direccion_texto
            )

            cur.execute(
                """
                INSERT INTO pedidos (
                    cliente_id,
                    turno_pedido,
                    tipo_entrega,
                    hora_deseada,
                    rango_estimado_texto,
                    direccion_entrega,
                    latitud_entrega,
                    longitud_entrega,
                    zona_gps_valida,
                    subtotal,
                    costo_delivery,
                    total_pagar
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                RETURNING id, estado_actual, creado_en;
                """,
                (
                    cliente_id,
                    turno_actual,
                    payload.tipo_entrega,
                    payload.hora_deseada,
                    payload.rango_estimado_texto,
                    direccion_final,
                    payload.latitud_entrega,
                    payload.longitud_entrega,
                    zona_gps_valida,
                    subtotal,
                    costo_delivery,
                    total_pagar,
                ),
            )
            pedido = cur.fetchone()

            for det in items_resueltos:
                cur.execute(
                    """
                    INSERT INTO detalle_pedidos (
                        pedido_id,
                        platillo_id,
                        cantidad,
                        precio_unitario_snapshot,
                        guarnicion_snapshot,
                        subtotal_linea,
                        notas_cliente
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s);
                    """,
                    (
                        pedido["id"],
                        det["platillo_id"],
                        det["cantidad"],
                        det["precio_unitario_snapshot"],
                        det["guarnicion_snapshot"],
                        det["subtotal_linea"],
                        det["notas_cliente"],
                    ),
                )

            cur.execute(
                """
                INSERT INTO eventos_pedido (pedido_id, actor, accion, detalle)
                VALUES (%s, 'cliente', 'crear_pedido', 'Pedido registrado pendiente de revision admin');
                """,
                (pedido["id"],),
            )

        conn.commit()

    return {
        "pedido_id": pedido["id"],
        "estado_actual": pedido["estado_actual"],
        "turno_pedido": turno_actual,
        "subtotal": subtotal,
        "costo_delivery": costo_delivery,
        "total_pagar": total_pagar,
        "creado_en": pedido["creado_en"],
    }
