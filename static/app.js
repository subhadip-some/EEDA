const state = {
    datasetId: null,
    page: 0,
    pageCount: 1,
    columns: [],
    numericColumns: [],
    identifierColumns: [],
    continuousColumns: [],
    discreteColumns: [],
    categoricalColumns: [],
    selectedRows: new Set(),
    selectedColumns: new Set(),
    actions: [],
    charts: [],
    datasetName: "",
    plan: null,
};

const $ = (selector) => document.querySelector(selector);
const alertBox = $("#alert");

function trackAction(message, kind = "info") {
    state.actions.unshift({
        message,
        kind,
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    });
    renderActionLog();
}

function renderActionLog() {
    const list = $("#action-log-list");
    if (!list) return;
    list.replaceChildren();

    if (state.actions.length === 0) {
        const empty = document.createElement("span");
        empty.className = "action-log-empty";
        empty.textContent = "No actions yet";
        list.append(empty);
        return;
    }

    state.actions.slice(0, 30).forEach((entry) => {
        const item = document.createElement("div");
        item.className = `action-log-item ${entry.kind}`;
        const dot = document.createElement("span");
        dot.className = "action-log-dot";
        const copy = document.createElement("div");
        const message = document.createElement("span");
        message.className = "action-log-message";
        message.textContent = entry.message;
        const time = document.createElement("time");
        time.textContent = entry.time;
        copy.append(message, time);
        item.append(dot, copy);
        list.append(item);
    });
}

async function api(url, options = {}) {
    const response = await fetch(url, options);
    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
        await response.text();
        if (response.status === 404 && url.startsWith("/api/")) {
            throw new Error(
                "This Flask server does not recognize the API route. Stop it, restart with `python eda.py` from the project folder, then refresh this page."
            );
        }
        const hint = response.status >= 500
            ? " Check the Flask terminal for the underlying error."
            : " Make sure you opened the app through Flask.";
        throw new Error(`The server returned a page instead of JSON (HTTP ${response.status}).${hint}`);
    }

    let body;
    try {
        body = await response.json();
    } catch {
        throw new Error(`The server returned invalid JSON (HTTP ${response.status}). Check the Flask terminal.`);
    }
    if (!response.ok) {
        throw new Error(body.error || `Request failed (${response.status}).`);
    }
    return body;
}

function showMessage(message, kind = "error") {
    alertBox.textContent = message;
    alertBox.className = kind === "success" ? "alert success" : "alert";
    alertBox.hidden = false;
}

function clearMessage() {
    alertBox.hidden = true;
}

function toast(message, kind = "info") {
    const container = $("#toast-container");
    const toast = document.createElement("div");
    toast.className = `toast ${kind}`;
    const icons = { success: "✓", error: "✕", info: "ℹ" };
    toast.innerHTML = `
        <span class="toast-icon">${icons[kind] || icons.info}</span>
        <span class="toast-message">${message}</span>
        <button class="toast-close" onclick="this.closest('.toast').remove()">×</button>
    `;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
}

function setStep(activeStep) {
    const steps = ["upload", "clean", "visualize"];
    steps.forEach((name, index) => {
        const element = $(`#step-${name}`);
        element.classList.toggle("active", name === activeStep);
        element.classList.toggle("done", steps.indexOf(activeStep) > index);
    });
}

function formatNumber(value) {
    return new Intl.NumberFormat().format(value);
}

function formatStatistic(value) {
    if (value === null || value === undefined) return "—";
    if (typeof value === "number") {
        return new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 }).format(value);
    }
    return String(value);
}

function setSelectOptions(select, values, placeholder = "") {
    if (!select) return;
    const previous = select.value;
    select.replaceChildren();
    if (placeholder) {
        const option = document.createElement("option");
        option.value = "";
        option.textContent = placeholder;
        select.append(option);
    }
    values.forEach((value) => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = value;
        select.append(option);
    });
    if ([...select.options].some((option) => option.value === previous)) {
        select.value = previous;
    }
}

function updateCategoricalFeatureControls() {
    const operation = $("#categorical-feature-operation").value;
    $("#categorical-feature-text-wrap").hidden = !["prefix", "suffix"].includes(operation);
    $("#categorical-feature-find-wrap").hidden = operation !== "replace";
    $("#categorical-feature-replacement-wrap").hidden = operation !== "replace";
    $("#categorical-feature-second-wrap").hidden = operation !== "concatenate";
    $("#categorical-feature-separator-wrap").hidden = operation !== "concatenate";
    $("#categorical-feature-start-wrap").hidden = operation !== "extract";
    $("#categorical-feature-length-wrap").hidden = operation !== "extract";
}

function updateNumericFeatureControls() {
    const operation = $("#numeric-feature-operation").value;
    const unary = ["log", "log10", "sqrt", "absolute"].includes(operation);
    $("#numeric-feature-operand-wrap").hidden = unary;
    if (operation === "round") {
        $("#numeric-feature-operand-column").hidden = true;
    } else if (!unary) {
        $("#numeric-feature-operand-column").hidden = false;
    }
}

function renderFeatureEngineering() {
    setSelectOptions($("#numeric-feature-source"), state.numericColumns);
    setSelectOptions($("#numeric-feature-operand-column"), state.numericColumns, "Use number");
    setSelectOptions($("#categorical-feature-source"), state.categoricalColumns);
    setSelectOptions($("#categorical-feature-second"), state.columns, "Choose column");
    updateNumericFeatureControls();
    updateCategoricalFeatureControls();
}

function renderStats(data) {
    const stats = [
        ["ROWS", formatNumber(data.row_count)],
        ["COLUMNS", formatNumber(data.column_count)],
        ["NUMERIC FEATURES", formatNumber(data.numeric_columns.length)],
        ["CATEGORICAL FEATURES", formatNumber((data.categorical_columns ?? []).length)],
    ];
    const container = $("#stats");
    container.replaceChildren();
    stats.forEach(([label, value]) => {
        const card = document.createElement("div");
        card.className = "stat-card";
        const title = document.createElement("span");
        title.className = "stat-label";
        title.textContent = label;
        const number = document.createElement("strong");
        number.className = "stat-value";
        number.textContent = value;
        card.append(title, number);
        container.append(card);
    });
}

