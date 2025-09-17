/* =======================================================
   IoT Access Admin · api.js (para recurso /areas)
   - Base: tu MockAPI
   - Colección fija: /areas
   - desired.byUserId soportado (alias: "by")
   - Usa PUT en updates/command para esquivar preflight CORS
   ======================================================= */
(() => {
  "use strict";

  // ===== Config =====
  const API_BASE = "https://68ca6817430c4476c3495764.mockapi.io/api/v1";
  const PATH = "/areas";                 // <-- tu recurso real
  window.API_BASE = API_BASE;            // expuesto a la UI

  // ===== Utils =====
  const hasCryptoUUID = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function";
  function uuid() {
    if (hasCryptoUUID) return crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
      const r = Math.random()*16|0, v = c === "x" ? r : (r&0x3|0x8);
      return v.toString(16);
    });
  }

  function buildUrl(path, params) {
    const url = new URL(API_BASE + path);
    if (params && typeof params === "object") {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== "") {
          url.searchParams.set(k, String(v));
        }
      });
    }
    return url.toString();
  }

  async function request(path, { method="GET", body, params, headers, timeout=15000 } = {}) {
    const url = buildUrl(path, params);
    const ctrl = new AbortController();
    const id = setTimeout(() => ctrl.abort(), timeout);

    const opts = {
      method,
      headers: { "Accept": "application/json", ...(headers || {}) },
      signal: ctrl.signal
    };
    if (body !== undefined) {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(body);
    }

    let res;
    try {
      res = await fetch(url, opts);
    } catch (err) {
      clearTimeout(id);
      throw new Error("Network error: " + (err?.message || err));
    }
    clearTimeout(id);

    if (!res.ok) {
      let detail = "";
      try { detail = await res.text(); } catch {}
      const e = new Error(`HTTP ${res.status} ${res.statusText} — ${detail}`);
      e.status = res.status;
      throw e;
    }

    if (res.status === 204) return null;
    try { return await res.json(); } catch { return null; }
  }

  // Normaliza estructura de un "area" (dispositivo)
  function normalizeDevice(d = {}) {
    return {
      id: d.id,
      name: d.name || "",
      deviceName: d.deviceName || "",
      ip: d.ip || "",
      status: d.status || "offline",         // "online" | "offline" | "maintenance"
      type: d.type || "entrance",
      note: d.note || "",
      state: {
        lock: d?.state?.lock || "locked",    // "locked" | "unlocked" | "ajar"
        updatedAt: d?.state?.updatedAt || new Date().toISOString()
      },
      desired: {
        commandId: d?.desired?.commandId || "",
        lock: d?.desired?.lock || "",
        byUserId: d?.desired?.byUserId || "",   // <- tu campo real
        at: d?.desired?.at || "",
        ttlSec: d?.desired?.ttlSec ?? 0,
        processedAt: d?.desired?.processedAt || "",
        result: d?.desired?.result || ""
      },
      logs: Array.isArray(d.logs) ? d.logs : []
    };
  }

  // ===== CRUD =====
  async function listDevices(params = {}) {
    const items = await request(PATH, { params });
    return (Array.isArray(items) ? items : []).map(normalizeDevice);
  }

  async function getDevice(id) {
    const d = await request(`${PATH}/${encodeURIComponent(id)}`);
    return normalizeDevice(d);
  }

  async function createDevice(payload) {
    const body = normalizeDevice(payload);
    const created = await request(PATH, { method: "POST", body });
    return normalizeDevice(created);
  }

  async function updateDevice(id, payload) {
    const body = normalizeDevice(payload);
    const updated = await request(`${PATH}/${encodeURIComponent(id)}`, { method: "PUT", body });
    return normalizeDevice(updated);
  }

  // Mantengo patch por si lo necesitas, pero usamos PUT en sendCommand/update
  async function patchDevice(id, patch) {
    const updated = await request(`${PATH}/${encodeURIComponent(id)}`, { method: "PATCH", body: patch });
    return normalizeDevice(updated);
  }

  async function deleteDevice(id) {
    await request(`${PATH}/${encodeURIComponent(id)}`, { method: "DELETE" });
    return true;
  }

  // ===== Comandos (desired) =====
/**
 * Envía un comando y lo CONFIRMA en la misma llamada (modo simulador).
 * - lock: "lock" | "unlock" | "pulse"
 * - byUserId: opcional (si no, "U3" o "admin")
 * - pulseMs: duración de apertura en ms (si lock==="pulse")
 */
async function sendCommand(id, cmd) {
  const dev = await getDevice(id); // estado actual
  const desired = {
    commandId: (crypto?.randomUUID && crypto.randomUUID()) || Math.random().toString(36).slice(2),
    lock: cmd.lock,
    byUserId: cmd.byUserId || cmd.by || "admin",
    at: new Date().toISOString(),
    ttlSec: Number.isFinite(cmd.ttlSec) ? cmd.ttlSec : 10,
    processedAt: "", // se llenará abajo
    result: ""
  };

  // 1) Determinar nuevo lock "inmediato"
  let newLock = (dev?.state?.lock || "locked");
  if (cmd.lock === "lock")   newLock = "locked";
  if (cmd.lock === "unlock") newLock = "unlocked";
  if (cmd.lock === "pulse")  newLock = "unlocked"; // abrir ahora

  const now = new Date().toISOString();

  // 2) Confirmar inmediatamente (processedAt) y actualizar state
  const ackPayload = {
    ...dev,
    desired: { ...desired, processedAt: now, result: "ok" },
    state:   { lock: newLock, updatedAt: now },
    logs:    [{ ts: now, status: dev.status, lock: newLock, note: `cmd:${cmd.lock}` }, ...(dev.logs||[])].slice(0,10)
  };
  const ack = await updateDevice(id, ackPayload);

  // 3) Si es pulse, re-cerrar luego de X ms (por defecto 2000ms)
  if (cmd.lock === "pulse") {
    const pulseMs = Number.isFinite(cmd.pulseMs) ? cmd.pulseMs : 2000;
    setTimeout(async () => {
      try {
        const later = new Date().toISOString();
        const relockPayload = {
          ...ack,
          state: { lock: "locked", updatedAt: later },
          logs: [{ ts: later, status: ack.status, lock: "locked", note: "autolock (pulse)" }, ...(ack.logs||[])].slice(0,10)
        };
        await updateDevice(id, relockPayload);
      } catch (e) {
        console.warn("auto-relock fallo:", e);
      }
    }, pulseMs);
  }

  return ack;
}


  // ===== Logs =====
  /**
   * Agrega entrada a logs (mantén máx N).
   * { ts, status, lock, note }
   */
  async function appendLog(id, entry, keep = 10) {
    const dev = await getDevice(id);
    const logs = Array.isArray(dev.logs) ? dev.logs.slice(0) : [];
    logs.unshift(entry);
    const trimmed = keep > 0 ? logs.slice(0, keep) : logs;
    const out = await updateDevice(id, { ...dev, logs: trimmed });
    return out;
  }

  // ===== Export =====
  window.API = {
    base: API_BASE,
    listDevices, getDevice, createDevice, updateDevice, patchDevice, deleteDevice,
    sendCommand, appendLog
  };
})();
