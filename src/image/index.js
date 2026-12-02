const render = require('./render');
const card = require('./template');
const deck = require('./deck');
const buildStatus = require('./helper');
const pack = require('./pack');

function fitHeight(page, selector) {
  return page.$eval(selector, (el) => el.offsetHeight)
    .then((height) => page.$eval('body', (body, value) => {
      body.style.height = value;
    }, height));
}

function shrinkNames(page) {
  return page.$$eval('.name', (elements) => elements.forEach((el) => {
    const step = 0.5;
    let size = 15;
    while (el.scrollWidth > el.clientWidth && size - step > 7) {
      size -= step;
      el.style.fontSize = `${size}px`;
    }
  }));
}

exports.card = (data) => {
  buildStatus(data);
  return render.cached(card, data, (page) => fitHeight(page, '.card').then(() => shrinkNames(page)))
    .catch((e) => console.error('Failed to make card', e));
};

exports.deck = (data) => render(deck, data, (page) => fitHeight(page, '#deck'))
  .catch((e) => console.error('Failed to make deck', e));

exports.pack = (cards = []) => {
  cards.forEach(buildStatus);
  return render(pack, { cards }, (page) => fitHeight(page, '#pack').then(() => shrinkNames(page)));
};