function renderTable(data) {
    state.page = data.page;
    state.pageCount = data.page_count;
    state.columns = data.columns;
    state.numericColumns = data.numeric_columns;
    state.identifierColumns = data.identifier_columns ?? [];
    state.continuousColumns = data.continuous_columns ?? [];
    state.discreteColumns = data.discrete_columns ?? [];
    state.categoricalColumns = data.categorical_columns ?? [];
    const undoButton = $("#undo-last-action");
    if (undoButton) {
        const count = data.undo_count ?? 0;
        undoButton.disabled = count === 0;
        undoButton.textContent = count > 0 ? `↶ Undo last action (${count})` : "↶ Undo last action";
    }
    renderStats(data);
    renderFeatures(data.columns);
    $("#table-count").textContent = `${formatNumber(data.row_count)} rows`;

    const dtypesBody = $("#column-dtypes-body");
    dtypesBody.replaceChildren();
    const dtypesFragment = document.createDocumentFragment();
    const columnDtypes = data.column_dtypes ?? {};
    data.columns.forEach((column) => {
        const row = document.createElement("tr");
        const nameCell = document.createElement("td");
        nameCell.textContent = column;
        const dtypeCell = document.createElement("td");
        dtypeCell.textContent = columnDtypes[column] ?? "unknown";

        const conversionCell = document.createElement("td");
        const conversionControls = document.createElement("div");
        conversionControls.className = "dtype-conversion-controls";
        const dtypeSelect = document.createElement("select");
        dtypeSelect.setAttribute("aria-label", `Convert ${column} to dtype`);
        const placeholder = document.createElement("option");
        placeholder.value = "";
        placeholder.textContent = "Choose dtype";
        dtypeSelect.append(placeholder);
        [
            ["Int64", "Integer (nullable)"],
            ["Float64", "Float (nullable)"],
            ["string", "String"],
            ["boolean", "Boolean"],
            ["datetime", "Datetime"],
            ["category", "Category"],
        ].forEach(([value, label]) => {
            const option = document.createElement("option");
            option.value = value;
            option.textContent = label;
            dtypeSelect.append(option);
        });
        const convertButton = document.createElement("button");
        convertButton.className = "button button-subtle dtype-convert-button";
        convertButton.type = "button";
        convertButton.textContent = "Convert";
        convertButton.setAttribute("aria-label", `Convert ${column}`);
        convertButton.addEventListener("click", () => convertColumnDtype(column, dtypeSelect.value));
        conversionControls.append(dtypeSelect, convertButton);
        conversionCell.append(conversionControls);

        row.append(nameCell, dtypeCell, conversionCell);
        dtypesFragment.append(row);
    });
    dtypesBody.append(dtypesFragment);
    renderFeatureEngineering();

    const header = $("#table-head");
    header.replaceChildren();
    const headerRow = document.createElement("tr");
    const selectHeader = document.createElement("th");
    const selectPage = document.createElement("input");
    selectPage.type = "checkbox";
    selectPage.setAttribute("aria-label", "Select all rows on this page");
    const pageIds = data.rows.map((row) => row.id);
    selectPage.checked = pageIds.length > 0 && pageIds.every((id) => state.selectedRows.has(id));
    selectPage.addEventListener("change", () => {
        pageIds.forEach((id) => {
            if (selectPage.checked) state.selectedRows.add(id);
            else state.selectedRows.delete(id);
        });
        renderTable(data);
    });
    selectHeader.append(selectPage);
    headerRow.append(selectHeader);
    data.columns.forEach((column) => {
        const cell = document.createElement("th");
        cell.textContent = column;
        headerRow.append(cell);
    });
    header.append(headerRow);

    const body = $("#table-body");
    body.replaceChildren();
    const rowFragment = document.createDocumentFragment();
    data.rows.forEach((row) => {
        const tableRow = document.createElement("tr");
        if (state.selectedRows.has(row.id)) tableRow.classList.add("selected");
        const checkboxCell = document.createElement("td");
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.checked = state.selectedRows.has(row.id);
        checkbox.setAttribute("aria-label", `Select row ${row.id + 1}`);
        checkbox.addEventListener("change", () => {
            if (checkbox.checked) state.selectedRows.add(row.id);
            else state.selectedRows.delete(row.id);
            renderTable(data);
        });
        checkboxCell.append(checkbox);
        tableRow.append(checkboxCell);
        row.values.forEach((value) => {
            const cell = document.createElement("td");
            cell.textContent = value === null ? "—" : String(value);
            cell.title = cell.textContent;
            tableRow.append(cell);
        });
        rowFragment.append(tableRow);
    });
    body.append(rowFragment);

    const statisticsBody = $("#column-statistics-body");
    statisticsBody.replaceChildren();
    const statsFragment = document.createDocumentFragment();
    (data.column_statistics ?? []).forEach((statistic) => {
        const row = document.createElement("tr");
        const values = [
            statistic.column,
            statistic.mean,
            statistic.median,
            statistic.mode,
            statistic.min,
            statistic.q1,
            statistic.q3,
            statistic.max,
            statistic.std,
            statistic.var,
            statistic.skew,
            statistic.kurtosis,
        ]

        values.forEach((value) => {
            const cell = document.createElement("td");
            cell.textContent = formatStatistic(value);
            cell.title = cell.textContent;
            row.append(cell);
        });
        statsFragment.append(row);
    });
    statisticsBody.append(statsFragment);

    $("#page-caption").textContent = `Page ${data.page + 1} of ${data.page_count}`;
    $("#previous-page").disabled = data.page === 0;
    $("#next-page").disabled = data.page >= data.page_count - 1;
    $("#selection-count").textContent = `${formatNumber(state.selectedRows.size)} selected`;
    $("#delete-rows").disabled = state.selectedRows.size === 0;
    $("#keep-rows").disabled = state.selectedRows.size === 0;
    updateChartOptions();
    renderAnalysis(data);
}

function renderAnalysis(data) {
    const container = $("#analysis-stats");
    container.replaceChildren();

    const stats = [
        { label: "DUPLICATE ROWS", value: data.duplicate_rows ?? 0, kind: data.duplicate_rows > 0 ? "warn" : "ok" },
        { label: "TOTAL MISSING VALUES", value: data.missing_count ?? 0, kind: data.missing_count > 0 ? "warn" : "ok" },
        { label: "NUMERIC COLS", value: (data.numeric_columns ?? []).length, kind: "ok" },
        { label: "INTEGER COLS", value: (data.integer_columns ?? []).length, kind: "ok" },
        { label: "IDENTIFIER COLS", value: (data.identifier_columns ?? []).length, kind: "ok" },
        { label: "CONTINUOUS COLS", value: (data.continuous_columns ?? []).length, kind: "ok" },
        { label: "DISCRETE COLS", value: (data.discrete_columns ?? []).length, kind: "ok" },
        { label: "CATEGORICAL COLS", value: (data.categorical_columns ?? []).length, kind: "ok" },
    ];

    stats.forEach(({ label, value, kind }) => {
        const card = document.createElement("div");
        card.className = "stat-card";
        const title = document.createElement("span");
        title.className = "stat-label";
        title.textContent = label;
        const number = document.createElement("strong");
        number.className = `stat-value ${kind === "warn" ? "high" : ""}`;
        number.textContent = formatNumber(value);
        card.append(title, number);
        container.append(card);
    });

    renderColumnTypes(data);
    renderDataQuality(data);
    renderMissingValueControls(data);
    renderDuplicateControls(data);
    renderOneHotControls(data);
    renderOutlierControls(data);
}

function renderOutlierControls(data) {
    const columnSelect = $("#outlier-column");
    if (!columnSelect) return;

    const previous = columnSelect.value;
    const identifiers = new Set(data.identifier_columns ?? []);
    const usable = (data.numeric_columns ?? []).filter((column) => !identifiers.has(column));
    columnSelect.replaceChildren();

    if (usable.length === 0) {
        const option = document.createElement("option");
        option.value = "";
        option.textContent = "No numeric columns available";
        columnSelect.append(option);
    } else {
        usable.forEach((column) => {
            const option = document.createElement("option");
            option.value = column;
            option.textContent = column;
            columnSelect.append(option);
        });
        if (usable.includes(previous)) columnSelect.value = previous;
    }
    $("#detect-outliers").disabled = usable.length === 0;
    $("#apply-outlier-action").disabled = usable.length === 0;
}

function updateOutlierSettings() {
    const isZscore = $("#outlier-method").value === "zscore";
    const thresholdField = $("#outlier-threshold-field");
    const multiplierField = $("#outlier-multiplier-field");
    if (thresholdField) thresholdField.hidden = !isZscore;
    if (multiplierField) multiplierField.hidden = isZscore;
}

async function detectOutliers() {
    const column = $("#outlier-column").value;
    if (!column) return;

    const method = $("#outlier-method").value;
    clearMessage();
    try {
        const result = await api("/api/outliers", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                dataset_id: state.datasetId,
                column,
                method,
                threshold: $("#outlier-threshold").value,
                multiplier: $("#outlier-multiplier").value,
            }),
        });

        const container = $("#outlier-result");
        container.replaceChildren();
        const summary = document.createElement("div");
        summary.className = "outlier-summary";
        const setting = method === "zscore"
            ? `threshold ${formatNumber(result.settings.threshold)}`
            : `IQR multiplier ${formatNumber(result.settings.multiplier)}`;
        summary.innerHTML = `<strong>${formatNumber(result.outlier_count)}</strong> outlier${result.outlier_count === 1 ? "" : "s"} found in <strong>${result.column}</strong> using ${method === "zscore" ? "Z-score" : "IQR"} (${setting}).`;
        container.append(summary);

        if (result.outlier_count > 0) {
            const list = document.createElement("div");
            list.className = "outlier-list";
            result.outliers.forEach((outlier) => {
                const item = document.createElement("span");
                item.className = "outlier-chip";
                item.textContent = `Row ${outlier.row_number ?? outlier.row_id}: ${formatStatistic(outlier.value)}`;
                list.append(item);
            });
            container.append(list);
            if (result.truncated) {
                const note = document.createElement("span");
                note.className = "outlier-empty";
                note.textContent = "Showing the first 100 outliers.";
                container.append(note);
            }
        } else {
            const empty = document.createElement("span");
            empty.className = "outlier-empty";
            empty.textContent = "No outliers detected with the current settings.";
            container.append(empty);
        }
        trackAction(`Detected ${result.outlier_count} outlier${result.outlier_count === 1 ? "" : "s"} in ${column} using ${method === "zscore" ? "Z-score" : "IQR"}`, "info");
    } catch (error) {
        showMessage(error.message);
    }
}

