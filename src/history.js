const { execFile, spawn } = require('child_process');
const { promisify } = require('util');
const fs = require('fs').promises;
const path = require('path');
const { parse } = require('./lang');
const { normalMode } = require('./lang/extend');
const { normalize: normalizeName, pastNames } = require('./aliases');
const { minute } = require('./util/time');

const exec = promisify(execFile);
const remote = 'https://github.com/UCProjects/Card-Tracker.git';
const repo = path.join(process.cwd(), '.cache', 'card-tracker.git');
const refreshInterval = 15 * minute;
const retryInterval = 10 * minute;

const legacyStatuses = {
  taunt: 'Taunt',
  charge: 'Charge',
  haste: 'Haste',
  candy: 'Candy',
  transparency: 'Transparency',
  invulnerable: 'Invulnerable',
  silence: 'Silenced',
  cantAttack: 'Disarmed',
  paralyzed: 'Paralyzed',
  armor: 'Armor',
  kr: 'KR',
  burn: 'Burn',
  dodge: 'Dodge',
  shockEnabled: 'Shock',
  supportEnabled: 'Support',
  bullseyeEnabled: 'Bullseye',
  loop: 'Loop',
  program: 'Program',
};
const countedStatuses = new Set(['Dodge', 'Loop', 'MoldSpore', 'Program']);
const statusNames = new Map([
  ...Object.values(legacyStatuses),
  'Darkspawn',
  'FloweryPower',
  'MoldSpore',
  'Wanted',
].map((name) => [name.toLowerCase(), name]));

const state = {
  versions: new Map(),
  names: new Map(),
  head: undefined,
  next: 0,
  pending: undefined,
};

function git(args) {
  return exec('git', ['-C', repo, ...args], { maxBuffer: 512 * 1024 * 1024 });
}

async function sync() {
  const cloned = await fs.access(path.join(repo, 'HEAD')).then(() => true, () => false);
  if (cloned) {
    await git(['fetch', '--prune', '--quiet']).catch((e) => console.error('Failed to fetch card history', e));
    return;
  }
  await fs.mkdir(path.dirname(repo), { recursive: true });
  await exec('git', ['clone', '--mirror', '--quiet', remote, repo]);
}

function readBlobs(ids) {
  return new Promise((resolve, reject) => {
    const child = spawn('git', ['-C', repo, 'cat-file', '--batch']);
    const chunks = [];
    child.stdout.on('data', (chunk) => chunks.push(chunk));
    child.on('error', reject);
    child.on('close', (code) => {
      if (code) reject(new Error(`git cat-file exited with ${code}`));
      else resolve(parseBatch(Buffer.concat(chunks)));
    });
    child.stdin.end(ids.map((id) => `${id}\n`).join(''));
  });
}

function parseBatch(buffer) {
  const blobs = new Map();
  let offset = 0;
  while (offset < buffer.length) {
    const lineEnd = buffer.indexOf(10, offset);
    const [id, type, size] = buffer.toString('utf8', offset, lineEnd).split(' ');
    if (type === 'missing') {
      offset = lineEnd + 1;
    } else {
      const start = lineEnd + 1;
      const end = start + Number(size);
      blobs.set(id, buffer.subarray(start, end));
      offset = end + 1;
    }
  }
  return blobs;
}

function parseCommit(text) {
  const [header, ...lines] = text.split('\n');
  const [hash, date, subject = ''] = header.split('\t');
  const changes = lines
    .map((line) => line.match(/^:\S+ \S+ \S+ (\S+) \S+\tcards\/(\d+)\.(json|png)$/))
    .filter(Boolean)
    .map(([, blob, id, ext]) => ({
      id: Number(id),
      ext,
      blob: /^0+$/.test(blob) ? undefined : blob,
    }));
  return { hash, date, subject, changes };
}

function label({ date, subject }) {
  const season = subject.match(/^chore: season ([\d.]+)$/i);
  return season ? `Season ${season[1]}` : date.slice(0, 10);
}

function tribes(card) {
  if (Array.isArray(card.tribes)) return [...card.tribes].sort();
  return card.tribe ? [card.tribe] : [];
}

function status(name, displayCounter, counter) {
  return {
    name: statusNames.get(`${name}`.toLowerCase()) || name,
    displayCounter,
    counter: displayCounter ? counter : 0,
  };
}

