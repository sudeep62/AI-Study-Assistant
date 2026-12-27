const API_BASE = window.location.port === "8000" ? "" : "http://127.0.0.1:8000";
const chartInstances = new Map();
let topicAnalysisState = { rows: [], frequency: [], metadata: {} };

function maybeSetDefaultReportSubject() {
    const subjectElement = document.querySelector("#reportSubject");
    if (!subjectElement) return;
    try {
        const history = JSON.parse(localStorage.getItem("pyqHistory") || "[]");
        const latestSubject = history.find(item => item.subject)?.subject;
        subjectElement.textContent = latestSubject || "No subject analyzed yet";
    } catch (error) {
        subjectElement.textContent = "No subject analyzed yet";
    }
}

function setStatus(message, isError = false) {
    const statusEl = document.querySelector("#csvStatus");
    if (!statusEl) return;
    statusEl.textContent = message;
    statusEl.classList.toggle("error", isError);
}

function toTitleCase(value) {
    return String(value || "").replace(/\s+/g, " ").trim() || "Other";
}

function canonicalTopicName(value) {
    const text = String(value || "").trim();
    return text ? text.replace(/\s+/g, " ") : "Other";
}

function normalizeRowQuestion(row) {
    return String(row.Question || row.question || row["Question "] || "").trim();
}

function csvRecords(text) {
    const rows = [];
    let row = [];
    let value = "";
    let quoted = false;

    for (let index = 0; index < text.length; index++) {
        const character = text[index];
        if (character === '"' && text[index + 1] === '"' && quoted) {
            value += '"';
            index += 1;
        } else if (character === '"') {
            quoted = !quoted;
        } else if (character === "," && !quoted) {
            row.push(value);
            value = "";
        } else if ((character === "\n" || character === "\r") && !quoted) {
            if (character === "\r" && text[index + 1] === "\n") index += 1;
            row.push(value);
            if (row.some(cell => cell.trim())) rows.push(row);
            row = [];
            value = "";
        } else {
            value += character;
        }
    }

    if (value || row.length) {
        row.push(value);
        rows.push(row);
    }

    if (rows.length < 2) return [];

    const headers = rows[0].map(header => {
        const cleanHeader = (header || "").replace(/^\uFEFF/, "").trim();
        const key = cleanHeader.toLowerCase().replace(/[ ._-]/g, "");
        const mapping = {
            question: "Question",
            rep: "Rep.",
            marks: "Marks",
            year: "Year",
            srno: "Sr. No."
        };
        return mapping[key] || cleanHeader;
    });

    return rows.slice(1).map(cells => {
        const object = {};
        headers.forEach((header, index) => {
            object[header] = (cells[index] || "").trim();
        });
        return object;
    });
}

function frequencyData(rows) {
    const map = new Map();
    for (const row of rows) {
        const topic = canonicalTopicName(row["Normalized Topic"] || row.NormalizedTopic || row.Topic || row["Topic "] || "Other");
        if (!topic) continue;
        map.set(topic, (map.get(topic) || 0) + 1);
    }
    return [...map.entries()]
        .map(([name, value]) => ({ name, value }))
        .sort((left, right) => right.value - left.value || left.name.localeCompare(right.name));
}

function summarizeTopicData(rows) {
    const totals = frequencyData(rows);
    const totalQuestions = rows.length || 0;
    const uniqueTopics = totals.length;
    const mostFrequent = totals[0] ? totals[0].name : "-";

    document.querySelector("#totalQuestions").textContent = totalQuestions;
    document.querySelector("#uniqueTopics").textContent = uniqueTopics;
    document.querySelector("#mostFrequentTopic").textContent = mostFrequent;
}

function pickTopTopics(rows, topN = null) {
    const data = frequencyData(rows);
    if (!topN || topN === "all") return data;
    return data.slice(0, Number(topN));
}

function buildBarData(rows, topN) {
    const data = pickTopTopics(rows, topN);
    if (!data.length) return [];
    return data.map(item => ({ name: item.name, value: item.value }));
}

