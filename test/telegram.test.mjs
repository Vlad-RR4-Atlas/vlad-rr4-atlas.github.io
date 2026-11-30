import test from 'node:test';
import assert from 'node:assert/strict';
import { extractSpots, filterNew, parseChannelHtml, splitUpdates } from '../scripts/lib/tg.mjs';

const html = `<div class="tgme_widget_message_wrap js-widget_message_wrap"><div class="tgme_widget_message" data-post="rf4places/101">
<div class="tgme_widget_message_text js-message_text" dir="auto">Старый острог, Карп трофей<br>Координаты: 21:67<br>Наживка: кукуруза &amp; бойл 20 мм</div>
<a class="tgme_widget_message_date"><time datetime="2026-11-20T10:00:00+00:00" class="time">10:00</time></a></div></div>
<div class="tgme_widget_message_wrap"><div class="tgme_widget_message" data-post="rf4places/102">
<div class="tgme_widget_message_text" dir="auto">Стрим сегодня в 21:30 на Старом остроге, приходите</div></div></div>
<div class="tgme_widget_message_wrap"><div class="tgme_widget_message" data-post="rf4places/103"><div class="tgme_widget_message_photo"></div></div></div>`;

const ctx = { waters: [{ id: 'staryy-ostrog', name: 'Старый острог' }, { id: 'komarinoe', name: 'Комариное' }], fishNames: ['Карп', 'Щука'], sourceId: 'tg-rf4places' };

test('parseChannelHtml достаёт id, ссылку, дату и текст, пропускает посты без текста', () => {
  const posts = parseChannelHtml(html);
  assert.equal(posts.length, 2);
  assert.equal(posts[0].url, 'https://t.me/rf4places/101');
  assert.equal(posts[0].date, '2026-11-20T10:00:00+00:00');
  assert.match(posts[0].text, /кукуруза & бойл/);
});
test('extractSpots берёт координату рядом со словом «координаты», а время не путает с точкой', () => {
  const [a, b] = parseChannelHtml(html);
  const spots = extractSpots(a, ctx);
  assert.equal(spots.length, 1);
  assert.deepEqual([spots[0].water, spots[0].fish, spots[0].coord, spots[0].verified], ['staryy-ostrog', 'Карп', '21:67', false]);
  assert.equal(spots[0].bait, 'кукуруза & бойл 20 мм');
  assert.equal(spots[0].post, 'https://t.me/rf4places/101');
  assert.deepEqual(extractSpots(b, ctx), []);
});
test('падежи названия водоёма распознаются', () => {
  const post = { id: 1, url: 'https://t.me/x/1', text: 'На Старом остроге карп, точка 10:44' };
  assert.equal(extractSpots(post, ctx)[0]?.water, 'staryy-ostrog');
});
test('«Усач» и «Усач короткоголовый» это разные рыбы и не путаются', () => {
  const names = { ...ctx, fishNames: ['Усач', 'Усач короткоголовый'] };
  const only = { id: 2, url: 'https://t.me/x/2', text: 'Старый острог, усач короткоголовый, координаты 21:67' };
  assert.deepEqual(extractSpots(only, names).map((s) => s.fish), ['Усач короткоголовый']);
  const both = { id: 3, url: 'https://t.me/x/3', text: 'Старый острог: усач и усач короткоголовый, координаты 21:67' };
  assert.deepEqual(extractSpots(both, names).map((s) => s.fish).sort(), ['Усач', 'Усач короткоголовый']);
});
test('прикормка отделена от наживки, фото берутся из поста', () => {
  const html2 = `<div class="tgme_widget_message_wrap"><div class="tgme_widget_message" data-post="rf4places/7">
  <a class="tgme_widget_message_photo_wrap" href="https://t.me/rf4places/7" style="width:800px;background-image:url('https://cdn4.cdn-telegram.org/file/a.jpg')"></a>
  <a class="tgme_widget_message_photo_wrap" href="https://t.me/rf4places/7?single" style="background-image:url('https://cdn4.cdn-telegram.org/file/b.jpg')"></a>
  <div class="tgme_widget_message_text">Старый острог, карп, координаты 21:67<br>Наживка: бойл 20 мм<br>Прикормка: кукуруза, конопля</div></div></div>`;
  const [post] = parseChannelHtml(html2);
  assert.deepEqual(post.photos, ['https://cdn4.cdn-telegram.org/file/a.jpg', 'https://cdn4.cdn-telegram.org/file/b.jpg']);
  const [spot] = extractSpots(post, ctx);
  assert.equal(spot.bait, 'бойл 20 мм');
  assert.equal(spot.groundbait, 'кукуруза, конопля');
  assert.equal(spot.photos.length, 2);
});
test('filterNew убирает уже известные точки и повторы', () => {
  const [a] = parseChannelHtml(html);
  const c = extractSpots(a, ctx);
  assert.equal(filterNew([...c, ...c], []).length, 1);
  assert.equal(filterNew(c, [{ ...c[0], id: 'other' }]).length, 0);
});

