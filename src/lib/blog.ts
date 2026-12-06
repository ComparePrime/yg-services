import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import { remark } from 'remark';
import remarkGfm from 'remark-gfm';
import remarkHtml from 'remark-html';

/**
 * Blog évolutif : chaque article est un fichier Markdown dans /content/blog.
 * Pour publier, il suffit d'ajouter un fichier .md avec son en-tête.
 * Aucune modification de code n'est nécessaire.
 */

const BLOG_DIR = path.join(process.cwd(), 'content', 'blog');

export const blogCategories = [
  'Création web',
  'SEO',
  'Assurances',
  'Logement',
  'Impôts',
  'Subsides',
  'Administratif',
  'Économies',
] as const;

export type BlogCategory = (typeof blogCategories)[number];

export type PostMeta = {
  slug: string;
  title: string;
  description: string;
  date: string;
  category: BlogCategory;
  author: string;
  metaTitle: string;
  metaDescription: string;
  image?: string;
  imageAlt?: string;
  readingTime: number;
  draft: boolean;
  /**
   * Date de dernière mise à jour, facultative. Utile pour les articles
   * d'information administrative, dont les règles changent : le lecteur
   * voit à quand remonte la dernière vérification, et `dateModified`
   * figure dans les données structurées.
   */
  updated?: string;
  /**
   * Questions fréquentes propres à l'article, facultatives. Affichées en
   * accordéon et reprises en données structurées FAQPage.
   */
  faq?: { question: string; answer: string }[];
};

export type Post = PostMeta & { html: string };

function readFiles() {
  if (!fs.existsSync(BLOG_DIR)) return [];
  return fs.readdirSync(BLOG_DIR).filter((f) => f.endsWith('.md'));
}

function parse(file: string) {
  const raw = fs.readFileSync(path.join(BLOG_DIR, file), 'utf8');
  const { data, content } = matter(raw);
  const slug = (data.slug as string) ?? file.replace(/\.md$/, '');
  const words = content.trim().split(/\s+/).length;

  const meta: PostMeta = {
    slug,
    title: data.title as string,
    description: data.description as string,
    date: data.date as string,
    category: data.category as BlogCategory,
    author: (data.author as string) ?? 'YG Services',
    metaTitle: (data.metaTitle as string) ?? (data.title as string),
    metaDescription: (data.metaDescription as string) ?? (data.description as string),
    image: data.image as string | undefined,
    imageAlt: data.imageAlt as string | undefined,
    readingTime: Math.max(1, Math.round(words / 200)),
    draft: Boolean(data.draft),
    ...(data.updated ? { updated: String(data.updated) } : {}),
    // Les entrées incomplètes sont écartées plutôt que rendues à moitié.
    ...(Array.isArray(data.faq)
      ? {
          faq: (data.faq as { question?: unknown; answer?: unknown }[])
            .filter((item) => typeof item?.question === 'string' && typeof item?.answer === 'string')
            .map((item) => ({ question: String(item.question), answer: String(item.answer) })),
        }
      : {}),
  };

  return { meta, content };
}

export function getAllPosts(): PostMeta[] {
  return readFiles()
    .map((file) => parse(file).meta)
    .filter((post) => !post.draft)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}

export async function getPost(slug: string): Promise<Post | null> {
  const file = readFiles().find((f) => f.replace(/\.md$/, '') === slug);
  if (!file) return null;

  const { meta, content } = parse(file);
  if (meta.draft) return null;

  const processed = await remark().use(remarkGfm).use(remarkHtml, { sanitize: false }).process(content);

  /**
   * Les tableaux sont enveloppés dans un conteneur défilable.
   *
   * Un tableau à quatre colonnes déborde de l'écran sur un téléphone et
   * provoque un défilement horizontal de toute la page, ce qui rend
   * l'article pénible à lire. L'enveloppe cantonne le défilement au
   * tableau lui-même. Le `tabindex` et le rôle permettent d'y accéder au
   * clavier, puisqu'une zone défilante doit pouvoir recevoir le focus.
   */
  const html = String(processed).replace(
    /<table>/g,
    '<div class="prose-table" role="region" aria-label="Tableau, défilement horizontal possible" tabindex="0"><table>',
  ).replace(/<\/table>/g, '</table></div>');

  return { ...meta, html };
}

export function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('fr-CH', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}