function statuses(card) {
  const list = Array.isArray(card.statuses) ?
    card.statuses.map(({ name, displayCounter = false, counter = 0 }) => status(name, displayCounter, counter)) :
    Object.entries(legacyStatuses)
      .filter(([key]) => card[key])
      .map(([key, name]) => status(name, countedStatuses.has(name) && typeof card[key] === 'number', card[key]));
  return list.sort((a, b) => a.name.localeCompare(b.name));
}

function normalize(card) {
  return {
    id: card.id,
    fixedId: card.fixedId,
    name: card.name,
    image: card.image,
    typeCard: card.typeCard,
    cost: card.cost,
    originalCost: card.originalCost,
    attack: card.attack,
    originalAttack: card.originalAttack,
    hp: card.hp,
    maxHp: card.maxHp,
    originalHp: card.originalHp,
    rarity: card.rarity,
    extension: card.extension,
    tribes: tribes(card),
    soul: card.soul ? { name: card.soul.name } : undefined,
    statuses: statuses(card),
    description: card.description || '',
  };
}

async function build(head) {
  const { stdout } = await git([
    'log', '--first-parent', '--reverse', '--no-abbrev', '--raw', '--no-renames',
    '--format=%x00%H%x09%cI%x09%s', head, '--', 'cards',
  ]);
  const files = new Map();
  const snapshots = [];
  stdout.split('\0').filter(Boolean).map(parseCommit).forEach(({ date, subject, changes }) => {
    const touched = new Set();
    changes.forEach(({ id, ext, blob }) => {
      files.set(id, { ...files.get(id), [ext]: blob });
      touched.add(id);
    });
    touched.forEach((id) => {
      const { json, png } = files.get(id);
      if (json) snapshots.push({ id, json, png, date, subject });
    });
  });

  const blobs = await readBlobs([...new Set(snapshots.map(({ json }) => json))]);
  const versions = new Map();
  snapshots.forEach(({ id, json, png, date, subject }) => {
    const data = blobs.get(json);
    if (!data) return;
    const { description, ...card } = normalize(JSON.parse(data).card);
    const signature = JSON.stringify(card);
    if (!versions.has(id)) versions.set(id, []);
    const list = versions.get(id);
    const last = list.at(-1);
    const sameText = !description || !last?.description || last.description === description;
    if (last && last.signature === signature && sameText) {
      last.png ??= png;
      last.description ||= description;
      return;
    }
    list.push({ signature, card, description, png, label: label({ date, subject }) });
  });
  return versions;
}

async function refresh() {
  await sync();
  const { stdout } = await git(['rev-parse', 'HEAD']);
  const head = stdout.trim();
  if (head === state.head) return;
  const versions = await build(head);
  state.names = pastNames(new Map([...versions].map(([id, list]) => [id, list.map(({ card }) => card)])));
  state.versions = versions;
  state.head = head;
}

function load() {
  if (Date.now() < state.next) return Promise.resolve(state.versions);
  if (!state.pending) {
    state.pending = refresh()
      .then(() => {
        state.next = Date.now() + refreshInterval;
      })
      .catch((e) => {
        console.error('Failed to load card history', e);
        state.next = Date.now() + retryInterval;
      })
      .finally(() => {
        state.pending = undefined;
      });
  }
  return state.pending.then(() => state.versions);
}

exports.load = load;

exports.resolve = (name) => state.names.get(normalizeName(name));

exports.versions = async (id) => {
  const versions = await load();
  return (versions.get(Number(id)) || []).map(({ label: text }, i) => ({ number: i + 1, label: text }));
};

function nearestArt(list, index) {
  const later = list.slice(index).find(({ png }) => png);
  if (later) return later.png;
  const earlier = list.slice(0, index).reverse().find(({ png }) => png);
  return earlier ? earlier.png : undefined;
}

exports.card = async (id, number) => {
  const versions = await load();
  const list = versions.get(Number(id)) || [];
  const version = list[number - 1];
  if (!version) return undefined;
  const png = nearestArt(list, number - 1);
  const art = png ? (await readBlobs([png])).get(png) : undefined;
  normalMode();
  return {
    ...version.card,
    description: parse(version.description),
    avatar: art ? `data:image/png;base64,${art.toString('base64')}` : undefined,
  };
};