async function applyOutlierAction() {
    const column = $("#outlier-column").value;
    if (!column) return;

    const action = $("#outlier-action").value;
    const method = $("#outlier-method").value;
    if (action === "remove_rows" && !window.confirm(
        `Remove all rows containing detected outliers in "${column}"? This is destructive, but can be undone.`
    )) {
        return;
    }

    clearMessage();
    try {
        const data = await api("/api/handle-outliers", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                dataset_id: state.datasetId,
                column,
                method,
                action,
                threshold: $("#outlier-threshold").value,
                multiplier: $("#outlier-multiplier").value,
            }),
        });
        state.selectedRows.clear();
        state.selectedColumns.clear();
        renderTable(data);

        const actionLabels = {
            mean: "replaced with mean",
            median: "replaced with median",
            mode: "replaced with mode",
            winsorize: "winsorized",
            remove_rows: "removed rows for",
        };
        trackAction(`Handled outliers in ${column}: ${actionLabels[action] || action}`, "success");
        toast(data.message || "Outliers handled successfully.", "success");
        $("#outlier-result").innerHTML = '<span class="outlier-empty">Outliers handled. Detect again to verify the updated data.</span>';
    } catch (error) {
        showMessage(error.message);
    }
}

async function handleDuplicates() {
    if (!state.datasetId) return;
    const action = $("#duplicate-action").value;
    clearMessage();
    try {
        const data = await api("/api/handle-duplicates", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                dataset_id: state.datasetId,
                action,
            }),
        });
        state.selectedRows.clear();
        state.selectedColumns.clear();
        renderTable(data);
        trackAction(`Handled duplicate rows: ${action}`, "success");
        toast(data.message || "Duplicate rows handled.", "success");
        const result = $("#duplicate-result");
        if (result) {
            result.hidden = false;
            result.innerHTML = `<span class="outlier-empty">${data.message}</span>`;
        }
    } catch (error) {
        showMessage(error.message);
    }
}

function renderMissingValueControls(data) {
    const columnSelect = $("#missing-column");
    const actionSelect = $("#missing-action");
    if (!columnSelect || !actionSelect) return;

    const previousColumn = columnSelect.value;
    const missing = data.missing_per_column ?? {};
    const columns = Object.keys(missing);
    columnSelect.replaceChildren();

    if (columns.length === 0) {
        const option = document.createElement("option");
        option.textContent = "No missing values";
        option.value = "";
        columnSelect.append(option);
    } else {
        columns.forEach((column) => {
            const option = document.createElement("option");
            option.value = column;
            option.textContent = `${column} (${formatNumber(missing[column])} missing)`;
            columnSelect.append(option);
        });
        if (columns.includes(previousColumn)) columnSelect.value = previousColumn;
    }

    $("#apply-missing-value").disabled = columns.length === 0;
    updateMissingActions();
}

function renderDuplicateControls(data) {
    const select = $("#duplicate-action");
    const button = $("#apply-duplicates");
    const result = $("#duplicate-result");
    if (!select || !button) return;

    const duplicateCount = data.duplicate_rows ?? 0;
    button.disabled = duplicateCount === 0;
    if (result) {
        result.hidden = true;
        result.replaceChildren();
    }
}

async function renderOneHotControls(data) {
    const columnSelect = $("#onehot-columns");
    const encodeButton = $("#apply-onehot-encoding");
    if (!columnSelect || !encodeButton) return;
    $("#encoding-result").hidden = true;

    const previousColumns = new Set(
        [...columnSelect.selectedOptions].map((option) => option.value)
    );
    const columns = data.categorical_columns ?? [];
    columnSelect.replaceChildren();

    columns.forEach((column) => {
        const option = document.createElement("option");
        option.value = column;
        option.textContent = column;
        option.selected = previousColumns.has(column);
        columnSelect.append(option);
    });

    if (columns.length === 0) {
        const option = document.createElement("option");
        option.textContent = "No categorical columns";
        option.value = "";
        option.disabled = true;
        columnSelect.append(option);
    }

    encodeButton.disabled = columns.length === 0;
    encodeButton.textContent = $("#encoding-method").value === "label"
        ? "Label encode"
        : "One-hot encode";
}

function updateEncodingMethod() {
    const method = $("#encoding-method").value;
    $("#apply-onehot-encoding").textContent = method === "label"
        ? "Label encode"
        : "One-hot encode";
}

function updateMissingActions() {
    const column = $("#missing-column").value;
    const actionSelect = $("#missing-action");
    const previousAction = actionSelect.value;
    const isNumeric = state.numericColumns.includes(column);
    actionSelect.replaceChildren();

    const actions = isNumeric
        ? [["mean", "Mean"], ["median", "Median"], ["mode", "Mode"], ["constant", "Constant"], ["remove_rows", "Remove rows"]]
        : [["mode", "Mode"], ["constant", "Constant"], ["remove_rows", "Remove rows"]];

    actions.forEach(([value, label]) => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = label;
        actionSelect.append(option);
    });
    if (actions.some(([value]) => value === previousAction)) actionSelect.value = previousAction;
    updateMissingConstantField();
}

function updateMissingConstantField() {
    const constantField = $("#missing-constant-field");
    constantField.hidden = $("#missing-action").value !== "constant";
}

async function applyMissingValueAction() {
    if (!state.datasetId) return;
    const column = $("#missing-column").value;
    const action = $("#missing-action").value;
    if (!column) return;

    clearMessage();
    try {
        const data = await api("/api/missing-values", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                dataset_id: state.datasetId,
                column,
                action,
                constant: $("#missing-constant").value,
            }),
        });
        $("#missing-constant").value = "";
        renderTable(data);
        const description = action === "remove_rows"
            ? `Removed rows with missing values in ${column}`
            : action === "constant"
                ? `Filled missing values in ${column} with constant value`
                : `Filled missing values in ${column} using ${action}`;
        trackAction(description, "success");
        toast(data.message || "Missing values handled.", "success");
    } catch (error) {
        showMessage(error.message);
    }
}

async function convertColumnDtype(column, targetDtype) {
    if (!state.datasetId) return;
    if (!targetDtype) {
        showMessage(`Choose a target dtype for ${column}.`);
        return;
    }

    clearMessage();
    try {
        const data = await api("/api/convert-dtype", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                dataset_id: state.datasetId,
                column,
                target_dtype: targetDtype,
            }),
        });
        renderTable(data);
        trackAction(`Converted ${column} to ${targetDtype}`, "success");
        toast(data.message || `Converted ${column} to ${targetDtype}.`, "success");
    } catch (error) {
        showMessage(error.message);
    }
}

async function encodeCategoricalColumns() {
    if (!state.datasetId) return;
    const columns = [...$("#onehot-columns").selectedOptions].map((option) => option.value);
    const method = $("#encoding-method").value;
    if (columns.length === 0) {
        showMessage("Select at least one categorical column to encode.");
        return;
    }

    clearMessage();
    try {
        const data = await api("/api/encode", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ dataset_id: state.datasetId, columns, method }),
        });
        state.selectedRows.clear();
        state.selectedColumns.clear();
        renderTable(data);
        trackAction(`${method === "label" ? "Label" : "One-hot"} encoded columns: ${columns.join(", ")}`, "success");
        $("#encoding-message").textContent = data.message || "Categorical columns encoded.";
        const mapDetails = $("#encoding-map-details");
        mapDetails.hidden = method !== "label";
        if (method === "label") {
            $("#encoding-map").textContent = JSON.stringify(data.encoding_map, null, 2);
        }
        $("#encoding-result").hidden = false;
        toast(data.message || "Categorical columns encoded.", "success");
    } catch (error) {
        showMessage(error.message);
    }
}

