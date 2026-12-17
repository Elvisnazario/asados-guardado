from datetime import date, datetime, time, timedelta, timezone
import hashlib
import hmac
import math
import os
import secrets
from typing import Literal, Optional
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .db import calcular_distancia_metros, get_connection

app = FastAPI(title="Asados Guardado API", version="1.8.1")

env_cors_origins = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", "").split(",")
    if origin.strip()
]

default_local_origins = [
    "http://192.168.1.21:5500",
    "http://localhost:5500",
    "http://127.0.0.1:5500",
]

cors_origins = env_cors_origins or default_local_origins

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_origin_regex=r"^http://(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+):5500$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def obtener_zona_sv():
    try:
        return ZoneInfo("America/El_Salvador")
    except ZoneInfoNotFoundError:
        return timezone(timedelta(hours=-6))


ZONA_SV = obtener_zona_sv()


def es_precio_valido(valor: Optional[float]) -> bool:
    if valor is None:
        return False
    try:
        num = float(valor)
    except (TypeError, ValueError):
        return False
    return math.isfinite(num) and num > 0


def calcular_precio_con_oferta(precio_base: float, descuento_pct: float) -> float:
    base = round(float(precio_base), 2)
    pct = max(0.0, min(95.0, float(descuento_pct or 0.0)))
    if pct <= 0 or base <= 0:
        return base
    final = round(base * (1.0 - (pct / 100.0)), 2)
    return max(0.01, final)


def generar_hash_password(password: str, iteraciones: int = 260_000) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), iteraciones)
    return f"pbkdf2_sha256${iteraciones}${salt}${dk.hex()}"


def verificar_hash_password(password: str, almacenado: Optional[str]) -> bool:
    if not password or not almacenado:
        return False
    partes = almacenado.split("$")
    if len(partes) != 4 or partes[0] != "pbkdf2_sha256":
        return False
    try:
        iteraciones = int(partes[1])
        salt = partes[2]
        esperado_hex = partes[3]
    except ValueError:
        return False
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), iteraciones)
    return hmac.compare_digest(dk.hex(), esperado_hex)


def asegurar_esquema_actualizado(cur):
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS ventas_presenciales (
            id SERIAL PRIMARY KEY,
            platillo_id INTEGER NOT NULL REFERENCES platillos(id) ON DELETE RESTRICT,
            turno VARCHAR(20) NOT NULL DEFAULT 'almuerzo',
            cantidad INTEGER NOT NULL CHECK (cantidad > 0),
            precio_unitario NUMERIC(8,2) NOT NULL CHECK (precio_unitario > 0),
            total_venta NUMERIC(8,2) NOT NULL CHECK (total_venta > 0),
            nota VARCHAR(150),
            creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        """
    )

    cur.execute(
        """
        ALTER TABLE platillos
        ADD COLUMN IF NOT EXISTS oferta_activa BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS descuento_porcentaje NUMERIC(5,2) NOT NULL DEFAULT 0;
        """
    )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS admin_seguridad (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            password_hash TEXT NOT NULL,
            actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        """
    )

    cur.execute("SELECT id FROM admin_seguridad WHERE id = 1;")
    if not cur.fetchone():
        semilla_inicial = os.getenv("ADMIN_TOKEN") or secrets.token_urlsafe(24)
        hash_inicial = generar_hash_password(semilla_inicial)
        cur.execute(
            """
            INSERT INTO admin_seguridad (id, password_hash, actualizado_en)
            VALUES (1, %s, NOW())
            ON CONFLICT (id) DO NOTHING;
            """,
            (hash_inicial,),
        )


def verificar_admin(x_admin_token: Optional[str] = Header(default=None)):
    if not x_admin_token:
        raise HTTPException(status_code=401, detail="No autorizado")

    with get_connection() as conn:
        with conn.cursor() as cur:
            asegurar_esquema_actualizado(cur)
            cur.execute("SELECT password_hash FROM admin_seguridad WHERE id = 1;")
            fila = cur.fetchone()
        conn.commit()

    if not fila or not verificar_hash_password(x_admin_token, fila["password_hash"]):
        raise HTTPException(status_code=401, detail="Credenciales de administrador inválidas")


class TurnoPayload(BaseModel):
    turno_actual: Literal["almuerzo", "cena"]


class MovimientoStockPayload(BaseModel):
    platillo_id: int = Field(..., gt=0)
    turno: Literal["almuerzo", "cena", "reabastecimiento"]
    cantidad_agregada: int = 0
    nuevo_stock_exacto: Optional[int] = Field(default=None, ge=0)
    nota: Optional[str] = Field(default=None, max_length=150)


class VentaPresencialPayload(BaseModel):
    platillo_id: int = Field(..., gt=0)
    cantidad: int = Field(..., gt=0)
    turno: Optional[Literal["almuerzo", "cena"]] = None
    nota: Optional[str] = Field(default=None, max_length=150)


class ActualizarPrecioPayload(BaseModel):
    precio_actual: float = Field(..., ge=0)


class OfertaEspecialPayload(BaseModel):
    platillo_id: int = Field(..., gt=0)
    oferta_activa: bool
    descuento_porcentaje: float = Field(default=0, ge=0, le=90)


class CambiarPasswordAdminPayload(BaseModel):
    password_actual: str = Field(..., min_length=1, max_length=200)
    password_nueva: str = Field(..., min_length=6, max_length=200)


class ResetearSistemaPayload(BaseModel):
    confirmacion: Literal["RESETEAR"]


