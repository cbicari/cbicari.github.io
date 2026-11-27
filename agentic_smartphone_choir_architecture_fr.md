# Étude pour cinq téléphones agentiques et inférence distribuée — vue d'ensemble de l'architecture

Projet : `agentic-smart-phone-choir` (code non public)

## Objectif

*Étude pour cinq téléphones agentiques et inférence distribuée* est une performance électronique en direct pour cinq téléphones Android
réaffectés. Chaque téléphone est à la fois chanteur et instrument : une voix IA qui écrit et chante ses propres
lignes, et un petit synthétiseur qui joue batteries, basses, bourdons et chansons. Un·e interprète dirige
l'ensemble en direct depuis un contrôleur MIDI, en passant d'une *palette* à l'autre — des sections qui
définissent chacune comment le chœur sonne, parle et apparaît.

Tout fonctionne en local : le modèle de langage et la reconnaissance vocale tournent sur un portable, les
téléphones synthétisent leur propre son, et aucun service infonuagique n'intervient. Trois écrans Raspberry Pi
de l'installation [Technocompost](technocompost_architecture_fr.html) reflètent les couleurs, les glitchs et
le jeu du chœur.

## Matériel

| Composant | Rôle |
|---|---|
| 5× téléphones Android (`choir-00` … `choir-04`), rootés, sous Termux | Une voix et un instrument chacun, avec leur propre haut-parleur, écran et micro |
| Portable | Exécute les programmes de direction, le modèle de langage local (LM Studio) et la reconnaissance vocale (Whisper) |
| Korg nanoKONTROL2 | Le contrôleur de l'interprète : 8 tranches avec fader, potentiomètre et boutons S/M/R, plus les boutons de transport |
| 3× écrans Raspberry Pi 4 | Les écrans de Technocompost, à l'écoute des messages du chœur |
| Un routeur local | Un seul réseau pour tout ; tous les messages sont des diffusions UDP |

## Architecture générale

Tous les appareils partagent un seul bus de messages : **OSC en diffusion UDP**. Aucun message n'est adressé à
une machine en particulier ; chaque programme entend tout et garde ce qui le concerne.

- **Le portable** envoie l'horloge commune (les temps), la palette en cours, les gestes du contrôleur, et un
  **battement de cœur toutes les 4 s** qui répète tout l'état, pour qu'un téléphone redémarré en plein
  spectacle se remette à jour en quelques secondes.
- **Les téléphones** annoncent ce qu'ils chantent, leur état et leurs glitchs ; les autres téléphones, le
  tableau et les écrans Pi y réagissent.
- **Les écrans Pi** ne font qu'écouter : couleurs des palettes, géométrie des glitchs, arène du jeu, l'œil de
  « HAL ».

```
nanoKONTROL2 → [portable : midi.py, LM Studio, listener, board, spacewar]
                         ↕  OSC en diffusion UDP (horloge, palettes, contrôles, battement de cœur)
     [choir-00] [choir-01] [choir-02] [choir-03] [choir-04]      → les écrans Pi écoutent
```

## Sur le portable

