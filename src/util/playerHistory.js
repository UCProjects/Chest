const { second, hour } = require('./time');

const site = 'https://leaderboard.uc.feildmaster.com';
const dataPath = '/assets/data/players';
const shardCount = 128;
const ttl = hour;
const requestTimeout = 15 * second;

const cache = new Map();

function nameKey(name) {
  return `${name}`.toLowerCase().replace(/\s+/g, '');
}

function playerUrl(id) {
  return `${site}/player?id=${id}`;
}

async function fetchJson(path) {
  const response = await fetch(`${site}${dataPath}/${path}`, { signal: AbortSignal.timeout(requestTimeout) });
  if (response.status === 404) return {};
  if (!response.ok) throw new Error(`Leaderboard site returned ${response.status} for ${path}`);
  return response.json();
}

function cached(path) {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.time < ttl) return hit.promise;
  const promise = fetchJson(path).catch((error) => {
    if (cache.get(path)?.promise === promise) cache.delete(path);
    throw error;
  });
  cache.set(path, { time: Date.now(), promise });
  return promise;
}

async function findById(id) {
  if (!Number.isSafeInteger(id) || id < 0) return undefined;
  const shard = id % shardCount;
  const current = await cached(`current/${shard}.json`);
  if (current.players && Object.hasOwn(current.players, id)) return { id, username: current.players[id].n };
  const history = await cached(`${shard}.json`);
  if (Object.hasOwn(history, id)) return { id, username: history[id].n };
  return undefined;
}

async function findIdsByName(name) {
  const key = nameKey(name);
  if (!key) return [];
  const index = await cached('names.json');
  return Object.hasOwn(index, key) ? index[key] : [];
}

async function findPlayers(needle) {
  const ids = [...await findIdsByName(needle)];
  if (/^\d+$/.test(needle) && !ids.includes(Number(needle))) ids.push(Number(needle));
  const players = await Promise.all(ids.map(findById));
  return players.filter(Boolean);
}

module.exports = {
  nameKey,
  playerUrl,
  findPlayers,
};