class ConfiguracionDeliveryPayload(BaseModel):
    delivery_habilitado: bool
    precio_delivery_actual: float = Field(..., ge=0)
    radio_metros_permitido: int = Field(..., gt=0, le=50000)
    latitud_centro: float = Field(..., ge=-90, le=90)
    longitud_centro: float = Field(..., ge=-180, le=180)
    whatsapp_contacto: Optional[str] = Field(default=None, max_length=30)


class ActualizarEstadoPedidoPayload(BaseModel):
    estado_actual: Literal["finalizado", "cancelado"]


class SolicitudClientePedidoPayload(BaseModel):
    identificador_dispositivo: str = Field(..., min_length=6, max_length=100)
    solicitud: Literal["solicitud_finalizar", "solicitud_cancelar"]
    motivo: Optional[str] = Field(default=None, max_length=250)


class ItemPedidoPayload(BaseModel):
    platillo_id: int = Field(..., gt=0)
    cantidad: int = Field(..., gt=0)
    notas_cliente: Optional[str] = Field(default=None, max_length=200)


class CrearPedidoPayload(BaseModel):
    identificador_dispositivo: str = Field(..., min_length=6, max_length=100)
    nombre_completo: str = Field(..., min_length=2, max_length=120)
    telefono: str = Field(..., min_length=6, max_length=20)
    direccion_texto: str = Field(..., min_length=3)
    consentimiento_datos: bool
    tipo_entrega: Literal["domicilio", "para_llevar"]
    hora_deseada: Optional[time] = None
    rango_estimado_texto: Optional[str] = Field(default=None, max_length=250)
    direccion_entrega: Optional[str] = None
    latitud_entrega: Optional[float] = Field(default=None, ge=-90, le=90)
    longitud_entrega: Optional[float] = Field(default=None, ge=-180, le=180)
    items: list[ItemPedidoPayload] = Field(..., min_length=1)


def resolver_rango_periodo(periodo: str, fecha_str: Optional[str]) -> tuple[datetime, datetime, str, str]:
    ahora_sv = datetime.now(ZONA_SV)
    inicio_hoy_sv = ahora_sv.replace(hour=0, minute=0, second=0, microsecond=0)

    if periodo == "ayer":
        inicio_sv = inicio_hoy_sv - timedelta(days=1)
        fin_sv = inicio_hoy_sv
        etiqueta = f"Ayer ({inicio_sv.strftime('%Y-%m-%d')} · El Salvador)"
    elif periodo == "fecha":
        if not fecha_str:
            raise HTTPException(status_code=400, detail="Selecciona una fecha válida")
        try:
            fecha_obj = date.fromisoformat(fecha_str)
        except ValueError:
            raise HTTPException(status_code=400, detail="Formato de fecha inválido (usa AAAA-MM-DD)")
        inicio_sv = datetime(fecha_obj.year, fecha_obj.month, fecha_obj.day, tzinfo=ZONA_SV)
        fin_sv = inicio_sv + timedelta(days=1)
        etiqueta = f"Fecha {fecha_obj.isoformat()} (El Salvador)"
    elif periodo == "semana":
        inicio_sv = inicio_hoy_sv - timedelta(days=ahora_sv.weekday())
        fin_sv = inicio_sv + timedelta(days=7)
        etiqueta = "Esta semana (El Salvador)"
    elif periodo == "semana_pasada":
        inicio_semana_actual = inicio_hoy_sv - timedelta(days=ahora_sv.weekday())
        inicio_sv = inicio_semana_actual - timedelta(days=7)
        fin_sv = inicio_semana_actual
        etiqueta = "Semana pasada (El Salvador)"
    elif periodo == "mes":
        inicio_sv = inicio_hoy_sv.replace(day=1)
        if inicio_sv.month == 12:
            fin_sv = inicio_sv.replace(year=inicio_sv.year + 1, month=1, day=1)
        else:
            fin_sv = inicio_sv.replace(month=inicio_sv.month + 1, day=1)
        etiqueta = "Este mes (El Salvador)"
    else:
        inicio_sv = inicio_hoy_sv
        fin_sv = inicio_hoy_sv + timedelta(days=1)
        etiqueta = f"Hoy ({inicio_sv.strftime('%Y-%m-%d')} · El Salvador)"

    return (
        inicio_sv.astimezone(timezone.utc),
        fin_sv.astimezone(timezone.utc),
        etiqueta,
        inicio_sv.strftime("%Y-%m-%d"),
    )


@app.get("/health")
def health():
    return {"status": "ok", "servicio": "asados-guardado"}


@app.get("/admin/sesion")
def verificar_sesion_admin(x_admin_token: Optional[str] = Header(default=None)):
    verificar_admin(x_admin_token)
    return {"autenticado": True}


@app.post("/admin/seguridad/cambiar-password")
def cambiar_password_admin(
    payload: CambiarPasswordAdminPayload,
    x_admin_token: Optional[str] = Header(default=None),
):
    verificar_admin(x_admin_token)
    if payload.password_nueva.strip() != payload.password_nueva or len(payload.password_nueva) < 6:
        raise HTTPException(
            status_code=400,
            detail="La nueva contraseña debe tener al menos 6 caracteres y no comenzar ni terminar con espacios.",
        )

    with get_connection() as conn:
        with conn.cursor() as cur:
            asegurar_esquema_actualizado(cur)
            cur.execute("SELECT password_hash FROM admin_seguridad WHERE id = 1 FOR UPDATE;")
            fila = cur.fetchone()
            if not fila or not verificar_hash_password(payload.password_actual, fila["password_hash"]):
                raise HTTPException(status_code=401, detail="La contraseña actual no es correcta.")

            nuevo_hash = generar_hash_password(payload.password_nueva)
            cur.execute(
                """
                UPDATE admin_seguridad
                SET password_hash = %s, actualizado_en = NOW()
                WHERE id = 1;
                """,
                (nuevo_hash,),
            )
        conn.commit()

    return {"actualizada": True, "mensaje": "Contraseña actualizada de forma segura."}


