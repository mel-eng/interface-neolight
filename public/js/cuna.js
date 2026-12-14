// =========================================================
// public/js/cuna.js
// Tarjeta de la cuna balanza (equipo CUNA-01) en los paneles
// del tutor y del doctor: peso, talla y temperatura en vivo,
// y el botón para guardar la medición en la ficha.
// =========================================================

import { apiFetch } from "./config.js";
import { setTempCunaProvider, pintarTempCuna } from "./patient-telemetry.js";

// Temperatura de la cuna para el cuadro "temperatura corporal" del tutor
function tempCunaDelPaciente() {
  const c = current || {};
  if (role !== "tutor" || !c.online || c.temp_c == null) return null;
  const pid = Number(getPatientId());
  return pid && Number(c.paciente_id) === pid ? Number(c.temp_c) : null;
}

let role = null;
let getPatientId = () => null;
let lampPatientId = null;
let current = { online: false };
let bound = false;
let poll = null;

const fmt = (v, d = 0) => (v == null || !Number.isFinite(Number(v)) ? "—" : Number(v).toLocaleString("es-BO", { maximumFractionDigits: d, minimumFractionDigits: d }));
const tempTone = t => t == null ? "" : t < 36.5 ? "is-low" : t > 37.5 ? "is-high" : "is-ok";
const tempText = t => t == null ? "" : t < 36.5 ? "Baja" : t > 37.5 ? "Alta" : "Normal";

function cardHtml() {
  return `
    <div class="cuna-card-head">
      <h3><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10h18v3a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6z"/><path d="M6 19l-1 2M18 19l1 2M7 10V7a5 5 0 0 1 10 0v3"/></svg>Cuna</h3>
      <span class="cuna-pill" data-k="estado">Sin conexión</span>
    </div>
    <div class="cuna-grid">
      <div><small>Peso</small><b data-k="peso">—</b><em data-k="estable"></em></div>
      <div><small>Talla</small><b data-k="talla">—</b><em></em></div>
      <div class="cuna-temp-cell"><small>Temperatura</small><b data-k="temp">—</b><em data-k="tempEstado"></em>${role === "doctor" ? `<button type="button" class="cuna-temp-cal-btn" data-k="calTemp" title="Calibrar la temperatura con un termómetro">Calibrar</button>` : ""}</div>
    </div>
    <button type="button" class="cuna-save" data-k="guardar" disabled>Guardar en la ficha</button>
    <p class="cuna-note" data-k="nota" aria-live="polite"></p>`;
}

function mount() {
  const places = [
    { parent: document.querySelector("#view-dashboard-patient .patient-connection-card"), where: "beforebegin", id: "ptCunaCard" },
    { parent: document.getElementById("doctorSystemStatus")?.closest(".doctor-rail-card"), where: "afterend", id: "docCunaCard" },
  ];
  for (const p of places) {
    if (!p.parent || document.getElementById(p.id)) continue;
    const card = document.createElement("div");
    card.id = p.id;
    card.className = `cuna-card ${p.id === "docCunaCard" ? "doctor-rail-card" : ""}`;
    card.innerHTML = cardHtml();
    card.querySelector('[data-k="guardar"]').addEventListener("click", save);
    card.querySelector('[data-k="calTemp"]')?.addEventListener("click", abrirCalTemp);
    if (role === "doctor") {
      const celda = card.querySelector(".cuna-temp-cell");
      celda.classList.add("is-clickable");
      celda.addEventListener("click", e => { if (!e.target.closest("button")) abrirCalTemp(); });
    }
    p.parent.insertAdjacentElement(p.where, card);
  }
}

function paint() {
  const c = current || {};
  if (role === "tutor") pintarTempCuna();
  document.querySelectorAll(".cuna-card").forEach(card => {
    const set = (k, v) => { const el = card.querySelector(`[data-k="${k}"]`); if (el) el.textContent = v; };
    card.dataset.online = c.online ? "1" : "0";
    set("estado", c.online ? "Conectada" : "Sin conexión");
    set("peso", c.online && c.peso_g != null ? `${fmt(c.peso_g / 1000, 2)} kg` : "—");
    set("estable", c.online && c.peso_g != null ? (c.estable === false ? "Midiendo…" : "Estable") : "");
    set("talla", c.online && c.talla_cm != null ? `${fmt(c.talla_cm, 1)} cm` : "—");
    set("temp", c.online && c.temp_c != null ? `${fmt(c.temp_c, 1)} °C` : "—");
    set("tempEstado", c.online ? tempText(c.temp_c) : "");
    const t = card.querySelector('[data-k="temp"]');
    if (t) t.className = c.online ? tempTone(c.temp_c) : "";
    const btn = card.querySelector('[data-k="guardar"]');
    const m = c.medida;
    if (btn) btn.disabled = !patientId() || (m ? Number(m.guardada_en) === Number(patientId())
      : (!c.online || (c.peso_g == null && c.talla_cm == null) || c.estable === false));
  });
}

