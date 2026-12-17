// Génère une paire de clés VAPID pour le Web Push (à lancer une seule fois).
// node scripts/generate-vapid.mjs
// → mettre les valeurs dans les variables d'environnement Vercel (jamais dans le dépôt).
import webpush from 'web-push';

const { publicKey, privateKey } = webpush.generateVAPIDKeys();
console.log(`EXPO_PUBLIC_VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