@app.post("/admin/sistema/resetear")
def resetear_sistema_admin(
    payload: ResetearSistemaPayload,
    x_admin_token: Optional[str] = Header(default=None),
):
    verificar_admin(x_admin_token)
    if payload.confirmacion != "RESETEAR":
        raise HTTPException(status_code=400, detail="Confirmación inválida para resetear.")

    with get_connection() as conn:
        with conn.cursor() as cur:
            asegurar_esquema_actualizado(cur)
            cur.execute(
                """
                TRUNCATE TABLE
                    eventos_pedido,
                    detalle_pedidos,
                    pedidos,
                    clientes,
                    movimientos_stock,
                    ventas_presenciales
                RESTART IDENTITY CASCADE;
                """
            )
            cur.execute(
                """
                UPDATE platillos
                SET precio_actual = 0,
                    stock_disponible = 0,
                    oferta_activa = FALSE,
                    descuento_porcentaje = 0,
                    actualizado_en = NOW();
                """
            )
        conn.commit()

    return {
        "reseteado": True,
        "mensaje": "Sistema reiniciado desde cero: registros de prueba eliminados, stock en 0 y precios en $0.00.",
    }


@app.get("/admin/configuracion-delivery")
def obtener_configuracion_delivery(x_admin_token: Optional[str] = Header(default=None)):
    verificar_admin(x_admin_token)
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT
                    delivery_habilitado,
                    precio_delivery_actual,
                    radio_metros_permitido,
                    latitud_centro,
                    longitud_centro,
                    whatsapp_contacto
                FROM configuracion_operativa
                WHERE id = 1;
                """
            )
            cfg = cur.fetchone()
            if not cfg:
                raise HTTPException(status_code=404, detail="Configuración no encontrada")
    return {
        "delivery_habilitado": bool(cfg["delivery_habilitado"]),
        "precio_delivery_actual": float(cfg["precio_delivery_actual"]),
        "radio_metros_permitido": int(cfg["radio_metros_permitido"]),
        "latitud_centro": float(cfg["latitud_centro"]),
        "longitud_centro": float(cfg["longitud_centro"]),
        "whatsapp_contacto": cfg["whatsapp_contacto"] or "",
    }


@app.patch("/admin/configuracion-delivery")
def actualizar_configuracion_delivery(
    payload: ConfiguracionDeliveryPayload,
    x_admin_token: Optional[str] = Header(default=None),
):
    verificar_admin(x_admin_token)
    whatsapp_limpio = (payload.whatsapp_contacto or "").strip() or None
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE configuracion_operativa
                SET delivery_habilitado = %s,
                    precio_delivery_actual = %s,
                    radio_metros_permitido = %s,
                    latitud_centro = %s,
                    longitud_centro = %s,
                    whatsapp_contacto = COALESCE(%s, whatsapp_contacto),
                    actualizado_en = NOW()
                WHERE id = 1
                RETURNING
                    delivery_habilitado,
                    precio_delivery_actual,
                    radio_metros_permitido,
                    latitud_centro,
                    longitud_centro,
                    whatsapp_contacto;
                """,
                (
                    payload.delivery_habilitado,
                    round(float(payload.precio_delivery_actual), 2),
                    int(payload.radio_metros_permitido),
                    round(float(payload.latitud_centro), 6),
                    round(float(payload.longitud_centro), 6),
                    whatsapp_limpio,
                ),
            )
            actualizada = cur.fetchone()
            if not actualizada:
                raise HTTPException(status_code=404, detail="Configuración no encontrada")
        conn.commit()

    return {
        "delivery_habilitado": bool(actualizada["delivery_habilitado"]),
        "precio_delivery_actual": float(actualizada["precio_delivery_actual"]),
        "radio_metros_permitido": int(actualizada["radio_metros_permitido"]),
        "latitud_centro": float(actualizada["latitud_centro"]),
        "longitud_centro": float(actualizada["longitud_centro"]),
        "whatsapp_contacto": actualizada["whatsapp_contacto"] or "",
    }


