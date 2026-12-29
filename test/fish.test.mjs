import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanFish, matchFish, postFish } from '../scripts/lib/fish.mjs';
import { clipOf, extractSpots } from '../scripts/lib/tg.mjs';

const ctx = { waters: [{ id: 'severskiy-donec', name: 'Северский Донец', tags: ['северскийдонец'] }], fishNames: [], sourceId: 'tg-x' };
test('рыба, наживка и клипса берутся из строк со значками', () => {
  const text = '#северскийдонец@vlad_rr_4 \nТрофей⭐️\nРыба🐟: Тарань\nКоординаты🚩: 100:167\nКлипса📏: 8-9\nНаживка🪱: Каша перловая \nАвтор: Владислав Кузьмин';
  const [s] = extractSpots({ id: 1, url: 'https://t.me/x/1', text }, ctx);
  assert.deepEqual([s.fish, s.bait, s.clip, s.coord], ['Тарань', 'Каша перловая', '8-9', '100:167']);
});
test('незнакомая рыба берётся из поста как есть', () => {
  assert.deepEqual(postFish('Рыба🐟: нотропис длиннопёрый\nКоординаты: 1:2'), ['Нотропис длиннопёрый']);
});
test('рыба не берётся из наживки, ника автора и комментария, если названа в посте', () => {
  assert.deepEqual(postFish('🐟 Рыба: Щука панцирная\n🗺 Точка клева: 84:83\n🪱 Наживка: Лягушка'), ['Щука панцирная']);
  assert.deepEqual(postFish('#ахтуба\n⭐️ Сазан\n📌 Точка 33:103\n💬 Пришел на усача'), ['Сазан']);
  assert.deepEqual(postFish('⭐️🐡 Карп чешуйчатый х2\n📌 Точка 83:145\n👤 Автор: карп кои кохаку.'), ['Карп чешуйчатый']);
});
test('порядок слов, опечатки, латинские буквы и множители', () => {
  assert.equal(cleanFish('Черный Амур'), 'Амур чёрный');
  assert.equal(cleanFish('Cиг черный'), 'Сиг чёрный');
  assert.equal(cleanFish('Остер персидский'), 'Осётр персидский');
  assert.equal(cleanFish('Уклейка Х6'), 'Уклейка');
  assert.equal(cleanFish('Трофейные ротаны'), 'Ротан');
});
test('короткие названия не находятся внутри слов', () => {
  assert.deepEqual(matchFish('завершил, связь, сомневаюсь', ['Ёрш', 'Язь', 'Сом']), []);
  assert.deepEqual(postFish('💰 Фарм серебра\n📌 Точка 67:57\n👤 Автор: редкий пескарь'), []);
});
test('клипса', () => { assert.equal(clipOf('📌 Точка 41:107, клипса 25'), '25'); assert.equal(clipOf('без неё'), null); });
