import { headers } from 'next/headers';

/**
 * Contrôle d'accès au tableau de bord, en défense en profondeur.
 *
 * POURQUOI CE DOUBLON avec `src/proxy.ts` : le proxy est la première
 * barrière et c'est lui qui présente la demande d'identifiants au
 * navigateur. Mais il dépend d'une convention de Next 16 (`proxy.ts`,
 * ex-`middleware.ts`) dont la prise en charge par le runtime de
 * l'hébergeur ne peut pas être vérifiée depuis cet environnement. Si cette
 * couche était ignorée en production, le tableau de bord — qui contient
 * des données personnelles de clients — deviendrait public.
 *
 * Le contrôle est donc refait ici, dans la page et dans la route
 * elles-mêmes. Une seule couche d'authentification devant des données de
 * clients, c'est une couche de trop peu.
 */

/** Comparaison à durée constante. */
function egal(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let different = 0;
  for (let i = 0; i < a.length; i += 1) different |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return different === 0;
}

/** Vrai si la requête courante porte des identifiants valides. */
export async function adminAutorise(): Promise<boolean> {
  const utilisateur = process.env.ADMIN_USER;
  const motDePasse = process.env.ADMIN_PASSWORD;

  // Non configuré : l'accès est fermé, jamais ouvert par défaut.
  if (!utilisateur || !motDePasse) return false;

  const entete = (await headers()).get('authorization');
  if (!entete?.startsWith('Basic ')) return false;

  try {
    const decode = Buffer.from(entete.slice(6), 'base64').toString('utf8');
    const separateur = decode.indexOf(':');
    if (separateur < 0) return false;

    return (
      egal(decode.slice(0, separateur), utilisateur) &&
      egal(decode.slice(separateur + 1), motDePasse)
    );
  } catch {
    return false;
  }
}