@app.get("/menu")
def obtener_menu():
    with get_connection() as conn:
        with conn.cursor() as cur:
            asegurar_esquema_actualizado(cur)
            cur.execute("SELECT * FROM configuracion_operativa WHERE id = 1;")
            config = cur.fetchone()
            if not config:
                raise HTTPException(status_code=404, detail="Configuración no encontrada")

            turno = config["turno_actual"]
            cur.execute(
                """
                SELECT
                    id, nombre,
                    CASE WHEN %s = 'cena' THEN guarnicion_cena ELSE guarnicion_almuerzo END AS guarnicion_actual,
                    cantidad_tortillas, incluye_queso_toreado, precio_actual,
                    stock_disponible, activo_en_menu, imagen_url,
                    oferta_activa, descuento_porcentaje
                FROM platillos
                WHERE activo_en_menu = TRUE
                ORDER BY id;
                """,
                (turno,),
            )
            platillos = cur.fetchall()
        conn.commit()

    platillos_procesados = []
    for p in platillos:
        precio_base = float(p["precio_actual"]) if p.get("precio_actual") is not None else 0.0
        precio_ok = es_precio_valido(precio_base)
        oferta_activa = bool(p.get("oferta_activa")) and precio_ok
        descuento_pct = round(float(p.get("descuento_porcentaje") or 0.0), 2) if oferta_activa else 0.0
        precio_efectivo = (
            calcular_precio_con_oferta(precio_base, descuento_pct) if oferta_activa else precio_base
        )
        stock_real = int(p.get("stock_disponible") or 0) if precio_ok else 0

        platillos_procesados.append(
            {
                **p,
                "precio_base": precio_base,
                "precio_actual": precio_efectivo,
                "oferta_activa": oferta_activa,
                "descuento_porcentaje": descuento_pct,
                "precio_valido": precio_ok,
                "stock_disponible": stock_real,
            }
        )

    return {
        "turno_actual": turno,
        "delivery_habilitado": config["delivery_habilitado"],
        "precio_delivery_actual": float(config["precio_delivery_actual"]),
        "radio_metros_permitido": config["radio_metros_permitido"],
        "latitud_centro": float(config["latitud_centro"]),
        "longitud_centro": float(config["longitud_centro"]),
        "whatsapp_contacto": config["whatsapp_contacto"],
        "platillos": platillos_procesados,
    }


@app.post("/admin/turno")
def cambiar_turno(
    payload: TurnoPayload, x_admin_token: Optional[str] = Header(default=None)
):
    verificar_admin(x_admin_token)
    with get_connection() as conn:
        with conn.cursor() as cur:
            asegurar_esquema_actualizado(cur)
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

            cur.execute(
                """
                UPDATE platillos
                SET stock_disponible = 0,
                    oferta_activa = FALSE,
                    descuento_porcentaje = 0,
                    actualizado_en = NOW();
                """
            )
            platillos_reiniciados = cur.rowcount
        conn.commit()

    return {
        **updated,
        "stock_reiniciado_a_cero": True,
        "platillos_reiniciados": platillos_reiniciados,
    }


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
                if payload.cantidad_agregada == 0:
                    raise HTTPException(status_code=400, detail="La cantidad debe ser distinta de cero")
                nuevo_stock = stock_anterior + payload.cantidad_agregada
                delta = payload.cantidad_agregada

            if nuevo_stock < 0:
                raise HTTPException(status_code=400, detail="El stock resultante no puede ser negativo")

            cur.execute(
                """
                UPDATE platillos
                SET stock_disponible = %s, actualizado_en = NOW()
                WHERE id = %s
                RETURNING id, nombre, precio_actual, stock_disponible;
                """,
                (nuevo_stock, payload.platillo_id),
            )
            plato_actualizado = cur.fetchone()

            nota_final = (payload.nota or "").strip() or (
                "Ajuste exacto desde Admin"
                if payload.nuevo_stock_exacto is not None
                else ("Resta manual de porciones" if delta < 0 else "Registro de tanda desde Admin")
            )

            cur.execute(
                """
                INSERT INTO movimientos_stock (platillo_id, turno, cantidad_agregada, nota)
                VALUES (%s, %s, %s, %s)
                RETURNING id, creado_en;
                """,
                (payload.platillo_id, payload.turno, delta, nota_final),
            )
            mov = cur.fetchone()
        conn.commit()

    return {"platillo": plato_actualizado, "delta_aplicado": delta, "movimiento_id": mov["id"]}


@app.post("/admin/ventas/presencial")
def registrar_venta_presencial(
    payload: VentaPresencialPayload, x_admin_token: Optional[str] = Header(default=None)
):
    verificar_admin(x_admin_token)
    with get_connection() as conn:
        with conn.cursor() as cur:
            asegurar_esquema_actualizado(cur)
            cur.execute("SELECT turno_actual FROM configuracion_operativa WHERE id = 1;")
            cfg = cur.fetchone()
            turno_actual = payload.turno or (cfg["turno_actual"] if cfg else "almuerzo")

            cur.execute(
                """
                SELECT id, nombre, precio_actual, stock_disponible, oferta_activa, descuento_porcentaje
                FROM platillos
                WHERE id = %s
                FOR UPDATE;
                """,
                (payload.platillo_id,),
            )
            plato = cur.fetchone()
            if not plato:
                raise HTTPException(status_code=404, detail="Platillo no encontrado")

            if not es_precio_valido(plato.get("precio_actual")):
                raise HTTPException(
                    status_code=400,
                    detail=f"'{plato['nombre']}' no tiene un precio válido mayor que $0.00.",
                )

            if plato["stock_disponible"] < payload.cantidad:
                raise HTTPException(
                    status_code=409,
                    detail=f"Porciones insuficientes de '{plato['nombre']}' (disponibles: {plato['stock_disponible']})",
                )

            nuevo_stock = plato["stock_disponible"] - payload.cantidad
            precio_base = float(plato["precio_actual"])
            precio_unit = (
                calcular_precio_con_oferta(precio_base, float(plato.get("descuento_porcentaje") or 0))
                if plato.get("oferta_activa")
                else round(precio_base, 2)
            )
            total_venta = round(precio_unit * payload.cantidad, 2)
            nota_final = (payload.nota or "").strip() or "Venta presencial en comedor"

            cur.execute(
                """
                UPDATE platillos
                SET stock_disponible = %s, actualizado_en = NOW()
                WHERE id = %s
                RETURNING id, nombre, precio_actual, stock_disponible;
                """,
                (nuevo_stock, payload.platillo_id),
            )
            plato_actualizado = cur.fetchone()

            cur.execute(
                """
                INSERT INTO ventas_presenciales (platillo_id, turno, cantidad, precio_unitario, total_venta, nota)
                VALUES (%s, %s, %s, %s, %s, %s)
                RETURNING id, creado_en;
                """,
                (payload.platillo_id, turno_actual, payload.cantidad, precio_unit, total_venta, nota_final),
            )
            venta = cur.fetchone()

            cur.execute(
                """
                INSERT INTO movimientos_stock (platillo_id, turno, cantidad_agregada, nota)
                VALUES (%s, %s, %s, %s);
                """,
                (payload.platillo_id, turno_actual, -payload.cantidad, f"Venta presencial: {nota_final}"),
            )
        conn.commit()

    return {
        "venta_id": venta["id"],
        "platillo": plato_actualizado,
        "cantidad_vendida": payload.cantidad,
        "total_venta": total_venta,
        "creado_en": venta["creado_en"],
    }


