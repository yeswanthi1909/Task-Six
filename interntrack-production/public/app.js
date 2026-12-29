const $ = id => document.getElementById(id);
const STATUSES = ["Applied", "Shortlisted", "Selected", "Rejected"];
async function api(method, url, body) {
  let res;
  try {
    res = await fetch(url, { method, headers: body && { "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
  } catch { throw new Error("Cannot reach the server. Check that node server.js is running."); }
  const data = res.status === 204 ? null : await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}
async function run(task, success) {
  try { await task(); $("msg").textContent = success; }
  catch (err) { $("msg").textContent = err.message; }
  await load().catch(err => { $("list").textContent = err.message; });
}
const el = (tag, text, cls = "") => Object.assign(document.createElement(tag), { textContent: text, className: cls });
function bars(id, data, total) {
  $(id).replaceChildren(...data.map(d => {
    const row = el("div", "", "bar"), meter = el("meter", "");
    meter.max = total; meter.value = d.n;
    row.append(el("span", d.label), meter, el("b", d.n));
    return row;
  }));
  if (!data.length) $(id).textContent = "No data yet.";
}
function draw(stats, activity) {
  const n = s => stats.status.find(d => d.label === s)?.n || 0;
  $("stats").replaceChildren(...[["Applications", stats.total], ["Shortlisted", n("Shortlisted")], ["Selected", n("Selected")]].map(([label, value]) => {
    const box = el("div", label, "box"); box.append(el("strong", value)); return box;
  }));
  bars("byStatus", stats.status, stats.total);
  bars("byRole", stats.role, stats.total);
  $("log").replaceChildren(...activity.map(a => el("li", `${a.action} (${new Date(a.at).toLocaleString()})`)));
}
async function load() {
  const query = new URLSearchParams({ q: $("q").value, role: $("fRole").value, status: $("fStatus").value });
  const [rows, stats, activity] = await Promise.all([api("GET", "/api/applications?" + query), api("GET", "/api/analytics"), api("GET", "/api/activity")]);
  draw(stats, activity);
  $("list").replaceChildren(...rows.map(row => {
    const item = document.createElement("div"), info = document.createElement("div");
    const select = document.createElement("select"), remove = document.createElement("button");
    item.className = "item";
    info.textContent = `${row.name} (${row.email}), ${row.role}`;
    select.setAttribute("aria-label", "Status for " + row.name);
    select.append(...STATUSES.map(s => new Option(s, s, false, s === row.status)));
    select.onchange = () => run(() => api("PATCH", "/api/applications/" + row.id, { status: select.value }), "Status updated.");
    remove.textContent = "Delete";
    remove.onclick = () => {
      if (remove.textContent === "Delete") return void (remove.textContent = "Confirm delete");
      run(() => api("DELETE", "/api/applications/" + row.id), "Application deleted.");
    };
    item.append(info, select, remove);
    return item;
  }));
  if (!rows.length) $("list").textContent = stats.total ? "No matches. Change the search or filters." : "No applications yet. Send one with the form.";
}
$("form").onsubmit = e => {
  e.preventDefault();
  const form = e.target;
  run(async () => { await api("POST", "/api/applications", Object.fromEntries(new FormData(form))); form.reset(); }, "Application sent.");
};
(async () => {
  try {
    const roles = await api("GET", "/api/roles");
    $("role").append(...roles.map(r => new Option(r)));
    $("fRole").append(...roles.map(r => new Option(r)));
    $("fStatus").append(...STATUSES.map(s => new Option(s)));
    $("q").oninput = $("fRole").onchange = $("fStatus").onchange = () => load().catch(err => { $("msg").textContent = err.message; });
    await load();
  } catch (err) { $("list").textContent = err.message; }
})();
