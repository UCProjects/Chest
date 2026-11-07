const { expect } = require('chai');
const { normalize, resolve, find } = require('../src/aliases');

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
});
