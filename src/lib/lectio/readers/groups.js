// Grupper (groups). Lectio has no FindSkema list for them; the only full list
// is the data behind Avanceret skema's search box (FindSkemaAdv.aspx):
//   <input data-dropdowninit="Autocomplete.autocompleteCtrl(…, ['AvanceretSkema_<afdeling>_<year>'], …)">
//   cache/DropDown.aspx?type=AvanceretSkema&afdeling=<afdeling>&subcache=<year>
// answers JSON { items: [[name, key, "", scope, classes, …], …] } with every
// student (S…), teacher (T…), hold (HE…), room (RO…) and group (GE<holdelementid>).
// `scope` is "11" for the user's own afdeling and "21" for the school's other
// afdelinger; classes "groupbuiltin" (Lectio's own: "Alle L3d-elever") or
// "groupuser" (made by someone: clubs, committees).
// A group is a holdelement, so its schedule and members use the hold pages.

/** The search box's data URL on FindSkemaAdv.aspx, or null. */
export function readGroupSourceUrl(doc) {
  for (const el of doc.querySelectorAll('[data-dropdowninit]')) {
    const m = (el.getAttribute('data-dropdowninit') || '').match(/['"]AvanceretSkema_(\d+)_(\d+)['"]/);
    if (m) return new URL(`cache/DropDown.aspx?type=AvanceretSkema&afdeling=${m[1]}&subcache=${m[2]}`, doc.URL).href;
  }
  return null;
}

/** "Alle L3d-elever" → kind. */
export function groupKind(name, builtin) {
  if (!builtin) return 'other';
  if (/-?lærere\b/i.test(name)) return 'teachers';
  // "Alle 3. HTX-elever (Lyn)", "Alle GF Elever (Lyn)", "Alle brobygningselever (Lyn)"
  if (/^alle\s+\d+\.|\(.+\)\s*$|^alle\s+gf\b/i.test(name)) return 'year';
  return 'class';
}

/** The groups in the search data: [{ id, name, kind }], own afdeling only (like Lectio's hold list). */
export function readGroups(json) {
  const data = typeof json === 'string' ? JSON.parse(json) : json;
  const items = (Array.isArray(data?.items) ? data.items : []).filter(i => Array.isArray(i) && /^GE\d+$/.test(String(i[1])));
  const own = items.filter(i => String(i[3]) === '11');
  const out = new Map();
  for (const i of own.length ? own : items) {
    const id = String(i[1]).slice(2);
    const name = String(i[0] || '').replace(/\s+/g, ' ').trim();
    if (!name || out.has(id)) continue;
    out.set(id, { id, name, kind: groupKind(name, /\bgroupbuiltin\b/.test(String(i[4] || ''))) });
  }
  return Array.from(out.values());
}

/** The holds (HE<holdelementid>) in the same search data: [{ id, name }], own afdeling first. */
export function readHolds(json) {
  const data = typeof json === 'string' ? JSON.parse(json) : json;
  const items = (Array.isArray(data?.items) ? data.items : []).filter(i => Array.isArray(i) && /^HE\d+$/.test(String(i[1])));
  const out = new Map();
  for (const i of [...items.filter(i => String(i[3]) === '11'), ...items.filter(i => String(i[3]) !== '11')]) {
    const id = String(i[1]).slice(2);
    const name = String(i[0] || '').replace(/\s+/g, ' ').trim();
    if (!name || out.has(id)) continue;
    out.set(id, { id, name });
  }
  return Array.from(out.values());
}
