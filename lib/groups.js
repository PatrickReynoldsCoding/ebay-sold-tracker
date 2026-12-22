// Groups for tracked items. A group is a path such as "Phones/Gaming": "Gaming" is a subgroup of "Phones".
// Each item keeps its own path in `group`, so groups travel with profiles to the Worker and back.
// The saved list of paths (`groups` in storage) is only there so that empty groups are remembered.
(function (root) {
  const clean = (path) => String(path || '').split('/').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean).join('/');
  const parent = (path) => path.split('/').slice(0, -1).join('/');
  const leaf = (path) => path.split('/').pop();
  const join = (into, name) => clean(into + '/' + name);
  const label = (path) => path.split('/').join(' › ');
  const isInside = (path, group) => path === group || path.startsWith(group + '/');
  const byName = (a, b) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });

  // Every group, with the groups around it: saved ones and ones an item is in. In the order they are shown.
  function all(saved, trackers) {
    const found = new Set();
    for (const p of [...(saved || []), ...Object.values(trackers).map((t) => t.group)]) {
      for (let at = clean(p); at; at = parent(at)) found.add(at);
    }
    const under = (into) => [...found].filter((p) => parent(p) === into).sort((a, b) => byName(leaf(a), leaf(b))).flatMap((p) => [p, ...under(p)]);
    return under('');
  }

  // What to draw: groups first, then items, each in name order. `count` includes subgroups.
  function tree(saved, trackers) {
    const paths = all(saved, trackers);
    const node = (path) => {
      const groups = paths.filter((p) => parent(p) === path).map(node);
      const items = Object.values(trackers).filter((t) => clean(t.group) === path).sort((a, b) => byName(a.name, b.name));
      return { path, name: leaf(path), groups, items, count: items.length + groups.reduce((n, g) => n + g.count, 0) };
    };
    return node('');
  }

  // Gives every group and item a new path. Returns new objects; items that did not move stay the same object.
  function repath(saved, trackers, change) {
    const next = {};
    for (const [id, t] of Object.entries(trackers)) {
      const was = clean(t.group), now = change(was);
      next[id] = now === was ? t : { ...t, group: now };
    }
    return { groups: all(all(saved, trackers).map(change), next), trackers: next };
  }

  // Rename or move a group: everything in it goes along.
  const move = (saved, trackers, from, to) =>
    repath(saved, trackers, (p) => (isInside(p, from) ? clean(to + p.slice(from.length)) : p));

  // Remove a group but keep what is in it, one level up.
  const remove = (saved, trackers, path) =>
    repath(saved, trackers, (p) => (isInside(p, path) ? clean(parent(path) + p.slice(path.length)) : p));

  // Why a group cannot be called `name` inside `into` (null when it can). `from`: the group being changed.
  function problem(saved, trackers, name, into, from) {
    if (!clean(name)) return 'Give the group a name.';
    if (name.includes('/')) return 'A group name cannot contain “/”.';
    if (from && isInside(into, from)) return 'A group cannot go inside itself.';
    const path = join(into, name).toLowerCase();
    if (all(saved, trackers).some((p) => p !== from && p.toLowerCase() === path)) return 'There is already a group with this name here.';
    return null;
  }

  const api = { clean, parent, leaf, join, label, isInside, all, tree, move, remove, problem };
  root.SPT_groups = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
