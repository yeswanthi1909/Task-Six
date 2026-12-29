const http = require("http"), fs = require("fs"), path = require("path");
const { DatabaseSync } = require("node:sqlite");
const crypto = require("crypto");
const envFile = path.join(__dirname, ".env");
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
const HOST = process.env.HOST || "127.0.0.1";
const USER = process.env.ADMIN_USER || "admin", PASSWORD = process.env.ADMIN_PASSWORD || "";
if (PASSWORD.length < 8) { console.error("Set ADMIN_PASSWORD (8+ characters) in .env or your host settings."); process.exit(1); }
const digest = text => crypto.createHash("sha256").update(text).digest();
const expected = digest("Basic " + Buffer.from(USER + ":" + PASSWORD).toString("base64"));
const db = new DatabaseSync(process.env.DB_FILE || path.join(__dirname, "app.db"));
db.exec(`CREATE TABLE IF NOT EXISTS applications (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT NOT NULL, role TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Applied', UNIQUE(email, role));
  CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT, action TEXT NOT NULL, at TEXT NOT NULL)`);
const track = action => db.prepare("INSERT INTO activity (action, at) VALUES (?, ?)").run(action, new Date().toISOString());
const count = col => db.prepare(`SELECT ${col} AS label, COUNT(*) AS n FROM applications GROUP BY ${col} ORDER BY n DESC`).all();
const ROLES = ["Frontend intern", "Backend intern", "UI design intern", "Data analyst intern"];
const STATUSES = ["Applied", "Shortlisted", "Selected", "Rejected"];
const files = { "/": ["index.html", "text/html"], "/app.js": ["app.js", "text/javascript"], "/styles.css": ["styles.css", "text/css"] };
const send = (res, code, body) => {
  res.writeHead(code, { "Content-Type": "application/json" });
  res.end(body === undefined ? "" : JSON.stringify(body));
};
const find = id => db.prepare("SELECT * FROM applications WHERE id = ?").get(id);
async function json(req) {
  if (!(req.headers["content-type"] || "").startsWith("application/json")) throw { code: 415, message: "Send JSON" };
  let raw = "";
  for await (const chunk of req) { raw += chunk; if (raw.length > 10000) throw { code: 413, message: "Too large" }; }
  try { return JSON.parse(raw) || {}; } catch { throw { code: 400, message: "Bad JSON" }; }
}
async function handle(req, res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Content-Security-Policy", "default-src 'self'");
  if (req.url === "/health") return send(res, 200, { ok: true });
  if (!crypto.timingSafeEqual(digest(req.headers.authorization || ""), expected)) {
    res.writeHead(401, { "WWW-Authenticate": 'Basic realm="InternTrack", charset="UTF-8"' });
    return res.end("Sign in required");
  }
  const { pathname, searchParams } = new URL(req.url, "http://localhost");
  if (req.method === "GET" && files[pathname]) {
    res.writeHead(200, { "Content-Type": files[pathname][1] + "; charset=utf-8" });
    return res.end(fs.readFileSync(path.join(__dirname, "public", files[pathname][0])));
  }
  if (pathname === "/api/roles" && req.method === "GET") return send(res, 200, ROLES);
  if (pathname === "/api/applications" && req.method === "GET")
  {
    const q = `%${searchParams.get("q") || ""}%`, role = searchParams.get("role") || "", status = searchParams.get("status") || "";
    return send(res, 200, db.prepare(`SELECT * FROM applications WHERE (name LIKE ? OR email LIKE ?)
      AND (? = '' OR role = ?) AND (? = '' OR status = ?) ORDER BY id DESC`).all(q, q, role, role, status, status));
  }
  if (pathname === "/api/analytics" && req.method === "GET")
    return send(res, 200, { total: db.prepare("SELECT COUNT(*) AS n FROM applications").get().n, status: count("status"), role: count("role") });
  if (pathname === "/api/activity" && req.method === "GET")
    return send(res, 200, db.prepare("SELECT * FROM activity ORDER BY id DESC LIMIT 15").all());
  if (pathname === "/api/applications" && req.method === "POST") {
    const b = await json(req);
    const name = String(b.name || "").trim(), email = String(b.email || "").trim().toLowerCase();
    if (name.length < 2 || !/^\S+@\S+\.\S+$/.test(email) || !ROLES.includes(b.role))
      return send(res, 400, { error: "Enter a name, a valid email and a role." });
    if (db.prepare("SELECT 1 FROM applications WHERE email = ? AND role = ?").get(email, b.role))
      return send(res, 409, { error: "This email already applied for that role." });
    const r = db.prepare("INSERT INTO applications (name, email, role) VALUES (?, ?, ?)").run(name, email, b.role);
    track(`${name} applied for ${b.role}`);
    return send(res, 201, find(Number(r.lastInsertRowid)));
  }
  const id = /^\/api\/applications\/(\d+)$/.exec(pathname)?.[1];
  if (id) {
    if (!find(Number(id))) return send(res, 404, { error: "Application not found." });
    if (req.method === "GET") return send(res, 200, find(Number(id)));
    if (req.method === "DELETE") { db.prepare("DELETE FROM applications WHERE id = ?").run(Number(id)); track(`Application #${id} deleted`); return send(res, 204); }
    if (req.method === "PATCH") {
      const b = await json(req);
      if (!STATUSES.includes(b.status)) return send(res, 400, { error: "Invalid status." });
      db.prepare("UPDATE applications SET status = ? WHERE id = ?").run(b.status, Number(id));
      track(`Application #${id} changed to ${b.status}`);
      return send(res, 200, find(Number(id)));
    }
  }
  send(res, 404, { error: "Not found" });
}
const port = process.env.PORT || 3000;
http.createServer((req, res) => handle(req, res).catch(e => send(res, e.code || 500, { error: e.code ? e.message : "Server error" })))
  .listen(port, HOST, () => console.log("Open http://localhost:" + port));
