// Builds the detailed patrol report (requirement 6): an email fragment (buildReport)
// and a full printable page with photos (buildReportPage).
const { ROUTE } = require("./route");

const pad = (n) => String(n).padStart(2, "0");
const fmtDate = (ms) => new Date(ms).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
const fmtTime = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fmtSecs = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[m]));

// guard identity — prefer the separate ID column, else parse "Name · ID"
function identity(shift) {
  const name = (shift.guard || "").split("·")[0].trim() || shift.guard || "—";
  const id = shift.guardId || ((shift.guard || "").includes("·") ? shift.guard.split("·").slice(1).join("·").trim() : "");
  return { name, id };
}
function imgSrc(photo, baseUrl) {
  if (!photo) return null;
  return photo.startsWith("data:") || photo.startsWith("http") ? photo : baseUrl + photo;
}

// ---- email fragment (kept compact for mail clients) ----
function buildReport(shift, baseUrl = "") {
  const scanned = new Map(shift.scans.map((s) => [s.code, s]));
  const missed = ROUTE.filter((c) => !scanned.has(c.code));
  const obs = shift.observations || [];
  const dur = shift.endedAt ? Math.max(1, Math.round((shift.endedAt - shift.startedAt) / 60000)) : 0;
  const { name, id } = identity(shift);
  const subject = `Guard Patrol Report — ${fmtDate(shift.startedAt)} — ${name}`;
  const face = imgSrc(shift.faceImg, baseUrl);

  const rows = ROUTE.map((c) => {
    const ts = scanned.get(c.code);
    return `<tr>
      <td style="padding:6px 8px;color:#94a3b8;font-family:monospace">${c.seq}</td>
      <td style="padding:6px 8px">${esc(c.name)}</td>
      <td style="padding:6px 8px">${esc(c.dept)}</td>
      <td style="padding:6px 8px;font-family:monospace">${ts ? fmtDate(ts) + " " + fmtTime(ts) : "—"}</td>
      <td style="padding:6px 8px;color:${ts ? "#0f7a57" : "#d9891c"};font-weight:600">${ts ? "Scanned" : "Missed"}</td>
    </tr>`;
  }).join("");

  const obsRows = obs.length
    ? obs.map((o) => {
        const cp = ROUTE.find((c) => c.code === o.checkpoint);
        const src = imgSrc(o.photo, baseUrl);
        const img = src ? `<img src="${src}" width="54" height="54" style="border-radius:8px;object-fit:cover">` : "—";
        return `<tr>
          <td style="padding:6px 8px">${img}</td>
          <td style="padding:6px 8px">${esc(cp ? cp.name : o.checkpoint)}</td>
          <td style="padding:6px 8px">${esc(o.category)}</td>
          <td style="padding:6px 8px"><b>${esc(o.dept)}</b></td>
          <td style="padding:6px 8px;color:#475569">${esc(o.remarks)}</td>
          <td style="padding:6px 8px;font-family:monospace">${fmtTime(o.ts)}</td>
          <td style="padding:6px 8px">${esc(o.status)}</td>
        </tr>`;
      }).join("")
    : `<tr><td colspan="7" style="padding:10px 8px;color:#64748b">No observations logged during this patrol.</td></tr>`;

  const html = `
  <div style="font-family:Arial,Helvetica,sans-serif;max-width:760px;color:#16202b">
    <div style="background:linear-gradient(135deg,#12905f,#0b5f43);color:#fff;padding:20px 22px;border-radius:14px 14px 0 0">
      <div style="font-size:13px;letter-spacing:2px;text-transform:uppercase;opacity:.85">Guard Tour Management System</div>
      <div style="font-size:22px;font-weight:700;margin-top:4px">Daily Patrol Report</div>
    </div>
    <div style="border:1px solid #e2e8f0;border-top:0;border-radius:0 0 14px 14px;padding:20px 22px">
      <table style="width:100%;font-size:14px;margin-bottom:16px"><tr>
        <td style="width:84px;vertical-align:top">${face ? `<img src="${face}" width="72" height="72" style="border-radius:12px;object-fit:cover;border:1px solid #e2e8f0">` : ""}</td>
        <td style="vertical-align:top">
          <table style="font-size:14px">
            <tr><td style="padding:3px 0;color:#64748b;width:140px">Guard</td><td style="padding:3px 0"><b>${esc(name)}</b></td></tr>
            <tr><td style="padding:3px 0;color:#64748b">Guard ID</td><td style="padding:3px 0">${esc(id) || "—"}</td></tr>
            <tr><td style="padding:3px 0;color:#64748b">Date</td><td style="padding:3px 0">${fmtDate(shift.startedAt)}</td></tr>
            <tr><td style="padding:3px 0;color:#64748b">Patrol window</td><td style="padding:3px 0">${fmtTime(shift.startedAt)}–${shift.endedAt ? fmtTime(shift.endedAt) : "—"} (${dur} min)</td></tr>
            <tr><td style="padding:3px 0;color:#64748b">Coverage</td><td style="padding:3px 0"><b style="color:${missed.length ? "#d9891c" : "#0f7a57"}">${shift.scans.length} / ${ROUTE.length}</b>${missed.length ? ` — ${missed.length} not covered` : " — full route"}</td></tr>
            <tr><td style="padding:3px 0;color:#64748b">Observations</td><td style="padding:3px 0">${obs.length} forwarded</td></tr>
          </table>
        </td>
      </tr></table>
      ${missed.length ? `<p style="font-size:14px"><b style="color:#d9891c">Not covered:</b> ${esc(missed.map((m) => m.name).join(", "))}.</p>` : ""}
      ${(shift.guards && shift.guards.length > 1) ? `<p style="font-size:14px"><b>Guards on this patrol:</b> ${shift.guards.map((g) => esc(g.name) + (g.id ? " (" + esc(g.id) + ")" : "")).join(", ")}.</p>` : ""}
      <h3 style="font-size:14px;margin:18px 0 6px">Area-wise checkpoint log</h3>
      <table style="width:100%;border-collapse:collapse;font-size:13px">
        <thead><tr style="text-align:left;color:#64748b;border-bottom:1px solid #e2e8f0">
          <th style="padding:6px 8px">#</th><th style="padding:6px 8px">Area / Location</th><th style="padding:6px 8px">Department</th><th style="padding:6px 8px">Patrolled at</th><th style="padding:6px 8px">By</th><th style="padding:6px 8px">Status</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <h3 style="font-size:14px;margin:18px 0 6px">Observations forwarded</h3>
      <table style="width:100%;border-collapse:collapse;font-size:13px">
        <thead><tr style="text-align:left;color:#64748b;border-bottom:1px solid #e2e8f0">
          <th style="padding:6px 8px">Photo</th><th style="padding:6px 8px">Location</th><th style="padding:6px 8px">Category</th><th style="padding:6px 8px">Department</th><th style="padding:6px 8px">Remarks</th><th style="padding:6px 8px">Time</th><th style="padding:6px 8px">Status</th></tr></thead>
        <tbody>${obsRows}</tbody>
      </table>
      <p style="color:#94a3b8;font-size:12px;margin-top:20px">Generated automatically by GTMS.</p>
    </div>
  </div>`;

  const text =
    `GTMS Daily Patrol Report\n${subject}\n\n` +
    `Guard: ${name}${id ? " (" + id + ")" : ""}\nDate: ${fmtDate(shift.startedAt)}\n` +
    `Window: ${fmtTime(shift.startedAt)}-${shift.endedAt ? fmtTime(shift.endedAt) : "-"}\n` +
    `Coverage: ${shift.scans.length}/${ROUTE.length}\n` +
    (missed.length ? `Not covered: ${missed.map((m) => m.name).join(", ")}\n` : "") +
    `Observations (${obs.length}):\n` +
    obs.map((o) => {
      const cp = ROUTE.find((c) => c.code === o.checkpoint);
      return `  - ${cp ? cp.name : o.checkpoint} — ${o.category} -> ${o.dept} (${o.status})`;
    }).join("\n");

  return { subject, html, text };
}

