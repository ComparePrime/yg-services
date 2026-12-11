# Intégration Stripe — ce qui reste à faire

Ce fichier est la référence unique pour terminer la mise en service du
paiement par carte. Il décrit l'état réel du code après le passage au
**formulaire intégré** (Checkout Studio, `ui_mode: "form"`).

---

## Valeurs à remplacer

**Aucun paramètre de la session Checkout n'est un gabarit.** L'appel
existant a été conservé avec ses valeurs réelles, comme le prévoit le
scénario « intégration existante » :

| Paramètre | Valeur en place | Pourquoi ce n'est pas un gabarit |
|---|---|---|
| `mode` | `payment` | Paiement unique. Les deux prestations mensuelles sont écartées en amont et partent en facturation. |
| `line_items` | construit depuis le catalogue | Pas d'identifiant `price_…` : les lignes sont générées avec `price_data` à partir de `src/config/catalogue.ts`, montants recalculés côté serveur. |
| `return_url` | `/commande/confirmation?ref=…&session={CHECKOUT_SESSION_ID}` | Page de confirmation déjà existante, qui vérifie le paiement côté serveur. Le jeton `{CHECKOUT_SESSION_ID}` est conservé. |

**Fichiers concernés :** [src/lib/stripe.ts](src/lib/stripe.ts)

### Ce qui, en revanche, n'est pas renseigné

Ce sont des variables d'environnement, pas des gabarits dans le code.
Tant qu'elles sont vides, le paiement reste désactivé et le site l'écrit
au client — aucune affirmation fausse n'est affichée.

| Variable | Où la poser | Effet tant qu'elle est vide |
|---|---|---|
| `STRIPE_SECRET_KEY` | Variables d'environnement Netlify | Paiement par carte désactivé, commandes en facturation |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Variables d'environnement Netlify | Le formulaire ne peut pas se monter ; la commande bascule en facturation |
| `STRIPE_WEBHOOK_SECRET` | Variables d'environnement Netlify | Le webhook répond 503 |

Le modèle commenté est dans [.env.example](.env.example).

---

## Paramètres configurés

Définis dans Checkout Studio et appliqués tels quels.

**Fichier :** [src/lib/stripe.ts](src/lib/stripe.ts)

| Paramètre | Valeur |
|---|---|
| `ui_mode` | `form` |
| `integration_identifier` | `custom_embedded_web_0001` |
| `billing_address_collection` | `auto` |
| `phone_number_collection` | `{ enabled: false }` |
| `automatic_tax` | `{ enabled: false }` |
| `submit_type` | `auto` |
| `shipping_address_collection` | `{ allowed_countries: ['CH'] }` |

### Paramètres retirés, et pourquoi

| Paramètre | Ancienne valeur | Motif |
|---|---|---|
| `success_url` | `/commande/confirmation?ref=…&session={CHECKOUT_SESSION_ID}` | Propre au mode hébergé. Sa valeur a été reprise telle quelle dans `return_url`. |
| `cancel_url` | `/assistance-administrative/{categorie}/{slug}?paiement=annule` | Propre au mode hébergé. Il n'y a plus de redirection vers Stripe, donc plus d'annulation côté Stripe. |
| `locale` | `fr` | Réglage Checkout Studio désormais non défini. **Voir le point de vigilance ci-dessous.** |

### Paramètre volontairement absent

`payment_method_collection: "always"` figure dans la configuration
Checkout Studio mais **n'est pas posé**, parce qu'il ne s'applique qu'au
mode `subscription`. Le mode ici est `payment`. Il devra être ajouté le
jour où les abonnements passeront réellement par Stripe.

---

## Trois points qui demandent votre décision

### 1. L'adresse de livraison

`shipping_address_collection` est configuré sur la Suisse, donc le
formulaire **demandera une adresse de livraison**. YG Services ne livre
rien : les prestations sont administratives, rendues à distance, en
rendez-vous ou sur place. Un client qui doit saisir une adresse de
livraison pour une déclaration d'impôts peut légitimement s'interroger, et
c'est un champ de plus avant de payer.

Si l'intention était de recueillir l'adresse du client, le paramètre
`billing_address_collection` (déjà sur `auto`) est celui qui correspond.
À retirer dans Checkout Studio si ce n'était pas voulu.

### 2. La langue du formulaire

`locale: 'fr'` a été retiré parce que Checkout Studio ne le définit plus.
Le formulaire choisira donc la langue d'après le navigateur du visiteur.
Pour une clientèle de Suisse romande, forcer le français restait le choix
le plus sûr. À régler dans Checkout Studio.

### 3. Une phrase du site à revoir

Les fiches de prestation et la page catalogue annoncent aujourd'hui :
« Règlement par carte à la validation de la commande, **sur une page
sécurisée**. » Cette formulation décrivait la redirection vers Stripe. Avec
le formulaire intégré, le paiement se fait sur votre propre page, dans un
cadre servi par Stripe.

La seconde phrase, « Aucune donnée de carte ne transite par ce site »,
**reste exacte** : le formulaire est rendu par Stripe dans un cadre isolé,
et aucune donnée de carte n'atteint votre serveur. Seule la première
mérite d'être reformulée. Elle n'a pas été modifiée ici, pour garder la
modification chirurgicale.