function buildPieData(rows, topN) {
    const data = pickTopTopics(rows, topN);
    if (!data.length) return [];

    const colors = ["#2563eb", "#14b8a6", "#f59e0b", "#e8784b", "#7c5cff", "#22c55e", "#f43f5e", "#0ea5e9"];
    if (data.length <= 5) {
        return data.map((item, index) => ({ name: item.name, value: item.value, color: colors[index % colors.length] }));
    }

    const otherValue = data.slice(5).reduce((total, item) => total + item.value, 0);
    return [
        ...data.slice(0, 5).map((item, index) => ({ name: item.name, value: item.value, color: colors[index % colors.length] })),
        { name: "Other", value: otherValue, color: "#94a3b8" }
    ];
}

function buildLineData(rows, selectedTopics) {
    const sessionOrder = [...new Set(rows.map(row => String(row.Year || row.year || "Unknown")).filter(Boolean))].sort((a, b) => {
        const left = Number(String(a).match(/(19|20)\d{2}/)?.[0] || 0);
        const right = Number(String(b).match(/(19|20)\d{2}/)?.[0] || 0);
        return left - right;
    });

    const topics = selectedTopics.length ? selectedTopics : (topicAnalysisState.frequency.slice(0, 5).map(item => item.Topic || item.name));
    const datasets = topics.map((topic, index) => {
        const values = sessionOrder.map(session => {
            const count = rows.filter(row => (row["Normalized Topic"] || row.NormalizedTopic || row.Topic || "") === topic && String(row.Year || row.year || "") === session).length;
            return count;
        });
        return {
            label: topic,
            data: values,
            borderColor: ["#2563eb", "#14b8a6", "#f59e0b", "#7c5cff", "#f43f5e", "#0ea5e9"][index % 6],
            backgroundColor: "rgba(37, 99, 235, 0.12)",
            borderWidth: 2,
            fill: false,
            tension: 0.2
        };
    });
    return { labels: sessionOrder, datasets };
}

function buildScatterSeries(rows) {
    const sorted = frequencyData(rows)
        .map((item, index) => ({ x: index + 1, y: item.value, label: item.name }))
        .sort((left, right) => left.y - right.y);
    return {
        datasets: [{
            label: "Topic frequency",
            data: sorted.map(point => ({ x: point.x, y: point.y, label: point.label })),
            backgroundColor: "#2563eb",
            borderColor: "#1d4ed8",
            pointRadius: 6,
            pointHoverRadius: 7
        }]
    };
}

