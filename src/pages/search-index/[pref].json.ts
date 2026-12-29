import { buildSearchIndex, prefectureSlugs } from '../../lib/searchIndex';

export function getStaticPaths() {
  return Object.entries(prefectureSlugs).map(([prefecture, pref]) => ({
    params: { pref },
    props: { prefecture },
  }));
}

export function GET({ props }: { props: { prefecture: string } }) {
  return new Response(JSON.stringify(buildSearchIndex(props.prefecture)), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}
