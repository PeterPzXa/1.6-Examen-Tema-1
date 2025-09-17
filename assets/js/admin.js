/* ========================================
   IoT Access Admin · admin.js (CRUD)
   Requiere: api.js (window.API) y ui.js (window.UI)
   ======================================== */
(() => {
  "use strict";

  // ======= Estado global sencillo =======
  const STATE = {
    items: [],        // Todos los dispositivos (desde API)
    filtered: [],     // Filtrados por búsqueda/filtros
    page: 1,
    pageSize: 10,
    search: "",
    status: "",
    type: "",
    current: null     // Dispositivo en edición
  };

  // ======= Helpers DOM =======
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  // Elementos
  const tblBody     = $("#tblBody");
  const pagination  = $("#pagination");
  const searchInput = $("#searchInput");
  const statusFilter= $("#statusFilter");
  const typeFilter  = $("#typeFilter");
  const btnRefresh  = $("#btnRefresh");
  const btnNew      = $("#btnNew");

  // Modal y formulario
  const deviceModalEl = $("#deviceModal");
  const deviceModal   = deviceModalEl ? new bootstrap.Modal(deviceModalEl) : null;
  const deviceForm    = $("#deviceForm");
  const deviceModalLabel = $("#deviceModalLabel");
  const btnDelete     = $("#btnDelete");
  const btnSave       = $("#btnSave");

  // Campos del form
  const f = {
    id:   $("#devId"),
    name: $("#devName"),
    ip:   $("#devIp"),
    status: $("#devStatus"),
    type: $("#devType"),
    lock: $("#devLock"),
    note: $("#devNote")
  };

  // ======= Render Tabla =======
  function renderTablePage() {
    // Paginación básica
    const total = STATE.filtered.length;
    const pages = Math.max(1, Math.ceil(total / STATE.pageSize));
    if (STATE.page > pages) STATE.page = pages;

    const start = (STATE.page - 1) * STATE.pageSize;
    const end   = start + STATE.pageSize;
    const rows  = STATE.filtered.slice(start, end);

    // Render filas
    if (!rows.length) {
      tblBody.innerHTML = `
        <tr>
          <td colspan="7" class="text-center text-muted py-4">
            No hay dispositivos que coincidan con el filtro.
          </td>
        </tr>`;
    } else {
      tblBody.innerHTML = rows.map(renderRow).join("");
    }

    // Render paginación
    if (window.UI && typeof UI.pagination === "function") {
      UI.pagination(pagination, STATE.page, pages, (page) => {
        STATE.page = page;
        renderTablePage();
      });
    } else {
      // Fallback simple
      pagination.innerHTML = `
        <li class="page-item ${STATE.page===1?'disabled':''}">
          <a class="page-link" href="#" data-page="prev">Anterior</a>
        </li>
        <li class="page-item disabled"><span class="page-link">${STATE.page}/${pages}</span></li>
        <li class="page-item ${STATE.page===pages?'disabled':''}">
          <a class="page-link" href="#" data-page="next">Siguiente</a>
        </li>`;
    }
  }

  function renderRow(d) {
    const statusBadge = (window.UI?.statusBadge?.(d.status)) ??
      `<span class="badge bg-secondary">${escapeHtml(d.status||"-")}</span>`;

    const lock = d?.state?.lock || "-";
    const lockBadge = (window.UI?.lockBadge?.(lock)) ??
      `<span class="badge bg-secondary">${escapeHtml(lock)}</span>`;

    const updatedAt = d?.state?.updatedAt ? (window.UI?.formatDateTime?.(d.state.updatedAt) || d.state.updatedAt) : "—";

    return `
      <tr data-id="${d.id}">
        <td>
          <div class="fw-semibold truncate">${escapeHtml(d.name || "—")}</div>
          <div class="small text-muted">${escapeHtml(d.id || "")}</div>
        </td>
        <td class="text-mono">${escapeHtml(d.ip || "—")}</td>
        <td>${statusBadge}</td>
        <td><span class="tag">${escapeHtml(d.type || "—")}</span></td>
        <td>${lockBadge}</td>
        <td class="text-nowrap"><span class="small text-muted">${updatedAt}</span></td>
        <td class="text-end col-actions">
          <button class="btn btn-sm btn-outline-primary btn-edit">
            <i class="bi bi-pencil-square me-1"></i>Editar
          </button>
        </td>
      </tr>
    `;
  }

  // ======= Carga desde API + filtros =======
  async function loadDevices({ showToast=true } = {}) {
    // Indicador simple/skeleton
    if (window.UI?.spinnerRow) {
      tblBody.innerHTML = UI.spinnerRow(7);
    } else {
      tblBody.innerHTML = `<tr><td colspan="7" class="text-center py-4">Cargando…</td></tr>`;
    }

    try {
      const list = await API.listDevices();
      STATE.items = Array.isArray(list) ? list : [];
      applyFilters();
      setApiOnline(true);
      if (showToast) UI?.toast?.("Datos cargados", "success");
    } catch (err) {
      console.error(err);
      setApiOnline(false);
      if (showToast) UI?.toast?.("Error al cargar dispositivos", "danger");
      tblBody.innerHTML = `
        <tr>
          <td colspan="7" class="text-center text-danger py-4">
            Error al consultar la API
          </td>
        </tr>`;
    }
  }

  function applyFilters() {
    const q = (STATE.search || "").trim().toLowerCase();
    const st = (STATE.status || "").toLowerCase();
    const ty = (STATE.type || "").toLowerCase();

    let out = STATE.items;

    if (q) {
      out = out.filter(d => (d.name||"").toLowerCase().includes(q) || (d.ip||"").toLowerCase().includes(q));
    }
    if (st) {
      out = out.filter(d => (d.status||"").toLowerCase() === st);
    }
    if (ty) {
      out = out.filter(d => (d.type||"").toLowerCase() === ty);
    }

    STATE.filtered = out;
    STATE.page = 1;
    renderTablePage();
  }

  // ======= Acciones Tabla =======
  tblBody.addEventListener("click", (ev) => {
    const btn = ev.target.closest(".btn-edit");
    if (!btn) return;
    const tr = ev.target.closest("tr");
    const id = tr?.dataset?.id;
    if (!id) return;
    onEdit(id);
  });

  pagination.addEventListener("click", (ev) => {
    const a = ev.target.closest("a.page-link");
    if (!a) return;
    ev.preventDefault();
    const pages = Math.max(1, Math.ceil(STATE.filtered.length / STATE.pageSize));
    const data = a.dataset.page;
    if (data === "prev" && STATE.page > 1) { STATE.page--; renderTablePage(); }
    if (data === "next" && STATE.page < pages) { STATE.page++; renderTablePage(); }
  });

  // Filtros / búsqueda
  let searchDebounce;
  searchInput.addEventListener("input", () => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => {
      STATE.search = searchInput.value || "";
      applyFilters();
    }, 200);
  });
  statusFilter.addEventListener("change", () => { STATE.status = statusFilter.value || ""; applyFilters(); });
  typeFilter.addEventListener("change", () => { STATE.type = typeFilter.value || ""; applyFilters(); });

  // Botones principales
  btnRefresh.addEventListener("click", () => loadDevices({ showToast:false }));
  btnNew.addEventListener("click", onCreate);

  // ======= Crear / Editar =======
  function onCreate() {
    STATE.current = null;
    deviceModalLabel.textContent = "Nuevo dispositivo";
    btnDelete.classList.add("d-none");
    deviceForm.reset();

    // Valores por defecto
    f.id.value = "";
    f.status.value = "online";
    f.type.value = "entrance";
    f.lock.value = "locked";
    f.note.value = "";

    deviceModal?.show();
  }

  async function onEdit(id) {
    try {
      UI?.toast?.("Abriendo dispositivo…", "info");
      const item = await API.getDevice(id);
      if (!item) throw new Error("No encontrado");

      STATE.current = item;
      deviceModalLabel.textContent = `Editar: ${item.name || id}`;
      btnDelete.classList.remove("d-none");

      f.id.value     = item.id || "";
      f.name.value   = item.name || "";
      f.ip.value     = item.ip || "";
      f.status.value = item.status || "offline";
      f.type.value   = item.type || "entrance";
      f.lock.value   = item?.state?.lock || "locked";
      f.note.value   = item.note || "";

      deviceModal?.show();
    } catch (err) {
      console.error(err);
      UI?.toast?.("No fue posible abrir el dispositivo", "danger");
    }
  }

  deviceForm.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    btnSave.disabled = true;

    // Construir payload
    const payload = {
      name:   (f.name.value || "").trim(),
      ip:     (f.ip.value || "").trim(),
      status: f.status.value,
      type:   f.type.value,
      note:   f.note.value || ""
    };

    // Estructura state/desired/logs conservando lo que hubiese
    const nowISO = new Date().toISOString();
    const baseState = STATE.current?.state || {};
    payload.state = {
      ...baseState,
      lock: f.lock.value,
      updatedAt: nowISO
    };

    if (STATE.current?.desired) payload.desired = STATE.current.desired;
    if (STATE.current?.logs)    payload.logs    = STATE.current.logs;

    try {
      if (!f.id.value) {
        // CREATE
        const created = await API.createDevice(payload);
        UI?.toast?.("Dispositivo creado", "success");
        deviceModal?.hide();
        // Insertamos en memoria y re-renderizamos
        STATE.items.unshift(created);
        applyFilters();
      } else {
        // UPDATE
        const updated = await API.updateDevice(f.id.value, payload);
        UI?.toast?.("Cambios guardados", "success");
        deviceModal?.hide();
        // Actualizamos en memoria
        const idx = STATE.items.findIndex(x => x.id === updated.id);
        if (idx >= 0) STATE.items[idx] = updated;
        applyFilters();
      }
    } catch (err) {
      console.error(err);
      UI?.toast?.("Error al guardar", "danger");
    } finally {
      btnSave.disabled = false;
    }
  });

  btnDelete.addEventListener("click", async () => {
    const id = f.id.value;
    if (!id) return;
    if (!confirm("¿Eliminar este dispositivo? Esta acción no se puede deshacer.")) return;

    btnDelete.disabled = true;
    try {
      await API.deleteDevice(id);
      UI?.toast?.("Dispositivo eliminado", "success");
      deviceModal?.hide();
      // Quitar de memoria y re-render
      STATE.items = STATE.items.filter(x => x.id !== id);
      applyFilters();
    } catch (err) {
      console.error(err);
      UI?.toast?.("Error al eliminar", "danger");
    } finally {
      btnDelete.disabled = false;
    }
  });

  // ======= Utilidades =======
  function setApiOnline(ok) {
    const dot = $("#apiDot");
    if (!dot) return;
    dot.classList.remove("dot-online", "dot-offline", "dot-maintenance");
    dot.classList.add(ok ? "dot-online" : "dot-offline");
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  // ======= Inicio =======
  document.addEventListener("DOMContentLoaded", () => {
    loadDevices({ showToast:false });
  });
})();
