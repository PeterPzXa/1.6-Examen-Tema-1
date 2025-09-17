/* =======================================================
   IoT Access Admin · ui.js
   Utilidades de UI para Bootstrap 5
   Exporte: window.UI
   ======================================================= */
(() => {
  "use strict";

  // Crear/usar namespace global
  const UI = (window.UI = window.UI || {});

  // ===============================
  // Helpers internos
  // ===============================
  const $ = (sel, root = document) => root.querySelector(sel);

  function escapeHtml(str) {
    return String(str ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  // Crea el contenedor de toasts si no existe
  function ensureToastContainer() {
    let cont = $("#toasts");
    if (!cont) {
      const wrap = document.createElement("div");
      wrap.className = "position-fixed top-0 end-0 p-3";
      wrap.style.zIndex = 1080;
      cont = document.createElement("div");
      cont.id = "toasts";
      cont.className = "toast-container";
      wrap.appendChild(cont);
      document.body.appendChild(wrap);
    }
    return cont;
  }

  // ===============================
  // Toast (Bootstrap)
  // ===============================
  /**
   * Muestra un toast.
   * @param {string} msg
   * @param {"success"|"info"|"warning"|"danger"|"primary"|"secondary"} type
   * @param {number} delayMs
   */
  UI.toast = function toast(msg, type = "info", delayMs = 2200) {
    const cont = ensureToastContainer();
    const id = "t" + Math.random().toString(36).slice(2);
    const safeMsg = escapeHtml(msg);

    cont.insertAdjacentHTML(
      "beforeend",
      `
      <div id="${id}" class="toast align-items-center text-bg-${type} border-0" role="alert" aria-live="assertive" aria-atomic="true" data-bs-delay="${delayMs}">
        <div class="d-flex">
          <div class="toast-body">${safeMsg}</div>
          <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="Close"></button>
        </div>
      </div>`
    );

    const el = document.getElementById(id);
    try {
      const t = new bootstrap.Toast(el);
      t.show();
      el.addEventListener("hidden.bs.toast", () => el.remove());
    } catch {
      // Fallback si no está Bootstrap JS
      setTimeout(() => el.remove(), delayMs);
    }
  };

  // ===============================
  // Badges de estado y lock
  // ===============================
  UI.statusBadge = function statusBadge(status = "") {
    const s = String(status || "").toLowerCase();
    const cls =
      s === "online"
        ? "badge-status badge-status-online"
        : s === "offline"
        ? "badge-status badge-status-offline"
        : s === "maintenance"
        ? "badge-status badge-status-maintenance"
        : "badge bg-secondary";
    return `<span class="${cls} text-uppercase">${escapeHtml(status || "-")}</span>`;
  };

  UI.lockBadge = function lockBadge(lock = "") {
    const l = String(lock || "").toLowerCase();
    const cls =
      l === "locked"
        ? "badge-lock badge-lock-locked"
        : l === "unlocked"
        ? "badge-lock badge-lock-unlocked"
        : l === "ajar"
        ? "badge-lock badge-lock-ajar"
        : "badge bg-secondary";
    return `<span class="${cls} text-uppercase">${escapeHtml(lock || "-")}</span>`;
  };

  // ===============================
  // Spinner row para tablas
  // ===============================
  UI.spinnerRow = function spinnerRow(colspan = 6) {
    const cs = Number.isFinite(colspan) ? colspan : 6;
    return `
      <tr>
        <td colspan="${cs}" class="text-center py-4">
          <div class="d-flex align-items-center justify-content-center gap-3">
            <div class="spinner-border" role="status" aria-hidden="true"></div>
            <span>Cargando…</span>
          </div>
        </td>
      </tr>
    `;
  };

  // ===============================
  // Paginación Bootstrap
  // ===============================
  /**
   * Renderiza una paginación y enlaza callbacks.
   * @param {HTMLElement} container
   * @param {number} page Página actual (1-based)
   * @param {number} pages Total de páginas (>=1)
   * @param {(page:number)=>void} onChange
   */
  UI.pagination = function pagination(container, page, pages, onChange) {
    if (!container) return;
    const p = Math.max(1, Math.min(Number(page) || 1, Math.max(1, Number(pages) || 1)));
    const total = Math.max(1, Number(pages) || 1);

    if (total <= 1) {
      container.innerHTML = "";
      return;
    }

    // Construir items
    const items = [];
    const add = (label, target, disabled = false, active = false) => {
      const liCls = ["page-item"];
      if (disabled) liCls.push("disabled");
      if (active) liCls.push("active");
      const safeLabel = escapeHtml(label);
      items.push(
        `<li class="${liCls.join(" ")}">
           <a class="page-link" href="#" data-page="${target}">${safeLabel}</a>
         </li>`
      );
    };

    // Estrategia: si hay pocas páginas, listar todas; si no, ventana alrededor de la actual.
    add("«", "first", p === 1);
    add("‹", "prev", p === 1);

    if (total <= 7) {
      for (let i = 1; i <= total; i++) add(String(i), String(i), false, i === p);
    } else {
      // Ventana: 1 … p-1 p p+1 … total
      const left = Math.max(1, p - 1);
      const right = Math.min(total, p + 1);

      add("1", "1", false, p === 1);
      if (left > 2) add("…", "ellipsis-left", true);

      for (let i = left; i <= right; i++) {
        if (i !== 1 && i !== total) add(String(i), String(i), false, i === p);
      }

      if (right < total - 1) add("…", "ellipsis-right", true);
      add(String(total), String(total), false, p === total);
    }

    add("›", "next", p === total);
    add("»", "last", p === total);

    container.innerHTML = items.join("");

    // Eventos
    container.querySelectorAll("a.page-link").forEach((a) => {
      a.addEventListener("click", (ev) => {
        ev.preventDefault();
        const val = a.dataset.page;
        let target = p;
        if (val === "first") target = 1;
        else if (val === "prev") target = Math.max(1, p - 1);
        else if (val === "next") target = Math.min(total, p + 1);
        else if (val === "last") target = total;
        else if (/^\d+$/.test(val)) target = Number(val);

        if (typeof onChange === "function" && target !== p) onChange(target);
      });
    });
  };

  // ===============================
  // Formateo de fecha/hora
  // ===============================
  UI.formatDateTime = function formatDateTime(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    if (isNaN(d)) return escapeHtml(iso);
    // Formato amigable local
    return d.toLocaleString(undefined, {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });
  };

  // Exponer helpers por si se necesitan fuera
  UI.utils = { escapeHtml };
})();
