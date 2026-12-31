# Enfile

Une garde-robe sur iPhone qui prépare les tenues de la semaine avec les vêtements propres, selon la météo.

## Installer sur iPhone
1. Ouvrir le lien de l'appli dans Safari.
2. Toucher Partager, puis « Sur l'écran d'accueil ».

## Vie privée
Photos et réglages restent sur le téléphone. Seule la position arrondie est envoyée à Open-Meteo, si la météo est activée. « Trouver la photo officielle » ouvre Google Images avec les mots de la recherche ; la photo du vêtement n'est pas envoyée. Pense à exporter une sauvegarde : iOS peut effacer les données d'un site quand la place manque.

## Photo officielle
L'appli peut chercher seule la photo de boutique d'un vêtement et proposer la plus ressemblante. Il faut pour cela installer le [relais](relais/README.md) et indiquer son adresse dans `js/config.js`. Sans relais, la recherche se fait à la main sur Google Images. Le relais reçoit les mots de la recherche, jamais la photo.

## Développer
Aucune compilation : ce sont des fichiers statiques. `npx http-server .` pour lancer, `npm test` pour vérifier le moteur de tenues.
À chaque changement, augmenter la version `V` dans `sw.js`, sinon les téléphones gardent l'ancienne.

## Ressources libres
- Polices Grandstander et Outfit (SIL OFL 1.1, textes dans `fonts/`)
- Modèle U²-Netp (Apache 2.0, `models/`), ONNX Runtime Web (MIT, `vendor/`)
- Météo : [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0, usage non commercial)
