// "Manage the library" in the Take Player: every item in the suite library, not only takes, with a checkbox
// each, so a musicker can tag, rate, rename or trash many at once, look in the trash, put things back, and
// empty it (LIBRARY_SPEC §11). The shell does the work and keeps the rules (one change record per press,
// never an item rewritten); this file is the page. The words and the payloads are manage-model.mjs's.
//
// Emptying asks in the page, with two buttons, not with window.confirm: a dialog freezes a plugin's web view
// in some hosts, and the question deserves more words than a dialog shows.
import { changeFor, describeItem, doneText, emptiedText, emptyQuestion, filterItems, kindsIn } from "./manage-model.mjs";

const $ = (id) => document.getElementById(id);

/** shell: page/shell.mjs's; afterChange(): called once an edit is done (the takes list looks again). */
export function connectManager({ shell, afterChange = () => {} }) {
  const box = $("mg");
  if (!box) return;
  let items = [], shown = [], trash = false;
  const picked = new Set();   // item ids
  const say = (t) => { $("mg-status").textContent = t; };
  // The takes list looks again after a change (it shows tags and ratings too); while the manager is open, it
  // stays in the manager's place rather than coming back above it.
  const refresh = async () => { await afterChange(); if (!box.hidden) $("lib-list").hidden = true; };

  // Open and close: the manager takes the takes list's place, and gives it back.
  const open = (on) => {
    box.hidden = !on;
    $("mg-open").setAttribute("aria-expanded", String(on));
    $("lib-list").hidden = on || !$("lib-list").children.length;
    if (on) { load(); $("mg-h").focus(); } else $("mg-open").focus();
  };
  $("mg-open").addEventListener("click", () => open(box.hidden));
  $("mg-close").addEventListener("click", () => open(false));

  // The library or its trash.
  const shelf = (inTrash) => {
    trash = inTrash;
    $("mg-shelf-lib").setAttribute("aria-pressed", String(!trash));
    $("mg-shelf-trash").setAttribute("aria-pressed", String(trash));
    $("mg-edit").hidden = trash;
    $("mg-trash-acts").hidden = !trash;
    $("mg-confirm").hidden = true;
    picked.clear();
    load();
  };
  $("mg-shelf-lib").addEventListener("click", () => shelf(false));
  $("mg-shelf-trash").addEventListener("click", () => shelf(true));

  async function load() {
    say(trash ? "Looking in the trash…" : "Looking in the library…");
    try {
      ({ items } = await shell.libraryItems({ trash }));
    } catch (err) { items = []; say(`The player couldn't ask for the library: ${err.message}.`); return; }
    for (const id of [...picked]) if (!items.some((it) => it.id === id)) picked.delete(id);
    renderKinds();
    render();
    say(items.length ? "" : trash ? "The trash is empty." : "The library is empty.");
  }

  function renderKinds() {
    const sel = $("mg-kind"), was = sel.value;
    sel.replaceChildren(new Option("every kind", ""), ...kindsIn(items).map((k) => new Option(`${k.name} (${k.count})`, k.kind)));
    sel.value = [...sel.options].some((o) => o.value === was) ? was : "";
  }
  $("mg-kind").addEventListener("change", render);
  $("mg-q").addEventListener("input", render);

  function render() {
    shown = filterItems(items, { q: $("mg-q").value, kind: $("mg-kind").value });
    $("mg-list").replaceChildren(...shown.map((it) => {
      const li = document.createElement("li"), id = `mg-it-${it.id}`;
      const cb = Object.assign(document.createElement("input"), { type: "checkbox", id, checked: picked.has(it.id) });
      cb.addEventListener("change", () => { if (cb.checked) picked.add(it.id); else picked.delete(it.id); count(); });
      const label = document.createElement("label");
      label.htmlFor = id;
      const b = document.createElement("b");
      b.textContent = it.title || it.file;
      const line = document.createElement("span");
      line.textContent = describeItem(it);
      label.append(b, line);
      if (it.rating) {
        const st = document.createElement("span");
        st.className = "lab-stars"; st.textContent = " " + "★".repeat(it.rating);
        st.setAttribute("aria-label", `${it.rating} star${it.rating === 1 ? "" : "s"}`);
        line.append(st);
      }
      if (it.tags?.length) {
        const tg = document.createElement("span");
        tg.className = "lab-tagline"; tg.textContent = it.tags.join(", ");
        label.append(tg);
      }
      li.append(cb, label);
      return li;
    }));
    $("mg-list").hidden = !shown.length;
    count();
  }

  function count() {
    const k = picked.size;
    $("mg-count").textContent = k ? `${k} chosen` : shown.length ? "None chosen" : "";
    for (const b of box.querySelectorAll("[data-needs]")) b.disabled = b.dataset.needs === "one" ? k !== 1 : !k;
    $("mg-all").textContent = shown.length && shown.every((it) => picked.has(it.id)) ? "Choose none" : "Choose all shown";
  }
  $("mg-all").addEventListener("click", () => {
    const all = shown.every((it) => picked.has(it.id));
    for (const it of shown) if (all) picked.delete(it.id); else picked.add(it.id);
    render();
  });

  // One press, one change record, then the list again.
  async function act(action, value) {
    const payload = changeFor(action, [...picked], value);
    if (payload.error) { say(payload.error); return false; }
    say("Saving…");
    try {
      const r = await shell.change(payload);
      if (!r.ok) { say(`Not saved: ${r.error || "the player couldn't say why"}.`); return false; }
    } catch (err) { say(`Not saved: ${err.message}.`); return false; }
    if (action === "trash" || action === "restore") picked.clear();
    await load();
    say(doneText(action, payload));
    refresh();
    return true;
  }
  const typed = (inputId, action) => async () => { if (await act(action, $(inputId).value)) $(inputId).value = ""; };
  $("mg-tag-add").addEventListener("click", typed("mg-tags", "addTags"));
  $("mg-tag-remove").addEventListener("click", typed("mg-tags", "removeTags"));
  $("mg-tags").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); typed("mg-tags", "addTags")(); } });
  $("mg-rate").addEventListener("click", () => act("rate", $("mg-rating").value));
  $("mg-rename").addEventListener("click", typed("mg-title", "title"));
  $("mg-trash").addEventListener("click", () => act("trash"));
  $("mg-restore").addEventListener("click", () => act("restore"));

  // Emptying: the chosen items, or all of the trash when none are chosen. Asked in the page, then done.
  let emptying = [];
  $("mg-empty").addEventListener("click", () => {
    emptying = [...picked];
    const k = emptying.length || items.length;
    if (!k) { say("The trash is empty."); return; }
    $("mg-confirm-q").textContent = emptyQuestion(k);
    $("mg-confirm").hidden = false;
    $("mg-keep").focus();
  });
  $("mg-keep").addEventListener("click", () => { $("mg-confirm").hidden = true; say("Nothing was removed."); $("mg-empty").focus(); });
  $("mg-remove").addEventListener("click", async () => {
    $("mg-confirm").hidden = true;
    say("Removing…");
    let r;
    try { r = await shell.emptyTrash(emptying); } catch (err) { r = { ok: false, error: err.message }; }
    picked.clear();
    await load();
    say(emptiedText(r));
    refresh();
  });
}
