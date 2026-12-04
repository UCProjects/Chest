const Command = require('chat-commands/src/command');
const cache = require('../cache');
const history = require('../history');
const { card: image } = require('../image');
const disabled = require('../disabled');
const stripTags = require('../util/stripTags');

function plural(count) {
  return `${count} version${count === 1 ? '' : 's'}`;
}

async function listVersions(card) {
  const versions = await history.versions(card.id);
  if (!versions.length) return `* No version history for \`${stripTags(card.name)}\``;
  return {
    embed: {
      title: `${stripTags(card.name)} (${plural(versions.length)})`,
      description: versions.map(({ number, label }) => `\`${number}\` ${label}`).join('\n'),
      footer: {
        text: 'Use --version <number> to view one',
      },
    },
  };
}

async function renderVersion(card, number) {
  const versions = await history.versions(card.id);
  if (!versions.length) return `* No version history for \`${stripTags(card.name)}\``;
  if (!Number.isInteger(number) || number < 1 || number > versions.length) {
    return `* \`${stripTags(card.name)}\` has ${plural(versions.length)}, pick a number from 1 to ${versions.length}`;
  }
  return image(await history.card(card.id, number));
}

async function handler(msg, args = [], flags = {}) {
  const cardName = args.join(' ').trim();
  if (!cardName) return '* No card name provided';
  const card = await cache.get(cardName);
  if (!card) return `* Card \`${cardName}\` not found`;

  const version = this.flag('version', flags);
  const results = await (() => {
    if (this.flag('versions', flags)) return listVersions(card);
    if (typeof version === 'string' && version) return renderVersion(card, Number(version));
    return image(card);
  })();

  if (results instanceof Buffer) {
    return {
      embed: {
        image: {
          url: 'attachment://card.png',
        },
      },
      file: {
        name: 'card.png',
        file: results,
      },
    };
  }
  return results;
}

module.exports = new Command({
  title: '',
  alias: ['card', 'c', 'check', 'lookup'],
  examples: [],
  usage: '<card name>',
  description: 'Look up card data',
  flags: [{
    alias: ['version-list', 'versions', 'history'],
    description: 'List every version of the card',
  }, {
    alias: ['version', 'v'],
    usage: '<number>',
    description: 'Show an older version of the card',
  }],
  disabled,
  handler,
});