---

## Mise en service

1. **Créer les clés** sur le tableau de bord Stripe
   ([test](https://dashboard.stripe.com/test/apikeys)).
2. **Poser les variables** dans Netlify, *Site configuration →
   Environment variables* : `STRIPE_SECRET_KEY`,
   `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`.
3. **Déclarer le webhook** sur `https://yg-services.ch/api/stripe/webhook`,
   événement `checkout.session.completed` au minimum.
4. **Faire un paiement de test**, puis un paiement réel de faible montant.

Aucune clé ne figure dans le dépôt, et aucune ne doit y figurer.

---

## Comment l'intégration fonctionne

```
1. Le client remplit le formulaire de commande          /commande/{prestation}
2. POST /api/commande
   ├─ validation serveur complète (options, modalité, zone, conditions)
   ├─ montant recalculé depuis le catalogue, jamais repris du navigateur
   ├─ commande enregistrée AVANT tout appel à Stripe
   ├─ courriels envoyés (filet de sécurité si le stockage échoue)
   └─ session Checkout créée, avec clé d'idempotence = référence de commande
3. Le serveur renvoie { clientSecret }                  (plus d'URL de redirection)
4. Le navigateur monte le formulaire Stripe             #checkout-form
5. Le client paie, puis est renvoyé vers                /commande/confirmation
6. Cette page NE croit pas la redirection :
   elle interroge Stripe côté serveur pour l'état réel du paiement
7. En parallèle, le webhook confirme le paiement
   ├─ signature vérifiée sur le corps brut
   ├─ événement dédupliqué, et marqué APRÈS traitement
   ├─ écart de montant journalisé et inscrit en note
   └─ commande passée en « payée », seuil de TVA revérifié
```

### Fichiers

| Fichier | Rôle |
|---|---|
| [src/lib/stripe.ts](src/lib/stripe.ts) | Création de session, vérification de paiement, lecture des webhooks |
| [src/app/api/commande/route.ts](src/app/api/commande/route.ts) | Enregistre la commande puis ouvre la session |
| [src/app/api/stripe/webhook/route.ts](src/app/api/stripe/webhook/route.ts) | Réception des événements |
| [src/components/commande/OrderForm.tsx](src/components/commande/OrderForm.tsx) | Parcours de commande et montage du formulaire |
| [src/app/commande/[prestation]/page.tsx](src/app/commande/%5Bprestation%5D/page.tsx) | Charge Stripe.js, uniquement sur les pages de commande |
| [src/app/commande/confirmation/page.tsx](src/app/commande/confirmation/page.tsx) | Vérifie le paiement côté serveur |

Aucun fichier n'a été créé en dehors de ce document.

---

## Tester

Cartes de test, en **mode test uniquement** :

| Numéro | Comportement |
|---|---|
| `4242 4242 4242 4242` | Paiement accepté |
| `4000 0025 0000 3155` | Authentification 3D Secure demandée |
| `4000 0000 0000 9995` | Refus, provision insuffisante |
| `4000 0000 0000 0002` | Refus générique |

Date d'expiration future quelconque, CVC à trois chiffres quelconque.
Liste complète : <https://docs.stripe.com/testing>.

Les suites du dépôt restent valables et se lancent comme avant :

```bash
npm run build && npx next start -p 3000 &
node scripts/crawl.mjs
node scripts/test-commande.mjs
./scripts/test-securite.sh
```

**Ce qu'elles ne couvrent pas :** le montage réel du formulaire intégré.
Il demande une clé publiable et l'accès à `js.stripe.com`, que
l'environnement de développement de cette session bloque. Le parcours a
été vérifié jusqu'à la création de session et dans son repli en
facturation, mais **aucun paiement réel n'a encore été exécuté**.

---

## Ensuite

- **Abonnements.** `suivi-mensuel` (CHF 149/mois) et `suivi-mensuel-plus`
  (CHF 249/mois) sont volontairement exclus du paiement par carte : les
  facturer en `mode: "payment"` prélèverait un seul mois. Ils demandent un
  produit et un prix récurrents, `mode: "subscription"`, les événements
  `invoice.paid` et `invoice.payment_failed`, et le Customer Portal pour la
  résiliation à trente jours prévue par vos conditions.
- **Facturation.** Les deux prestations « dès CHF X », dont le montant se
  confirme après examen, ne peuvent pas passer par le formulaire. Stripe
  Invoicing est la réponse, avec la page de facture hébergée.
- **TVA.** `automatic_tax` est désactivé, et c'est correct : YG Services
  n'est pas assujettie. Le suivi de seuil du tableau de bord alerte à
  CHF 70'000. Le jour de l'assujettissement, `src/config/tva.ts` bascule
  sans toucher un seul prix, et `automatic_tax` pourra être activé.
- **Remboursements.** Vos conditions prévoient l'annulation sans frais tant
  que le traitement n'a pas commencé, et une facturation au prorata
  ensuite. Rien n'est automatisé : les remboursements se font aujourd'hui
  depuis le tableau de bord Stripe, et le statut se met à jour à la main
  dans `/admin`.

---

## Ressources

- Documentation : <https://docs.stripe.com>
- Serveur MCP Stripe : <https://docs.stripe.com/mcp>
- Support : <https://support.stripe.com>
