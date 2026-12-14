// =========================================================
// public/js/lampara-asignar.js  (v37)
// Panel del paciente (tutor): botón rojo "Asignar lámpara a este
// paciente". La lámpara trabaja para un solo paciente; si es otro,
// aquí se la pasa a este. Si ya es de este paciente, se ve en verde.
// =========================================================
import { apiFetch } from "./config.js";

let getPid = () => null;
let timer = null;
let asignadaA = null;

function card() {
  let c = document.getElementById("ptLamparaCard");
  if (c) return c;
  const ref = document.querySelector("#view-dashboard-patient .patient-connection-card");
  if (!ref) return null;
  c = document.createElement("div");
  c.id = "ptLamparaCard";
  c.className = "lampara-asig-card";
  c.innerHTML = `
    <div class="lampara-asig-txt">
      <b>Lámpara NEOLIGHT</b>
      <small data-k="estado">Revisando…</small>
    </div>
    <button type="button" class="lampara-asig-btn" data-k="btn" hidden>Asignar lámpara a este paciente</button>
    <p class="lampara-asig-msg" data-k="msg" aria-live="polite"></p>`;
  ref.insertAdjacentElement("beforebegin", c);
  c.querySelector('[data-k="btn"]').addEventListener("click", asignar);
  return c;
}

function pintar() {
  const c = card(); if (!c) return;
  const pid = Number(getPid());
  const mia = pid && Number(asignadaA) === pid;
  c.dataset.mia = mia ? "1" : "0";
  c.querySelector('[data-k="estado"]').textContent = mia
    ? "Asignada a este paciente"
    : asignadaA ? "Está asignada a otro paciente" : "Sin paciente asignado";
  c.querySelector('[data-k="btn"]').hidden = !!mia || !pid;
}

async function leer() {
  try {
    const r = await apiFetch("/api/lampara/asignada");
    if (r.ok) { asignadaA = (await r.json()).paciente_id; pintar(); }
  } catch (_) {}
}

async function asignar() {
  const pid = Number(getPid());
  if (!pid) return;
  if (!window.confirm("¿Asignar la lámpara a este paciente? Si otro paciente la estaba usando, su sesión se cierra y la luz se apaga.")) return;
  const c = card();
  const btn = c.querySelector('[data-k="btn"]'), msg = c.querySelector('[data-k="msg"]');
  btn.disabled = true; msg.textContent = "Asignando…";
  try {
    const r = await apiFetch(`/api/patients/${pid}/asignar-lampara`, { method: "POST" });
    const d = await r.json().catch(() => ({}));
    msg.textContent = d.message || (r.ok ? "Lámpara asignada." : "No se pudo asignar.");
    msg.dataset.ok = r.ok ? "1" : "0";
    if (r.ok) asignadaA = pid;
  } catch (_) { msg.textContent = "Sin conexión con el servidor."; msg.dataset.ok = "0"; }
  btn.disabled = false;
  pintar();
}

export function initLamparaAsignar(role, { patientId } = {}) {
  if (role !== "tutor") return;
  getPid = typeof patientId === "function" ? patientId : () => null;
  card(); pintar(); leer();
  window.clearInterval(timer);
  timer = window.setInterval(leer, 5000);
}

export function stopLamparaAsignar() {
  window.clearInterval(timer);
  document.getElementById("ptLamparaCard")?.remove();
}
