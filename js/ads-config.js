/**
 * Configuration Google Ads / Google AdSense pour Tamdle.
 * Pour activer la bannière publicitaire :
 * 1. Remplacez `clientId` par votre identifiant éditeur (ex: "ca-pub-1234567890123456")
 * 2. Remplacez `slotId` par l'ID de votre bloc d'annonces responsive
 * 3. Passez `enabled` à `true` puis poussez sur GitHub (déploiement auto Vercel).
 *
 * Note RGPD : la publicité n'est chargée qu'après acceptation de la bannière RGPD.
 */
export const ADS_CONFIG = {
  enabled: false,
  clientId: 'ca-pub-4306241649509419',
  slotId: '0000000000',
  format: 'auto',
  fullWidthResponsive: true
};