function renderChart(type, rows) {
    const topNValue = document.querySelector("#topNFilter")?.value || "all";
    const chartType = type || document.querySelector("#chartType")?.value || "all";
    const showAllCharts = chartType === "all";

    const barCanvas = document.querySelector("#barChart");
    const pieCanvas = document.querySelector("#pieChart");
    const scatterCanvas = document.querySelector("#scatterChart");
    const lineCanvas = document.querySelector("#lineChart");
    const panelMap = {
        bar: document.querySelector("#barChart")?.closest(".chart"),
        pie: document.querySelector("#pieChart")?.closest(".chart"),
        point: document.querySelector("#scatterChart")?.closest(".chart"),
        line: document.querySelector("#lineChart")?.closest(".chart")
    };

    Object.values(panelMap).forEach(panel => {
        if (panel) panel.hidden = !showAllCharts && panel !== panelMap[chartType];
    });

    if (showAllCharts) {
        Object.values(panelMap).forEach(panel => {
            if (panel) panel.hidden = false;
        });
    }

    const visiblePanel = showAllCharts ? document.querySelector("#charts") : panelMap[chartType];

    if (chartInstances.has("bar")) chartInstances.get("bar")?.destroy();
    if (chartInstances.has("pie")) chartInstances.get("pie")?.destroy();
    if (chartInstances.has("point")) chartInstances.get("point")?.destroy();
    if (chartInstances.has("line")) chartInstances.get("line")?.destroy();
    chartInstances.clear();

        if (showAllCharts || chartType === "bar") {
            if (barCanvas) {
        const data = buildBarData(rows, topNValue);
        chartInstances.set("bar", new Chart(barCanvas, {
            type: "bar",
            data: {
                labels: data.map(item => item.name),
                datasets: [{
                    label: "Questions",
                    data: data.map(item => item.value),
                    backgroundColor: "#2563eb",
                    borderRadius: 8
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false }, tooltip: { callbacks: { label: context => `${context.label}: ${context.parsed.y}` } } },
                scales: {
                    y: { beginAtZero: true, title: { display: true, text: "Question count" } },
                    x: { ticks: { maxRotation: 45, minRotation: 30 } }
                }
            }
        }));
      }
    }

    if (showAllCharts || chartType === "pie") {
      if (pieCanvas) {
        const data = buildPieData(rows, topNValue);
        chartInstances.set("pie", new Chart(pieCanvas, {
            type: "pie",
            data: {
                labels: data.map(item => item.name),
                datasets: [{
                    data: data.map(item => item.value),
                    backgroundColor: data.map(item => item.color || "#2563eb")
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { position: "bottom" }, tooltip: { callbacks: { label: context => `${context.label}: ${context.parsed}%` } } }
            }
        }));
      }
    }

    if (showAllCharts || chartType === "point") {
      if (scatterCanvas) {
        const data = buildScatterSeries(rows);
        chartInstances.set("point", new Chart(scatterCanvas, {
            type: "scatter",
            data,
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        callbacks: { label: context => `${context.raw.label}: ${context.raw.y} questions` }
                    }
                },
                scales: {
                    x: { type: "linear", position: "bottom", title: { display: true, text: "Topic rank" }, min: 0.5, ticks: { stepSize: 1 } },
                    y: { title: { display: true, text: "Question count" }, beginAtZero: true }
                }
            }
        }));
            }
    }

        if (showAllCharts || chartType === "line") {
            if (lineCanvas) {
        const selector = document.querySelector("#lineTopicSelector");
        const selectedTopics = selector ? Array.from(selector.selectedOptions).map(option => option.value) : [];
        const data = buildLineData(rows, selectedTopics);
        chartInstances.set("line", new Chart(lineCanvas, {
            type: "line",
            data,
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { position: "bottom" } },
                scales: {
                    x: { title: { display: true, text: "Exam session" } },
                    y: { beginAtZero: true, title: { display: true, text: "Question count" } }
                }
            }
        }));
      }
    }

    if (visiblePanel) {
        visiblePanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
}

async function refreshAnalysis(file) {
    if (!file) return;
    setStatus("Reading CSV and extracting topics...");
    try {
        const csvText = await file.text();
        const rows = csvRecords(csvText);
        if (!rows.length) throw new Error("No data rows found in the CSV file.");

        const response = await fetch(`${API_BASE}/api/extract-topics`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ csv_text: csvText })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Topic analysis could not complete.");

        const processedRows = Array.isArray(data.rows) ? data.rows : rows.map(row => ({ ...row, "Topic": "Other", "Normalized Topic": "Other" }));
        const frequency = Array.isArray(data.frequency) ? data.frequency : [];
        topicAnalysisState = { rows: processedRows, frequency, metadata: data.metadata || {} };

        document.querySelector("#graphOptions").hidden = false;
        setupLineSelector(processedRows);
        summarizeTopicData(processedRows);
        renderChart(document.querySelector("#chartType")?.value || "all", processedRows);
        setStatus(`${processedRows.length} question rows processed successfully from ${file.name}.`);
    } catch (error) {
        topicAnalysisState = { rows: [], frequency: [], metadata: {} };
        document.querySelector("#graphOptions").hidden = true;
        setStatus(error.message || "Could not analyze this CSV file.", true);
    }
}

function setupLineSelector(rows) {
    const selector = document.querySelector("#lineTopicSelector");
    if (!selector) return;

    const topics = Array.from(new Set((rows || []).map(row => canonicalTopicName(row["Normalized Topic"] || row.NormalizedTopic || row.Topic || "Other")))).sort();
    selector.innerHTML = topics.map(topic => `<option value="${topic}">${topic}</option>`).join("") || '<option value="Other">Other</option>';
    const selected = topics.slice(0, Math.min(4, topics.length));
    Array.from(selector.options).forEach(option => {
        option.selected = selected.includes(option.value);
    });
}