@app.patch("/admin/platillos/{platillo_id}/precio")
def actualizar_precio_platillo(
    platillo_id: int,
    payload: ActualizarPrecioPayload,
    x_admin_token: Optional[str] = Header(default=None),
):
    verificar_admin(x_admin_token)
    if payload.precio_actual is None or not math.isfinite(float(payload.precio_actual)) or float(payload.precio_actual) < 0:
        raise HTTPException(
            status_code=400,
            detail="El precio debe ser un número válido igual o mayor que $0.00.",
        )

    precio_redondeado = round(float(payload.precio_actual), 2)

    with get_connection() as conn:
        with conn.cursor() as cur:
            asegurar_esquema_actualizado(cur)
            cur.execute(
                """
                UPDATE platillos
                SET precio_actual = %s,
                    oferta_activa = CASE WHEN %s <= 0 THEN FALSE ELSE oferta_activa END,
                    descuento_porcentaje = CASE WHEN %s <= 0 THEN 0 ELSE descuento_porcentaje END,
                    actualizado_en = NOW()
                WHERE id = %s
                RETURNING id, nombre, precio_actual, stock_disponible, oferta_activa, descuento_porcentaje;
                """,
                (precio_redondeado, precio_redondeado, precio_redondeado, platillo_id),
            )
            plato = cur.fetchone()
            if not plato:
                raise HTTPException(status_code=404, detail="Platillo no encontrado")
        conn.commit()
    return {"platillo": plato}


@app.patch("/admin/platillos/oferta")
def actualizar_oferta_especial(
    payload: OfertaEspecialPayload,
    x_admin_token: Optional[str] = Header(default=None),
):
    verificar_admin(x_admin_token)
    pct = round(float(payload.descuento_porcentaje or 0.0), 2)
    if payload.oferta_activa and (pct <= 0 or pct > 90):
        raise HTTPException(
            status_code=400,
            detail="Indica un porcentaje de descuento entre 1% y 90% para activar la oferta especial.",
        )

    activa_final = bool(payload.oferta_activa) and pct > 0
    pct_final = pct if activa_final else 0.0

    with get_connection() as conn:
        with conn.cursor() as cur:
            asegurar_esquema_actualizado(cur)
            cur.execute(
                "SELECT id, nombre, precio_actual FROM platillos WHERE id = %s FOR UPDATE;",
                (payload.platillo_id,),
            )
            plato = cur.fetchone()
            if not plato:
                raise HTTPException(status_code=404, detail="Platillo no encontrado")
            if activa_final and not es_precio_valido(plato.get("precio_actual")):
                raise HTTPException(
                    status_code=400,
                    detail=f"'{plato['nombre']}' necesita un precio base mayor a $0.00 para aplicar oferta.",
                )

            cur.execute(
                """
                UPDATE platillos
                SET oferta_activa = %s,
                    descuento_porcentaje = %s,
                    actualizado_en = NOW()
                WHERE id = %s
                RETURNING id, nombre, precio_actual, oferta_activa, descuento_porcentaje;
                """,
                (activa_final, pct_final, payload.platillo_id),
            )
            actualizado = cur.fetchone()
        conn.commit()

    precio_base = float(actualizado["precio_actual"] or 0.0)
    precio_oferta = calcular_precio_con_oferta(precio_base, pct_final) if activa_final else precio_base
    return {
        "platillo": {
            **actualizado,
            "precio_base": precio_base,
            "precio_actual": precio_oferta,
        }
    }


