(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  if (!$("sql-lab")) return;

  let db = null;
  let lastRows = [];
  let lastColumns = [];
  let exampleIndex = 0;

  const examples = [
    `SELECT
       p.anio,
       SUM(vg.ventas_constantes_millones) AS ventas_reales_millones
     FROM ventas_generales AS vg
     JOIN periodos AS p ON p.fecha = vg.fecha
     GROUP BY p.anio
     ORDER BY p.anio;`,

    `SELECT
       medio,
       ROUND(SUM(ventas_miles_pesos), 2) AS total_pesos
     FROM medios_pago
     GROUP BY medio
     ORDER BY total_pesos DESC;`,

    `SELECT
       p.fecha,
       ROUND(
         100.0 * SUM(
           CASE WHEN canal = 'Online' THEN ventas_miles_pesos ELSE 0 END
         ) / SUM(ventas_miles_pesos),
         2
       ) AS participacion_online
     FROM canales_venta AS c
     JOIN periodos AS p ON p.fecha = c.fecha
     GROUP BY p.fecha
     ORDER BY p.fecha;`,

    `SELECT
       p.anio,
       p.mes,
       vg.ventas_constantes_millones,
       vg.indice_desestacionalizada
     FROM ventas_generales AS vg
     JOIN periodos AS p ON p.fecha = vg.fecha
     WHERE p.anio >= 2020
     ORDER BY p.fecha;`
  ];

  const dimensionPattern =
    /(^|_)(fecha|anio|año|mes|periodo|date|year|month|canal|medio|categoria|categoría|grupo|articulo|artículo|producto|region|provincia|tipo|nombre|label)(_|$)/i;

  function setStatus(message, isError = false) {
    $("sql-status").textContent = message;
    $("sql-status").className = "sql-status" + (isError ? " sql-error" : "");
  }

  function formatNumber(value, digits = 2) {
    return Number(value).toLocaleString("es-AR", {
      maximumFractionDigits: digits
    });
  }

  function formatValue(value, columnName = "") {
  if (value == null) return "—";

  if (
    /^(anio|año|year)$/i.test(columnName) &&
    Number.isInteger(Number(value))
  ) {
    return String(Number(value));
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return formatNumber(value);
  }

  return String(value);
}

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[character]));
  }

  function getColumnRoles(rows, columns) {
    const numericIndexes = columns
      .map((name, index) => ({ name, index }))
      .filter(({ index }) =>
        rows.some((row) => typeof row[index] === "number" && Number.isFinite(row[index]))
      )
      .map(({ index }) => index);

    const labelIndex = columns.findIndex((name, index) =>
      dimensionPattern.test(name) || !numericIndexes.includes(index)
    );

    const metricIndexes = numericIndexes.filter(
      (index) => !dimensionPattern.test(columns[index])
    );

    return { labelIndex, metricIndexes };
  }

  function isTemporalColumn(columnName, labels) {
    const temporalName = /fecha|periodo|anio|año|year|date/i.test(columnName || "");
    if (temporalName) return true;

    if (!labels.length) return false;
    const matching = labels.filter((label) =>
      /^\d{4}([-/]\d{1,2})?([-/]\d{1,2})?$/.test(String(label).trim())
    ).length;

    return matching / labels.length >= 0.6;
  }

  function buildAnalysis(rows, columns) {
    if (!rows.length) return "";

    const { labelIndex, metricIndexes } = getColumnRoles(rows, columns);
    const labels = labelIndex >= 0
      ? rows.map((row, index) => String(row[labelIndex] ?? `Fila ${index + 1}`))
      : rows.map((_, index) => `Fila ${index + 1}`);

    const temporal = labelIndex >= 0 &&
      isTemporalColumn(columns[labelIndex], labels);

    const observations = [
      `La consulta devolvió ${rows.length.toLocaleString("es-AR")} filas y ${columns.length} columnas.`
    ];

    if (!metricIndexes.length) {
      observations.push(
        "No se identificó una columna numérica de medición para calcular máximos, mínimos o tendencias. Podés incluir una suma, un promedio o una medida en el SELECT."
      );
    } else {
      metricIndexes.slice(0, 4).forEach((metricIndex) => {
        const metricName = columns[metricIndex];
        const values = rows
          .map((row, index) => ({
            value: row[metricIndex],
            label: labels[index],
            index
          }))
          .filter((item) =>
            typeof item.value === "number" && Number.isFinite(item.value)
          );

        if (!values.length) return;

        const minimum = values.reduce((best, item) =>
          item.value < best.value ? item : best
        );
        const maximum = values.reduce((best, item) =>
          item.value > best.value ? item : best
        );
        const average = values.reduce((sum, item) => sum + item.value, 0) / values.length;

        if (temporal && values.length >= 2) {
          const first = values[0];
          const last = values[values.length - 1];
          const difference = last.value - first.value;
          const relativeChange = first.value !== 0
            ? (difference / Math.abs(first.value)) * 100
            : null;
          const direction = difference > 0
            ? "aumentó"
            : difference < 0
              ? "disminuyó"
              : "se mantuvo sin cambios";

          let trendText =
            `En el orden devuelto por la consulta, ${escapeHtml(metricName)} ${direction}: pasó de ${formatNumber(first.value)} (${escapeHtml(first.label)}) a ${formatNumber(last.value)} (${escapeHtml(last.label)}).`;

          if (relativeChange !== null && Number.isFinite(relativeChange)) {
            trendText += ` La variación relativa fue ${relativeChange > 0 ? "+" : ""}${formatNumber(relativeChange)}%.`;
          }

          observations.push(trendText);
          observations.push(
            `El máximo de ${escapeHtml(metricName)} fue ${formatNumber(maximum.value)} (${escapeHtml(maximum.label)}) y el mínimo fue ${formatNumber(minimum.value)} (${escapeHtml(minimum.label)}).`
          );
        } else if (labelIndex >= 0) {
          observations.push(
            `Para ${escapeHtml(metricName)}, el valor más alto corresponde a ${escapeHtml(maximum.label)} (${formatNumber(maximum.value)}) y el más bajo a ${escapeHtml(minimum.label)} (${formatNumber(minimum.value)}). El promedio de los registros es ${formatNumber(average)}.`
          );
        } else if (values.length === 1) {
          observations.push(
            `El resultado de ${escapeHtml(metricName)} es ${formatNumber(values[0].value)}.`
          );
        } else {
          observations.push(
            `${escapeHtml(metricName)}: máximo ${formatNumber(maximum.value)}, mínimo ${formatNumber(minimum.value)} y promedio ${formatNumber(average)}.`
          );
        }
      });

      if (metricIndexes.length > 4) {
        observations.push("La lectura automática resume las primeras cuatro columnas numéricas; la tabla conserva todos los campos.");
      }
    }

    return `
      <section class="sql-analysis" aria-live="polite">
        <div class="sql-analysis-head">
          <div>
            <strong>Lectura descriptiva de los resultados</strong>
            <div class="sql-muted">Resumen calculado a partir de las filas devueltas por SQLite</div>
          </div>
          <span class="sql-analysis-tag">Análisis automático</span>
        </div>
        <ul class="sql-analysis-list">
          ${observations.map((item) => `<li>${item}</li>`).join("")}
        </ul>
        <p class="sql-analysis-note">
          Esta lectura describe patrones presentes en el resultado. No demuestra causas ni permite atribuir los cambios a factores que la consulta no haya analizado.
        </p>
      </section>
    `;
  }

  function downloadCsv() {
    if (!lastRows.length) return;

    const quote = (value) =>
      '"' + String(value ?? "").replace(/"/g, '""') + '"';

    const content = [
      lastColumns.map(quote).join(","),
      ...lastRows.map((row) => row.map(quote).join(","))
    ].join("\r\n");

    const blob = new Blob(["\ufeff" + content], {
      type: "text/csv;charset=utf-8"
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = "resultado_consulta_sql.csv";
    link.click();

    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function drawChart(rows, columns, visualization) {
    const { labelIndex, metricIndexes } = getColumnRoles(rows, columns);

    if (!metricIndexes.length || !rows.length) {
      return '<p class="sql-muted">No se identificaron columnas numéricas de medición para graficar. La tabla sigue disponible.</p>';
    }

    const labels = labelIndex >= 0
      ? rows.map((row, index) => String(row[labelIndex] ?? `Fila ${index + 1}`))
      : rows.map((_, index) => String(index + 1));

    let type = visualization;
    if (type === "auto") {
      type = labelIndex >= 0 && isTemporalColumn(columns[labelIndex], labels)
        ? "line"
        : rows.length <= 6
          ? "donut"
          : "bar";
    }

    let selectedMetrics = metricIndexes.slice(0, type === "donut" ? 1 : 3);
    if (type === "donut") selectedMetrics = selectedMetrics.slice(0, 1);

    const width = 640;
    const height = 260;
    const left = 55;
    const right = 20;
    const top = 20;
    const bottom = 55;
    const allValues = rows.flatMap((row) =>
      selectedMetrics.map((index) => Number(row[index]) || 0)
    );
    const maximum = Math.max(1, ...allValues);
    const minimum = Math.min(0, ...allValues);
    const range = Math.max(1, maximum - minimum);
    const y = (value) =>
      height - bottom - ((height - top - bottom) * (value - minimum)) / range;

    let svg = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Gráfico generado desde la consulta SQL">`;

    for (let grid = 0; grid <= 4; grid += 1) {
      const gridY = top + ((height - top - bottom) * grid) / 4;
      svg += `<line class="grid" x1="${left}" x2="${width - right}" y1="${gridY}" y2="${gridY}"/>`;
    }

    const palette = ["#2dd4bf", "#38bdf8", "#a78bfa", "#fb923c"];

    if (type === "line") {
      selectedMetrics.forEach((metricIndex, seriesIndex) => {
        const points = rows.map((row, rowIndex) => {
          const x = left + ((width - left - right) *
            (rows.length === 1 ? 0.5 : rowIndex / (rows.length - 1)));
          return `${x},${y(Number(row[metricIndex]) || 0)}`;
        }).join(" ");

        svg += `<polyline fill="none" stroke="${palette[seriesIndex]}" stroke-width="3" points="${points}"/>`;
      });
    } else if (type === "donut") {
      const values = rows.map((row) => Math.max(0, Number(row[selectedMetrics[0]]) || 0));
      const total = values.reduce((sum, value) => sum + value, 0) || 1;
      const circumference = 2 * Math.PI * 72;
      let offset = 0;

      values.forEach((value, index) => {
        const dash = (circumference * value) / total;
        svg += `
          <circle cx="180" cy="125" r="72" fill="none"
            stroke="${palette[index % palette.length]}"
            stroke-width="32"
            stroke-dasharray="${dash} ${circumference - dash}"
            stroke-dashoffset="${-offset}"
            transform="rotate(-90 180 125)">
            <title>${escapeHtml(labels[index])}: ${formatNumber(value)}</title>
          </circle>`;
        offset += dash;
      });
    } else {
      const slot = (width - left - right) / Math.max(rows.length, 1);
      const barWidth = Math.max(3, (slot * 0.72) / selectedMetrics.length);

      rows.forEach((row, rowIndex) => {
        selectedMetrics.forEach((metricIndex, seriesIndex) => {
          const value = Number(row[metricIndex]) || 0;
          const x = left + rowIndex * slot + slot * 0.14 + seriesIndex * barWidth;
          const zeroY = y(0);
          const valueY = y(value);
          const rectY = Math.min(zeroY, valueY);
          const rectHeight = Math.max(1, Math.abs(zeroY - valueY));

          svg += `
            <rect x="${x}" y="${rectY}" width="${barWidth * 0.88}"
              height="${rectHeight}" rx="3" fill="${palette[seriesIndex]}">
              <title>${escapeHtml(labels[rowIndex])} · ${escapeHtml(columns[metricIndex])}: ${formatNumber(value)}</title>
            </rect>`;
        });
      });
    }

    const labelStep = Math.max(1, Math.ceil(labels.length / 8));
    labels.forEach((label, index) => {
      if (index % labelStep !== 0) return;

      const x = left + ((width - left - right) *
        (labels.length === 1 ? 0.5 : index / (labels.length - 1)));

      svg += `<text x="${x}" y="${height - 20}" text-anchor="middle">${escapeHtml(label.slice(0, 13))}</text>`;
    });

    svg += "</svg>";
    svg += `<div class="sql-muted">${selectedMetrics.map((index) => escapeHtml(columns[index])).join(" · ")}</div>`;

    return svg;
  }

  function renderResults(rows, columns) {
    lastRows = rows;
    lastColumns = columns;
    $("sql-csv").disabled = rows.length === 0;

    const table = `
      <div class="sql-card">
        <div class="sql-muted sql-table-summary">
          ${rows.length.toLocaleString("es-AR")} filas · ${columns.length} columnas
        </div>
        <div class="sql-table-wrap">
          <table class="sql-table">
            <thead>
              <tr>${columns.map((column) => `<th>${escapeHtml(column)}</th>`).join("")}</tr>
            </thead>
            <tbody>
              ${rows.slice(0, 500).map((row) => `
                <tr>${row.map((value, index) => `<td>${escapeHtml(formatValue(value, columns[index]))}</td>`).join("")}</tr>
              `).join("")}
            </tbody>
          </table>
        </div>
        ${rows.length > 500
          ? '<p class="sql-muted">Se muestran las primeras 500 filas; la exportación incluye todas.</p>'
          : ""}
      </div>
    `;

    const visualization = $("sql-viz").value;
    const chart = visualization === "table"
      ? ""
      : drawChart(rows, columns, visualization);

    $("sql-output").innerHTML = `
      <div class="sql-results">
        ${table}
        ${chart
          ? `<div class="sql-card sql-chart"><strong>Visualización</strong>${chart}</div>`
          : ""}
      </div>
      ${buildAnalysis(rows, columns)}
    `;
  }

  function validateReadOnlyQuery(query) {
    const withoutComments = query
      .replace(/--[^\n]*/g, "")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .trim();

    const withoutStrings = withoutComments
      .replace(/'(?:''|[^'])*'/g, "''")
      .replace(/"(?:\"\"|[^"])*"/g, '""');

    const withoutFinalSemicolon = withoutStrings.replace(/;\s*$/, "");

    if (!/^(SELECT|WITH)\b/i.test(withoutComments)) {
      return "Por seguridad, solo se permiten consultas SELECT o WITH de lectura.";
    }

    if (withoutFinalSemicolon.includes(";")) {
      return "Ejecutá una sola consulta por vez.";
    }

    if (/\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE|PRAGMA|ATTACH|DETACH|VACUUM|REINDEX)\b/i.test(withoutStrings)) {
      return "La consulta contiene una instrucción no permitida. El explorador es de solo lectura.";
    }

    return "";
  }

  function runQuery() {
    if (!db) {
      setStatus("La base SQLite todavía se está cargando.");
      return;
    }

    const query = $("sql-query").value.trim();
    const validationMessage = validateReadOnlyQuery(query);

    if (validationMessage) {
      setStatus(validationMessage, true);
      return;
    }

    try {
      const result = db.exec(query);

      if (!result.length) {
        lastRows = [];
        lastColumns = [];
        $("sql-output").innerHTML = "";
        $("sql-csv").disabled = true;
        setStatus("Consulta ejecutada. No devolvió filas.");
        return;
      }

      const firstResult = result[0];
      const rows = firstResult.values.map((row) => row.slice());

      renderResults(rows, firstResult.columns);
      setStatus(`Consulta ejecutada correctamente · ${rows.length.toLocaleString("es-AR")} filas devueltas.`);
    } catch (error) {
      setStatus(`Error SQL: ${error.message}`, true);
    }
  }

  async function initializeDatabase() {
    try {
      const script = document.createElement("script");
      script.src = "https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/sql-wasm.js";

      script.onload = async () => {
        try {
          const SQL = await initSqlJs({
            locateFile: (file) =>
              `https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/${file}`
          });

          const candidates = [
            "./data/supermercados.sqlite",
            "data/supermercados.sqlite"
          ];

          let response = null;
          for (const url of candidates) {
            response = await fetch(url, { cache: "no-store" });
            if (response.ok) break;
          }

          if (!response || !response.ok) {
            throw new Error("No se encontró data/supermercados.sqlite.");
          }

          const databaseBytes = new Uint8Array(await response.arrayBuffer());
          db = new SQL.Database(databaseBytes);
          db.run("PRAGMA query_only = ON;");

          $("sql-db-status").textContent = "SQLite conectada · modo solo lectura";
          runQuery();
        } catch (error) {
          $("sql-db-status").textContent = "No se pudo cargar SQLite";
          setStatus(error.message, true);
        }
      };

      script.onerror = () => {
        $("sql-db-status").textContent = "Error al cargar el motor SQL";
        setStatus("No se pudo descargar sql.js. Revisá la conexión a Internet.", true);
      };

      document.head.appendChild(script);
    } catch (error) {
      setStatus(error.message, true);
    }
  }

  $("sql-run").addEventListener("click", runQuery);
  $("sql-csv").addEventListener("click", downloadCsv);

  $("sql-example").addEventListener("click", () => {
    $("sql-query").value = examples[exampleIndex % examples.length];
    exampleIndex += 1;
    $("sql-viz").value = "auto";
    runQuery();
  });

  $("sql-viz").addEventListener("change", () => {
    if (lastRows.length) renderResults(lastRows, lastColumns);
  });

  $("sql-query").addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      runQuery();
    }
  });

  initializeDatabase();
})();
