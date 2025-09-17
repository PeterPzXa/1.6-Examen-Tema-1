/* ==========================================
   IoT Access Admin · monitor.js
   Monitoreo con tarjetas y últimos 10 logs
   Auto-refresco cada 2s
   Requiere: api.js (window.API)
   ========================================== */
(() => {
  "use strict";

  // ====== Estado ======
  const STATE = {
    items: [],
    polling: false,
    timer: null,
    intervalMs: 2000
  };

  // ====== DOM ======
  const $ = (sel, root = document) => root.querySelector(sel);
  const grid = $("#grid");
  const acc  = $("#logsAccordion");
  const btnRefresh = $("#btnRefresh");

  // ====== UI helpers (fallback si no hay window.UI) ======
  const UI = window.UI || {};
  UI.statusBadge = UI.statusBadge || function statusBadge(status = "") {
    const s = String(status).toLowerCase();
    const map = {
      online: "badge-status badge-status-online",
      offline: "badge-status badge-status-offline",
      maintenance: "badge-status badge-status-maintenance"
    };
    const cls = map[s] || "badge bg-secondary";
    return `<span class="${cls} text-uppercase">${escapeHtml(status || "-")}</span>`;
  };
  UI.lockBadge = UI.lockBadge || function lockBadge(lock = "") {
    const l = String(lock).toLowerCase();
    const map = {
      locked: "badge-lock badge-lock-locked",
      unlocked: "badge-lock badge-lock-unlocked",
      ajar: "badge-lock badge-lock-ajar"
    };
    const cls = map[l] || "badge bg-secondary";
    return `<span class="${cls} text-uppercase">${escapeHtml(lock || "-")}</span>`;
  };
  UI.toast = UI.toast || function (msg, type="info") {
    const cont = $("#toasts");
    if (!cont) { console[type==="danger"?"error":"log"](msg); return; }
    const id = "t"+Math.random().toString(36).slice(2);
    cont.insertAdjacentHTML("beforeend", `
      <div id="${id}" class="toast align-items-center text-bg-${type==="danger"?"danger":type} border-0" role="alert" aria-live="assertive" aria-atomic="true" data-bs-delay="2200">
        <div class="d-flex">
          <div class="toast-body">${escapeHtml(msg)}</div>
          <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="Close"></button>
        </div>
      </div>
    `);
    const el = document.getElementById(id);
    try { new bootstrap.Toast(el).show(); } catch {}
    el.addEventListener("hidden.bs.toast", () => el.remove());
  };
  UI.formatDateTime = UI.formatDateTime || function (iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    if (isNaN(d)) return iso;
    return d.toLocaleString();
  };

  // ====== Utils ======
  function escapeHtml(str) {
    return String(str ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }
  function setApiOnline(ok) {
    const dot = $("#apiDot");
    if (!dot) return;
    dot.classList.remove("dot-online", "dot-offline", "dot-maintenance");
    dot.classList.add(ok ? "dot-online" : "dot-offline");
  }
  function skelCard() {
    return `
      <div class="col-md-6 col-lg-4">
        <div class="card device-card h-100">
          <div class="card-header">
            <div class="skel" style="height:18px;width:60%"></div>
            <div class="skel mt-2" style="height:12px;width:40%"></div>
          </div>
          <div class="card-body">
            <div class="skel mb-2" style="height:16px;width:70%"></div>
            <div class="skel" style="height:16px;width:50%"></div>
          </div>
        </div>
      </div>`;
  }
  function skelAccordion() {
    return `
      <div class="accordion-item">
        <h2 class="accordion-header">
          <button class="accordion-button" type="button">
            <span class="skel" style="height:16px;width:35%"></span>
          </button>
        </h2>
        <div class="accordion-collapse collapse show">
          <div class="accordion-body">
            <div class="skel" style="height:140px;width:100%"></div>
          </div>
        </div>
      </div>`;
  }

  // ====== Render ======
  function renderAll(devices) {
    renderGrid(devices);
    renderAccordion(devices);
  }

  function renderGrid(devices) {
    if (!devices.length) {
      grid.innerHTML = `
        <div class="col-12">
          <div class="alert alert-secondary">No hay dispositivos.</div>
        </div>`;
      return;
    }
    const html = devices.map(d => {
      const lock = d?.state?.lock || "-";
      const updated = d?.state?.updatedAt ? UI.formatDateTime(d.state.updatedAt) : "—";
      const icon = iconForLock(lock);
      const lockText = lockLabel(lock);
      return `
        <div class="col-md-6 col-lg-4">
          <div class="card device-card h-100 card-hover">
            <div class="card-header d-flex justify-content-between align-items-start">
              <div class="me-2">
                <div class="fw-semibold truncate">${escapeHtml(d.name || "—")}</div>
                <div class="small text-muted text-mono">${escapeHtml(d.ip || "")}</div>
              </div>
              <div class="text-end">
                ${UI.statusBadge(d.status)}
                <div class="small mt-1"><span class="tag">${escapeHtml(d.type || "-")}</span></div>
              </div>
            </div>
            <div class="card-body d-flex flex-column gap-3">
              <div class="d-flex align-items-center justify-content-between">
                <div class="d-flex align-items-center gap-2">
                  <i class="bi ${icon} fs-4"></i>
                  <div>Lock: ${UI.lockBadge(lock)} <span class="ms-2 text-muted small">${escapeHtml(lockText)}</span></div>
                </div>
                <div class="small text-muted">
                  <i class="bi bi-clock-history me-1"></i>${updated}
                </div>
              </div>
            </div>
            <div class="card-footer small text-muted">
              ID: <span class="text-mono">${escapeHtml(d.id)}</span>
            </div>
          </div>
        </div>
      `;
    }).join("");
    grid.innerHTML = html;
  }

  function renderAccordion(devices) {
    if (!devices.length) {
      acc.innerHTML = `<div class="alert alert-secondary m-0">No hay dispositivos para mostrar logs.</div>`;
      return;
    }
    const html = devices.map((d, i) => {
      const logs = normalizeLogs(d?.logs).slice(0, 10);
      const collapseId = `acc-${escapeHtml(d.id)}`;
      const opened = i === 0 ? "show" : "";
      return `
        <div class="accordion-item">
          <h2 class="accordion-header" id="h-${collapseId}">
            <button class="accordion-button ${i===0?"":"collapsed"}" type="button" data-bs-toggle="collapse" data-bs-target="#${collapseId}" aria-expanded="${i===0?"true":"false"}" aria-controls="${collapseId}">
              <span class="me-2 fw-semibold">${escapeHtml(d.name || "—")}</span>
              <span class="badge bg-secondary ms-2">Últimos ${logs.length}</span>
            </button>
          </h2>
          <div id="${collapseId}" class="accordion-collapse collapse ${opened}" aria-labelledby="h-${collapseId}" data-bs-parent="#logsAccordion">
            <div class="accordion-body">
              ${renderLogsTable(logs)}
            </div>
          </div>
        </div>
      `;
    }).join("");
    acc.innerHTML = html;
  }

  function renderLogsTable(rows) {
    if (!rows.length) {
      return `<div class="alert alert-light border">Sin eventos.</div>`;
    }
    const body = rows.map(r => {
      const ts = UI.formatDateTime(r.ts);
      const status = UI.statusBadge(r.status || "");
      const lock = UI.lockBadge(r.lock || "");
      const note = escapeHtml(r.note || "");
      return `
        <tr>
          <td class="text-nowrap">${ts}</td>
          <td>${status}</td>
          <td>${lock}</td>
          <td class="text-muted">${note || "—"}</td>
        </tr>
      `;
    }).join("");

    return `
      <div class="table-responsive">
        <table class="table table-sm log-table align-middle">
          <thead class="table-light">
            <tr>
              <th style="width:1%">Fecha</th>
              <th style="width:1%">Status</th>
              <th style="width:1%">Lock</th>
              <th>Nota</th>
            </tr>
          </thead>
          <tbody>${body}</tbody>
        </table>
      </div>
    `;
  }

  // ====== Helpers de datos ======
  function normalizeLogs(arr) {
    if (!Array.isArray(arr)) return [];
    // Orden descendente por ts
    return arr
      .map(x => ({
        ts: x?.ts || x?.timestamp || x?.time || "",
        status: (x?.status || "").toLowerCase(),
        lock: (x?.lock || "").toLowerCase(),
        note: x?.note || x?.reason || ""
      }))
      .filter(x => x.ts)
      .sort((a, b) => (Date.parse(b.ts) || 0) - (Date.parse(a.ts) || 0));
  }

  function iconForLock(lock = "") {
    const l = String(lock).toLowerCase();
    if (l === "locked") return "bi-lock-fill";
    if (l === "unlocked") return "bi-unlock-fill";
    if (l === "ajar") return "bi-door-open-fill";
    return "bi-question-circle";
    }
  function lockLabel(lock = "") {
    const l = String(lock).toLowerCase();
    if (l === "locked") return "Cerrado";
    if (l === "unlocked") return "Abierto";
    if (l === "ajar") return "Entreabierto";
    return "N/D";
  }

  // ====== Carga y polling ======
  async function loadAll({ toast=true } = {}) {
    if (STATE.polling) return;
    STATE.polling = true;

    // Skeletons
    grid.innerHTML = skelCard() + skelCard() + skelCard();
    acc.innerHTML = skelAccordion();

    try {
      const list = await API.listDevices();
      STATE.items = list;
      setApiOnline(true);
      renderAll(list);
      if (toast) UI.toast("Monitoreo actualizado", "success");
    } catch (err) {
      console.error(err);
      setApiOnline(false);
      grid.innerHTML = `<div class="col-12"><div class="alert alert-danger">Error al consultar la API.</div></div>`;
      acc.innerHTML = `<div class="alert alert-danger m-0">No fue posible cargar los logs.</div>`;
      if (toast) UI.toast("Error al cargar datos", "danger");
    } finally {
      STATE.polling = false;
    }
  }

  function startPolling() {
    stopPolling();
    STATE.timer = setInterval(async () => {
      try {
        const list = await API.listDevices();
        setApiOnline(true);
        // Re-render completo para mantener sincronía entre tarjetas y logs
        STATE.items = list;
        renderAll(list);
      } catch (err) {
        console.error(err);
        setApiOnline(false);
      }
    }, STATE.intervalMs);
  }
  function stopPolling() {
    if (STATE.timer) clearInterval(STATE.timer);
    STATE.timer = null;
  }

  // ====== Eventos ======
  btnRefresh?.addEventListener("click", () => loadAll({ toast:false }));

  // ====== Inicio ======
  document.addEventListener("DOMContentLoaded", async () => {
    await loadAll({ toast:false });
    startPolling();
    window.addEventListener("beforeunload", stopPolling);
  });
})();