function patientId() {
  return role === "doctor" ? lampPatientId : getPatientId();
}

async function save(event) {
  const card = event.currentTarget.closest(".cuna-card");
  const note = card.querySelector('[data-k="nota"]');
  const id = patientId();
  if (!id) { note.textContent = "No hay un paciente asignado a la lámpara."; return; }
  event.currentTarget.disabled = true;
  try {
    const res = await apiFetch(`/api/patients/${id}/antropometria`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ origen: "cuna" }),
    });
    const data = await res.json().catch(() => ({}));
    note.textContent = res.ok
      ? `Guardado en la ficha: ${data.peso_g != null ? fmt(data.peso_g / 1000, 2) + " kg" : ""}${data.peso_g != null && data.talla_cm != null ? " · " : ""}${data.talla_cm != null ? fmt(data.talla_cm, 1) + " cm" : ""}`
      : (data.message || "No se pudo guardar.");
    note.dataset.ok = res.ok ? "1" : "0";
  } catch (_) {
    note.textContent = "Sin conexión con el servidor."; note.dataset.ok = "0";
  }
  paint();
}

async function refresh() {
  try {
    const res = await apiFetch("/api/cuna/estado");
    if (res.ok) { current = (await res.json()).cuna || { online: false }; paint(); }
  } catch (_) {}
}

export function initCuna(currentRole, { patientId: getter } = {}) {
  role = currentRole;
  if (role !== "tutor" && role !== "doctor") return;
  getPatientId = typeof getter === "function" ? getter : () => null;
  if (role === "tutor") setTempCunaProvider(tempCunaDelPaciente);
  mount();
  if (!bound) {
    bound = true;
    window.addEventListener("neolight:cuna", e => { if (role) { current = e.detail || { online: false }; paint(); } });
    window.addEventListener("neolight:telemetry", e => {
      if (!role) return;
      if (e.detail?.paciente_id) lampPatientId = e.detail.paciente_id;
      if (e.detail?.cuna) { current = e.detail.cuna; paint(); }
    });
  }
  window.clearInterval(poll);
  poll = window.setInterval(() => { if (role) refresh(); }, 5000);   // detecta cuándo la cuna se desconecta
  refresh();
}

export function stopCuna() {
  role = null;
  cerrarCalTemp();
  setTempCunaProvider(null);
  window.clearInterval(poll);
}

// =========================================================
// v36: modo calibración de la temperatura corporal
// Se abre tocando la temperatura (solo la doctora). Compara con un
// termómetro clínico y corrige el desfase del NTC (1 punto).
// =========================================================
let calTimer = null;
let calMsgId = null;
let calEsperando = 0;

function calHtml() {
  return `
  <div class="cuna-cal-box" role="dialog" aria-modal="true" aria-labelledby="cunaCalTitulo">
    <button type="button" class="cuna-cal-x" data-c="cerrar" aria-label="Cerrar">×</button>
    <h3 id="cunaCalTitulo">Calibrar temperatura corporal</h3>
    <div class="cuna-cal-live">
      <b data-c="temp">—</b>
      <span data-c="estado" class="cuna-cal-estado">Conectando…</span>
    </div>
    <ol class="cuna-cal-pasos">
      <li>Pon el sensor de la cuna y el termómetro <b>juntos</b> en la misma zona (axila o abdomen).</li>
      <li>Espera a que aquí diga <b>ESTABLE</b> y a que pite el termómetro.</li>
      <li>Escribe lo que marca el termómetro y toca <b>Calibrar</b>.</li>
    </ol>
    <label class="cuna-cal-input"><span>Termómetro (°C)</span>
      <input data-c="valor" type="number" inputmode="decimal" min="30" max="43" step="0.1" placeholder="36.5"></label>
    <div class="cuna-cal-acciones">
      <button type="button" class="cuna-save" data-c="calibrar">Calibrar</button>
      <button type="button" class="cuna-cal-sec" data-c="restaurar">Volver a la de fábrica</button>
    </div>
    <p class="cuna-cal-msg" data-c="msg" aria-live="polite"></p>
    <small class="cuna-cal-info" data-c="info"></small>
  </div>`;
}

