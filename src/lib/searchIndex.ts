import { items, municipalities, rules } from './data';

export const hiraganaReadings: Record<string, string[]> = {
  'gardening-soil': ['つち', 'すな', 'じゃり', 'うえきばち', 'ばいようど', 'ざんど', 'ぷらんたーのつち', 'かんようしょくぶつ'],
  'home-appliances-4': ['てれび', 'れいぞうこ', 'れいとうこ', 'せんたくき', 'かんそうき', 'えあこん', 'くーらー', 'わいんせらー', 'しつがいき'],
  'batteries-spray-fluorescent': ['かんでんち', 'でんち', 'すぷれーかん', 'けいこうとう', 'でんきゅう', 'ぼたんでんち', 'かせっとぼんべ', 'がすかん', 'らいたー'],
  'small-appliances': ['でんしれんじ', 'おーぶんれんじ', 'すいはんき', 'そうじき', 'せんぷうき', 'さーきゅれーたー', 'どらいやー', 'あいろん', 'かしつき', 'じょしつき', 'くうきせいじょうき', 'とーすたー', 'でんきけとる', 'ほっとぷれーと', 'こーひーめーかー', 'みきさー', 'ふとんかんそうき', 'しょくせんき', 'みしん', 'しゅれっだー', 'ぷりんたー', 'すきゃなー', 'けつあつけい', 'まっさーじき', 'しぇーばー'],
  bicycle: ['じてんしゃ', 'ままちゃり', 'でんどうじてんしゃ', 'でんどうあしすと', 'くろすばいく', 'ろーどばいく', 'さんりんしゃ', 'いちりんしゃ'],
  'car-battery': ['ばってりー', 'くるまばってりー', 'かーばってりー', 'なまりばってりー'],
  'fire-extinguisher': ['しょうかき', 'えあぞーるしょうかぐ'],
  'spring-mattress': ['まっとれす', 'べっど', 'べっどまっと', 'あしつきまっとれす', 'ぽけっとこいる', 'ぼんねるこいる', 'おりたたみべっど', 'そふぁべっど'],
  'fireproof-safe': ['きんこ', 'たいかきんこ', 'てさげきんこ'],
  tires: ['たいや', 'ほいーる', 'すたっどれす', 'あるみほいーる'],
  motorcycle: ['ばいく', 'げんつき', 'すくーたー', 'おーとばい', 'げんちゃり', 'ふどうしゃ'],
  'pc-small-appliances': ['ぱそこん', 'のーとぱそこん', 'すまほ', 'すまーとふぉん', 'たぶれっと', 'げーむき', 'もにたー', 'でぃすぷれい', 'きーぼーど', 'まうす', 'るーたー', 'はーどでぃすく', 'すまーとうぉっち', 'でんしじしょ'],
  piano: ['ぴあの', 'でんしぴあの', 'えれくとーん', 'きーぼーど', 'しんせさいざー', 'おるがん'],
  'futon-carpet': ['ふとん', 'うもうぶとん', 'もうふ', 'かーぺっと', 'じゅうたん', 'らぐ', 'ざぶとん', 'まくら', 'こたつぶとん', 'ほっとかーぺっと', 'でんきもうふ', 'よがまっと', 'じょいんとまっと', 'しーつ', 'たおるけっと'],
  'blocks-bricks': ['ぶろっく', 'れんが', 'いし', 'にわいし', 'こんくりーと', 'たいる', 'つけものいし', 'じゃり'],
  'mobile-battery': ['もばいるばってりー', 'もばじゅう', 'じゅうでんち', 'りちうむいおんでんち', 'はんでぃふぁん', 'でんしたばこ', 'あいこす', 'ぽーたぶるでんげん', 'わいやれすいあほん', 'いあほん', 'でんどうはぶらし', 'こーどれすそうじきばってりー'],
  'stove-heater-konro': ['すとーぶ', 'せきゆすとーぶ', 'ふぁんひーたー', 'がすこんろ', 'こんろ', 'かせっとこんろ', 'でんきすとーぶ', 'せらみっくひーたー'],
  'large-furniture': ['そふぁ', 'そふぁー', 'たんす', 'ちぇすと', 'べっどふれーむ', 'すのこべっど', 'にだんべっど', 'つくえ', 'てーぶる', 'こたつ', 'いす', 'ちぇあ', 'ざいす', 'ほんだな', 'しょっきだな', 'てれびだい', 'らっく', 'すちーるらっく', 'げたばこ', 'どれっさー'],
  suitcase: ['すーつけーす', 'きゃりーばっぐ', 'きゃりーけーす', 'とらんく', 'りょこうかばん'],
  'kerosene-paint-oil': ['とうゆ', 'ぺんき', 'とりょう', 'はいゆ', 'えんじんおいる', 'てんぷらあぶら', 'がそりん', 'しんなー', 'じょそうざい', 'のうやく', 'さっちゅうざい', 'にす'],
  'childseat-stroller': ['ちゃいるどしーと', 'じゅにあしーと', 'べびーかー', 'ばぎー'],
  'kitchen-metal': ['ふらいぱん', 'なべ', 'どなべ', 'やかん', 'けとる', 'ほうちょう', 'ないふ', 'はさみ', 'ぴーらー', 'ざる', 'ぼうる', 'おたま', 'あつりょくなべ', 'ちょうりきぐ', 'かなもの', 'しょっき', 'さら', 'とうき', 'すいとう'],
  'daily-goods': ['かさ', 'びにーるがさ', 'ひがさ', 'いしょうけーす', 'しゅうのうけーす', 'しゅうのうぼっくす', 'からーぼっくす', 'しょうめいきぐ', 'しーりんぐらいと', 'すたんどらいと', 'かがみ', 'すがたみ', 'おもちゃ', 'ぬいぐるみ', 'うえきばち', 'ぷらんたー', 'はんがー', 'かーてん', 'ぶらいんど', 'すだれ', 'あみど', 'ものほしざお', 'きゃたつ', 'ごるふばっぐ', 'すきー', 'すのーぼーど', 'ぎたー', 'たいじゅうけい', 'とけい', 'へるめっと', 'くつ', 'ぶーつ', 'らんどせる', 'ばっぐ', 'かばん', 'すいそう', 'ふるぎ'],
};

