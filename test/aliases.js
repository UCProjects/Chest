const { expect } = require('chai');
const {
  normalize, resolve, find, pastNames,
} = require('../src/aliases');

describe('aliases', () => {
  it('normalizes case and whitespace', () => {
    expect(normalize('  Old   Name ')).to.equal('old name');
    expect(normalize()).to.equal('');
  });

  it('resolves renamed cards by their old name', () => {
    expect(resolve('receptionist 1')).to.equal(167);
    expect(resolve('  Receptionist   3 ')).to.equal(218);
    expect(find('Receptionist 2', [{ id: 167 }, { id: 174 }])).to.deep.equal({ id: 174 });
  });

  it('resolves nothing for unknown names', () => {
    expect(resolve('definitely not an alias')).to.equal(undefined);
    expect(find('definitely not an alias', [{ id: 1 }])).to.equal(undefined);
  });

  it('finds cards with another lookup', () => {
    const lookup = (name) => (name === 'old' ? 2 : undefined);
    expect(find('old', [{ id: 1 }, { id: 2 }], lookup)).to.deep.equal({ id: 2 });
    expect(find('receptionist 1', [{ id: 167 }], lookup)).to.equal(undefined);
  });
});

describe('past names', () => {
  const versions = new Map([
    [1, [{ name: 'Editor 2' }, { name: 'Lady Garf' }]],
    [2, [{ name: 'Rage' }, { name: 'Fury' }]],
    [3, [{ name: 'Calm' }, { name: 'Rage' }]],
    [4, [{ name: 'Faded Memory' }, { name: 'Recall' }]],
    [5, [{ name: 'Faded  memory' }, { name: 'Echo' }]],
  ]);
  const names = pastNames(versions);

  it('maps an old name to its card', () => {
    expect(names.get('editor 2')).to.equal(1);
    expect(names.get('calm')).to.equal(3);
  });

  it('skips current names', () => {
    expect(names.has('lady garf')).to.equal(false);
    expect(names.has('rage')).to.equal(false);
  });

  it('skips names used by more than one card', () => {
    expect(names.has('faded memory')).to.equal(false);
  });
});
