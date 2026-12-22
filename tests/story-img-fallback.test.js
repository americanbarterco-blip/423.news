// Run: node --test tests/story-img-fallback.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const window = {};
vm.runInNewContext(read('story-img-fallback.js'), { window });
const BAD = 'https://bad.example/missing.jpg';
const esc = s => String(s);

// Turn the <img> in real markup into a stand-in element and fire its error event.
function fireError(html) {
  const tag = html.match(/<img [^>]*>/)[0];
  assert.match(tag, /onerror="storyImgFallback\(this\)"/);
  const img = { src: tag.match(/src="([^"]*)"/)[1], alt: '' };
  img.onerror = () => window.storyImgFallback(img);
  assert.equal(img.src, BAD);
  img.onerror();
  return img;
}
function check(img) {
  assert.equal(img.src, '/423-news-fallback.svg');
  assert.equal(img.alt, '423.news');
  assert.equal(img.onerror, null); // a failing placeholder cannot loop
}

test('feed card falls back', () => {
  const fn = read('app.js').match(/function media\(p, cls\) \{[\s\S]*?\n  \}/)[0];
  const media = vm.runInNewContext('(' + fn + ')', { safeImg: u => u, esc, secEmoji: () => '' });
  check(fireError(media({ image_url: BAD })));
});

test('server-rendered article image falls back', () => {
  const expr = read('_worker.js').match(/const figure = ([\s\S]*?);\n  const actions/)[1];
  check(fireError(vm.runInNewContext(expr, { image: BAD, escapeStoryHtml: esc, imageAlt: '', title: 't', illustration: false })));
});

test('every story image site uses the handler', () => {
  for (const f of ['story-page.js', 'home-citizens.js', 'news.html', 'community.html'])
    assert.match(read(f), /storyImgFallback\(this\)/, f);
  for (const f of ['index.html', 'story.html', 'es/historia.html', 'es/index.html', 'news.html', 'community.html'])
    assert.match(read(f), /src="\/story-img-fallback\.js"/, f);
});

test('the placeholder exists and the handler never writes image_url', () => {
  assert.ok(fs.existsSync(path.join(__dirname, '..', '423-news-fallback.svg')));
  assert.doesNotMatch(read('story-img-fallback.js'), /image_url|fetch|supabase/i);
  assert.match(read('claudia-editorial-visuals.js'), /FALLBACK_SRC = '\/423-news-fallback\.svg'/);
});