function renderColumnTypes(data) {
    const numericList = $("#numeric-columns-list");
    const categoricalList = $("#categorical-columns-list");
    numericList.replaceChildren();
    categoricalList.replaceChildren();

    const continuous = (data.continuous_columns ?? []).map(name => ({
        name, type: "continuous",
    }));
    const discrete = (data.discrete_columns ?? []).map(name => ({
        name, type: "discrete",
    }));
    const identifier = (data.identifier_columns ?? []).map(name => ({
        name, type: "identifier",
    }));

    function renderGroup(list, title, items, emptyText, chipType) {
        const section = document.createElement("div");
        section.className = "column-type-group";

        const heading = document.createElement("div");
        heading.className = "column-type-heading";
        heading.textContent = title;
        section.append(heading);

        const chips = document.createElement("div");
        chips.className = "column-chips";

        if (items.length === 0) {
            const empty = document.createElement("span");
            empty.className = "column-chip " + chipType;
            empty.textContent = emptyText;
            chips.append(empty);
        } else {
            items.forEach(({ name, type }) => {
                const chip = document.createElement("span");
                chip.className = `column-chip ${type}`;
                chip.title = name;
                const nameSpan = document.createElement("span");
                nameSpan.className = "chip-name";
                nameSpan.textContent = name;
                chip.append(nameSpan);
                chips.append(chip);
            });
        }

        section.append(chips);
        list.append(section);
    }

    renderGroup(numericList, "Continuous (measurements, decimals, time)", continuous,
        "No continuous columns detected.", "continuous");
    renderGroup(numericList, "Discrete (counts, quantities, headcounts)", discrete,
        "No discrete columns detected.", "discrete");
    renderGroup(numericList, "Identifier-like (IDs, zip/postal codes)", identifier,
        "No identifier-like columns detected.", "identifier");

    const categorical = (data.categorical_columns ?? []).map(name => ({
        name, type: "categorical",
    }));
    renderGroup(categoricalList, "Categorical (text, labels, categories)", categorical,
        "No categorical columns detected.", "categorical");

    const allEmpty = numericList.children.length === 0 && categoricalList.children.length === 0;
    if (allEmpty) {
        const empty = document.createElement("span");
        empty.className = "column-chip numeric";
        empty.textContent = "No columns detected.";
        numericList.append(empty);
    }
}

function renderDataQuality(data) {
    const list = $("#data-quality-list");
    list.replaceChildren();

    const items = [];

    if ((data.duplicate_rows ?? 0) > 0) {
        items.push({
            label: "Duplicate rows",
            value: formatNumber(data.duplicate_rows),
            kind: "high",
            badge: "dup",
            badgeText: `${formatNumber(data.duplicate_rows)} duplicate rows`,
        });
    }

    const missing = data.missing_per_column ?? {};
    Object.entries(missing).forEach(([column, count]) => {
        items.push({
            label: column,
            value: formatNumber(count),
            kind: "warn",
            badge: "missing",
            badgeText: `${formatNumber(count)} missing`,
        });
    });

    if (items.length === 0) {
        const item = document.createElement("div");
        item.className = "quality-item";
        item.style.justifyContent = "center";
        item.style.gap = "12px";
        item.innerHTML = '<span class="label">No issues detected</span><span class="value ok">Clean</span>';
        list.append(item);
        return;
    }

    items.forEach(({ label, badge, badgeText }) => {
        const item = document.createElement("div");
        item.className = "quality-item";
        item.style.justifyContent = "center";
        item.style.gap = "0";

        const chip = document.createElement("span");
        chip.className = `column-chip ${badge}`;

        const nameSpan = document.createElement("span");
        nameSpan.className = "chip-name";
        nameSpan.textContent = label;

        const countSpan = document.createElement("span");
        countSpan.className = "chip-count";
        countSpan.textContent = badgeText;

        chip.append(nameSpan, countSpan);
        item.append(chip);
        list.append(item);
    });
}

function renderFeatures(columns) {
    const list = $("#feature-list");
    list.replaceChildren();
    const featureFragment = document.createDocumentFragment();
    columns.forEach((column) => {
        const label = document.createElement("label");
        label.className = "feature-option";
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.checked = state.selectedColumns.has(column);
        checkbox.addEventListener("change", () => {
            if (checkbox.checked) state.selectedColumns.add(column);
            else state.selectedColumns.delete(column);
            updateColumnActions();
        });
        const name = document.createElement("span");
        name.textContent = column;
        name.title = column;
        label.append(checkbox, name);
        featureFragment.append(label);
    });
    list.append(featureFragment);
    updateColumnActions();
}

function updateColumnActions() {
    const count = state.selectedColumns.size;
    $("#column-selection-count").textContent = `${formatNumber(count)} selected`;
    $("#remove-columns").disabled = count === 0;
    $("#keep-columns").disabled = count === 0;
}

async function loadPage(page) {
    const data = await api(`/api/data?dataset_id=${encodeURIComponent(state.datasetId)}&page=${page}`);
    renderTable(data);
}

function updateChartOptions() {
    const type = $("#chart-type").value;
    const primary = $("#primary-column");
    const secondary = $("#secondary-column");
    const tertiary = $("#tertiary-column");
    let values;
    let pairValues;
    if (type === "crosstab") {
        values = state.categoricalColumns.length ? state.categoricalColumns : state.columns;
        pairValues = values;
    } else if (type === "stacked_bar" || type === "grouped_bar") {
        values = state.categoricalColumns;
        pairValues = values;
    } else if (type === "strip" || type === "bar") {
        values = state.categoricalColumns;
        pairValues = state.numericColumns;
    } else if (type === "line") {
        values = state.continuousColumns.length ? state.continuousColumns : state.columns;
        const identifiers = new Set(state.identifierColumns ?? []);
        pairValues = (state.continuousColumns ?? []).filter((column) => !identifiers.has(column));
    } else if (type === "relationship") {
        const identifiers = new Set(state.identifierColumns ?? []);
        const usable = (state.numericColumns ?? []).filter((column) => !identifiers.has(column));
        values = usable;
        pairValues = usable;
    } else {
        values = (type === "count" || type === "pie")
            ? state.columns
            : (state.numericColumns.length ? state.numericColumns : state.columns);
        pairValues = values;
    }

    const selectedValues = {
        primary: primary.value,
        secondary: secondary.value,
        tertiary: tertiary ? tertiary.value : null,
    };

    const fields = [
        { select: primary, key: "primary", values },
    ];
    if (["scatter", "crosstab", "line", "relationship", "stacked_bar", "grouped_bar", "strip", "bar"].includes(type)) {
        fields.push({ select: secondary, key: "secondary", values: pairValues });
    }
    if (type === "line" && tertiary) {
        fields.push({ select: tertiary, key: "tertiary", values: pairValues });
    }

    fields.forEach(({ select, key, values: fieldValues }, index) => {
        const others = fields
            .filter((_, i) => i !== index)
            .map((field) => selectedValues[field.key]);
        const selectedValue = selectedValues[key];

        select.replaceChildren();
        fieldValues.forEach((column) => {
            if ((type === "crosstab" || type === "line" || type === "relationship" || type === "stacked_bar" || type === "grouped_bar") && others.includes(column)) return;
            const option = document.createElement("option");
            option.value = column;
            option.textContent = column;
            select.append(option);
        });

        if (fieldValues.includes(selectedValue) && !others.includes(selectedValue)) {
            select.value = selectedValue;
        } else if (select.options.length > 0) {
            select.value = select.options[0].value;
        }
    });

    if (type === "line" && tertiary && secondary.value === tertiary.value && tertiary.options.length > 1) {
        tertiary.selectedIndex = tertiary.value === tertiary.options[0].value ? 1 : 0;
    }
    if (secondary.options.length > 1 && secondary.value === primary.value) {
        secondary.selectedIndex = 1;
    }
}