function exportCsv(filename, rows) {
    const header = Object.keys(rows[0] || {}).filter(key => key !== "");
    const lines = [header.join(",")];
    rows.forEach(row => {
        const values = header.map(key => `"${String(row[key] || "").replace(/"/g, '""')}"`);
        lines.push(values.join(","));
    });
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    URL.revokeObjectURL(link.href);
}

function bindEvents() {
    document.querySelector("#csvUpload")?.addEventListener("change", async (event) => {
        const file = event.target.files[0];
        if (!file) return;
        await refreshAnalysis(file);
    });

    document.querySelector("#generateGraphs")?.addEventListener("click", () => {
        if (!topicAnalysisState.rows.length) {
            setStatus("Upload a CSV first to generate charts.", true);
            return;
        }
        setupLineSelector(topicAnalysisState.rows);
        renderChart(document.querySelector("#chartType")?.value || "bar", topicAnalysisState.rows);
        setStatus(`Charts refreshed for ${topicAnalysisState.rows.length} rows.`);
    });

    document.querySelector("#chartType")?.addEventListener("change", () => {
        if (!topicAnalysisState.rows.length) return;
        renderChart(document.querySelector("#chartType").value, topicAnalysisState.rows);
    });

    document.querySelector("#topNFilter")?.addEventListener("change", () => {
        if (!topicAnalysisState.rows.length) return;
        renderChart(document.querySelector("#chartType").value, topicAnalysisState.rows);
    });

    document.querySelector("#lineTopicSelector")?.addEventListener("change", () => {
        if (!topicAnalysisState.rows.length) return;
        renderChart(document.querySelector("#chartType")?.value || "all", topicAnalysisState.rows);
    });

    document.querySelector("#downloadProcessedCsv")?.addEventListener("click", () => {
        if (!topicAnalysisState.rows.length) {
            setStatus("Upload a CSV first before downloading.", true);
            return;
        }
        const rows = topicAnalysisState.rows.map(row => ({ ...row }));
        exportCsv("Processed_PYQ_Topics.csv", rows);
    });

    document.querySelector("#downloadFrequencyCsv")?.addEventListener("click", () => {
        if (!topicAnalysisState.rows.length) {
            setStatus("Upload a CSV first before downloading.", true);
            return;
        }
        const rows = frequencyData(topicAnalysisState.rows).map(item => ({ Topic: item.name, Frequency: item.value }));
        exportCsv("Topic_Frequency.csv", rows);
    });

    document.querySelectorAll(".export-button").forEach(button => {
        button.addEventListener("click", () => {
            const chartType = button.dataset.export;
            const canvasMap = {
                bar: "#barChart",
                pie: "#pieChart",
                point: "#scatterChart",
                line: "#lineChart"
            };
            const canvas = document.querySelector(canvasMap[chartType]);
            if (!canvas) return;
            const link = document.createElement("a");
            link.href = canvas.toDataURL("image/png");
            link.download = `${chartType}-chart.png`;
            link.click();
        });
    });
}

function initReportsPage() {
    maybeSetDefaultReportSubject();
    bindEvents();
    document.querySelector("#graphOptions").hidden = true;
    ["barChart", "pieChart", "scatterChart", "lineChart"].forEach(id => {
        const canvas = document.querySelector(`#${id}`);
        if (canvas) {
            canvas.width = 900;
            canvas.height = 360;
        }
    });
}

window.addEventListener("DOMContentLoaded", initReportsPage);

function repetitionByYear(rows) {
    const totals = new Map();
    rows.forEach(row => {
        const year = row.Year || "Unavailable";
        const repetition = Number.parseInt(row["Rep."] || "1", 10) || 1;
        totals.set(year, (totals.get(year) || 0) + repetition);
    });
    return [...totals].map(([name, value]) => ({name, value}));
}

