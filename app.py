from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse
from collections import defaultdict
import json
import sqlite3
import unicodedata

CARPETA = Path(__file__).resolve().parent
BASE_DATOS = CARPETA / "data" / "supermercados.sqlite"
ARCHIVO_HTML = CARPETA / "dashboard_supermercados_interactivo.html"
HOST = "127.0.0.1"
PUERTO = 8000


def normalizar(texto):
    """Normaliza etiquetas para comparar acentos y mayúsculas."""
    texto = unicodedata.normalize("NFKD", str(texto or ""))
    return "".join(c for c in texto if not unicodedata.combining(c)).strip().lower()


def cargar_datos():
    """Lee SQLite y prepara una fila mensual para cada período."""
    if not BASE_DATOS.exists():
        raise FileNotFoundError(f"No se encontró la base de datos: {BASE_DATOS}")

    with sqlite3.connect(BASE_DATOS) as conexion:
        conexion.row_factory = sqlite3.Row

        periodos = conexion.execute("""
            SELECT
                p.fecha,
                p.anio,
                p.mes,
                vg.ventas_corrientes_millones,
                vg.ventas_constantes_millones,
                vg.indice_desestacionalizada,
                vg.total_canales_miles_pesos,
                vg.total_medios_pago_miles_pesos
            FROM periodos AS p
            INNER JOIN ventas_generales AS vg
                ON vg.fecha = p.fecha
            ORDER BY p.fecha
        """).fetchall()

        filas_canales = conexion.execute("""
            SELECT fecha, canal, SUM(ventas_miles_pesos) AS total
            FROM canales_venta
            GROUP BY fecha, canal
        """).fetchall()

        filas_medios = conexion.execute("""
            SELECT fecha, medio, SUM(ventas_miles_pesos) AS total
            FROM medios_pago
            GROUP BY fecha, medio
        """).fetchall()

    canales = defaultdict(lambda: {"online": 0.0, "salon": 0.0})
    for fila in filas_canales:
        etiqueta = normalizar(fila["canal"])
        if etiqueta == "online":
            canales[fila["fecha"]]["online"] += float(fila["total"] or 0)
        elif etiqueta in ("salon", "presencial"):
            canales[fila["fecha"]]["salon"] += float(fila["total"] or 0)

    medios = defaultdict(lambda: {
        "credito": 0.0,
        "debito": 0.0,
        "efectivo": 0.0,
        "otros": 0.0,
    })

    for fila in filas_medios:
        etiqueta = normalizar(fila["medio"])
        if "credit" in etiqueta:
            clave = "credito"
        elif "debit" in etiqueta:
            clave = "debito"
        elif "efectivo" in etiqueta:
            clave = "efectivo"
        else:
            clave = "otros"
        medios[fila["fecha"]][clave] += float(fila["total"] or 0)

    resultado = []

    for fila in periodos:
        fecha = fila["fecha"]
        importe_canales = canales[fecha]
        importe_medios = medios[fecha]
        total_canales = importe_canales["online"] + importe_canales["salon"]
        total_medios = sum(importe_medios.values())

        def porcentaje(valor, total):
            return round((100 * valor / total), 6) if total else 0.0

        resultado.append({
            "fecha": fecha,
            "anio": int(fila["anio"]),
            "mes": int(fila["mes"]),
            # Este valor proviene de ventas_constantes_millones.
            # Se conserva el alias para mantener compatible el dashboard.
            "ventas_reales_millones": float(fila["ventas_constantes_millones"] or 0),
            "ventas_constantes_millones": float(fila["ventas_constantes_millones"] or 0),
            "ventas_corrientes_millones": float(fila["ventas_corrientes_millones"] or 0),
            "indice_real_desestacionalizado": float(fila["indice_desestacionalizada"] or 0),
            "total_canales_miles_pesos": float(fila["total_canales_miles_pesos"] or 0),
            "total_medios_pago_miles_pesos": float(fila["total_medios_pago_miles_pesos"] or 0),
            "online_miles": importe_canales["online"],
            "salon_miles": importe_canales["salon"],
            "porcentaje_online": porcentaje(importe_canales["online"], total_canales),
            "porcentaje_salon": porcentaje(importe_canales["salon"], total_canales),
            "credito_miles": importe_medios["credito"],
            "debito_miles": importe_medios["debito"],
            "efectivo_miles": importe_medios["efectivo"],
            "otros_miles": importe_medios["otros"],
            "porcentaje_credito": porcentaje(importe_medios["credito"], total_medios),
            "porcentaje_debito": porcentaje(importe_medios["debito"], total_medios),
            "porcentaje_efectivo": porcentaje(importe_medios["efectivo"], total_medios),
            "porcentaje_otros": porcentaje(importe_medios["otros"], total_medios),
        })

    return resultado


class DashboardHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(CARPETA), **kwargs)

    def do_GET(self):
        ruta = urlparse(self.path).path

        if ruta == "/api/data":
            try:
                datos = cargar_datos()
                contenido = json.dumps(datos, ensure_ascii=False).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(contenido)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(contenido)
            except Exception as error:
                contenido = json.dumps({"error": str(error)}, ensure_ascii=False).encode("utf-8")
                self.send_response(500)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(contenido)))
                self.end_headers()
                self.wfile.write(contenido)
            return

        if ruta == "/":
            self.path = "/dashboard_supermercados_interactivo.html"

        super().do_GET()


if __name__ == "__main__":
    if not ARCHIVO_HTML.exists():
        raise FileNotFoundError(
            "No se encontró dashboard_supermercados_interactivo.html "
            "en la carpeta principal del proyecto."
        )

    print("Dashboard conectado a SQLite.")
    print(f"Base de datos: {BASE_DATOS}")
    print(f"Abrí en Firefox: http://{HOST}:{PUERTO}")
    print("Para detener el servidor, presioná Ctrl + C.")

    servidor = ThreadingHTTPServer((HOST, PUERTO), DashboardHandler)
    try:
        servidor.serve_forever()
    except KeyboardInterrupt:
        print("\nServidor detenido.")
    finally:
        servidor.server_close()