function updateChartControls() {
    const type = $("#chart-type").value;
    const fieldPrimary = $("#field-primary");
    const fieldSecondary = $("#field-secondary");
    const fieldTertiary = $("#field-tertiary");
    const chartResult = $("#chart-result");
    const crosstabContainer = $("#crosstab-table-container");
    if (fieldPrimary) fieldPrimary.hidden = type === "heatmap" || type === "box_all";
    if (fieldSecondary) fieldSecondary.hidden = !["scatter", "crosstab", "line", "relationship", "stacked_bar", "grouped_bar", "strip", "bar"].includes(type);
    if (fieldTertiary) fieldTertiary.hidden = type !== "line";
    if (type === "scatter") {
        $("#primary-label").textContent = "X AXIS";
        $("#secondary-label").textContent = "Y AXIS";
    } else if (type === "crosstab") {
        $("#primary-label").textContent = "X AXIS";
        $("#secondary-label").textContent = "Y AXIS";
    } else if (type === "stacked_bar" || type === "grouped_bar") {
        $("#primary-label").textContent = "CATEGORY";
        $("#secondary-label").textContent = "GROUP";
    } else if (type === "strip" || type === "bar") {
        $("#primary-label").textContent = "CATEGORY";
        $("#secondary-label").textContent = "NUMERIC VALUE";
    } else if (type === "relationship") {
        $("#primary-label").textContent = "VARIABLE 1";
        $("#secondary-label").textContent = "VARIABLE 2";
    } else if (type === "line") {
        $("#primary-label").textContent = "TIME / X";
        $("#secondary-label").textContent = "Y VARIABLE 1";
        $("#tertiary-label").textContent = "Y VARIABLE 2";
    } else {
        $("#primary-label").textContent = "COLUMN";
    }
    if (chartResult) chartResult.hidden = false;
    if (crosstabContainer) crosstabContainer.hidden = true;
    updateChartOptions();
}

async function uploadFile(file) {
    if (!file) return;
    clearMessage();
    const formData = new FormData();
    formData.append("file", file);
    try {
        const data = await api("/api/upload", { method: "POST", body: formData });
        state.datasetId = data.dataset_id;
        state.datasetName = file.name;
        state.charts = [];
        $("#report-title").value = "";
        $("#report-objective").value = "";
        $("#report-description").value = "";
        $("#report-observations").value = "";
        state.selectedRows.clear();
        state.selectedColumns.clear();
        state.actions = [];
        renderReportCharts();
        $("#data-panel").hidden = false;
        $("#analysis-panel").hidden = false;
        $("#chart-panel").hidden = false;
        renderTable(data);
        updateChartControls();
        setStep("clean");
        $("#chart-result").innerHTML = '<div class="chart-empty"><div class="chart-empty-icon" aria-hidden="true">⌁</div><strong>Your next insight starts here</strong><span>Pick a chart and create a visualization.</span></div>';
        fetchPlan();
        trackAction(`Uploaded ${file.name} — ${formatNumber(data.row_count)} rows, ${formatNumber(data.column_count)} columns`, "info");
        toast(`Loaded ${formatNumber(data.row_count)} rows and ${formatNumber(data.column_count)} columns.`, "success");
    } catch (error) {
        showMessage(error.message);
    }
}

async function downloadModifiedCSV() {
    if (!state.datasetId) return;
    clearMessage();
    try {
        const response = await fetch(`/api/download/${encodeURIComponent(state.datasetId)}`);
        if (!response.ok) {
            const body = await response.json().catch(() => ({}));
            throw new Error(body.error || `Download failed (${response.status}).`);
        }
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const disposition = response.headers.get("content-disposition") || "";
        const match = disposition.match(/filename="?([^";]+)"?/);
        const a = document.createElement("a");
        a.href = url;
        a.download = match ? match[1] : "modified.csv";
        document.body.append(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        trackAction("Downloaded the modified CSV", "info");
        toast("Modified CSV downloaded.", "success");
    } catch (error) {
        showMessage(error.message);
    }
}

async function changeRows(action) {
    if (!state.selectedRows.size) return;
    const ids = [...state.selectedRows];
    const prompt = action === "keep"
        ? `Keep these ${ids.length} selected rows and remove every other row from the working dataset?`
        : `Delete these ${ids.length} selected rows from the working dataset?`;
    if (!window.confirm(prompt)) return;

    clearMessage();
    try {
        const data = await api("/api/rows", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ dataset_id: state.datasetId, action, row_ids: ids }),
        });
        state.selectedRows.clear();
        renderTable(data);
        trackAction(action === "keep" ? `Kept ${ids.length} selected row${ids.length === 1 ? "" : "s"}` : `Deleted ${ids.length} selected row${ids.length === 1 ? "" : "s"}`, "success");
        toast(action === "keep" ? "Kept the selected rows." : "Deleted the selected rows.", "success");
    } catch (error) {
        showMessage(error.message);
    }
}

async function changeColumns(action) {
    if (!state.selectedColumns.size) return;
    const columns = [...state.selectedColumns];
    const question = action === "keep"
        ? `Keep only these ${columns.length} selected columns?`
        : `Remove these ${columns.length} selected columns?`;
    if (!window.confirm(question)) return;

    clearMessage();
    try {
        const data = await api("/api/columns", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ dataset_id: state.datasetId, action, columns }),
        });
        state.selectedColumns.clear();
        renderTable(data);
        trackAction(action === "keep" ? `Kept columns: ${columns.join(", ")}` : `Deleted columns: ${columns.join(", ")}`, "success");
        toast(action === "keep" ? "Kept the selected columns." : "Removed the selected columns.", "success");
    } catch (error) {
        showMessage(error.message);
    }
}

async function createChart() {
    clearMessage();
    if (!state.datasetId) {
        showMessage("Please upload a dataset first.", "error");
        return;
    }
    const type = $("#chart-type").value;
    const payload = { dataset_id: state.datasetId, type };
    if (["histogram", "violin", "count", "box", "pie"].includes(type)) {
        payload.column = $("#primary-column").value;
    }
    if (type === "scatter") {
        payload.x = $("#primary-column").value;
        payload.y = $("#secondary-column").value;
    }
    if (type === "crosstab") {
        payload.column1 = $("#primary-column").value;
        payload.column2 = $("#secondary-column").value;
    }
    if (type === "line") {
        payload.x = $("#primary-column").value;
        payload.y1 = $("#secondary-column").value;
        payload.y2 = $("#tertiary-column").value;
    }
    if (type === "relationship") {
        payload.x = $("#primary-column").value;
        payload.y = $("#secondary-column").value;
    }
    if (["stacked_bar", "grouped_bar", "strip", "bar"].includes(type)) {
        payload.x = $("#primary-column").value;
        payload.y = $("#secondary-column").value;
    }
    const button = $("#plot-button");
    button.disabled = true;
    button.textContent = "Working…";
    const container = $("#chart-result");
    container.replaceChildren();
    const crosstabContainer = $("#crosstab-table-container");
    if (crosstabContainer) crosstabContainer.hidden = true;

    const skeleton = document.createElement("div");
    skeleton.className = "chart-skeleton";
    skeleton.textContent = "Generating chart...";
    container.append(skeleton);
    try {
        const result = await api("/api/plot", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        });
        state.charts.push({
            id: result.chart_id,
            label: result.chart_label,
            image: result.image,
        });
        renderReportCharts();
        container.replaceChildren();
        const image = document.createElement("img");
        image.src = result.image;
        image.alt = `${type} chart`;
        image.className = `chart-image chart-${type}`;
        container.append(image);

        // Download chart button
        const downloadBtn = document.createElement("button");
        downloadBtn.className = "button button-primary chart-download";
        downloadBtn.textContent = "↓ Download chart";
        downloadBtn.onclick = () => {
            const link = document.createElement("a");
            link.href = result.image;
            link.download = `eeda-chart-${type}.png`;
            link.click();
            toast("Chart downloaded.", "success");
        };
        container.append(downloadBtn);

        if (result.note) {
            const note = document.createElement("p");
            note.className = "chart-note";
            note.textContent = result.note;
            container.append(note);
        }
        setStep("visualize");
        trackAction(`Created ${type} chart${payload.column ? ` for ${payload.column}` : ""}${payload.x && payload.y ? ` (${payload.x} vs ${payload.y})` : ""}${payload.column1 && payload.column2 ? ` (${payload.column1} vs ${payload.column2})` : ""}${payload.x && payload.y1 && payload.y2 ? ` (${payload.x}: ${payload.y1} vs ${payload.y2})` : ""}`, "info");

        if (type === "crosstab") {
            await fetchCrosstabTable(payload.column1, payload.column2);
        } else {
            const crosstabContainer = $("#crosstab-table-container");
            if (crosstabContainer) crosstabContainer.hidden = true;
        }
    } catch (error) {
        container.replaceChildren();
        showMessage(error.message);
    } finally {
        button.disabled = false;
        button.innerHTML = '<span aria-hidden="true">✳</span> Create chart';
    }
}

