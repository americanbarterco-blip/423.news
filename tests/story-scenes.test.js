const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
require('../story-images.js');
const pick = t => globalThis.StoryImages.defaultFor('general', 'news', t);

test('each story type gets its own artwork and the file exists', () => {
  const cases = { crash: 'Two-vehicle crash on I-75', death: 'Human remains discovered in Bradley County',
    crime: 'Suspect arrested after pursuit', fire: 'House fire in Cleveland', tornado: 'Tornado warning issued',
    storm: 'Severe weather expected tonight', missing: 'Search continues for missing woman' };
  for (const [kind, title] of Object.entries(cases)) {
    const url = pick(title);
    assert.match(url, new RegExp('/assets/story-scenes/' + kind + '-\\d\\.jpg$'));
    assert.ok(fs.existsSync(path.join(__dirname, '..', url)), url);
  }
  assert.doesNotMatch(pick('New bakery opens downtown'), /story-scenes/);
  assert.doesNotMatch(pick("Federal judges - Why can't we just fire them?"), /fire-/);
  for (const t of ['Fire destroys barn', 'Crews battle blaze', 'Fire at Main Street shop', 'Truck catches fire'])
    assert.match(pick(t), /fire-/, t);
});

test('wire reports without a photo do not all share one picture', () => {
  const titles = ['Chattanooga holiday events boost tourism', 'Brothers keep barbershop legacy alive',
    'Who are the key players in the Fiesta Bowl?', 'Fin de la era de los influencers', 'Library welcomes spring'];
  const urls = titles.map(t => globalThis.StoryImages.defaultFor('claudia_report', 'news', t));
  assert.ok(new Set(urls).size >= 3, urls.join('\n'));
});