const toHiragana = (str: string) =>
  str
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));

export interface SearchEntry {
  municipalitySlug: string;
  itemSlug: string;
  itemName: string;
  url: string;
  title: string;
  status: string;
  isCollectible: boolean;
  searchText: string;
}

export const prefectureSlugs: Record<string, string> = {
  東京都: 'tokyo',
  神奈川県: 'kanagawa',
  埼玉県: 'saitama',
  千葉県: 'chiba',
  茨城県: 'ibaraki',
  栃木県: 'tochigi',
  群馬県: 'gunma',
  山梨県: 'yamanashi',
};

export function buildSearchIndex(prefecture?: string): SearchEntry[] {
  const cityBySlug = new Map(municipalities.map((m) => [m.slug, m]));
  const itemBySlug = new Map(items.map((i) => [i.slug, i]));
  const filtered = prefecture
    ? rules.filter((r) => cityBySlug.get(r.municipalitySlug)?.prefecture === prefecture)
    : rules;
  return filtered.map((rule) => {
    const city = cityBySlug.get(rule.municipalitySlug)!;
    const item = itemBySlug.get(rule.itemSlug)!;
    return {
      municipalitySlug: city.slug,
      itemSlug: item.slug,
      itemName: item.shortName,
      url: `/${city.slug}/${item.slug}/`,
      title: `${city.name} × ${item.name}`,
      status: rule.statusLabel,
      isCollectible: rule.isCollectible,
      searchText: toHiragana(
        [
          city.name,
          city.slug,
          item.name,
          item.shortName,
          ...item.keywords,
          ...(hiraganaReadings[item.slug] ?? []),
        ].join(' ')
      ),
    };
  });
}