function cleanTopic(topic) {
    return String(topic || "")
        .toLowerCase()
        .replace(/[-_/]/g, " ")
        .replace(/\b(of|the|a|an)\b/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

function topicTokens(topic) {
    return new Set(cleanTopic(topic).split(" ").filter(Boolean));
}

function normalizedTopicCounts(rows) {
    const counts = new Map();
    rows.forEach(row => {
        const topic = row.NormalizedTopic || row.normalized_topic;
        if (topic) counts.set(topic, (counts.get(topic) || 0) + 1);
    });
    return [...counts].map(([name, value]) => ({name, value})).sort((left, right) => right.value - left.value)
        .slice(0, 12);
}

function drawLineChart(canvas, points) {
    const {context, width, height} = prepareCanvas(canvas);
    const padding = 45;
    const maxValue = Math.max(...points.map(point => point.value), 1);
    const step = (width - padding * 2) / Math.max(points.length - 1, 1);
    const hoverItems = [];
    context.strokeStyle = "#1f6f68";
    context.lineWidth = 3;
    context.beginPath();
    points.forEach((point, index) => {
        const x = padding + index * step;
        const y = height - 42 - (point.value / maxValue) * (height - 82);
        index ? context.lineTo(x, y) : context.moveTo(x, y);
    });
    context.stroke();
    points.forEach((point, index) => {
        const x = padding + index * step;
        const y = height - 42 - (point.value / maxValue) * (height - 82);
        context.beginPath();
        context.fillStyle = "#1f6f68";
        context.beginPath();
        context.arc(x, y, 4, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = "#334155";
        context.textAlign = "center";
        context.fillText(point.name, x, height - 15);
        context.fillText(point.value, x, y - 10);
        hoverItems.push({
            label: `${point.name}: ${point.value}`,
            hit: (mouseX, mouseY) => Math.hypot(mouseX - x, mouseY - y) <= 12
        });
    });
    setChartHover(canvas, hoverItems);
}

function drawPointChart(canvas, points) {
    const {context, width, height} = prepareCanvas(canvas);
    const padding = 45;
    const maxValue = Math.max(...points.map(point => point.value), 1);
    const step = (width - padding * 2) / Math.max(points.length - 1, 1);
    const hoverItems = [];
    points.forEach((point, index) => {
        const x = padding + index * step;
        const y = height - 42 - (point.value / maxValue) * (height - 82);
        context.beginPath();
        context.fillStyle = "#e8784b";
        context.arc(x, y, 7, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = "#334155";
        context.textAlign = "center";
        context.font = "12px Poppins, sans-serif";
        context.fillText(point.name, x, height - 15);
        context.fillText(point.value, x, y - 12);
        hoverItems.push({
            label: `${point.name}: ${point.value}`,
            hit: (mouseX, mouseY) => Math.hypot(mouseX - x, mouseY - y) <= 14
        });
    });
    setChartHover(canvas, hoverItems);
}

function setChartHover(canvas, items) {
    canvas._hoverItems = items;
    if (canvas._hoverBound) return;
    canvas._hoverBound = true;
    const tooltip = document.createElement("div");
    tooltip.className = "chart-tooltip";
    document.body.appendChild(tooltip);
    canvas.addEventListener("mousemove", event => {
        const bounds = canvas.getBoundingClientRect();
        const scaleX = canvas.clientWidth / bounds.width;
        const scaleY = canvas.clientHeight / bounds.height;
        const mouseX = (event.clientX - bounds.left) * scaleX;
        const mouseY = (event.clientY - bounds.top) * scaleY;
        const item = (canvas._hoverItems || []).find(candidate => candidate.hit(mouseX, mouseY));
        if (!item) {
            tooltip.classList.remove("visible");
            return;
        }
        tooltip.textContent = item.label;
        tooltip.style.left = `${event.clientX}px`;
        tooltip.style.top = `${event.clientY}px`;
        tooltip.classList.add("visible");
    });
    canvas.addEventListener("mouseleave", () => tooltip.classList.remove("visible"));
}