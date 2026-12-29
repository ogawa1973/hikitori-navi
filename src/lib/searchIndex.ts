import { items, municipalities, rules } from './data';

const hiraganaReadings: Record<string, string[]> = {
  'gardening-soil': ['つち', 'すな', 'じゃり', 'うえきばち', 'ばいようど', 'ざんど'],
  'home-appliances-4': ['てれび', 'れいぞうこ', 'れいとうこ', 'せんたくき', 'かんそうき', 'えあこん', 'くーらー'],
  'batteries-spray-fluorescent': ['かんでんち', 'でんち', 'すぷれーかん', 'けいこうとう', 'でんきゅう'],
  'small-appliances': ['でんしれんじ', 'すいはんき', 'そうじき', 'せんぷうき', 'どらいやー', 'あいろん', 'かしつき', 'とーすたー', 'でんきけとる', 'ほっとぷれーと'],
  bicycle: ['じてんしゃ', 'ままちゃり', 'でんどうじてんしゃ'],
  'car-battery': ['ばってりー', 'くるまばってりー'],
  'fire-extinguisher': ['しょうかき'],
  'spring-mattress': ['まっとれす', 'べっど'],
  'fireproof-safe': ['きんこ', 'たいかきんこ'],
  tires: ['たいや', 'ほいーる'],
  motorcycle: ['ばいく', 'げんつき', 'すくーたー'],
  'pc-small-appliances': ['ぱそこん', 'すまほ', 'たぶれっと', 'げーむき', 'もにたー'],
  piano: ['ぴあの', 'でんしぴあの'],
  'futon-carpet': ['ふとん', 'もうふ', 'かーぺっと', 'じゅうたん', 'らぐ', 'ざぶとん', 'まくら'],
  'blocks-bricks': ['ぶろっく', 'れんが', 'いし', 'にわいし'],
  'mobile-battery': ['もばいるばってりー', 'じゅうでんち', 'はんでぃふぁん', 'でんしたばこ'],
  'stove-heater-konro': ['すとーぶ', 'せきゆすとーぶ', 'ふぁんひーたー', 'がすこんろ', 'こんろ', 'だんぼう'],
  'large-furniture': ['そふぁ', 'そふぁー', 'たんす', 'べっどふれーむ', 'つくえ', 'てーぶる', 'かぐ', 'ほんだな', 'しょっきだな'],
  suitcase: ['すーつけーす', 'きゃりーばっぐ', 'きゃりーけーす', 'とらんく'],
  'kerosene-paint-oil': ['とうゆ', 'ぺんき', 'とりょう', 'はいゆ', 'えんじんおいる', 'がそりん', 'てんぷらあぶら'],
  'childseat-stroller': ['ちゃいるどしーと', 'じゅにあしーと', 'べびーかー', 'ばぎー'],
  'kitchen-metal': ['ふらいぱん', 'なべ', 'どなべ', 'やかん', 'けとる', 'ほうちょう', 'ないふ', 'はさみ', 'ぴーらー', 'ざる', 'ぼうる', 'おたま', 'あつりょくなべ', 'ちょうりきぐ', 'かなもの'],
  'daily-goods': ['かさ', 'びにーるがさ', 'ひがさ', 'いしょうけーす', 'しゅうのうけーす', 'しゅうのうぼっくす', 'からーぼっくす', 'しょうめいきぐ', 'しーりんぐらいと', 'すたんどらいと', 'かがみ', 'すがたみ', 'おもちゃ', 'ぬいぐるみ', 'うえきばち', 'ぷらんたー', 'はんがー'],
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
