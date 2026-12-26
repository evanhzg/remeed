// Drawn icons for things: list entries, goals, reminders, stock items. Pure and unit-tested.
// The drawings are Lucide's (lucide.dev, ISC licence), turned into one path each by
// scripts/gen-icons.mjs into lib/iconPaths.ts: only the icons named here ship.

import { normalize } from './lists';
import { productOf } from './groceries';
import { PATHS } from './iconPaths';

export const ICON_SETS = ['food', 'drinks', 'tobacco', 'health', 'care', 'home', 'shop', 'sport', 'travel', 'work', 'nature', 'people', 'symbols'] as const;
export type IconSet = (typeof ICON_SETS)[number];

/**
 * The picker's icons, by set: `name|French words|English words`. The first French word is its
 * name for screen readers. Each icon is in one set only.
 */
const TABLE = `
#food
apple|pomme, poire, pêche, fruit|apple, pear, peach, fruit
banana|banane|banana
cherry|cerise, fraise, framboise|cherry, strawberry, raspberry
citrus|agrume, orange, citron, clémentine, kiwi|citrus, orange, lemon, kiwi
grape|raisin, myrtille|grape, blueberry
mango|mangue|mango
avocado|avocat|avocado
carrot|carotte, légume, pomme de terre, oignon, ail|carrot, vegetable, potato, onion, garlic
broccoli|brocoli, chou|broccoli, cabbage
leafy-green|salade, épinards, légume vert|lettuce, spinach, greens
salad|salade composée, crudités|salad
bean|haricot, lentilles, pois, olive|bean, lentils, peas, olive
nut|noix, noisette, amande, cacahuète|nut, hazelnut, almond, peanut
wheat|blé, pain, farine, céréales, maïs|wheat, bread, flour, cereal, corn
croissant|croissant, viennoiserie|croissant, pastry
sandwich|sandwich, pain de mie|sandwich, sliced bread
cake|gâteau, anniversaire|cake, birthday
cake-slice|part de gâteau, tarte|cake slice, pie
cupcake|muffin, cupcake|muffin, cupcake
cookie|biscuit, cookie|biscuit, cookie
donut|beignet, donut|doughnut
dessert|dessert, flan, crème|dessert, pudding
candy|bonbon|sweet, candy
lollipop|sucette|lollipop
chocolate-bar|chocolat|chocolate
ice-cream-cone|glace|ice cream
popsicle|glace à l’eau|ice lolly
popcorn|pop-corn|popcorn
pizza|pizza|pizza
hamburger|burger, frites|burger, fries
soup|soupe, bol, céréales|soup, bowl, cereal
bowl-chopsticks|riz, nouilles|rice, noodles
cooking-pot|plat, cuisine, marmite|dish, cooking, pot
utensils|repas, couverts, restaurant|meal, cutlery, restaurant
chef-hat|cuisiner, épices, recette|cook, spices, recipe
egg|œuf, oeuf|egg
egg-fried|œuf au plat|fried egg
cheese|fromage, beurre|cheese, butter
milk|lait|milk
beef|viande, bœuf, steak|meat, beef, steak
ham|jambon, charcuterie|ham, cold cuts
bacon|lardons, bacon|bacon
drumstick|poulet, volaille|chicken, poultry
fish|poisson, sushi|fish, sushi
shrimp|crevette, fruits de mer|prawn, seafood
shell|coquillage, moule, huître|shellfish, mussel, oyster
can|conserve, boîte|tin, can
amphora|miel, bocal, pot|honey, jar
#drinks
coffee|café, thé, tisane|coffee, tea
cup-soda|soda, boisson|soft drink
can-soda|canette|drink can
glass-water|eau, verre|water, glass
carton|jus, brique|juice, carton
beer|bière|beer
wine|vin, champagne|wine, champagne
martini|cocktail, apéritif|cocktail, drinks
#tobacco
cigarette|cigarettes, paquet de cigarettes, clopes|cigarettes, pack
paper-bag|tabac à rouler, blague, pochette|rolling tobacco, pouch
scroll|feuilles à rouler, papier à rouler|rolling papers
cylinder|filtres|filter tips
flame|briquet, feu, allumettes|lighter, fire, matches
cigarette-off|arrêter de fumer, sevrage|quit smoking
#health
pill|médicament, comprimé, cachet|medicine, pill, tablet
pill-bottle|ordonnance, flacon|prescription, bottle
syringe|seringue, piqûre, insuline, vaccin|syringe, injection, insulin, vaccine
bandage|pansement, patch|plaster, patch
thermometer|thermomètre, fièvre|thermometer, fever
stethoscope|médecin, docteur, consultation|doctor, appointment
hospital|hôpital|hospital
ambulance|urgence, ambulance|emergency, ambulance
heart-pulse|cœur, cardiologue|heart, cardiology
activity|rythme, capteur, mesure|rhythm, sensor, measure
droplet|goutte, sang, glycémie, eau|drop, blood, glucose, water
test-tube|analyse, prise de sang|blood test, lab
microscope|laboratoire|laboratory
brain|tête, psy, mental|head, mind, therapy
bone|os, radio, kiné|bone, x-ray, physio
iv-bag|perfusion|drip
briefcase-medical|trousse de secours, masque|first aid, mask
ear|oreille|ear
eye|yeux, ophtalmo|eyes
glasses|lunettes, opticien|glasses, optician
accessibility|handicap|accessibility
weight|poids, balance|weight, scales
#care
toothbrush|brosse à dents, dentiste, dentifrice|toothbrush, dentist, toothpaste
soap-dispenser-droplet|savon, gel douche|soap, shower gel
tube-lotion|crème, lotion, shampoing|cream, lotion, shampoo
spray-can|déodorant, spray|deodorant, spray
perfume-bottle|parfum|perfume
bath|bain|bath
shower-head|douche|shower
toilet|papier toilette, toilettes|toilet paper, toilet
scissors|ciseaux, coiffeur|scissors, hairdresser
sparkles|beauté, maquillage|beauty, make-up
brush|brosse, peigne|brush, comb
baby|bébé, couches|baby, nappies
#home
house|maison|house, home
bed|lit, dormir, sommeil|bed, sleep
sofa|canapé, salon|sofa, living room
armchair|fauteuil|armchair
lamp|lampe|lamp
lightbulb|ampoule, idée|light bulb, idea
refrigerator|frigo, réfrigérateur|fridge
microwave|micro-ondes|microwave
washing-machine|lessive, linge, machine à laver|laundry, washing machine
broom|balai, ménage|broom, cleaning
mop|serpillière|mop
bubbles|éponge, vaisselle|sponge, dishes
trash|poubelle, sacs poubelle|bin, rubbish
recycle|recyclage, tri|recycling
key|clé, clés|key
plug|prise, électricité|plug, electricity
battery|pile, batterie|battery
heater|chauffage|heating
fan|ventilateur|fan
flame-kindling|bougie, feu de bois, cheminée|candle, fireplace
plant-pot|plante, pot de fleurs|plant, flower pot
flower-2|bouquet, fleurs|bouquet, flowers
wrench|outil, réparation|tool, repair
hammer|marteau, bricolage|hammer, DIY
screwdriver|tournevis|screwdriver
drill|perceuse|drill
screw|vis, boulon|screw, bolt
paint-roller|peinture|paint
faucet|robinet, plomberie|tap, plumbing
door-open|porte|door
#shop
shopping-bag|sac, courses|bag, shopping
shopping-basket|panier|basket
shopping-cart|caddie, supermarché|trolley, supermarket
store|magasin, boutique|shop, store
package|colis, paquet|parcel, package
box|boîte, carton|box
gift|cadeau|present, gift
tag|étiquette, prix|label, price
receipt|ticket, facture|receipt, bill
credit-card|carte bancaire|card
wallet|portefeuille|wallet
banknote|argent, billet|money, banknote
coins|monnaie, pièces|coins, change
piggy-bank|économies, épargne|savings
shirt|vêtement, t-shirt, linge|clothes, t-shirt
sport-shoe|chaussures, baskets|shoes, trainers
footprints|chaussettes, pas|socks, steps
handbag|sac à main|handbag
backpack|sac à dos|backpack
umbrella|parapluie|umbrella
watch|montre|watch
gem|bijou|jewel
printer|imprimante|printer
paperclip|fournitures, trombone|supplies, paper clip
#sport
dumbbell|musculation, haltère, sport|weights, gym, sport
biceps-flexed|muscle, force|muscle, strength
person-running|course à pied, footing|running, jogging
person-walking|marche, promenade|walking, walk
person-swimming|natation, piscine|swimming, pool
bike|vélo|bike, cycling
football|foot, ballon|football
basketball|basket|basketball
tennis-ball|tennis|tennis
volleyball|volley|volleyball
trophy|trophée, victoire|trophy, win
medal|médaille|medal
target|cible, objectif|target, goal
timer|minuteur, chrono|timer
music|musique|music
headphones|écouter, casque, podcast|listen, headphones, podcast
guitar|guitare|guitar
piano|piano|piano
palette|peinture, art|painting, art
paintbrush|dessin, pinceau|drawing, brush
camera|photo, appareil photo|photo, camera
film|film, cinéma|film, cinema
tv|télé, série|TV, series
gamepad-2|jeu vidéo, console|video game
dices|jeu de société, dés|board game, dice
puzzle|puzzle|puzzle
book|livre, lecture|book, reading
library|bibliothèque|library
theater|théâtre|theatre
party-popper|fête|party
balloon|ballon, anniversaire|balloon, birthday
tent|camping, tente|camping, tent
mountain|montagne, randonnée|mountain, hiking
#travel
car|voiture|car
bus|bus|bus
train|train|train
plane|avion, vol|plane, flight
moped|scooter, moto|scooter, moped
fuel|essence, carburant|fuel, petrol
map|carte, plan|map
compass|boussole, direction|compass
luggage|valise, bagages|suitcase, luggage
hotel|hôtel|hotel
palmtree|vacances, plage|holiday, beach
sun|soleil, été|sun, summer
snowflake|neige, froid, hiver, surgelé|snow, cold, winter, frozen
cloud|nuage, météo|cloud, weather
ship|bateau|boat
#work
briefcase|travail, boulot|work, job
laptop|ordinateur|computer, laptop
smartphone|téléphone portable|mobile phone
phone|appel, téléphone|call, phone
mail|courrier, lettre, email|mail, letter, email
calendar|rendez-vous, date|appointment, date
clock|heure|time, clock
alarm-clock|réveil, rappel|alarm, reminder
bell|alarme, notification|alarm, notification
notebook|carnet, cahier|notebook
notepad-text|note, bloc-notes, papier|note, notepad, paper
pencil|crayon|pencil
pen|stylo|pen
graduation-cap|études, diplôme|studies, degree
school|école|school
landmark|administration, banque, mairie|administration, bank, town hall
id-card|papiers, identité|ID, papers
newspaper|journal|newspaper
calculator|calcul, impôts, budget|maths, taxes, budget
signature|signer, signature|sign, signature
stamp|tampon|stamp
building|bureau, immeuble|office, building
#nature
leaf|feuille, nature, herbes|leaf, nature, herbs
sprout|pousse, jardin, champignon|sprout, garden, mushroom
flower|fleur|flower
rose|rose|rose
tree-deciduous|arbre|tree
trees|forêt|forest
clover|trèfle, chance|clover, luck
moon|lune, nuit|moon, night
stone|pierre, caillou|stone
dog|chien|dog
cat|chat|cat
paw-print|animal, patte|pet, paw
bird|oiseau|bird
rabbit|lapin|rabbit
turtle|tortue|turtle
bug|insecte, moustique|insect, mosquito
squirrel|écureuil|squirrel
#people
user|personne, moi|person, me
users|famille, amis|family, friends
heart|amour, cœur|love, heart
smile|content, sourire|happy, smile
laugh|rire|laugh
meh|bof|meh
frown|triste|sad
angry|colère|angry
handshake|accord, rencontre|deal, meeting
helping-hand|aide, soutien|help, support
hands-folded|prière, merci|prayer, thanks
church|église, culte|church, worship
#symbols
star|étoile, favori|star, favourite
flag|drapeau|flag
bookmark|marque-page|bookmark
sparkle|étincelle, nouveau|sparkle, new
zap|énergie, éclair|energy, lightning
crown|couronne|crown
infinity|toujours, infini|always, infinity
info|info|info
alert-triangle|attention, danger|warning, danger
ban|interdit, stop|forbidden, stop
lock|cadenas, secret|lock, secret
shield|protection, sécurité|protection, safety
circle|rond, cercle|circle
`;

