// Заново разбирает сохранённые тексты постов и поправляет карточки: рыба, наживка, прикормка, клипса.
// Нужен после улучшения разбора.   node scripts/refresh-spots.mjs [--write]
import { readAll, writeJson } from './lib/data-io.mjs';
import { fishKey, namedFish, postFish } from './lib/fish.mjs';
import { dedupeKey } from './lib/merge.mjs';
import { extractSpots } from './lib/tg.mjs';
import { validate } from './lib/validate.mjs';

const data = await readAll();
const words = (s) => fishKey(s ?? '').split(' ');
const has = (list, f) => f && list.some((n) => fishKey(n) === fishKey(f));
const log = [];
let spots = data.spots.map((s) => {
  if (!s.postText) return s;
  const next = { ...s };
  const named = namedFish(s.postText);
  if (!s.fish) next.fish = postFish(s.postText)[0] ?? null;
  else if (named.length && !has(named, s.fish)) {
    // Уточнение: «Хариус» -> «Хариус западносибирский».
    const finer = named.filter((n) => words(s.fish).every((w) => words(n).includes(w)));
    if (finer.length) next.fish = finer[0];
    // Рыба взята из наживки, ника или комментария: у автоматических карточек верим тому, что назвал автор.
    else if (/-tg-\d+$/.test(s.id) && !/[,(]/.test(s.fish) && !new RegExp(`${s.fish}\\s+пойман`, 'i').test(s.postText)) next.fish = named.find((n) => !data.spots.some((o) => o !== s && o.post === s.post && o.coord === s.coord && o.fish === n)) ?? named[0];
  }
  const water = data.waters.find((w) => w.id === s.water);
  const [parsed] = extractSpots({ id: 0, url: s.post, text: s.postText }, { waters: [{ ...water, tags: undefined, name: '#' }], fishNames: [], sourceId: 'x' });
  if (parsed) { next.bait = s.bait ?? parsed.bait; next.groundbait = s.groundbait ?? parsed.groundbait; next.clip = s.clip ?? parsed.clip; }
  if (next.fish !== s.fish) log.push(`${s.id}: ${s.fish} -> ${next.fish}`);
  return next;
});
// Исправленная карточка могла совпасть с уже имеющейся: оставляем более свежую.
const best = new Map();
for (const s of spots) { const k = dedupeKey(s), o = best.get(k); if (!o || (s.postDate ?? '') > (o.postDate ?? '')) best.set(k, s); }
const changedIds = new Set(log.map((l) => l.split(':')[0]));
spots = spots.filter((s) => { const keep = best.get(dedupeKey(s)) === s || !spots.some((o) => o !== s && dedupeKey(o) === dedupeKey(s) && (changedIds.has(o.id) || changedIds.has(s.id))); if (!keep) log.push(`повтор убран: ${s.id} (${s.fish}, есть ${best.get(dedupeKey(s)).id})`); return keep; });
// Вторая и следующие рыбы из поста, для которых карточки ещё нет.
const keys = new Set(spots.map(dedupeKey)), ids = new Set(spots.map((s) => s.id));
for (const s of [...spots]) {
  if (!s.postText || !changedIds.has(s.id)) continue;
  for (const c of extractSpots({ id: Number(s.post.split('/').pop()), url: s.post, text: s.postText, date: s.postDate, photos: s.photos }, { waters: data.waters, fishNames: [], sourceId: s.sources[0] })) {
    if (c.water !== s.water || !c.fish || keys.has(dedupeKey(c)) || ids.has(c.id)) continue;
    keys.add(dedupeKey(c)); ids.add(c.id); spots.push({ ...c, addedAt: s.addedAt }); log.push(`добавлена: ${c.id} (${c.fish})`);
  }
}
const errors = validate({ ...data, spots });
console.log(log.join('\n'));
console.log(`Точек ${data.spots.length} -> ${spots.length}; без рыбы ${data.spots.filter((s) => !s.fish).length} -> ${spots.filter((s) => !s.fish).length}; с наживкой ${data.spots.filter((s) => s.bait).length} -> ${spots.filter((s) => s.bait).length}; с клипсой ${data.spots.filter((s) => s.clip).length} -> ${spots.filter((s) => s.clip).length}`);
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
if (process.argv.includes('--write')) await writeJson('spots', spots);
