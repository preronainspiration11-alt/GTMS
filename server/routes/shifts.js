const express = require("express");
const { q, getSetting } = require("../db");
const { saveDataUrl } = require("../lib/images");
const { ROUTE } = require("../lib/route");
const { emailShiftReport, loadShiftDetail } = require("../jobs");
const { buildReportPage } = require("../lib/report");
const router = express.Router();

const baseUrl = (req) => `${req.protocol}://${req.get("host")}`;

router.get("/active", async (req, res, next) => {
  try {
    const { rows } = await q("SELECT id FROM shifts WHERE status='active' ORDER BY started_at DESC LIMIT 1");
    res.json(rows.length ? await loadShiftDetail(rows[0].id) : null);
  } catch (e) { next(e); }
});

router.get("/", async (req, res, next) => {
  try {
    const { from, to, status } = req.query;
    const args = [];
    let where, order;
    if (status === "active") {
      where = "WHERE status='active'"; order = "started_at DESC";
    } else {
      where = "WHERE status='ended'"; order = "ended_at DESC";
      if (from) { args.push(Number(from)); where += ` AND ended_at >= $${args.length}`; }
      if (to)   { args.push(Number(to));   where += ` AND ended_at < $${args.length}`; }
    }
    const { rows } = await q(`
      SELECT s.*,
        (SELECT COUNT(*) FROM scans WHERE shift_id=s.id) AS scanned,
        (SELECT COUNT(*) FROM observations WHERE shift_id=s.id) AS obs
      FROM shifts s ${where} ORDER BY ${order}`, args);
    res.json(rows.map((r) => ({
      id: r.id, guard: r.guard_name, guardId: r.guard_id, faceImg: r.face_img,
      startedAt: r.started_at, endedAt: r.ended_at,
      scannedCount: r.scanned, obsCount: r.obs, total: ROUTE.length,
    })));
  } catch (e) { next(e); }
});

router.get("/:id", async (req, res, next) => {
  try {
    const s = await loadShiftDetail(req.params.id);
    if (!s) return res.status(404).json({ error: "Not found" });
    res.json(s);
  } catch (e) { next(e); }
});

// start a patrol — guard identification: name, ID and face photo (requirement 3)
router.post("/", async (req, res, next) => {
  try {
    const { guardName, guardId, faceImg } = req.body || {};
    if (!guardName || !guardName.trim()) return res.status(400).json({ error: "guardName is required" });
    // Multiple guards may patrol at once — each device tracks its own patrol, so
    // we do NOT end other active patrols here.
    const face = saveDataUrl(faceImg);
    const { rows } = await q(
      "INSERT INTO shifts (guard_name, guard_id, face_img, started_at, status) VALUES ($1,$2,$3,$4,'active') RETURNING id",
      [guardName.trim(), (guardId || "").trim() || null, face, Date.now()]
    );
    await q("INSERT INTO patrol_guards (shift_id, guard_name, guard_id, face_img, joined_at) VALUES ($1,$2,$3,$4,$5)",
      [rows[0].id, guardName.trim(), (guardId || "").trim() || null, face, Date.now()]);
    res.status(201).json(await loadShiftDetail(rows[0].id));
  } catch (e) { next(e); }
});

// resume / join an in-progress patrol — a different guard can finish it later
router.post("/:id/resume", async (req, res, next) => {
  try {
    const { guardName, guardId, faceImg } = req.body || {};
    if (!guardName || !guardName.trim()) return res.status(400).json({ error: "guardName is required" });
    const sh = await q("SELECT id, status FROM shifts WHERE id=$1", [req.params.id]);
    if (!sh.rows.length) return res.status(404).json({ error: "Patrol not found" });
    if (sh.rows[0].status !== "active") return res.status(409).json({ error: "This patrol is already closed" });
    await q("INSERT INTO patrol_guards (shift_id, guard_name, guard_id, face_img, joined_at) VALUES ($1,$2,$3,$4,$5)",
      [req.params.id, guardName.trim(), (guardId || "").trim() || null, saveDataUrl(faceImg), Date.now()]);
    res.json(await loadShiftDetail(req.params.id));
  } catch (e) { next(e); }
});

// scan a checkpoint — auto-records date/time/location (requirement 4)
router.post("/:id/scan", async (req, res, next) => {
  try {
    const { code, guardName, guardId } = req.body || {};
    const cpRow = ROUTE.find((c) => c.code === code);
    if (!cpRow) return res.status(400).json({ error: "Unknown checkpoint code" });
    const { rows } = await q("SELECT id FROM shifts WHERE id=$1", [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: "Shift not found" });

    // already scanned in THIS patrol → no-op (each checkpoint once per patrol)
    const already = await q("SELECT 1 FROM scans WHERE shift_id=$1 AND checkpoint_code=$2", [req.params.id, code]);
    if (already.rows.length) return res.json(await loadShiftDetail(req.params.id));

    // daily cap: a checkpoint can be scanned at most N times per calendar day
    const limit = Number(await getSetting("max_scans_per_day", "2")) || 2;
    const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0);
    const cnt = await q("SELECT COUNT(*) n FROM scans WHERE checkpoint_code=$1 AND scanned_at >= $2", [code, startOfDay.getTime()]);
    if (Number(cnt.rows[0].n) >= limit) {
      return res.status(409).json({ error: `Daily limit reached — "${cpRow.name}" has already been scanned ${limit} times today.` });
    }

    await q("INSERT INTO scans (shift_id, checkpoint_code, scanned_at, guard_name, guard_id) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (shift_id, checkpoint_code) DO NOTHING",
      [req.params.id, code, Date.now(), (guardName || "").trim() || null, (guardId || "").trim() || null]);
    res.json(await loadShiftDetail(req.params.id));
  } catch (e) { next(e); }
});

router.post("/:id/end", async (req, res, next) => {
  try {
    const { rows } = await q("SELECT id FROM shifts WHERE id=$1", [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: "Shift not found" });
    await q("UPDATE shifts SET status='ended', ended_at=$1 WHERE id=$2", [Date.now(), req.params.id]);
    res.json(await loadShiftDetail(req.params.id));
  } catch (e) { next(e); }
});

// email this patrol's report now (requirement 6, on-demand)
router.post("/:id/email", async (req, res, next) => {
  try {
    res.json(await emailShiftReport(req.params.id, { baseUrl: baseUrl(req), kind: "manual" }));
  } catch (e) { next(e); }
});

// full printable report (HTML with guard photo + observation photos) — the
// client opens it in a new tab and saves as PDF.
router.get("/:id/report", async (req, res, next) => {
  try {
    const shift = await loadShiftDetail(req.params.id);
    if (!shift) return res.status(404).json({ error: "Not found" });
    res.json({ html: buildReportPage(shift) });
  } catch (e) { next(e); }
});

module.exports = router;