/** The catalogue's emoji, drawn: the closest drawing for each. */
const EMOJI = `
🧴 tube-lotion, 🧀 cheese, 🥗 salad, 🥛 milk, 🐟 fish, 🍖 beef, 🥬 leafy-green, 🌿 leaf, 🫙 amphora, 🧻 toilet,
🍗 drumstick, 💊 pill, 💉 syringe, 🍬 candy, 🍞 sandwich, 🍓 cherry, 🫘 bean, 🧃 carton, 🥩 beef, 🥦 broccoli,
🥤 cup-soda, 🥣 soup, 🥜 nut, 🥓 bacon, 🥒 leafy-green, 🍽️ utensils, 🍫 chocolate-bar, 🍑 apple, 🍊 citrus,
🍅 apple, 🫛 bean, 🫒 bean, 🪴 plant-pot, 🪥 toothbrush, 🩹 bandage, 🩸 droplet, 🧺 washing-machine, 🧈 cheese,
🧅 carrot, 🧂 chef-hat, 🦷 toothbrush, 🥫 can, 🥧 cake-slice, 🥥 nut, 🥖 wheat, 🥔 carrot, 🥐 croissant,
🔥 flame, 💧 droplet, 🍼 baby, 🍺 beer, 🍲 cooking-pot, 🍝 utensils, 🍕 pizza, 🍐 apple, 🍎 apple, 🌾 wheat,
🌸 flower, 🌶️ flame, 🌱 sprout, 🌰 nut, 🌭 sandwich, 🫚 carrot, 🫖 coffee, 🫓 wheat, 🫑 leafy-green, 🫐 grape,
🪨 stone, 🪒 scissors, 🩺 stethoscope, 🩲 shirt, 🧽 bubbles, 🧼 soap-dispenser-droplet, 🧸 puzzle, 🧪 test-tube,
🧩 puzzle, 🧦 footprints, 🧤 bubbles, 🧋 cup-soda, 🧊 snowflake, 🧄 carrot, 🧁 cupcake, 🦴 bone, 🦪 shell,
🦟 bug, 🦑 fish, 🦐 shrimp, 🦀 shell, 🥭 mango, 🥨 cookie, 🥡 bowl-chopsticks, 🥞 cake, 🥝 citrus, 🥚 egg,
🥙 sandwich, 🥕 carrot, 🥑 avocado, 🥂 wine, 🤧 box, 🛍️ shopping-bag, 😷 briefcase-medical, 🗑️ trash,
🖨️ printer, 🖊️ pen, 🕯️ flame-kindling, 🔩 screw, 🔌 plug, 🔋 battery, 📮 mail, 📓 notebook, 📎 paperclip,
📄 notepad-text, 💡 lightbulb, 💐 flower-2, 💄 sparkles, 👶 baby, 👕 shirt, 🐶 dog, 🐱 cat, 🎲 dices,
🎨 palette, 🎧 headphones, 🎞️ film, 🎈 balloon, 🎃 carrot, 🎁 gift, 🍾 wine, 🍷 wine, 🍶 glass-water,
🍰 cake-slice, 🍯 amphora, 🍮 dessert, 🍪 cookie, 🍨 ice-cream-cone, 🍣 fish, 🍠 carrot, 🍟 hamburger,
🍜 soup, 🍚 bowl-chopsticks, 🍔 hamburger, 🍒 cherry, 🍍 citrus, 🍌 banana, 🍋 citrus, 🍉 citrus, 🍈 citrus,
🍇 grape, 🍆 carrot, 🍄 sprout, 🌽 wheat, 🌻 flower, 🌡️ thermometer, ✏️ pencil, ✉️ mail, ✂️ scissors,
☕ coffee, ☁️ cloud
`;

