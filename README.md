# Proyecto Integrador — Bases de Datos I
## Transformación del consumo en supermercados argentinos

Proyecto de análisis de ventas mensuales de supermercados argentinos con SQLite, Python, HTML, CSS y JavaScript.

## Estructura depurada

- `app.py`: servidor local y API de lectura para el dashboard.
- `crear_base.py`: crea la base SQLite a partir del CSV.
- `dashboard_supermercados_interactivo.html`: versión local del dashboard; obtiene los datos principales desde `/api/data`.
- `sql-explorer.js` y `sql-explorer.css`: explorador SQL, tablas, gráficos y lectura descriptiva de resultados.
- `index.html`: versión estática para GitHub Pages, sincronizada con el explorador SQL actualizado.
- `data/supermercados.sqlite`: base de datos utilizada por el dashboard y el explorador SQL.
- `data/ventas-totales-supermercados-2.csv`: archivo fuente para reconstruir la base.

La carpeta `.git` se conserva para mantener el vínculo con el repositorio de GitHub.

## Ejecutar en la computadora

1. Abrir una terminal dentro de esta carpeta.
2. Ejecutar `python3 app.py`.
3. Abrir Firefox en `http://127.0.0.1:8000`.
4. Para detener el servidor, volver a la terminal y presionar `Ctrl + C`.

La dirección `127.0.0.1` funciona únicamente en la computadora donde se ejecuta el servidor.

## Publicación en GitHub Pages

La página pública utiliza `index.html`. Para que el dashboard y el explorador SQL funcionen, el repositorio debe publicar también `sql-explorer.js`, `sql-explorer.css` y `data/supermercados.sqlite`.

En GitHub: **Settings → Pages → Deploy from a branch → main → /(root) → Save**. Esperar a que finalice el despliegue.

## Cobertura de esta versión

La base contiene 117 períodos mensuales, desde enero de 2017 hasta septiembre de 2026. El año 2026 todavía es parcial.

## Actualizar los datos en el futuro

1. Guardar una copia de seguridad de `data/supermercados.sqlite`.
2. Reemplazar `data/ventas-totales-supermercados-2.csv` por el CSV oficial actualizado.
3. Renombrar o mover la base anterior, porque `crear_base.py` evita sobrescribir una base existente.
4. Ejecutar `python3 crear_base.py` para reconstruir `data/supermercados.sqlite`.
5. Reiniciar `python3 app.py` y comprobar el dashboard.
6. Si se publica en GitHub Pages, actualizar también los datos incorporados en `index.html` antes de hacer `git push`.

El explorador SQL es de solo lectura: admite consultas `SELECT` y `WITH`; no permite modificar ni borrar datos.
