const crypto = require('crypto');
const fs = require('fs').promises;
const path = require('path');
const puppeteer = require('puppeteer');
const Handlebars = require('handlebars');
const { browserArgs } = require('../proxy');

const TIMEOUT = 30000;
const MAX_PAGES = 2;
const cacheDir = path.join(process.cwd(), '.cache', 'renders');

let browserPromise = null;
let active = 0;
const waiting = [];

function launch() {
  const promise = puppeteer.launch({
    headless: true,
    args: ['--disable-dev-shm-usage', ...browserArgs()],
  });
  const reset = () => {
    if (browserPromise === promise) browserPromise = null;
  };
  promise.then((browser) => browser.once('disconnected', reset), reset);
  return promise;
}

function getBrowser() {
  if (!browserPromise) browserPromise = launch();
  return browserPromise;
}

function acquire() {
  if (active < MAX_PAGES) {
    active++;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    waiting.push(resolve);
  });
}

function release() {
  const next = waiting.shift();
  if (next) next();
  else active--;
}

async function capture(markup, beforeScreenshot) {
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    page.setDefaultTimeout(TIMEOUT);
    await page.setContent(markup, { waitUntil: 'networkidle0' });
    const complete = beforeScreenshot ?
      await Promise.resolve(beforeScreenshot(page)).then(() => true, (e) => {
        console.error(e);
        return false;
      }) :
      true;
    const body = await page.$('body');
    return { buffer: await body.screenshot({ type: 'png' }), complete };
  } finally {
    await page.close();
  }
}

async function screenshot(markup, beforeScreenshot) {
  await acquire();
  try {
    return await capture(markup, beforeScreenshot);
  } finally {
    release();
  }
}

async function store(file, buffer) {
  const temp = `${file}.${crypto.randomUUID()}.tmp`;
  await fs.mkdir(cacheDir, { recursive: true });
  await fs.writeFile(temp, buffer);
  await fs.rename(temp, file);
}

module.exports = async function render(html, content, beforeScreenshot) {
  const { buffer } = await screenshot(Handlebars.compile(html)(content), beforeScreenshot);
  return buffer;
};

module.exports.cached = async (html, content, beforeScreenshot) => {
  const markup = Handlebars.compile(html)(content);
  const file = path.join(cacheDir, `${crypto.createHash('sha256').update(markup).digest('hex')}.png`);
  const hit = await fs.readFile(file).catch(() => undefined);
  if (hit) return hit;
  const { buffer, complete } = await screenshot(markup, beforeScreenshot);
  if (complete) await store(file, buffer).catch((e) => console.error('Failed to cache render', e));
  return buffer;
};

module.exports.close = async () => {
  if (!browserPromise) return;
  const promise = browserPromise;
  browserPromise = null;
  await (await promise).close();
};
