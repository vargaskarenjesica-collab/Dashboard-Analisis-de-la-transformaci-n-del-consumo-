
import csv
import sqlite3
from pathlib import Path
from datetime import datetime

# Rutas del proyecto
CARPETA = Path(__file__).resolve().parent
DATOS = CARPETA / "data"

ARCHIVO_CSV = DATOS / "ventas-totales-supermercados-2.csv"
BASE_DATOS = DATOS / "supermercados.sqlite"
BASE_TEMPORAL = DATOS / "supermercados_temporal.sqlite"


def convertir_numero(valor):
    """Convierte un valor del CSV en número decimal."""
    if valor is None or valor.strip() == "":
        return None
    return float(valor.strip().replace(",", "."))


def crear_base():

    if not ARCHIVO_CSV.exists():
        raise FileNotFoundError("No se encontró el CSV original.")

    if BASE_DATOS.exists() and BASE_DATOS.stat().st_size > 0:
        raise SystemExit(
            "La base de datos ya contiene información. "
            "No se sobrescribió."
        )

    # Leer CSV original
    with open(
        ARCHIVO_CSV,
        "r",
        encoding="utf-8-sig",
        newline=""
    ) as archivo:

        lector = csv.DictReader(archivo)
        filas = list(lector)

    if not filas:
        raise ValueError("El archivo CSV no contiene registros.")

    # Comprobar las columnas necesarias
    columnas_necesarias = [
        "indice_tiempo",
        "ventas_precios_corrientes",
        "ventas_precios_constantes",
        "ventas_precios_constantes_original",
        "ventas_precios_constantes_desestacionalizada",
        "ventas_precios_constantes_tendencia_ciclo",
        "ventas_totales_canal_venta",
        "salon_ventas",
        "canales_on_line",
        "ventas_totales_medio_pago",
        "efectivo",
        "tarjetas_debito",
        "tarjetas_credito",
        "otros_medios"
    ]

    faltantes = [
        campo for campo in columnas_necesarias
        if campo not in lector.fieldnames
    ]

    if faltantes:
        raise ValueError(f"Faltan columnas: {faltantes}")

    # Crear una base temporal para no dañar la original
    if BASE_TEMPORAL.exists():
        BASE_TEMPORAL.unlink()

    conexion = sqlite3.connect(BASE_TEMPORAL)
    conexion.execute("PRAGMA foreign_keys = ON")

    conexion.executescript("""
        CREATE TABLE periodos (
            fecha TEXT PRIMARY KEY,
            anio INTEGER NOT NULL,
            mes INTEGER NOT NULL
        );

        CREATE TABLE ventas_generales (
            fecha TEXT PRIMARY KEY,
            ventas_corrientes_millones REAL,
            ventas_constantes_millones REAL,
            indice_original REAL,
            indice_desestacionalizada REAL,
            indice_tendencia_ciclo REAL,
            total_canales_miles_pesos REAL,
            total_medios_pago_miles_pesos REAL,
            FOREIGN KEY (fecha) REFERENCES periodos(fecha)
        );

        CREATE TABLE canales_venta (
            fecha TEXT NOT NULL,
            canal TEXT NOT NULL
                CHECK (canal IN ('Salón', 'Online')),
            ventas_miles_pesos REAL,
            PRIMARY KEY (fecha, canal),
            FOREIGN KEY (fecha) REFERENCES periodos(fecha)
        );

        CREATE TABLE medios_pago (
            fecha TEXT NOT NULL,
            medio TEXT NOT NULL
                CHECK (medio IN ('Efectivo', 'Débito', 'Crédito', 'Otros')),
            ventas_miles_pesos REAL,
            PRIMARY KEY (fecha, medio),
            FOREIGN KEY (fecha) REFERENCES periodos(fecha)
        );

        CREATE INDEX idx_periodos_anio_mes
        ON periodos(anio, mes);
    """)

    # Importar los registros
    for fila in filas:

        fecha = fila["indice_tiempo"].strip()
        fecha_objeto = datetime.strptime(fecha, "%Y-%m-%d")

        anio = fecha_objeto.year
        mes = fecha_objeto.month

        # Tabla de períodos
        conexion.execute("""
            INSERT INTO periodos (fecha, anio, mes)
            VALUES (?, ?, ?)
        """, (fecha, anio, mes))

        # Tabla de ventas generales
        conexion.execute("""
            INSERT INTO ventas_generales (
                fecha,
                ventas_corrientes_millones,
                ventas_constantes_millones,
                indice_original,
                indice_desestacionalizada,
                indice_tendencia_ciclo,
                total_canales_miles_pesos,
                total_medios_pago_miles_pesos
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            fecha,
            convertir_numero(fila["ventas_precios_corrientes"]),
            convertir_numero(fila["ventas_precios_constantes"]),
            convertir_numero(fila["ventas_precios_constantes_original"]),
            convertir_numero(fila["ventas_precios_constantes_desestacionalizada"]),
            convertir_numero(fila["ventas_precios_constantes_tendencia_ciclo"]),
            convertir_numero(fila["ventas_totales_canal_venta"]),
            convertir_numero(fila["ventas_totales_medio_pago"])
        ))

        # Tabla de canales de venta
        canales = [
            ("Salón", fila["salon_ventas"]),
            ("Online", fila["canales_on_line"])
        ]

        conexion.executemany("""
            INSERT INTO canales_venta (
                fecha, canal, ventas_miles_pesos
            )
            VALUES (?, ?, ?)
        """, [
            (fecha, canal, convertir_numero(valor))
            for canal, valor in canales
        ])

        # Tabla de medios de pago
        medios = [
            ("Efectivo", fila["efectivo"]),
            ("Débito", fila["tarjetas_debito"]),
            ("Crédito", fila["tarjetas_credito"]),
            ("Otros", fila["otros_medios"])
        ]

        conexion.executemany("""
            INSERT INTO medios_pago (
                fecha, medio, ventas_miles_pesos
            )
            VALUES (?, ?, ?)
        """, [
            (fecha, medio, convertir_numero(valor))
            for medio, valor in medios
        ])

    conexion.commit()

    # Comprobar los registros cargados
    print("\nBASE DE DATOS CREADA")
    print("---------------------------")

    for tabla in [
        "periodos",
        "ventas_generales",
        "canales_venta",
        "medios_pago"
    ]:
        cantidad = conexion.execute(
            f"SELECT COUNT(*) FROM {tabla}"
        ).fetchone()[0]

        print(f"{tabla}: {cantidad} registros")

    fechas = conexion.execute("""
        SELECT MIN(fecha), MAX(fecha)
        FROM periodos
    """).fetchone()

    print("Primera fecha:", fechas[0])
    print("Última fecha:", fechas[1])

    conexion.close()

    # Reemplazar únicamente la base vacía
    if BASE_DATOS.exists():
        BASE_DATOS.unlink()

    BASE_TEMPORAL.replace(BASE_DATOS)

    print("\n¡Importación finalizada correctamente!")
    print("Base guardada en:", BASE_DATOS)


if __name__ == "__main__":
    crear_base()