export type IconInfo = { name: string; set: IconSet; label: { fr: string; en: string }; words: string };

let parsed: { icons: IconInfo[]; byName: Map<string, IconInfo>; emoji: Map<string, string> } | undefined;

function load() {
  if (parsed) return parsed;
  const icons: IconInfo[] = [];
  let set: IconSet = 'food';
  for (const line of TABLE.trim().split('\n')) {
    if (line.startsWith('#')) {
      set = line.slice(1) as IconSet;
      continue;
    }
    const [name, fr, en] = line.split('|');
    icons.push({ name, set, label: { fr: fr.split(',')[0].trim(), en: en.split(',')[0].trim() }, words: normalize(`${name.replace(/-/g, ' ')} ${fr} ${en}`) });
  }
  const emoji = new Map(
    EMOJI.trim()
      .split(/,\s*/)
      .map((pair) => pair.trim().split(' ') as [string, string]),
  );
  parsed = { icons, byName: new Map(icons.map((i) => [i.name, i])), emoji };
  return parsed;
}

/** Every icon of the picker, in its sets' order. */
export const allIcons = (): IconInfo[] => load().icons;
export const iconInfo = (name: string): IconInfo | undefined => load().byName.get(name);
/** True for a name drawn here (not an older Ionicons name, or an emoji). */
export const isDrawn = (name: string | undefined): name is string => !!name && name in PATHS;
/** The drawing for one of the catalogue's emoji. */
export const drawnEmoji = (emoji: string): string | undefined => load().emoji.get(emoji);

