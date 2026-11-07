const data = require('./aliases.json');

const normalize = (name = '') => `${name}`.trim().replace(/\s+/g, ' ').toLowerCase();

const aliases = new Map(Object.entries(data).map(([alias, id]) => [normalize(alias), Number(id)]));

exports.normalize = normalize;

exports.resolve = (name) => aliases.get(normalize(name));

exports.find = (name, directory = []) => {
  const id = exports.resolve(name);
  if (id === undefined) return undefined;
  return directory.find((card) => Number(card.id) === id);
};
