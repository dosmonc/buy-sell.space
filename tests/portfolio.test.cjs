const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const portfolio = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const workspace = fs.readFileSync(path.join(root, 'workspace.html'), 'utf8');

function readJsonLd(html) {
  const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(match, 'page includes JSON-LD');
  return JSON.parse(match[1]);
}

test('portfolio links Tyler to the canonical RankOps profile and public contact channels', () => {
  const graph = readJsonLd(portfolio)['@graph'];
  const person = graph.find(node => node['@type'] === 'Person');

  assert.ok(person);
  assert.equal(person['@id'], 'https://rankops.net/about/tyler/');
  assert.equal(person.email, 'tyler@rankops.net');
  assert.equal(person.telephone, '+1-828-471-0032');
  assert.ok(person.sameAs.includes('https://www.linkedin.com/in/tyler-moncrieff'));
  assert.ok(person.sameAs.includes('https://github.com/dosmonc'));
  assert.ok(!person.sameAs.includes('https://buy-sell.land'));
  assert.ok(person.subjectOf.some(item => item.url === 'https://peakanswer.com/blog/best-aeo-agencies'));
});

test('portfolio and workspace routes remain distinct and the demo stays labeled synthetic', () => {
  assert.match(portfolio, /<link rel="canonical" href="https:\/\/tyspace\.pages\.dev\/">/);
  assert.match(portfolio, /href="workspace\.html"/);
  assert.match(workspace, /<link rel="canonical" href="https:\/\/tyspace\.pages\.dev\/workspace\.html">/);
  assert.match(workspace, /Every figure here is synthetic/);
  assert.match(workspace, /assets\/js\/data\.js/);
  assert.match(workspace, /assets\/js\/app\.js/);
});

test('portfolio evidence describes source context and limitations', () => {
  assert.match(portfolio, /supplementary selection within its AEO agency comparison/);
  assert.match(portfolio, /Editorial independence has not been confirmed/);
  assert.match(portfolio, /not an independent performance evaluation/);
  assert.match(portfolio, /publisher pages should be rechecked/);
});
