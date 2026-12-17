/**
 * Articles du blog : mise en page, tableaux, image de couverture et
 * accessibilité, à deux largeurs d'écran.
 *
 * Vérifie en particulier qu'aucun article ne provoque de défilement
 * horizontal de la page — un tableau à plusieurs colonnes le fait sans
 * conteneur défilable — et que chaque tableau est bien enveloppé.
 *
 *   BASE_URL         adresse du site (défaut http://127.0.0.1:3000)
 *   SCREENSHOT_DIR   où déposer la capture mobile
 */
import { createRequire } from 'module';
const r = createRequire(import.meta.url);
const { chromium } = r('playwright');
const { source: axeSource } = r('axe-core');
const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:3000';
const OUT = process.env.SCREENSHOT_DIR ?? '.';
const b = await chromium.launch();
const pbs = [];

// La liste est lue depuis content/blog : un nouvel article est couvert
// sans qu'on ait à penser à l'ajouter ici. Les brouillons sont écartés,
// puisqu'ils ne sont pas servis.
const fs = r('node:fs');
const path = r('node:path');
const DOSSIER = path.join(process.cwd(), 'content', 'blog');

const articles = fs
  .readdirSync(DOSSIER)
  .filter((f) => f.endsWith('.md'))
  .filter((f) => !/^draft:\s*true\s*$/m.test(fs.readFileSync(path.join(DOSSIER, f), 'utf8')))
  .map((f) => f.replace(/\.md$/, ''))
  .sort();

if (articles.length === 0) {
  console.error('Aucun article trouvé dans content/blog.');
  process.exit(1);
}
console.log(`${articles.length} articles publiés à vérifier.`);

for (const vp of [{w:390,n:'mobile'},{w:1280,n:'bureau'}]) {
  console.log(`\n=== ${vp.n} ${vp.w}px ===`);
  for (const slug of articles) {
    const p = await b.newPage({ viewport: { width: vp.w, height: 900 } });
    await p.goto(`${BASE}/blog/${slug}`, { waitUntil: 'networkidle' });

    const r2 = await p.evaluate(() => {
      const doc = document.documentElement;
      const conteneurs = [...document.querySelectorAll('.prose-table')];
      return {
        pageOverflow: doc.scrollWidth - doc.clientWidth,
        tables: document.querySelectorAll('article table').length,
        enveloppes: conteneurs.length,
        // Un conteneur ne doit jamais dépasser la largeur de l'écran
        depassementConteneur: Math.max(0, ...conteneurs.map(
          (c) => Math.round(c.getBoundingClientRect().width - doc.clientWidth),
        ), 0),
        image: document.querySelectorAll('article img').length,
      };
    });

    await p.addScriptTag({ content: axeSource });
    const ax = await p.evaluate(() => axe.run(document, { runOnly: { type:'tag', values:['wcag2a','wcag2aa','wcag21a','wcag21aa'] } }));

    const ok = r2.pageOverflow <= 1 && r2.depassementConteneur <= 1 && r2.tables === r2.enveloppes && ax.violations.length === 0;
    console.log(`  ${ok ? 'ok   ' : 'ECHEC'} ${slug.padEnd(44)} page ${r2.pageOverflow}px | ${r2.tables} tableau(x)/${r2.enveloppes} enveloppe(s) | img ${r2.image} | axe ${ax.violations.length}`);
    if (r2.pageOverflow > 1) pbs.push(`${vp.n}/${slug} : page déborde de ${r2.pageOverflow}px`);
    if (r2.depassementConteneur > 1) pbs.push(`${vp.n}/${slug} : conteneur de tableau déborde de ${r2.depassementConteneur}px`);
    if (r2.tables !== r2.enveloppes) pbs.push(`${vp.n}/${slug} : ${r2.tables} tableaux pour ${r2.enveloppes} enveloppes`);
    for (const v of ax.violations) pbs.push(`${vp.n}/${slug} — ${v.id} ×${v.nodes.length}`);

    if (slug === 'aides-frais-creche-vaud-2027') {
      await p.screenshot({ path: `${OUT}/creche-${vp.n}.png`, fullPage: false });
    }
    await p.close();
  }
}

await b.close();
console.log('\n===== BILAN =====');
console.log(pbs.length ? pbs.map(x => '- ' + x).join('\n') : 'Aucun problème détecté.');
process.exit(pbs.length === 0 ? 0 : 1);
