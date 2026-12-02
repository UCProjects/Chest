const data = require('./aliases.json');

const normalize = (name = '') => `${name}`.trim().replace(/\s+/g, ' ').toLowerCase();

const aliases = new Map(Object.entries(data).map(([alias, id]) => [normalize(alias), Number(id)]));

exports.normalize = normalize;

exports.resolve = (name) => aliases.get(normalize(name));

exports.find = (name, directory = [], lookup = exports.resolve) => {
  const id = lookup(name);
  if (id === undefined) return undefined;
  return directory.find((card) => Number(card.id) === id);
};

exports.pastNames = (versions = new Map()) => {
  const current = new Set([...versions.values()].map((list) => normalize(list.at(-1).name)));
  const owners = new Map();
  versions.forEach((list, id) => list.forEach(({ name }) => {
    const key = normalize(name);
    if (!key || current.has(key)) return;
    if (!owners.has(key)) owners.set(key, new Set());
    owners.get(key).add(Number(id));
  }));
  return new Map([...owners]
    .filter(([, ids]) => ids.size === 1)
    .map(([key, ids]) => [key, [...ids][0]]));
};
