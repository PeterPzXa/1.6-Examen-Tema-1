/* ==========================================
   IoT Access Admin · control.js
   Control de dispositivos (lock/unlock/pulse)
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
    intervalMs: 2000,
    snapshots: new Map() // id -> JSON estable para comparar cambios
  };

  

  // ====== DOM ======
  const $ = (sel, root = document) => root.querySelector(sel);
  const controlList = $("#controlList");
  const btnRefresh  = $("#btnRefresh");

  // ====== Helpers UI locales (fallback si no existe window.UI) ======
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
    // Fallback: alert elegante con Bootstrap toast si existe contenedor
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
    try { new bootstrap.Toast(el).show(); } catch { /* noop */ }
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
  function isPendingDesired(d) {
    if (!d || !d.commandId || d.processedAt) return false;
    const ttl = Number.isFinite(d.ttlSec) ? d.ttlSec : 15;
    const ageSec = (Date.now() - Date.parse(d.at || 0)) / 1000;
    return ageSec >= 0 && ageSec < ttl;
  }

  // ====== Render ======
  function renderList(items) {
    if (!items.length) {
      controlList.innerHTML = `
        <div class="col-12">
          <div class="alert alert-secondary">No hay dispositivos.</div>
        </div>`;
      return;
    }

    controlList.innerHTML = items.map(renderCard).join("");
  }

  function renderCard(d) {
  const lock = d?.state?.lock || "-";
  const updated = d?.state?.updatedAt ? UI.formatDateTime(d.state.updatedAt) : "—";
  const pending = isPendingDesired(d?.desired);

  return `
    <div class="col-md-6 col-lg-4">
      <div class="card device-card h-100 card-hover" data-id="${escapeHtml(d.id)}">
        <div class="card-header d-flex justify-content-between align-items-start">
          <div class="me-2">
            <div class="fw-semibold truncate">${escapeHtml(d.name || "—")}</div>
            <div class="small text-muted text-mono">${escapeHtml(d.ip || "")}</div>
          </div>
          <div class="text-end">
            <span data-role="status-badge">${UI.statusBadge(d.status)}</span>
            <div class="small mt-1"><span class="tag" data-role="type-tag">${escapeHtml(d.type || "-")}</span></div>
          </div>
        </div>
        <div class="card-body d-flex flex-column gap-3">
          <div class="d-flex justify-content-between align-items-center">
            <div>Estado de cerradura:
              <span data-role="lock-badge">${UI.lockBadge(lock)}</span>
            </div>
            <div class="small text-muted text-end">
              <i class="bi bi-clock-history me-1"></i><span data-role="updated">${updated}</span>
            </div>
          </div>

          <div class="d-flex align-items-center gap-3">
            <div class="form-check form-switch">
              <input class="form-check-input lock-switch" type="checkbox" role="switch" ${lock==="locked"?"checked":""}>
              <label class="form-check-label"><span>${lock==="locked"?"Cerrado":"Abierto"}</span></label>
            </div>

            <button class="btn btn-outline-primary btn-sm btn-pulse">
              <i class="bi bi-lightning-charge me-1"></i>Pulse
            </button>

            <div class="ms-auto" data-role="pending">
              ${pending
                ? `<span class="badge text-bg-warning">Comando pendiente…</span>`
                : (d?.desired?.processedAt
                    ? `<span class="badge text-bg-success">Último comando: OK</span>`
                    : `<span class="text-muted small">Sin comandos</span>`)}
            </div>
          </div>
        </div>
        <div class="card-footer d-flex justify-content-between">
          <div class="small text-muted">ID: <span class="text-mono">${escapeHtml(d.id)}</span></div>
          <button class="btn btn-outline-secondary btn-sm btn-refresh-one">
            <i class="bi bi-arrow-repeat"></i>
          </button>
        </div>
      </div>
    </div>
  `;
}


  // ====== Eventos (delegación) ======
  controlList.addEventListener("change", async (ev) => {
    const sw = ev.target.closest(".lock-switch");
    if (!sw) return;
    const card = ev.target.closest(".device-card");
    const id = card?.dataset?.id;
    if (!id) return;

    // Si el switch queda checked => "lock", si no => "unlock"
    const action = sw.checked ? "lock" : "unlock";
    await triggerCommand(id, { lock: action, by: "web-control" }, card);
  });

  controlList.addEventListener("click", async (ev) => {
    const btnPulse = ev.target.closest(".btn-pulse");
    const btnRefreshOne = ev.target.closest(".btn-refresh-one");
    const card = ev.target.closest(".device-card");
    const id = card?.dataset?.id;

    if (btnPulse && id) {
      await triggerCommand(id, { lock: "pulse", by: "web-control" }, card);
    }
    if (btnRefreshOne && id) {
      await refreshOne(id, card);
    }
  });

  btnRefresh?.addEventListener("click", () => loadAll({ toast:false }));

  // ====== Acciones ======
  async function triggerCommand(id, cmd, cardEl) {
    // Deshabilitar controles mientras enviamos
    setCardLoading(cardEl, true);
    try {
      const out = await API.sendCommand(id, cmd);
      UI.toast(`Comando enviado: ${cmd.lock}`, "success");
      // Optimista: re-render solo esa tarjeta con el objeto dev que regresó el API
      updateCard(cardEl, out);
    } catch (err) {
      console.error(err);
      UI.toast("Error al enviar comando", "danger");
      // revertir switch si falló
      const sw = cardEl.querySelector(".lock-switch");
      if (sw) sw.checked = !sw.checked;
    } finally {
      setCardLoading(cardEl, false);
    }
  }

  async function refreshOne(id, cardEl) {
    setCardLoading(cardEl, true);
    try {
      const dev = await API.getDevice(id);
      updateCard(cardEl, dev);
      UI.toast("Actualizado", "info");
    } catch (err) {
      console.error(err);
      UI.toast("No se pudo actualizar", "danger");
    } finally {
      setCardLoading(cardEl, false);
    }
  }

  function setCardLoading(cardEl, loading) {
    if (!cardEl) return;
    cardEl.querySelectorAll("button, input, select").forEach(el => el.disabled = !!loading);
    // añadir spinner en botón refresh
    const btn = cardEl.querySelector(".btn-refresh-one");
    if (btn) btn.innerHTML = loading ? `<span class="spinner-border spinner-border-sm"></span>` : `<i class="bi bi-arrow-repeat"></i>`;
  }

  function updateCard(cardEl, dev) {
  if (!cardEl) return;

  // Solo actualizamos campos visibles si cambiaron
  const lock = (dev?.state?.lock || "-").toLowerCase();
  const lockWrap = cardEl.querySelector('[data-role="lock-badge"]');
  const switchEl = cardEl.querySelector(".lock-switch");
  const updatedEl = cardEl.querySelector('[data-role="updated"]');
  const pendWrap  = cardEl.querySelector('[data-role="pending"]');
  const statusWrap= cardEl.querySelector('[data-role="status-badge"]');
  const typeWrap  = cardEl.querySelector('[data-role="type-tag"]');

  // Estado del switch
  if (switchEl) {
    const shouldBeChecked = lock === "locked";
    if (switchEl.checked !== shouldBeChecked) {
      switchEl.checked = shouldBeChecked;
      const label = switchEl.closest(".form-check").querySelector(".form-check-label span");
      if (label) label.textContent = shouldBeChecked ? "Cerrado" : "Abierto";
    }
  }

  // Lock badge
  if (lockWrap) lockWrap.innerHTML = UI.lockBadge(lock);

  // Status badge
  if (statusWrap) statusWrap.innerHTML = UI.statusBadge(dev.status || "");

  // Tipo
  if (typeWrap) typeWrap.textContent = dev.type || "-";

  // Last updated
  if (updatedEl) updatedEl.textContent = dev?.state?.updatedAt ? UI.formatDateTime(dev.state.updatedAt) : "—";

  // Pending/último comando
  if (pendWrap) {
    const pending = isPendingDesired(dev?.desired);
    pendWrap.innerHTML = pending
      ? `<span class="badge text-bg-warning">Comando pendiente…</span>`
      : (dev?.desired?.processedAt
          ? `<span class="badge text-bg-success">Último comando: OK</span>`
          : `<span class="text-muted small">Sin comandos</span>`);
  }
}


  // ====== Carga y polling ======
  async function loadAll({ toast=true } = {}) {
    if (STATE.polling) return; // evitar solapar
    STATE.polling = true;
    try {
      const list = await API.listDevices();
      STATE.items = list;
      renderList(list);
      setApiOnline(true);
      if (toast) UI.toast("Datos cargados", "success");
    } catch (err) {
      console.error(err);
      setApiOnline(false);
      if (toast) UI.toast("Error al cargar dispositivos", "danger");
      controlList.innerHTML = `
        <div class="col-12">
          <div class="alert alert-danger">Error al consultar la API.</div>
        </div>`;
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

    // Construye mapa actual
    const map = new Map(list.map(d => [d.id, d]));

    // Para cada tarjeta visible, actualizar solo si cambió su snapshot
    document.querySelectorAll(".device-card").forEach(card => {
      const id = card.dataset.id;
      const dev = map.get(id);
      if (!dev) return;

      const snap = JSON.stringify({ status: dev.status, type: dev.type, lock: dev?.state?.lock, updatedAt: dev?.state?.updatedAt, desired: !!dev?.desired?.processedAt });
      if (STATE.snapshots.get(id) !== snap) {
        STATE.snapshots.set(id, snap);
        updateCard(card, dev); // actualización suave
      }
    });

    // Si hay nuevos dispositivos (o se borró alguno), re-renderizamos la lista completa 1 vez
    const known = new Set(Array.from(document.querySelectorAll(".device-card")).map(el => el.dataset.id));
    const incoming = new Set(list.map(d => d.id));
    let structureChanged = false;
    if (known.size !== incoming.size) structureChanged = true;
    else for (const k of known) if (!incoming.has(k)) { structureChanged = true; break; }

    if (structureChanged) {
      STATE.items = list;
      renderList(list); // genera tarjetas para los nuevos
      // Actualiza snapshots
      list.forEach(dev => {
        const snap = JSON.stringify({ status: dev.status, type: dev.type, lock: dev?.state?.lock, updatedAt: dev?.state?.updatedAt, desired: !!dev?.desired?.processedAt });
        STATE.snapshots.set(dev.id, snap);
      });
    }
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

  // ====== Inicio ======
  document.addEventListener("DOMContentLoaded", async () => {
    await loadAll({ toast:false });
    startPolling();
    // Parar el polling al salir
    window.addEventListener("beforeunload", stopPolling);
  });
})();