function renderReportCharts() {
    const list = $("#report-chart-list");
    if (!list) return;
    list.replaceChildren();
    if (state.charts.length === 0) {
        const empty = document.createElement("p");
        empty.className = "report-chart-empty";
        empty.textContent = "Create charts in the visualization panel to add them to your report.";
        list.append(empty);
        return;
    }

    state.charts.forEach((chart, index) => {
        const item = document.createElement("article");
        item.className = "report-chart-item";
        const image = document.createElement("img");
        image.className = "report-chart-preview";
        image.src = chart.image;
        image.alt = `Preview of ${chart.label}`;

        const fields = document.createElement("div");
        fields.className = "report-chart-fields";
        const selectLabel = document.createElement("label");
        selectLabel.className = "report-chart-select";
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.className = "report-chart-checkbox";
        checkbox.value = chart.id;
        checkbox.setAttribute("aria-label", `Include ${chart.label}`);
        const chartName = document.createElement("span");
        chartName.textContent = chart.label;
        selectLabel.append(checkbox, chartName);

        const titleLabel = document.createElement("label");
        titleLabel.className = "report-field";
        const titleCaption = document.createElement("span");
        titleCaption.textContent = "REPORT TITLE";
        const titleInput = document.createElement("input");
        titleInput.className = "report-chart-title";
        titleInput.type = "text";
        titleInput.maxLength = 500;
        titleInput.value = chart.label || `Chart ${index + 1}`;
        titleLabel.append(titleCaption, titleInput);

        const observationLabel = document.createElement("label");
        observationLabel.className = "report-field";
        const observationCaption = document.createElement("span");
        observationCaption.textContent = "OBSERVATION";
        const observationInput = document.createElement("textarea");
        observationInput.className = "report-chart-observation";
        observationInput.rows = 2;
        observationInput.maxLength = 10000;
        observationInput.placeholder = "Optional interpretation for this chart.";
        observationLabel.append(observationCaption, observationInput);
        fields.append(selectLabel, titleLabel, observationLabel);
        item.append(image, fields);
        list.append(item);
    });
}

function renderPlan(plan) {
    const list = $("#plan-list");
    const progressValue = $("#plan-progress-value");
    const progressFill = $("#plan-progress-fill");
    if (!list || !progressValue || !progressFill) return;

    list.replaceChildren();
    const items = plan.items ?? [];
    const done = items.filter((item) => item.done).length;
    const percent = items.length ? Math.round((done / items.length) * 100) : 0;

    progressValue.textContent = `${percent}%`;
    progressFill.style.width = `${percent}%`;

    if (items.length === 0) {
        const empty = document.createElement("p");
        empty.className = "plan-empty";
        empty.textContent = "No plan items yet. Generate recommendations or add your own step below.";
        list.append(empty);
        return;
    }

    items.forEach((item) => {
        const entry = document.createElement("div");
        entry.className = `plan-item ${item.done ? "plan-done" : ""}`;
        entry.style.cursor = "pointer";
        entry.title = item.done ? "Mark as not done" : "Mark as done";

        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.className = "plan-checkbox";
        checkbox.checked = item.done;
        checkbox.addEventListener("change", (event) => {
            event.stopPropagation();
            togglePlanItem(item.id);
        });

        const kindBadge = document.createElement("span");
        kindBadge.className = `plan-kind ${item.kind}`;
        kindBadge.textContent = item.kind === "recommendation" ? "recommended" : "custom";

        const text = document.createElement("span");
        text.className = "plan-text";
        text.textContent = item.text;
        if (item.done) text.style.textDecoration = "line-through";

        const deleteBtn = document.createElement("button");
        deleteBtn.className = "button button-subtle plan-delete";
        deleteBtn.textContent = "✕";
        deleteBtn.setAttribute("aria-label", `Delete ${item.text}`);
        deleteBtn.addEventListener("click", (event) => {
            event.stopPropagation();
            deletePlanItem(item.id);
        });

        entry.append(checkbox, kindBadge, text, deleteBtn);
        entry.addEventListener("click", () => navigateToPlanItem(item.text));
        list.append(entry);
    });
}

async function fetchPlan() {
    try {
        if (!state.datasetId) {
            console.warn("fetchPlan: no datasetId, skipping");
            return;
        }
        console.log("fetchPlan: fetching plan for dataset", state.datasetId);
        state.plan = await api(`/api/planning/${encodeURIComponent(state.datasetId)}`);
        console.log("fetchPlan: plan fetched", state.plan);
        renderPlan(state.plan);
    } catch (error) {
        console.error("fetchPlan error:", error);
        showMessage(error.message || "Failed to load plan.", "error");
    }
}