import { applyPost, needsEnrich } from '../scripts/lib/photos.mjs';
test('applyPost добавляет текст и локальные картинки, needsEnrich видит недостающее', () => {
  const spot = { id: 'a', post: 'https://t.me/x/1', photos: ['https://cdn.telesco.pe/file/a.jpg'] };
  assert.equal(needsEnrich(spot), true);
  const next = applyPost(spot, { text: 'Текст', date: '2026-11-01T10:00:00+00:00' }, ['data/photos/x-1-1.jpg']);
  assert.deepEqual(next.photos, ['data/photos/x-1-1.jpg']);
  assert.equal(next.postText, 'Текст');
  assert.equal(needsEnrich(next), false);
  assert.equal(needsEnrich({ id: 'b', photos: [] }), false);
});

test('splitUpdates обновляет существующую точку более новым постом и не трогает старые', () => {
  const [a] = parseChannelHtml(html);
  const [c] = extractSpots(a, ctx);
  const known = { ...c, id: 'orig', post: 'https://t.me/rf4places/50', postDate: '2026-11-10T10:00:00+00:00', bait: 'старая', photos: ['data/photos/a.jpg'], sources: ['x'] };
  const upd = splitUpdates([c], [known]);
  assert.deepEqual(upd.updated, ['orig']);
  assert.equal(upd.spots[0].id, 'orig');
  assert.equal(upd.spots[0].post, c.post);
  assert.equal(upd.spots[0].bait, c.bait);
  assert.deepEqual(upd.spots[0].sources.sort(), ['tg-rf4places', 'x']);
  assert.deepEqual(upd.rest, []);
  // пост старше имеющегося и тот же пост ничего не меняют
  assert.deepEqual(splitUpdates([c], [{ ...known, postDate: '2026-12-01T00:00:00+00:00' }]).updated, []);
  assert.deepEqual(splitUpdates([c], [{ ...known, post: c.post }]).updated, []);
  // новая точка уходит в остальные
  assert.equal(splitUpdates([{ ...c, coord: '1:1' }], [known]).rest.length, 1);
});

test('водоём находится по тегу: #Норвежское и «Архипелаг» без полного названия', () => {
  const waters = [
    { id: 'ladozhskoe-ozero', name: 'Ладожское озеро' },
    { id: 'ladozhskiy-arhipelag', name: 'Ладожский архипелаг', tags: ['архипелаг'] },
    { id: 'norvezhskoe-more', name: 'Норвежское море', tags: ['норвежск'] },
  ];
  const c = { waters, fishNames: ['Треска'], sourceId: 'tg-x' };
  const post = (text) => ({ id: 1, url: 'https://t.me/x/1', date: null, text, photos: [] });
  assert.equal(extractSpots(post('#Норвежское Треска Координаты: 700:400'), c)[0]?.water, 'norvezhskoe-more');
  assert.equal(extractSpots(post('Архипелаг. Координаты: 50:60'), c)[0]?.water, 'ladozhskiy-arhipelag');
  assert.equal(extractSpots(post('Ладожское озеро Координаты: 50:60'), c)[0]?.water, 'ladozhskoe-ozero');
});
