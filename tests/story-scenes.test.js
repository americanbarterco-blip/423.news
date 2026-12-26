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
});
