// Run: node --test tests/story-img-fallback.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const window = {};
vm.runInNewContext(read('story-img-fallback.js'), { window });

function makeImage(ancestor) {
  const parent = {
    removed: [],
    removeChild(node) { this.removed.push(node); node.parentNode = null; }
  };
  if (ancestor) ancestor.parentNode = parent;
  const img = {
    onerror: function () {},
    parentNode: parent,
    closest(selector) { return selector === 'picture,figure' ? ancestor : null; }
  };
  return { img, parent, ancestor };
}

test('failed image inside a figure removes the complete media frame', () => {
  const x = makeImage({ tagName: 'FIGURE', parentNode: null });
  window.storyImgFallback(x.img);
  assert.deepEqual(x.parent.removed, [x.ancestor]);
  assert.equal(x.img.onerror, null);
});

test('failed image inside picture removes the picture element', () => {
  const x = makeImage({ tagName: 'PICTURE', parentNode: null });
  window.storyImgFallback(x.img);
  assert.deepEqual(x.parent.removed, [x.ancestor]);
});

test('failed standalone image removes only that image', () => {
  const x = makeImage(null);
  window.storyImgFallback(x.img);
  assert.deepEqual(x.parent.removed, [x.img]);
  assert.equal(x.img.onerror, null);
});

test('newsroom does not substitute the generic SVG fallback', () => {
  for (const file of ['story-img-fallback.js', 'claudia-editorial-visuals.js', 'report.html'])
    assert.doesNotMatch(read(file), /423-news-fallback\.svg|FALLBACK_SRC/);
  assert.doesNotMatch(read('report.html'), /assets\/live-wire\/423-live-wire-/);
  assert.ok(!fs.existsSync(path.join(__dirname, '..', '423-news-fallback.svg')));
});