`show.sh` lance tout dans une session tmux et garde chaque programme en marche (un Ctrl-C redémarre un
programme, deux l'arrêtent).

| Programme | Rôle |
|---|---|
| `midi.py` | Lit le nanoKONTROL2, fait tourner l'horloge commune, envoie palettes et contrôles, le battement de cœur, un boucleur de gestes et le labo de batterie |
| LM Studio | Un petit modèle de langage local (Qwen 3.5, 4B) qui écrit chaque ligne chantée et chaque couplet |
| `listener.py` | Écoute la salle par les micros des téléphones et la transcrit avec Whisper, pour que le chœur réponde au public |
| `board.py` | Les visages de tous les téléphones côte à côte, pour un projecteur |
| `monitor.py` | Le bus en texte ; l'opérateur ou l'opératrice peut écrire au chœur |
| `spacewar.py` | L'arbitre de la palette Spacewar!, où les téléphones pilotent des vaisseaux |

## Sur chaque téléphone

Quatre programmes tournent dans Termux, chacun dans sa propre boucle de redémarrage :

| Programme | Rôle |
|---|---|
| `synth.py` | L'instrument : un synthétiseur écrit avec numpy/scipy, envoyé au haut-parleur par blocs de 11,6 ms. Boîte à rythmes à six kits, moteur de glitch (BREAK), chansons, bourdons. Les sons se construisent dans un fil d'arrière-plan, jamais sur le chemin audio, et l'audio tourne sur les cœurs rapides du processeur |
| `agent.py` | La voix : demande au modèle du portable une ligne dans la voix de son personnage, la vérifie (répétitions, refus, filtre de mots privé), la fait dire par eSpeak et la confie au synthétiseur |
| `face.py` | L'écran : couleurs de la palette, respiration, karaoké des mots chantés, glitchs qui brouillent le texte, cockpits de Spacewar! |
| `ear.py` | Le micro, envoyé au portable seulement dans les palettes qui écoutent |

### Un tour chanté

1. **Contexte :** la palette, l'horloge et ce que les autres téléphones viennent de chanter arrivent sur le
   bus.
2. **Demande :** `agent.py` demande à LM Studio une courte ligne dans la voix de son personnage. L'appel
   s'exécute à part : le téléphone continue d'obéir au contrôleur pendant que le modèle réfléchit, et une
   réponse tardive est abandonnée.
3. **Vérification :** répétitions, refus, textes trop longs et mots filtrés sont rejetés.
4. **Rendu :** eSpeak transforme la ligne en son, dans la voix du personnage.
5. **Chant :** `synth.py` la chante sur le temps, colorée par la palette, pendant que `face.py` affiche les
   mots. Les autres téléphones l'entendent, et le tour suivant commence.

## Palettes

Une palette est une entrée de `score.json` : batteries ou bourdons, comportement des voix, couleurs, phrases.
L'interprète les parcourt depuis le contrôleur.

| Palette | Caractère |
|---|---|
| Tuning | Sinus en glissement ; aussi le **labo de batterie** (plus bas) |
| Midnight, Daisy | Chansons chantées par les cinq téléphones ; Daisy a des couplets écrits, des couplets hostiles et un mode « HAL » |
| Vampire | Une boîte à rythmes avec 13 ambiances de couleurs |
| Ceremony | Batteries polyrythmiques et lignes de basse |
| Spacewar! | Un jeu : les téléphones pilotent des vaisseaux, le portable arbitre, les écrans Pi montrent l'arène |

Des palettes expérimentales sont gardées à côté (conversation, chant, karaoké, sonneries…).

## Le labo de batterie

Chaque son de batterie est décrit comme une donnée : un moteur (grosse caisse, tom basse, basse FM, cloche,
claquement, charleston… 22 en tout) avec jusqu'à huit paramètres. Dans la palette Tuning, le bouton S d'une
tranche ouvre la voix de batterie de ce téléphone : le potentiomètre 1 choisit le moteur, les huit faders le
façonnent, R le joue, et un appui de 2 secondes l'enregistre dans un fichier de kit que chaque téléphone
charge. Le même menu choisit ce que fait le fader de chaque voix en performance (hauteur, durée, timbre,
rythme…) et une gamme pour le kit, parmi 57 gammes de nombreuses traditions : modes occidentaux,
pentatoniques, gammes chinoises, japonaises, thaats indiens, maqams arabes en quarts de ton, gamelan, qenet
éthiopiens, et d'autres — les accords traditionnels étant indiqués comme des approximations, avec leurs
sources.

## Fiabilité

Un spectacle en direct ne laisse pas de place à un redémarrage ; le système est donc conçu pour continuer de
jouer :

- Chaque programme survit à un message malformé, à une coupure réseau ou à une réponse étrange du modèle.
- Les téléphones et les programmes de contrôle redémarrés récupèrent tout l'état grâce au battement de cœur.
- Une trentaine de fichiers de tests hors ligne passent avant chaque déploiement : empreintes des sons de
  batterie qui prouvent qu'une refonte n'a changé aucun échantillon, messages aléatoires, coupures réseau
  simulées, tests de mémoire accélérés sur plusieurs heures.
- Chaque téléphone note son bloc audio le plus lent toutes les 10 secondes ; la taille des journaux est
  plafonnée.

## Utilisation typique

```bash
scripts/host/show.sh                # lance le côté portable (session tmux) et affiche le moniteur
scripts/host/deploy-phones.sh       # tests, puis copie vers les cinq téléphones, redémarre et vérifie chacun
tests/run.sh quick                  # les tests hors ligne (complets : tests/run.sh)
```

Un nouveau téléphone se configure avec `scripts/host/provision-phone.sh` (depuis le portable) et
`scripts/phone/setup-termux.sh` (sur le téléphone).
