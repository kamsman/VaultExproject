# Les `mapping.txt`, version par version

`./gradlew assembleRelease` **réécrit** `app/build/outputs/mapping/release/mapping.txt`
à chaque fois. Celui qui est sur le disque décrit donc la dernière version
construite — pas celle qui tourne chez les utilisateurs.

Un crash remonté par Telegram porte des noms comme `j.T:1288`. Sans le
`mapping.txt` **de cette version-là**, ils ne veulent rien dire, et ne
voudront jamais rien dire : l'information est perdue, pas cachée.

## À faire après chaque build que tu distribues

```bash
node tools/archiver-mapping.mjs
git add tools/mappings && git commit -m "mapping <version>"
```

### Pourquoi pas une ligne de shell

J'en avais donné une, qui lisait `versionName` dans `app/build.gradle.kts`.
Elle a créé un dossier nommé `1.0.$versionCodeCalcule$suffixeCommit` — parce
que `versionName` n'y est **pas un littéral** : il vaut
`"1.0.$versionCodeCalcule$suffixeCommit"`, et les deux variables sont
calculées depuis git à la compilation. Lire le fichier de build revenait à
lire la recette au lieu du plat.

L'outil lit `output-metadata.json`, que Gradle écrit à côté de l'APK **une
fois le calcul fait**. Il refuse aussi d'archiver un nom contenant `$`, et
refuse d'écraser une archive existante dont le contenu diffère — deux
binaires sous un même numéro, c'est le premier qu'on rendrait illisible.

## Pour lire une pile

```bash
node tools/retracer.mjs "j.T:1288 ← j.W:9 ← j.R:164"
```

Il reconnaît le numéro de version collé depuis le rapport Telegram et
cherche l'archive correspondante en premier. S'il ne la trouve pas, il le
**dit** avant de retomber sur le build courant — un retraçage faux est pire
qu'un retraçage absent.

## Ces fichiers sont-ils sensibles ?

Un `mapping.txt` révèle les noms d'origine de tes classes. Ce dépôt est
public, et ces noms le sont déjà : le code source est à côté. Rien de
nouveau n'est divulgué.

## Pourquoi les archives sont compressées

Mesuré le 30 novembre 2026, au `git push` du mapping de la 1732 :

> remote: warning: File .../mapping.txt is **92.89 MB**; this is larger than
> GitHub's recommended maximum file size of 50.00 MB

Quatre-vingt-treize mégaoctets, et la limite **dure** de GitHub est cent. La
version suivante aurait été refusée — et un mapping qu'on ne peut pas pousser
est un mapping perdu dès que le disque lâche.

    92,9 Mo  →  7,3 Mo   (92 % de moins)

Un `mapping.txt` est du texte extrêmement répétitif : des milliers de lignes
qui partagent les mêmes noms de paquets. C'est le cas où gzip rend le plus.

`archiver-mapping.mjs` écrit donc `mapping.txt.gz`, et `retracer.mjs` lit
les **deux formes** — les quatre archives déjà poussées en clair restent
lisibles, il n'y a rien à reconvertir.

### Ce que ça ne répare pas

Les quatre mappings déjà poussés en clair restent dans l'historique du dépôt,
et y resteront : environ 370 Mo. Les en sortir demanderait de réécrire
l'historique d'une branche partagée — plus risqué que le problème qu'on
réglerait. Le dépôt restera donc lourd à cloner, mais il cessera de grossir.
