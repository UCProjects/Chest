const Command = require('chat-commands/src/command');
const Configstore = require('configstore');
const disabled = require('../disabled');
const floor = require('../util/floor');
const { translate } = require('../lang');
const paginator = require('../util/pagination');
const arrayChunk = require('../util/arrayChunk');
const rankedLeaderboard = require('../util/rankedLeaderboard');
const { progress } = require('../util/divisions');
const { nameKey, playerUrl, findPlayers } = require('../util/playerHistory');

const config = new Configstore('robot-98');

const userdata = {
  id: 0,
  username: '',
  usernameSafe: '',
  avatar: {
    image: '',
  },
  level: 0,
  winsRanked: 0,
  lossesRanked: 0,
  division: '',
  eloRanked: 0,
  eloProgress: 0,
  winStreak: 0,
  rank: 0, // Custom value
};

function prefixOf(msg) {
  return msg.prefix === msg.mention ? '@me ' : msg.prefix;
}

function handler(msg, args = [], flags = {}) {
  const needle = args.join('').toLowerCase();
  const name = args.join(' ');
  return rankedLeaderboard()
    .then(async (leaderboard) => {
      const register = this.flag('register', flags);
      const me = ['me', 'main'].includes(needle);
      if (register || this.flag('unregister', flags)) {
        if (!needle) return '* No username provided';
        const path = `leaderboard.${msg.author.id}`;
        const entries = config.get(path) || {};
        if (me) {
          return getRegistered(leaderboard, entries, { msg });
        }
        if (!register) {
          const id = registeredId(leaderboard, entries, needle);
          if (id === undefined) return '* User not set';
          const username = entries[id];
          delete entries[id];
          if (`${entries.main}` === id) {
            delete entries.main;
          }
          config.set(path, entries);
          return `Deleted ${username}`;
        }
        const ranked = findUser(leaderboard, needle);
        const players = ranked ? [ranked] : await searchHistory(needle);
        if (!players) return `* User \`${name}\` not found on the current leaderboard`;
        if (!players.length) return `* User \`${name}\` not found`;
        if (players.length > 1) {
          return listResult(players, name, `Use \`${prefixOf(msg)}${msg.command} ID --register\` to register one of them`);
        }
        const [user] = players;
        entries[user.id] = user.username;
        if (this.flag('main', flags)) {
          entries.main = user.id;
        }
        config.set(path, entries);
        const result = playerResult(ranked || user);
        result.embed.footer = { text: `Registered ${user.username}` };
        return result;
      }
      if (me) {
        const entries = config.get(`leaderboard.${msg.author.id}`);
        return getRegistered(leaderboard, entries, { main: this.flag('main', flags), msg });
      }
      if (!needle) {
        const page = !flags.page || Number.isNaN(flags.page) ? 1 : flags.page;
        return multiResult(arrayChunk(leaderboard), undefined, msg, page);
      }
      const ranked = findUser(leaderboard, needle);
      if (ranked) return singleResult(ranked);
      const players = await searchHistory(needle);
      if (!players) return `* User \`${name}\` not found on the current leaderboard`;
      if (players.length === 1) return unrankedResult(players[0]);
      if (players.length) return listResult(players, name, 'None of them are ranked this season');
      return `* User \`${name}\` not found`;
    });
}

function searchHistory(needle) {
  return findPlayers(needle).catch((error) => {
    console.error('Player history lookup failed', error);
    return undefined;
  });
}

function registeredId(leaderboard, entries, needle) {
  const ids = Object.keys(entries).filter((id) => id !== 'main');
  const ranked = findUser(leaderboard, needle);
  return ids.find((id) => id === needle) ||
    ids.find((id) => nameKey(entries[id]) === needle) ||
    ids.find((id) => ranked && `${ranked.id}` === id);
}

function getRegistered(leaderboard, entries = {}, {
  main = false,
  msg,
} = {}) {
  const prefix = prefixOf(msg);
  const registered = (id) => findUser(leaderboard, id) || { id: Number(id), username: entries[id] };
  if (main) {
    if (entries.main && entries[entries.main]) return playerResult(registered(`${entries.main}`));
    return {
      embed: {
        description: [
          `* ${entries.main ? 'Main not found' : 'No main registered'}`,
          `Use \`${prefix}${msg.command} Username --register --main\` to register`,
        ].join('\n'),
      },
    };
  }
  const users = Object.keys(entries)
    .filter((id) => id !== 'main')
    .map(registered);
  if (users.length === 1) return playerResult(users[0]);
  users.sort(byRank);
  return multiResult([...arrayChunk(users), ...users], 'Registered users', msg, 1, [
    '* None',
    `Use \`${prefix}${msg.command} Username --register\` to register`,
  ].join('\n'));
}