@app.get("/admin/pedidos")
def listar_pedidos_admin(
    fecha: Optional[str] = Query(default=None),
    x_admin_token: Optional[str] = Header(default=None),
):
    verificar_admin(x_admin_token)
    inicio_utc, fin_utc, _, fecha_sv = resolver_rango_periodo("fecha" if fecha else "hoy", fecha)

    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT
                    p.id, p.turno_pedido, p.tipo_entrega, p.rango_estimado_texto,
                    p.direccion_entrega, p.latitud_entrega, p.longitud_entrega,
                    p.subtotal, p.costo_delivery, p.total_pagar,
                    p.estado_actual, p.solicitud_cliente, p.motivo_solicitud_cliente,
                    p.requiere_revision_admin, p.creado_en,
                    c.nombre_completo, c.telefono
                FROM pedidos p
                JOIN clientes c ON c.id = p.cliente_id
                WHERE p.creado_en >= %s AND p.creado_en < %s
                ORDER BY p.creado_en DESC, p.id DESC
                LIMIT 100;
                """,
                (inicio_utc, fin_utc),
            )
            pedidos = cur.fetchall()

            cur.execute(
                """
                SELECT
                    dp.pedido_id, dp.platillo_id, dp.cantidad,
                    dp.precio_unitario_snapshot, dp.subtotal_linea,
                    pl.nombre AS nombre_platillo
                FROM detalle_pedidos dp
                JOIN platillos pl ON pl.id = dp.platillo_id
                ORDER BY dp.id;
                """
            )
            detalles = cur.fetchall()

            cur.execute(
                """
                SELECT
                    p.id, p.estado_actual, p.solicitud_cliente, p.motivo_solicitud_cliente,
                    c.nombre_completo
                FROM pedidos p
                JOIN clientes c ON c.id = p.cliente_id
                WHERE p.estado_actual = 'pendiente'
                   OR p.requiere_revision_admin = TRUE
                   OR p.solicitud_cliente <> 'ninguna'
                ORDER BY p.creado_en DESC, p.id DESC
                LIMIT 50;
                """
            )
            notif_rows = cur.fetchall()

    detalles_por_pedido: dict[int, list[dict]] = {}
    for d in detalles:
        detalles_por_pedido.setdefault(d["pedido_id"], []).append(
            {
                "platillo_id": d["platillo_id"],
                "nombre_platillo": d["nombre_platillo"],
                "cantidad": d["cantidad"],
                "precio_unitario": float(d["precio_unitario_snapshot"]),
                "subtotal_linea": float(d["subtotal_linea"]),
            }
        )

    notificaciones = [
        {
            "pedido_id": n["id"],
            "cliente": n["nombre_completo"],
            "estado_actual": n["estado_actual"],
            "solicitud_cliente": n["solicitud_cliente"],
            "motivo": n["motivo_solicitud_cliente"],
        }
        for n in notif_rows
    ]

    resultado = [
        {
            **p,
            "latitud_entrega": float(p["latitud_entrega"]) if p.get("latitud_entrega") is not None else None,
            "longitud_entrega": float(p["longitud_entrega"]) if p.get("longitud_entrega") is not None else None,
            "subtotal": float(p["subtotal"]),
            "costo_delivery": float(p["costo_delivery"]),
            "total_pagar": float(p["total_pagar"]),
            "items": detalles_por_pedido.get(p["id"], []),
        }
        for p in pedidos
    ]

    return {
        "fecha_filtro": fecha_sv,
        "pedidos": resultado,
        "notificaciones": notificaciones,
    }


@app.patch("/admin/pedidos/{pedido_id}/estado")
def actualizar_estado_pedido(
    pedido_id: int,
    payload: ActualizarEstadoPedidoPayload,
    x_admin_token: Optional[str] = Header(default=None),
):
    verificar_admin(x_admin_token)
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, estado_actual FROM pedidos WHERE id = %s FOR UPDATE;",
                (pedido_id,),
            )
            pedido = cur.fetchone()
            if not pedido:
                raise HTTPException(status_code=404, detail="Pedido no encontrado")

            estado_anterior = pedido["estado_actual"]
            if estado_anterior == payload.estado_actual:
                return {"pedido_id": pedido_id, "estado_actual": estado_anterior}

            if payload.estado_actual == "cancelado" and estado_anterior != "cancelado":
                cur.execute(
                    "SELECT platillo_id, cantidad FROM detalle_pedidos WHERE pedido_id = %s;",
                    (pedido_id,),
                )
                for det in cur.fetchall():
                    cur.execute(
                        """
                        UPDATE platillos
                        SET stock_disponible = stock_disponible + %s, actualizado_en = NOW()
                        WHERE id = %s;
                        """,
                        (det["cantidad"], det["platillo_id"]),
                    )

            cur.execute(
                """
                UPDATE pedidos
                SET estado_actual = %s,
                    solicitud_cliente = 'ninguna',
                    requiere_revision_admin = FALSE,
                    actualizado_en = NOW()
                WHERE id = %s
                RETURNING id, estado_actual, total_pagar;
                """,
                (payload.estado_actual, pedido_id),
            )
            actualizado = cur.fetchone()

            cur.execute(
                """
                INSERT INTO eventos_pedido (pedido_id, actor, accion, detalle)
                VALUES (%s, 'admin', %s, %s);
                """,
                (
                    pedido_id,
                    f"marcar_{payload.estado_actual}",
                    f"Estado cambiado de '{estado_anterior}' a '{payload.estado_actual}'",
                ),
            )
        conn.commit()

    return {
        "pedido_id": actualizado["id"],
        "estado_actual": actualizado["estado_actual"],
        "total_pagar": float(actualizado["total_pagar"]),
    }


@app.get("/admin/reportes/ventas")
def reporte_ventas_admin(
    periodo: Literal["hoy", "ayer", "fecha", "semana", "semana_pasada", "mes"] = Query(default="hoy"),
    fecha: Optional[str] = Query(default=None),
    x_admin_token: Optional[str] = Header(default=None),
):
    verificar_admin(x_admin_token)
    inicio_utc, fin_utc, etiqueta, fecha_sv = resolver_rango_periodo(periodo, fecha)

    with get_connection() as conn:
        with conn.cursor() as cur:
            asegurar_esquema_actualizado(cur)
            cur.execute(
                """
                SELECT
                    COUNT(*) FILTER (WHERE estado_actual <> 'cancelado') AS pedidos_validos,
                    COUNT(*) FILTER (WHERE estado_actual = 'finalizado') AS pedidos_finalizados,
                    COUNT(*) FILTER (WHERE estado_actual = 'pendiente') AS pedidos_pendientes,
                    COUNT(*) FILTER (WHERE estado_actual = 'cancelado') AS pedidos_cancelados,
                    COALESCE(SUM(total_pagar) FILTER (WHERE estado_actual <> 'cancelado'), 0) AS ventas_pedidos
                FROM pedidos
                WHERE creado_en >= %s AND creado_en < %s;
                """,
                (inicio_utc, fin_utc),
            )
            resumen_pedidos = cur.fetchone()

            cur.execute(
                """
                SELECT
                    COALESCE(SUM(total_venta), 0) AS ventas_presenciales
                FROM ventas_presenciales
                WHERE creado_en >= %s AND creado_en < %s;
                """,
                (inicio_utc, fin_utc),
            )
            resumen_presencial = cur.fetchone()

            cur.execute(
                """
                WITH ventas_ped AS (
                    SELECT
                        dp.platillo_id,
                        SUM(dp.cantidad) AS uds,
                        SUM(dp.subtotal_linea) AS monto
                    FROM detalle_pedidos dp
                    JOIN pedidos p ON p.id = dp.pedido_id
                    WHERE p.estado_actual <> 'cancelado'
                      AND p.creado_en >= %s AND p.creado_en < %s
                    GROUP BY dp.platillo_id
                ),
                ventas_pres AS (
                    SELECT
                        platillo_id,
                        SUM(cantidad) AS uds,
                        SUM(total_venta) AS monto
                    FROM ventas_presenciales
                    WHERE creado_en >= %s AND creado_en < %s
                    GROUP BY platillo_id
                )
                SELECT
                    pl.id AS platillo_id,
                    pl.nombre,
                    COALESCE(vp.uds, 0) + COALESCE(vpr.uds, 0) AS unidades_vendidas,
                    COALESCE(vp.monto, 0) + COALESCE(vpr.monto, 0) AS total_vendido
                FROM platillos pl
                LEFT JOIN ventas_ped vp ON vp.platillo_id = pl.id
                LEFT JOIN ventas_pres vpr ON vpr.platillo_id = pl.id
                ORDER BY pl.id;
                """,
                (inicio_utc, fin_utc, inicio_utc, fin_utc),
            )
            por_platillo = cur.fetchall()
        conn.commit()

    ventas_pedidos = round(float(resumen_pedidos["ventas_pedidos"] or 0), 2)
    ventas_presenciales = round(float(resumen_presencial["ventas_presenciales"] or 0), 2)
    ventas_periodo = round(ventas_pedidos + ventas_presenciales, 2)

    return {
        "periodo": periodo,
        "etiqueta_periodo": etiqueta,
        "fecha_inicio": fecha_sv,
        "pedidos_validos": int(resumen_pedidos["pedidos_validos"] or 0),
        "pedidos_finalizados": int(resumen_pedidos["pedidos_finalizados"] or 0),
        "pedidos_pendientes": int(resumen_pedidos["pedidos_pendientes"] or 0),
        "pedidos_cancelados": int(resumen_pedidos["pedidos_cancelados"] or 0),
        "ventas_pedidos": ventas_pedidos,
        "ventas_presenciales": ventas_presenciales,
        "ventas_periodo": ventas_periodo,
        "por_platillo": [
            {
                "platillo_id": row["platillo_id"],
                "nombre": row["nombre"],
                "unidades_vendidas": int(row["unidades_vendidas"] or 0),
                "total_vendido": float(row["total_vendido"] or 0),
            }
            for row in por_platillo
        ],
    }


@app.post("/pedidos")
def crear_pedido(payload: CrearPedidoPayload):
    if not payload.consentimiento_datos:
        raise HTTPException(status_code=400, detail="Falta consentimiento de datos")

    with get_connection() as conn:
        with conn.cursor() as cur:
            asegurar_esquema_actualizado(cur)
            cur.execute("SELECT * FROM configuracion_operativa WHERE id = 1;")
            config = cur.fetchone()
            if not config:
                raise HTTPException(status_code=500, detail="Configuración no inicializada")

            turno_actual = config["turno_actual"]
            zona_gps_valida = True
            costo_delivery = 0.0

            if payload.tipo_entrega == "domicilio":
                if not config["delivery_habilitado"]:
                    raise HTTPException(status_code=400, detail="El envío a domicilio está deshabilitado")
                if payload.latitud_entrega is None or payload.longitud_entrega is None:
                    raise HTTPException(
                        status_code=400,
                        detail="Para pedidos a domicilio es obligatoria la ubicación GPS",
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
                        detail=f"Pedido rechazado por estar fuera de zona ({distancia} m > {config['radio_metros_permitido']} m)",
                    )
                costo_delivery = float(config["precio_delivery_actual"])

            items_resueltos = []
            subtotal = 0.0

            for item in payload.items:
                cur.execute(
                    """
                    SELECT id, nombre, precio_actual, stock_disponible, activo_en_menu,
                           guarnicion_almuerzo, guarnicion_cena, oferta_activa, descuento_porcentaje
                    FROM platillos
                    WHERE id = %s
                    FOR UPDATE;
                    """,
                    (item.platillo_id,),
                )
                plato = cur.fetchone()
                if not plato or not plato["activo_en_menu"]:
                    conn.rollback()
                    raise HTTPException(status_code=400, detail="Platillo no disponible")
                if not es_precio_valido(plato.get("precio_actual")):
                    conn.rollback()
                    raise HTTPException(
                        status_code=400,
                        detail=f"'{plato['nombre']}' no tiene un precio válido configurado (debe ser mayor que $0.00)",
                    )
                if plato["stock_disponible"] < item.cantidad:
                    conn.rollback()
                    raise HTTPException(
                        status_code=409,
                        detail=f"Stock insuficiente para '{plato['nombre']}'",
                    )

                cur.execute(
                    "UPDATE platillos SET stock_disponible = %s, actualizado_en = NOW() WHERE id = %s;",
                    (plato["stock_disponible"] - item.cantidad, plato["id"]),
                )
                precio_base = float(plato["precio_actual"])
                precio_unit = (
                    calcular_precio_con_oferta(precio_base, float(plato.get("descuento_porcentaje") or 0))
                    if plato.get("oferta_activa")
                    else round(precio_base, 2)
                )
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
                        "cantidad": item.cantidad,
                        "precio_unitario_snapshot": precio_unit,
                        "guarnicion_snapshot": guarnicion,
                        "subtotal_linea": subtotal_linea,
                        "notas_cliente": item.notas_cliente,
                    }
                )

            cur.execute(
                """
                INSERT INTO clientes (
                    identificador_dispositivo, nombre_completo, telefono, direccion_texto,
                    latitud, longitud, consentimiento_datos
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
                    cliente_id, turno_pedido, tipo_entrega, hora_deseada,
                    rango_estimado_texto, direccion_entrega, latitud_entrega,
                    longitud_entrega, zona_gps_valida, subtotal, costo_delivery, total_pagar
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
                        pedido_id, platillo_id, cantidad, precio_unitario_snapshot,
                        guarnicion_snapshot, subtotal_linea, notas_cliente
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
                VALUES (%s, 'cliente', 'crear_pedido', 'Pedido registrado pendiente de revisión admin');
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


@app.get("/pedidos/{pedido_id}")
def consultar_pedido_cliente(
    pedido_id: int,
    identificador_dispositivo: str = Query(..., min_length=6, max_length=100),
):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT
                    p.id, p.estado_actual, p.solicitud_cliente,
                    p.motivo_solicitud_cliente, p.total_pagar, p.turno_pedido,
                    p.tipo_entrega, p.direccion_entrega, p.rango_estimado_texto,
                    p.latitud_entrega, p.longitud_entrega,
                    c.nombre_completo, c.telefono
                FROM pedidos p
                JOIN clientes c ON c.id = p.cliente_id
                WHERE p.id = %s AND c.identificador_dispositivo = %s;
                """,
                (pedido_id, identificador_dispositivo),
            )
            pedido = cur.fetchone()
            if not pedido:
                raise HTTPException(
                    status_code=404,
                    detail="Pedido no encontrado para este dispositivo",
                )

    return {
        "pedido_id": pedido["id"],
        "estado_actual": pedido["estado_actual"],
        "solicitud_cliente": pedido["solicitud_cliente"],
        "motivo_solicitud_cliente": pedido["motivo_solicitud_cliente"],
        "total_pagar": float(pedido["total_pagar"]),
        "turno_pedido": pedido["turno_pedido"],
        "tipo_entrega": pedido["tipo_entrega"],
        "direccion_entrega": pedido["direccion_entrega"],
        "rango_estimado_texto": pedido["rango_estimado_texto"],
        "latitud_entrega": float(pedido["latitud_entrega"]) if pedido["latitud_entrega"] is not None else None,
        "longitud_entrega": float(pedido["longitud_entrega"]) if pedido["longitud_entrega"] is not None else None,
        "nombre_completo": pedido["nombre_completo"],
        "telefono": pedido["telefono"],
    }


@app.post("/pedidos/{pedido_id}/solicitud")
def registrar_solicitud_cliente(pedido_id: int, payload: SolicitudClientePedidoPayload):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT p.id, p.estado_actual
                FROM pedidos p
                JOIN clientes c ON c.id = p.cliente_id
                WHERE p.id = %s AND c.identificador_dispositivo = %s
                FOR UPDATE OF p;
                """,
                (pedido_id, payload.identificador_dispositivo),
            )
            pedido = cur.fetchone()
            if not pedido:
                raise HTTPException(
                    status_code=404,
                    detail="Pedido no encontrado para este dispositivo",
                )

            if pedido["estado_actual"] in ("finalizado", "cancelado"):
                raise HTTPException(
                    status_code=400,
                    detail=f"El pedido ya se encuentra en estado '{pedido['estado_actual']}'",
                )

            motivo_limpio = (payload.motivo or "").strip() or (
                "Cliente indica que ya recibió su pedido"
                if payload.solicitud == "solicitud_finalizar"
                else "Cliente solicita cancelar el pedido"
            )

            cur.execute(
                """
                UPDATE pedidos
                SET solicitud_cliente = %s,
                    motivo_solicitud_cliente = %s,
                    requiere_revision_admin = TRUE,
                    actualizado_en = NOW()
                WHERE id = %s
                RETURNING id, estado_actual, solicitud_cliente, motivo_solicitud_cliente;
                """,
                (payload.solicitud, motivo_limpio, pedido_id),
            )
            actualizado = cur.fetchone()

            cur.execute(
                """
                INSERT INTO eventos_pedido (pedido_id, actor, accion, detalle)
                VALUES (%s, 'cliente', %s, %s);
                """,
                (pedido_id, payload.solicitud, motivo_limpio),
            )
        conn.commit()

    return {
        "pedido_id": actualizado["id"],
        "estado_actual": actualizado["estado_actual"],
        "solicitud_cliente": actualizado["solicitud_cliente"],
        "motivo_solicitud_cliente": actualizado["motivo_solicitud_cliente"],
    }