function calEl(k) { return document.querySelector(`#cunaCalModal [data-c="${k}"]`); }

function calMsg(texto, ok) {
  const el = calEl("msg");
  if (!el) return;
  el.textContent = texto || "";
  el.dataset.ok = ok == null ? "" : ok ? "1" : "0";
}

function abrirCalTemp() {
  let m = document.getElementById("cunaCalModal");
  if (!m) {
    m = document.createElement("div");
    m.id = "cunaCalModal";
    m.className = "cuna-cal-modal";
    m.innerHTML = calHtml();
    document.body.appendChild(m);
    m.addEventListener("click", e => { if (e.target === m) cerrarCalTemp(); });
    calEl("cerrar").addEventListener("click", cerrarCalTemp);
    calEl("calibrar").addEventListener("click", () => enviarCal({ valor: calEl("valor").value }));
    calEl("restaurar").addEventListener("click", () => {
      if (window.confirm("¿Volver a la calibración de fábrica del sensor?")) enviarCal({ accion: "restaurar" });
    });
    calEl("valor").addEventListener("keydown", e => { if (e.key === "Enter") enviarCal({ valor: calEl("valor").value }); });
    document.addEventListener("keydown", e => { if (e.key === "Escape") cerrarCalTemp(); });
  }
  m.hidden = false;
  calMsg("");
  calMsgId = null;
  calEsperando = 0;
  leerCal();
  window.clearInterval(calTimer);
  calTimer = window.setInterval(leerCal, 1000);
  window.setTimeout(() => calEl("valor")?.focus(), 50);
}

function cerrarCalTemp() {
  const m = document.getElementById("cunaCalModal");
  if (m) m.hidden = true;
  window.clearInterval(calTimer);
  calTimer = null;
}

async function leerCal() {
  try {
    const res = await apiFetch("/api/cuna/temp-cal");
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { calEl("estado").textContent = d.message || "Sin permiso"; return; }
    const temp = calEl("temp"), est = calEl("estado"), btn = calEl("calibrar");
    if (!d.online) {
      temp.textContent = "—";
      est.textContent = "Cuna sin conexión (T T M T T prende el WiFi)";
      est.dataset.tono = "mal";
    } else {
      temp.textContent = d.temp_c != null ? `${fmt(d.temp_c, 1)} °C` : "—";
      est.textContent = d.estable ? "ESTABLE: lista para calibrar"
        : d.estimada != null ? `Se está acomodando… (va a ~${fmt(d.estimada, 1)} °C)` : "Se está acomodando… espera";
      est.dataset.tono = d.estable ? "ok" : "espera";
    }
    if (btn) btn.disabled = !d.online || calEsperando > 0;
    const info = calEl("info");
    if (info) info.textContent = d.online
      ? `${d.fw || ""}${d.correccion != null ? ` · corrección actual ${d.correccion > 0 ? "+" : ""}${fmt(d.correccion, 2)} °C` : ""}`
      : "";
    // respuesta de la cuna
    if (d.msg_id != null && d.msg_id !== calMsgId) {
      if (calMsgId !== null && calEsperando && d.msg) {
        calMsg(d.msg, !/no |ojo|revisa|cuadran|falla/i.test(d.msg));
        calEsperando = 0;
      }
      calMsgId = d.msg_id;
    }
    if (calEsperando && Date.now() - calEsperando > 12000) {
      calMsg("La cuna no respondió. Revisa que siga conectada.", false);
      calEsperando = 0;
    }
  } catch (_) {
    calEl("estado").textContent = "Sin conexión con el servidor";
  }
}

async function enviarCal(body) {
  if (body.valor != null) {
    const v = Number(String(body.valor).replace(",", "."));
    if (!(v >= 30 && v <= 43)) { calMsg("Escribe lo que marca el termómetro (30 a 43 °C).", false); return; }
  }
  calMsg("Enviando a la cuna…", null);
  try {
    const res = await apiFetch("/api/cuna/temp-cal", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { calMsg(d.message || "No se pudo enviar.", false); return; }
    calEsperando = Date.now();
    calMsg("Esperando respuesta de la cuna…", null);
  } catch (_) {
    calMsg("Sin conexión con el servidor.", false);
  }
}