// ---- full standalone printable page (guard photo + observation photos) ----
function buildReportPage(shift, baseUrl = "") {
  const scanned = new Map(shift.scans.map((s) => [s.code, s]));
  const missed = ROUTE.filter((c) => !scanned.has(c.code));
  const obs = shift.observations || [];
  const dur = shift.endedAt ? Math.max(1, Math.round((shift.endedAt - shift.startedAt) / 60000)) : 0;
  const { name, id } = identity(shift);
  const face = imgSrc(shift.faceImg, baseUrl);

  const cpRows = ROUTE.map((c) => {
    const ts = scanned.get(c.code);
    return `<tr>
      <td class="mono c">${c.seq}</td><td>${esc(c.name)}</td><td class="muted">${esc(c.dept)}</td>
      <td class="mono">${ts ? fmtDate(ts) : "—"}</td><td class="mono">${ts ? fmtSecs(ts) : "—"}</td>
      <td class="${ts ? "ok" : "warn"}">${ts ? "Scanned" : "Missed"}</td></tr>`;
  }).join("");

  const obsCards = obs.length ? obs.map((o, i) => {
    const cp = ROUTE.find((c) => c.code === o.checkpoint);
    const src = imgSrc(o.photo, baseUrl);
    return `<div class="obs">
      ${src ? `<img class="obsimg" src="${src}">` : `<div class="obsimg ph">no photo</div>`}
      <div class="obsbody">
        <div class="obshead"><b>${i + 1}. ${esc(o.category)}</b> <span class="pill">${esc(o.status)}</span></div>
        <div class="muted">${esc(cp ? cp.name : o.checkpoint)} → <b>${esc(o.dept)}</b> · ${fmtDate(o.ts)} ${fmtSecs(o.ts)}</div>
        <div class="rem">${esc(o.remarks) || "<span class='muted'>(no remarks)</span>"}</div>
      </div></div>`;
  }).join("") : `<div class="muted" style="padding:10px 0">No observations logged during this patrol.</div>`;

  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>GTMS Patrol Report — ${esc(name)} — ${fmtDate(shift.startedAt)}</title>
<style>
  *{box-sizing:border-box} body{font-family:Arial,Helvetica,sans-serif;color:#16202b;margin:0;background:#f4f6f9}
  .wrap{max-width:840px;margin:0 auto;background:#fff}
  .head{background:linear-gradient(135deg,#12905f,#0b5f43);color:#fff;padding:22px 26px}
  .head .k{font-size:12px;letter-spacing:2px;text-transform:uppercase;opacity:.85}
  .head h1{margin:4px 0 0;font-size:24px}
  .body{padding:24px 26px}
  .idrow{display:flex;gap:16px;align-items:center;margin-bottom:18px}
  .idrow img{width:86px;height:86px;border-radius:14px;object-fit:cover;border:1px solid #e2e8f0}
  .idrow .nm{font-size:20px;font-weight:700} .idrow .sub{color:#64748b;font-size:14px;margin-top:2px}
  .stats{display:flex;gap:12px;margin:14px 0 22px;flex-wrap:wrap}
  .stat{flex:1;min-width:120px;border:1px solid #e8edf2;border-radius:12px;padding:12px 14px;background:#f8fafc}
  .stat .n{font-size:24px;font-weight:700} .stat .l{color:#64748b;font-size:12px}
  .g{color:#0f7a57}.a{color:#d9891c}.r{color:#d6455a}
  h3{font-size:15px;margin:22px 0 8px;border-bottom:2px solid #eef2f6;padding-bottom:6px}
  table{width:100%;border-collapse:collapse;font-size:13px}
  th{text-align:left;color:#64748b;font-weight:600;border-bottom:1px solid #e2e8f0;padding:7px 8px}
  td{padding:7px 8px;border-bottom:1px solid #f1f5f9}
  .mono{font-family:monospace}.muted{color:#64748b}.c{color:#94a3b8}.ok{color:#0f7a57;font-weight:600}.warn{color:#d9891c;font-weight:600}
  .obs{display:flex;gap:14px;border:1px solid #eef2f6;border-radius:12px;padding:12px;margin-bottom:12px;break-inside:avoid}
  .obsimg{width:120px;height:120px;border-radius:10px;object-fit:cover;flex:none;border:1px solid #e2e8f0}
  .obsimg.ph{display:flex;align-items:center;justify-content:center;color:#94a3b8;background:#f8fafc;font-size:12px}
  .obshead{font-size:15px;margin-bottom:4px} .rem{margin-top:8px;white-space:pre-wrap}
  .pill{font-size:11px;border:1px solid #e2e8f0;border-radius:20px;padding:2px 8px;color:#475569;margin-left:6px}
  .foot{color:#94a3b8;font-size:12px;margin-top:20px} .noprint{margin:16px 26px}
  .btn{background:#0f7a57;color:#fff;border:0;border-radius:10px;padding:11px 18px;font-size:14px;font-weight:600;cursor:pointer}
  @media print{.noprint{display:none}body{background:#fff}.wrap{max-width:100%}}
</style></head>
<body>
  <div class="noprint"><button class="btn" onclick="window.print()">Save as PDF / Print</button></div>
  <div class="wrap">
    <div class="head"><div class="k">Guard Tour Management System</div><h1>Patrol Report</h1></div>
    <div class="body">
      <div class="idrow">
        ${face ? `<img src="${face}">` : ""}
        <div><div class="nm">${esc(name)}</div><div class="sub">Guard ID: <b>${esc(id) || "—"}</b> · ${fmtDate(shift.startedAt)} · ${fmtTime(shift.startedAt)}–${shift.endedAt ? fmtTime(shift.endedAt) : "—"} (${dur} min)</div></div>
      </div>
      <div class="stats">
        <div class="stat"><div class="n g">${shift.scans.length}/${ROUTE.length}</div><div class="l">Checkpoints covered</div></div>
        <div class="stat"><div class="n ${missed.length ? "a" : "g"}">${missed.length}</div><div class="l">Not covered</div></div>
        <div class="stat"><div class="n r">${obs.length}</div><div class="l">Observations</div></div>
      </div>
      ${missed.length ? `<p><b class="a">Not covered:</b> ${esc(missed.map((m) => m.name).join(", "))}.</p>` : ""}
      ${(shift.guards && shift.guards.length > 1) ? `<h3>Guards on this patrol (${shift.guards.length})</h3><div style="display:flex;gap:16px;flex-wrap:wrap;margin-bottom:4px">${shift.guards.map((g) => `<div style="display:flex;gap:8px;align-items:center">${imgSrc(g.faceImg, baseUrl) ? `<img src="${imgSrc(g.faceImg, baseUrl)}" width="40" height="40" style="border-radius:9px;object-fit:cover">` : ""}<div><div style="font-weight:600;font-size:13px">${esc(g.name)}</div><div class="muted" style="font-size:12px">ID ${esc(g.id) || "\u2014"} · joined ${fmtTime(g.joinedAt)}</div></div></div>`).join("")}</div>` : ""}
      <h3>Area-wise patrolling log</h3>
      <table><thead><tr><th>#</th><th>Area / Location</th><th>Department</th><th>Date</th><th>Time</th><th>By</th><th>Status</th></tr></thead>
      <tbody>${cpRows}</tbody></table>
      <h3>Observations &amp; photographs (${obs.length})</h3>
      ${obsCards}
      <div class="foot">Generated by GTMS · ${fmtDate(Date.now())} ${fmtSecs(Date.now())}</div>
    </div>
  </div>
</body></html>`;
}

module.exports = { buildReport, buildReportPage };
