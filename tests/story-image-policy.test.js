'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

test('Claudia portrait launcher is compact outside Claudia Report contexts', () => {
  const widget = read('claudia-media-widget.js');
  assert.match(widget, /reportContext/);
  assert.ok(widget.includes('#cg-float.cg-non-report #cg-launch img{display:none}'));
  assert.match(widget, /cg-non-report #cg-launch:after/);
});

test('editorial visuals do not inject random library photos into article cards', () => {
  const visuals = read('claudia-editorial-visuals.js');
  assert.match(visuals, /var STORY_LIBRARY_IMAGES = true;/);
  assert.match(visuals, /var LIBRARY_ART = true;/);
  assert.match(visuals, /var storyCard = isStoryCard\(host\)/);
  assert.match(visuals, /Photo unavailable/);
  assert.match(visuals, /automaticRetries < 3/);
  assert.match(visuals, /window.Sentry.captureException/);
});

test('article cards carry an explicit story type and never mark empty media for random decoration', () => {
  const app = read('app.js');
  assert.match(app, /function storyType\(p\)/);
  assert.match(app, /STORY_TYPE_PLACEHOLDER_ICONS/);
  assert.match(app, /data-story-type=/);
  assert.match(read('story-page.js'), /storyTypeIcon/);
  assert.match(read('story-page.js'), /function fetchWithRetry\(url, options, maxAttempts\)/);
  assert.match(read('story-page.js'), /attempt \+ 1 < maxAttempts/);
  assert.match(read('story-images.js'), /retryCount < 3/);
  assert.match(app, /StoryImages\.defaultFor/);
  assert.match(app, /article-image-placeholder/);
  assert.match(app, /AI-generated illustrative image/);
  assert.match(read('story-page.js'), /AI-generated illustrative image/);
  assert.doesNotMatch(app, /data-editorial-placeholder data-editorial-title=/);
});

test('Claudia image repair scans beyond the first 20 published stories', () => {
  const writer = read('scripts/claudia_draft_writer.py');
  assert.match(writer, /slug=like\.claudia-auto-\*/);
  assert.match(writer, /limit=1000/);
  assert.match(writer, /len\(missing_ids\)>=batch_size/);
});

test('Claudia persists story type and image attribution metadata', () => {
  const writer = read('scripts/claudia_draft_writer.py');
  assert.match(writer, /def story_type_for\(classification\)/);
  assert.match(writer, /"story_type":\(existing\.get\("story_type"\) or story_type_for\(classification\)\)/);
  assert.match(writer, /row\["image_alt"\]/);
  assert.match(writer, /row\["image_credit"\]/);
  assert.match(writer, /row\["image_source_url"\]/);
});

test('public news cards and server-rendered articles label generated artwork', () => {
  const news = read('news.html');
  const worker = read('_worker.js');
  assert.match(news, /image_url,image_alt,author_name/);
  assert.match(news, /AI-generated illustrative image/);
  assert.match(news, /Illustrative image — representative artwork/);
  assert.match(worker, /AI-generated illustrative image/);
});

test('public story routes request story type and image alt metadata', () => {
  assert.match(read('story-page.js'), /story_type,title,body,image_url,image_alt/);
  assert.match(read('_worker.js'), /story_type,title,body,image_url,image_alt/);
});

test('Live Wire image selection rejects broad park/crash keyword substitutions', () => {
  const visuals = read('claudia-editorial-visuals.js');
  assert.match(visuals, /function storyIntent\(text\)/);
  assert.match(visuals, /intent === 'skatepark' \|\| category === 'recreation'/);
  assert.match(visuals, /intent === 'crash'/);
  assert.match(visuals, /intent === 'roadwork'/);
  assert.doesNotMatch(visuals, /if \(\/hunting\|fishing\|hiking\|trail\|wildlife\|outdoors\|park\|camping/);
  assert.match(visuals, /if \(!choices.length\) return null;/);
});
