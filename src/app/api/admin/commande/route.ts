import { NextResponse } from 'next/server';
import { majCommande, STATUTS_COMMANDE, STATUTS_PAIEMENT } from '@/lib/store';
import { adminAutorise } from '@/lib/admin-auth';

export const runtime = 'nodejs';

/**
 * Mise à jour d'une commande depuis le tableau de bord.
 * L'accès est contrôlé deux fois — par le proxy et ici — et les valeurs
 * reçues sont revalidées dans tous les cas.
 */
export async function POST(request: Request) {
  // Second contrôle, indépendant du proxy. Voir src/lib/admin-auth.ts.
  if (!(await adminAutorise())) {
    return new Response('Authentification necessaire.', {
      status: 401,
      headers: {
        'WWW-Authenticate': 'Basic realm="YG Services commandes", charset="UTF-8"',
        'Cache-Control': 'no-store',
      },
    });
  }

  const formulaire = await request.formData();
  const reference = String(formulaire.get('reference') ?? '').trim();
  const statut = String(formulaire.get('statut') ?? '').trim();
  const paiement = String(formulaire.get('paiement') ?? '').trim();
  const notes = String(formulaire.get('notes') ?? '');
  const depotUrl = String(formulaire.get('depotUrl') ?? '').trim();

  if (!reference) {
    return NextResponse.json({ ok: false, error: 'Référence manquante.' }, { status: 400 });
  }

  const statutValide = STATUTS_COMMANDE.some((s) => s.value === statut);
  const paiementValide = STATUTS_PAIEMENT.some((s) => s.value === paiement);

  if (!statutValide || !paiementValide) {
    return NextResponse.json({ ok: false, error: 'Statut invalide.' }, { status: 422 });
  }

  // Le lien de dépôt est contrôlé : seule une adresse https d'Infomaniak
  // est acceptée, pour qu'une erreur de copie n'envoie pas un client
  // déposer ses documents n'importe où.
  if (depotUrl) {
    let valide = false;
    try {
      const url = new URL(depotUrl);
      valide =
        url.protocol === 'https:' &&
        (url.hostname.endsWith('.infomaniak.com') || url.hostname === 'infomaniak.com');
    } catch {
      valide = false;
    }
    if (!valide) {
      return NextResponse.json(
        { ok: false, error: 'Le lien de dépôt doit être une adresse https d’Infomaniak.' },
        { status: 422 },
      );
    }
  }

  const commande = await majCommande(reference, {
    statut: statut as never,
    paiement: paiement as never,
    notes: notes.slice(0, 4000),
    depotUrl: depotUrl || undefined,
  });

  if (!commande) {
    return NextResponse.json({ ok: false, error: 'Commande inconnue.' }, { status: 404 });
  }

  // Retour au tableau de bord, sur la commande modifiée.
  const origine = new URL(request.url).origin;
  return NextResponse.redirect(`${origine}/admin#${reference}`, { status: 303 });
}
