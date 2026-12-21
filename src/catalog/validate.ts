import type { Catalog } from "./types";

export function validateCatalog(catalog: Catalog): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();

  for (const id of [...Object.keys(catalog.groups), ...Object.keys(catalog.games)]) {
    if (seen.has(id)) errors.push("Dubblett-id: " + id);
    seen.add(id);
  }

  if (!catalog.groups[catalog.root]) {
    errors.push("Saknad rotgrupp: " + catalog.root);
  }

  for (const [key, group] of Object.entries(catalog.groups)) {
    if (group.id !== key) errors.push("Gruppnyckel och id skiljer sig: " + key);
    const childSeen = new Set<string>();
    for (const child of group.children) {
      if (childSeen.has(child)) errors.push("Dubblettbarn i " + group.id + ": " + child);
      childSeen.add(child);
      if (!catalog.groups[child] && !catalog.games[child]) {
        errors.push("Saknad referens i " + group.id + ": " + child);
      }
    }
  }

  for (const [key, game] of Object.entries(catalog.games)) {
    if (game.id !== key) errors.push("Spelnyckel och id skiljer sig: " + key);
    if (catalog.groups[game.id]) errors.push("Id används av både grupp och spel: " + game.id);
    if (game.status === "active" && !game.mode) {
      errors.push("Aktivt spel saknar spelläge: " + game.id);
    }
    if (game.subgames) {
      const subSeen = new Set<string>();
      for (const sub of game.subgames) {
        if (sub === game.id) errors.push("Självreferens i subgames: " + game.id);
        if (subSeen.has(sub)) errors.push("Dubblett i subgames för " + game.id + ": " + sub);
        subSeen.add(sub);
        if (!catalog.games[sub]) errors.push("Saknat underspel i " + game.id + ": " + sub);
      }
    }
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();
  const walk = (id: string, trail: string[]): void => {
    if (catalog.games[id]) return;
    if (visiting.has(id)) {
      errors.push("Cykel: " + [...trail, id].join(" → "));
      return;
    }
    if (visited.has(id)) return;
    const group = catalog.groups[id];
    if (!group) return;
    visiting.add(id);
    for (const child of group.children) walk(child, [...trail, id]);
    visiting.delete(id);
    visited.add(id);
  };
  walk(catalog.root, []);

  return errors;
}

export function assertCatalog(catalog: Catalog): void {
  const errors = validateCatalog(catalog);
  if (errors.length) throw new Error("Ogiltig spelkatalog:\n" + errors.join("\n"));
}