/** Smoking things, named many ways: each has its own drawing. */
const TOBACCO: [RegExp, string][] = [
  [/\b(tabac a rouler|blague|pochette de tabac|rolling tobacco|tobacco pouch|tabac)\b/, 'paper-bag'],
  [/\b(feuilles?|papiers?) (a rouler|slim|ocb)\b|\b(ocb|rizla|rolling papers?|feuilles slim)\b/, 'scroll'],
  [/\bfiltres?\b(?! (a|de) (cafe|eau|aspirateur|piscine|hotte))|\bfilter tips?\b/, 'cylinder'],
  [/\b(briquets?|lighters?|zippo)\b/, 'flame'],
  [/\b(cigarettes?|clopes?|cigarillos?|cigares?|cigars?)\b/, 'cigarette'],
];

/** The drawing a thing gets by itself, from its name: smoking things, then the catalogue's products. */
export function defaultIcon(text: string): string | undefined {
  const n = normalize(text);
  if (!n) return undefined;
  for (const [re, name] of TOBACCO) if (re.test(n)) return name;
  const p = productOf(text);
  if (!p) return undefined;
  return isDrawn(p.icon) ? p.icon : drawnEmoji(p.icon);
}

/** The icons whose words start like what is typed, or the drawing of a product it names. */
export function searchIcons(query: string): IconInfo[] {
  const q = normalize(query);
  if (!q) return allIcons();
  const hits = allIcons().filter((i) => i.words.split(' ').some((w) => w.startsWith(q)) || i.words.includes(q));
  const guess = defaultIcon(query);
  const extra = guess && !hits.some((i) => i.name === guess) ? iconInfo(guess) : undefined;
  return extra ? [extra, ...hits] : hits;
}