function findUser(leaderboard, needle) {
  return leaderboard.find((e) => e.usernameSafe === needle) ||
    leaderboard.find((e) => `${e.id}` === `${needle}`);
}

function byRank(a, b) {
  if (a.rank === undefined || b.rank === undefined) return (a.rank === undefined) - (b.rank === undefined);
  return a.rank - b.rank;
}

function rankLabel(entry) {
  return entry.rank === undefined ? '-' : entry.rank + 1;
}

function playerResult(entry) {
  return entry.rank === undefined ? unrankedResult(entry) : singleResult(entry);
}

function unrankedResult({ id, username }) {
  return {
    embed: {
      author: {
        name: username,
        url: playerUrl(id),
      },
      description: [
        'Not ranked this season',
        `**ID**: ${id}`,
        `[Player page](${playerUrl(id)})`,
      ].join('\n'),
    },
  };
}

function listResult(players, name, footer) {
  return {
    embed: {
      title: `Players matching "${name}"`,
      description: [
        ...players.map(({ id, username }) => `[${username}](${playerUrl(id)}) #${id}`),
        '',
        footer,
      ].join('\n'),
    },
  };
}

function singleResult(entry = userdata) {
  if (entry === userdata) return false;
  const {
    winsRanked: wins,
    lossesRanked: losses,
    division,
    eloRanked: elo,
    eloProgress,
  } = entry;
  const percent = progress(division, eloProgress);
  return {
    embed: {
      author: {
        name: entry.username,
        url: playerUrl(entry.id),
        icon_url: `https://undercards.net/images/avatars/${entry.avatar.image}.png`,
      },
      description: [
        `**${translate('leaderboard-rank')}**: ${entry.rank + 1}`,
        `**${translate('stat-lv')}**: ${entry.level}`,
        `**ID**: ${entry.id}`,
      ].join('\n'),
      fields: [{
        name: translate('leaderboard-division'),
        value: translate(`{{DIVISION:${division}}}`),
        inline: true,
      }, {
        name: translate('leaderboard-progress'),
        value: `${elo}${percent === undefined ? '' : ` (${floor(percent)}%)`}`,
        inline: true,
      }, {
        name: '------',
        value: 'Stats',
      }, {
        name: translate('leaderboard-w'),
        value: wins,
        inline: true,
      }, {
        name: translate('leaderboard-l'),
        value: losses,
        inline: true,
      }, {
        name: translate('leaderboard-ws'),
        value: entry.winStreak,
        inline: true,
      }, {
        name: 'WR',
        value: `${floor(wins / (wins + losses) * 100)}%`,
        inline: true,
      }],
    },
  };
}

function multiResult(entries, title, msg, page = 1, emptyMessage = '* None') {
  return paginator(msg, entries, {
    renderer(item, current, total) {
      const data = item ?? [];
      if (Array.isArray(data)) {
        return {
          embed: {
            title: `${title || translate('leaderboard-title')} [${current}/${total}]`,
            description: data.map((entry) => `${rankLabel(entry)}. [${entry.username}](${playerUrl(entry.id)}) #${entry.id}`).join('\n') || emptyMessage,
          },
        };
      }
      const ret = playerResult(data);
      ret.embed.author.name += ` [${current}/${total}]`;
      return ret;
    },
    page,
  });
}

module.exports = new Command({
  title: '',
  alias: ['leaderboard', 'lb', 'rank'],
  examples: [
    '`<command> MyUser --register` - registers "MyUser" to your discord',
  ],
  usage: '[<me|main>|username|userid]',
  description: 'Lookup current leaderboard',
  flags: [{
    alias: ['register', 'r', '+', 'save'],
    description: 'Store a user on your discord',
  }, {
    alias: ['unregister', 'u', '-', 'delete'],
    description: 'Remove a user from your discord',
  }, {
    alias: ['main', 'm', 'me'],
    description: 'Store/Lookup main account (limit one)',
  }],
  disabled,
  handler,
});