async function addPlanItem(text, kind = "custom") {
    try {
        if (!state.datasetId) {
            showMessage("Please upload a dataset before adding plan steps.", "error");
            toast("Upload a dataset first to add EDA plan steps.", "error");
            return;
        }
        console.log("addPlanItem: adding", text, kind);
        const result = await api(`/api/planning/${encodeURIComponent(state.datasetId)}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text, kind }),
        });
        console.log("addPlanItem: result", result);
        state.plan = await api(`/api/planning/${encodeURIComponent(state.datasetId)}`);
        renderPlan(state.plan);
        toast("Plan step added.", "success");
        return result.item;
    } catch (error) {
        console.error("addPlanItem error:", error);
        showMessage(error.message || "Failed to add plan step.", "error");
    }
}

async function togglePlanItem(itemId) {
    try {
        if (!state.datasetId) return;
        console.log("togglePlanItem: toggling", itemId);
        await api(`/api/planning/${encodeURIComponent(state.datasetId)}/items/${encodeURIComponent(itemId)}/toggle`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
        });
        state.plan = await api(`/api/planning/${encodeURIComponent(state.datasetId)}`);
        renderPlan(state.plan);
    } catch (error) {
        console.error("togglePlanItem error:", error);
        showMessage(error.message || "Failed to toggle plan step.", "error");
    }
}

async function deletePlanItem(itemId) {
    try {
        if (!state.datasetId) return;
        console.log("deletePlanItem: deleting", itemId);
        await api(`/api/planning/${encodeURIComponent(state.datasetId)}/items/${encodeURIComponent(itemId)}`, {
            method: "DELETE",
        });
        state.plan = await api(`/api/planning/${encodeURIComponent(state.datasetId)}`);
        renderPlan(state.plan);
        toast("Plan step removed.", "info");
    } catch (error) {
        console.error("deletePlanItem error:", error);
        showMessage(error.message || "Failed to remove plan step.", "error");
    }
}

async function generatePlanRecommendations() {
    try {
        if (!state.datasetId) {
            showMessage("Please upload a dataset before generating plan recommendations.", "error");
            toast("Upload a dataset first to generate EDA plan recommendations.", "error");
            return;
        }
        console.log("generatePlanRecommendations: generating for dataset", state.datasetId);
        const button = $("#generate-plan-recommendations");
        if (button) {
            button.disabled = true;
            button.textContent = "Generating…";
        }
        const result = await api(`/api/planning/${encodeURIComponent(state.datasetId)}/recommendations`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
        });
        console.log("generatePlanRecommendations: result", result);
        state.plan = await api(`/api/planning/${encodeURIComponent(state.datasetId)}`);
        renderPlan(state.plan);
        toast(`${result.added.length} recommendation${result.added.length === 1 ? "" : "s"} added to your plan.`, "success");
    } catch (error) {
        console.error("generatePlanRecommendations error:", error);
        showMessage(error.message || "Failed to generate recommendations.", "error");
    } finally {
        const button = $("#generate-plan-recommendations");
        if (button) {
            button.disabled = false;
            button.textContent = "Generate recommendations";
        }
    }
}

function navigateToPlanItem(text) {
    const lower = text.toLowerCase();
    if (lower.includes("missing values")) {
        $("#missing-column").focus();
        toast("Open the Handle missing values card to complete this step.", "info");
    } else if (lower.includes("outliers")) {
        $("#outlier-column").focus();
        toast("Open the Outlier detection card to complete this step.", "info");
    } else if (lower.includes("encode categorical")) {
        $("#onehot-columns").focus();
        toast("Open the Encode categorical columns card to complete this step.", "info");
    } else if (lower.includes("distribution charts") || lower.includes("correlations")) {
        $("#chart-panel").scrollIntoView({ behavior: "smooth" });
        toast("Go to the visualization panel to create charts.", "info");
    } else {
        toast("Plan step noted. Complete it in the matching panel above.", "info");
    }
}

function openReportDialog() {
    if (!state.datasetId) {
        showMessage("Please upload a dataset before generating a report.", "error");
        return;
    }
    const title = $("#report-title");
    if (!title.value.trim()) {
        title.value = `${state.datasetName.replace(/\.[^.]+$/, "")} EDA Report`;
    }
    $("#report-error").hidden = true;
    renderReportCharts();
    $("#report-dialog").showModal();
}

async function submitReport(event) {
    event.preventDefault();
    if (!state.datasetId) return;
    const errorElement = $("#report-error");
    errorElement.hidden = true;
    const charts = [...document.querySelectorAll(".report-chart-checkbox:checked")].map((checkbox) => {
        const item = checkbox.closest(".report-chart-item");
        return {
            id: checkbox.value,
            title: item.querySelector(".report-chart-title").value,
            observation: item.querySelector(".report-chart-observation").value,
        };
    });
    const payload = {
        dataset_id: state.datasetId,
        title: $("#report-title").value,
        objective: $("#report-objective").value,
        dataset_description: $("#report-description").value,
        observations: $("#report-observations").value,
        charts,
    };
    const button = $("#download-report");
    button.disabled = true;
    button.textContent = "Generating PDF…";
    try {
        const response = await fetch("/api/report", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        });
        if (!response.ok) {
            const contentType = response.headers.get("content-type") || "";
            const body = contentType.includes("application/json")
                ? await response.json()
                : {};
            throw new Error(body.error || `Report generation failed (${response.status}).`);
        }
        const pdf = await response.blob();
        const url = URL.createObjectURL(pdf);
        const link = document.createElement("a");
        const disposition = response.headers.get("content-disposition") || "";
        const filename = disposition.match(/filename="?([^";]+)"?/);
        link.href = url;
        link.download = filename ? filename[1] : "eeda-report.pdf";
        document.body.append(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        $("#report-dialog").close();
        toast("EDA report downloaded.", "success");
    } catch (error) {
        errorElement.textContent = error.message;
        errorElement.hidden = false;
    } finally {
        button.disabled = false;
        button.textContent = "Generate PDF";
    }
}

async function fetchCrosstabTable(col1, col2) {
    if (!state.datasetId) return;
    try {
        const result = await api("/api/crosstab", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ dataset_id: state.datasetId, column1: col1, column2: col2 }),
        });
        renderCrosstabTable(result);
    } catch (error) {
        showMessage(error.message);
    }
}

function renderCrosstabTable(result) {
    const container = $("#crosstab-table-container");
    if (container) container.hidden = false;

    $("#crosstab-title").textContent = `Cross-tabulation: ${result.column1} vs ${result.column2}`;
    const noteEl = $("#crosstab-note");
    if (noteEl) {
        noteEl.textContent = result.note ? `Note: ${result.note}` : "";
        noteEl.hidden = !result.note;
    }

    const thead = $("#crosstab-thead");
    thead.replaceChildren();
    const headerRow = document.createElement("tr");
    const thCorner = document.createElement("th");
    thCorner.textContent = "";
    headerRow.append(thCorner);
    result.col_labels.forEach((label) => {
        const th = document.createElement("th");
        th.textContent = label;
        headerRow.append(th);
    });
    const thTotal = document.createElement("th");
    thTotal.textContent = "Total";
    headerRow.append(thTotal);
    thead.append(headerRow);

    const tbody = $("#crosstab-tbody");
    tbody.replaceChildren();

    let grandTotal = 0;
    const rowTotals = [];
    const colTotals = result.col_labels.map(() => 0);

    result.row_labels.forEach((rowLabel, i) => {
        const row = document.createElement("tr");
        const tdLabel = document.createElement("td");
        tdLabel.textContent = rowLabel;
        row.append(tdLabel);

        let rowTotal = 0;
        result.col_labels.forEach((_, j) => {
            const val = result.data[i][j];
            rowTotal += val;
            colTotals[j] += val;
            grandTotal += val;

            const td = document.createElement("td");
            td.textContent = val;
            row.append(td);
        });
        rowTotals.push(rowTotal);

        const tdRowTotal = document.createElement("td");
        tdRowTotal.className = "total-cell";
        tdRowTotal.textContent = rowTotal;
        row.append(tdRowTotal);
        tbody.append(row);
    });

    const totalRow = document.createElement("tr");
    const tdTotalLabel = document.createElement("td");
    tdTotalLabel.textContent = "Total";
    tdTotalLabel.style.fontWeight = "800";
    tdTotalLabel.style.background = "#eef7f1";
    tdTotalLabel.style.color = "#1f7a4d";
    totalRow.append(tdTotalLabel);

    colTotals.forEach((total, j) => {
        const td = document.createElement("td");
        td.textContent = total;
        td.style.fontWeight = "700";
        td.style.background = "#eef7f1";
        td.style.color = "#1f7a4d";
        totalRow.append(td);
    });

    const tdGrandTotal = document.createElement("td");
    tdGrandTotal.textContent = grandTotal;
    tdGrandTotal.style.fontWeight = "800";
    tdGrandTotal.style.background = "#d3ecde";
    tdGrandTotal.style.color = "#1f7a4d";
    totalRow.append(tdGrandTotal);
    tbody.append(totalRow);
}

function setFeatureEngineeringTab(kind) {
    const numeric = kind === "numeric";
    $("#numeric-feature-panel").hidden = !numeric;
    $("#categorical-feature-panel").hidden = numeric;
    $("#numeric-feature-tab").classList.toggle("active", numeric);
    $("#categorical-feature-tab").classList.toggle("active", !numeric);
    $("#numeric-feature-tab").setAttribute("aria-selected", String(numeric));
    $("#categorical-feature-tab").setAttribute("aria-selected", String(!numeric));
}

async function createNumericFeature() {
    if (!state.datasetId) return;
    const operation = $("#numeric-feature-operation").value;
    const operandColumn = operation === "round" ? "" : $("#numeric-feature-operand-column").value;
    const payload = {
        dataset_id: state.datasetId,
        kind: "numeric",
        source_column: $("#numeric-feature-source").value,
        operation,
        target_column: $("#numeric-feature-target").value,
        operand_number: $("#numeric-feature-operand-number").value,
        operand_column: operandColumn,
    };
    try {
        const data = await api("/api/feature-engineering", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        });
        renderTable(data);
        trackAction(data.message || "Created numeric feature", "success");
        toast(data.message || "Created numeric feature.", "success");
    } catch (error) {
        showMessage(error.message);
    }
}

async function createCategoricalFeature() {
    if (!state.datasetId) return;
    const payload = {
        dataset_id: state.datasetId,
        kind: "categorical",
        source_column: $("#categorical-feature-source").value,
        operation: $("#categorical-feature-operation").value,
        target_column: $("#categorical-feature-target").value,
        text: $("#categorical-feature-text").value,
        find_text: $("#categorical-feature-find").value,
        replacement_text: $("#categorical-feature-replacement").value,
        second_column: $("#categorical-feature-second").value,
        separator: $("#categorical-feature-separator").value,
        start: $("#categorical-feature-start").value,
        length: $("#categorical-feature-length").value,
    };
    try {
        const data = await api("/api/feature-engineering", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        });
        renderTable(data);
        trackAction(data.message || "Created string feature", "success");
        toast(data.message || "Created string feature.", "success");
    } catch (error) {
        showMessage(error.message);
    }
}

$("#numeric-feature-tab").addEventListener("click", () => setFeatureEngineeringTab("numeric"));
$("#categorical-feature-tab").addEventListener("click", () => setFeatureEngineeringTab("categorical"));
$("#numeric-feature-operation").addEventListener("change", updateNumericFeatureControls);
$("#categorical-feature-operation").addEventListener("change", updateCategoricalFeatureControls);
$("#create-numeric-feature").addEventListener("click", createNumericFeature);
$("#create-categorical-feature").addEventListener("click", createCategoricalFeature);

$("#upload-form").addEventListener("submit", (event) => event.preventDefault());
$("#file-input").addEventListener("change", (event) => uploadFile(event.target.files[0]));
$("#replace-dataset").addEventListener("click", () => $("#file-input").click());
$("#download-csv").addEventListener("click", downloadModifiedCSV);
async function undoLastAction() {
    if (!state.datasetId) return;
    clearMessage();
    try {
        const data = await api("/api/undo", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ dataset_id: state.datasetId }),
        });
        state.selectedRows.clear();
        state.selectedColumns.clear();
        renderTable(data);
        trackAction(data.undone_action ? `Undid: ${data.undone_action}` : "Undid last action", "info");
        toast(data.message || "Undid the last action.", "success");
    } catch (error) {
        showMessage(error.message);
    }
}

$("#clear-action-log").addEventListener("click", () => {
    state.actions = [];
    renderActionLog();
});
$("#undo-last-action").addEventListener("click", undoLastAction);
$("#previous-page").addEventListener("click", async () => {
    try { await loadPage(state.page - 1); } catch (error) { showMessage(error.message); }
});
$("#next-page").addEventListener("click", async () => {
    try { await loadPage(state.page + 1); } catch (error) { showMessage(error.message); }
});
$("#delete-rows").addEventListener("click", () => changeRows("delete"));
$("#keep-rows").addEventListener("click", () => changeRows("keep"));
$("#remove-columns").addEventListener("click", () => changeColumns("delete"));
$("#keep-columns").addEventListener("click", () => changeColumns("keep"));
$("#missing-column").addEventListener("change", updateMissingActions);
$("#missing-action").addEventListener("change", updateMissingConstantField);
$("#apply-missing-value").addEventListener("click", applyMissingValueAction);
$("#apply-duplicates").addEventListener("click", handleDuplicates);
$("#apply-onehot-encoding").addEventListener("click", encodeCategoricalColumns);
$("#encoding-method").addEventListener("change", updateEncodingMethod);
$("#outlier-method").addEventListener("change", updateOutlierSettings);
$("#detect-outliers").addEventListener("click", detectOutliers);
$("#apply-outlier-action").addEventListener("click", applyOutlierAction);
$("#chart-type").addEventListener("change", updateChartControls);
$("#primary-column").addEventListener("change", () => updateChartOptions());
$("#secondary-column").addEventListener("change", () => updateChartOptions());
$("#tertiary-column").addEventListener("change", () => updateChartOptions());
$("#plot-button").addEventListener("click", createChart);
$("#generate-report").addEventListener("click", openReportDialog);
$("#report-form").addEventListener("submit", submitReport);
$("#close-report-dialog").addEventListener("click", () => $("#report-dialog").close());
$("#cancel-report").addEventListener("click", () => $("#report-dialog").close());

$("#guide-toggle").addEventListener("click", () => {
    const body = $("#chart-guide-body");
    const icon = $("#chart-guide").querySelector(".guide-toggle-icon");
    const isHidden = body.hidden;
    body.hidden = !isHidden;
    if (icon) icon.textContent = isHidden ? "⌃" : "⌄";
    const button = $("#guide-toggle");
    button.setAttribute("aria-expanded", String(!isHidden));
});

// Attach planning sidebar event listeners (robust, runs after DOM ready)
function attachPlanningListeners() {
    console.log("[EEDA Plan] Attaching planning listeners...");
    try {
        const genRecBtn = $("#generate-plan-recommendations");
        if (genRecBtn) {
            genRecBtn.addEventListener("click", (e) => {
                console.log("[EEDA Plan] Generate recommendations clicked");
                generatePlanRecommendations();
            });
            console.log("[EEDA Plan] Generate recommendations listener attached");
        } else {
            console.warn("[EEDA Plan] Generate recommendations button not found!");
        }
        const addPlanBtn = $("#add-plan-item");
        if (addPlanBtn) {
            addPlanBtn.addEventListener("click", (e) => {
                console.log("[EEDA Plan] Add step clicked");
                const input = $("#plan-new-item");
                const text = input.value.trim();
                if (!text) {
                    showMessage("Please enter a step description.", "error");
                    return;
                }
                addPlanItem(text, "custom");
                input.value = "";
            });
            console.log("[EEDA Plan] Add step listener attached");
        } else {
            console.warn("[EEDA Plan] Add step button not found!");
        }
        const planInput = $("#plan-new-item");
        if (planInput) {
            planInput.addEventListener("keydown", (event) => {
                if (event.key === "Enter") {
                    event.preventDefault();
                    const input = $("#plan-new-item");
                    const text = input.value.trim();
                    if (!text) {
                        showMessage("Please enter a step description.", "error");
                        return;
                    }
                    addPlanItem(text, "custom");
                    input.value = "";
                }
            });
            console.log("[EEDA Plan] Plan input Enter listener attached");
        } else {
            console.warn("[EEDA Plan] Plan input not found!");
        }
    } catch (error) {
        console.error("[EEDA Plan] Failed to attach planning listeners:", error);
    }
    console.log("[EEDA Plan] Listener attachment complete");
}

// Run after DOM is fully ready
if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", attachPlanningListeners);
} else {
    attachPlanningListeners();
}

// Global error handler for debugging
window.addEventListener("error", (event) => {
    console.error("[EEDA Plan] Global JS error:", event.message, "at", event.filename, ":", event.lineno);
});

function selectUtilityTab(tab) {
    const sidebar = $("#planning-sidebar");
    const showPlan = tab === "plan";
    sidebar.dataset.activeTab = tab;
    $("#planning-panel").hidden = !showPlan;
    $("#activity-panel").hidden = showPlan;
    $("#planning-tab").setAttribute("aria-selected", String(showPlan));
    $("#activity-tab").setAttribute("aria-selected", String(!showPlan));
    const isOpen = sidebar.classList.contains("visible");
    $("#toggle-activity-log").setAttribute("aria-expanded", String(isOpen));
    if (showPlan) fetchPlan();
}

function toggleUtilitySidebar(tab) {
    console.log(`[EEDA] Toggle ${tab} panel`);
    const sidebar = $("#planning-sidebar");
    if (!sidebar) {
        console.error("[EEDA] Utility sidebar not found!");
        return;
    }
    if (sidebar.classList.contains("visible") && sidebar.dataset.activeTab === tab) {
        closePlanningSidebar();
        return;
    }
    sidebar.hidden = false;
    sidebar.classList.add("visible");
    document.body.classList.add("sidebar-open");
    selectUtilityTab(tab);
}

function toggleActivityLog() {
    toggleUtilitySidebar("activity");
}

function closePlanningSidebar() {
    const sidebar = $("#planning-sidebar");
    if (!sidebar) return;
    sidebar.classList.remove("visible");
    sidebar.hidden = true;
    document.body.classList.remove("sidebar-open");
    $("#toggle-activity-log").setAttribute("aria-expanded", "false");
}

// Click outside backdrop to close
document.addEventListener("click", (event) => {
    const sidebar = $("#planning-sidebar");
    const toggle = $("#toggle-activity-log");
    if (!sidebar || sidebar.hidden) return;
    if (!sidebar.contains(event.target) && !toggle.contains(event.target)) {
        closePlanningSidebar();
    }
});

// Escape key to close
document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
        const sidebar = $("#planning-sidebar");
        if (sidebar && !sidebar.hidden && sidebar.classList.contains("visible")) {
            closePlanningSidebar();
        }
    }
});

$("#close-planning-sidebar").addEventListener("click", closePlanningSidebar);
$("#toggle-activity-log").addEventListener("click", toggleActivityLog);
$("#planning-tab").addEventListener("click", () => selectUtilityTab("plan"));
$("#activity-tab").addEventListener("click", () => selectUtilityTab("activity"));

