# Tartil

Application Android pour réciter et mémoriser le Coran (Al-Fatiha, Al-Baqara, Al-Imran).

- **Réciter** : appuyez sur le micro et récitez ; chaque mot se colore (vert juste, rouge erreur, orange oublié).
- **Mémoriser** : le texte est caché et apparaît au fur et à mesure de la récitation.
- **Progrès** : versets maîtrisés, en cours, à réviser (révisions espacées 1, 3, 7, 14, 30 jours).

La reconnaissance utilise le modèle libre [tarteel-ai/whisper-base-ar-quran](https://huggingface.co/tarteel-ai/whisper-base-ar-quran) (Apache-2.0), entraîné sur la récitation du Coran. Il est converti en ONNX pendant la construction et tourne entièrement sur le téléphone (transformers.js), sans internet. Il repère les mots oubliés ou faux, mais ne corrige pas les règles fines du tajwid.

## Obtenir l'APK

Chaque envoi sur la branche `main` construit l'application automatiquement (onglet **Actions**).
Le fichier **Tartil.apk** apparaît ensuite dans l'onglet **Releases** : téléchargez-le sur le téléphone et installez-le
(autorisez « Installer des applications inconnues » pour votre navigateur si Android le demande).

Texte coranique : écriture uthmani, d'après le paquet `quran-json` (source : The Noble Qur'an Encyclopedia).
