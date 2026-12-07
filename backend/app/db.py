import math
import os
import psycopg
from psycopg.rows import dict_row
from dotenv import load_dotenv

load_dotenv()

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql://asados_user:asados_pass@localhost:5432/asados_guardado",
)


def get_connection():
    return psycopg.connect(DATABASE_URL, row_factory=dict_row)


def calcular_distancia_metros(
    lat1: float, lon1: float, lat2: float, lon2: float
) -> float:
    radio_tierra_m = 6371000.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)

    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return round(radio_tierra_m * c, 2)
