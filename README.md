# Tartil

Application Android pour réciter et mémoriser le Coran (Al-Fatiha, Al-Baqara, Al-Imran).

- **Réciter** : appuyez sur le micro et récitez ; chaque mot se colore (vert juste, rouge erreur, orange oublié).
- **Mémoriser** : le texte est caché et apparaît au fur et à mesure de la récitation.
- **Progrès** : versets maîtrisés, en cours, à réviser (révisions espacées 1, 3, 7, 14, 30 jours).

La reconnaissance utilise le modèle libre [Tilawi FastConformer](https://huggingface.co/muhdur/tilawi-fastconformer-quran) (CC-BY-4.0), entraîné sur la récitation du Coran, et la correction mot par mot de [@tilawi/quran-asr](https://github.com/Tilawi/quran-asr) (MIT). Tout tourne sur le téléphone (onnxruntime-web), sans internet. Texte de référence : Tanzil (CC-BY-3.0). La correction repère les mots oubliés, faux ou ajoutés, mais pas les règles fines du tajwid.

## Obtenir l'APK

Chaque envoi sur la branche `main` construit l'application automatiquement (onglet **Actions**).
Le fichier **Tartil.apk** apparaît ensuite dans l'onglet **Releases** : téléchargez-le sur le téléphone et installez-le
(autorisez « Installer des applications inconnues » pour votre navigateur si Android le demande).

Texte coranique : écriture uthmani, d'après le paquet `quran-json` (source : The Noble Qur'an Encyclopedia).
