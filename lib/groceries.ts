// Common things to buy, with an icon and the shelf they are on: suggestions
// while typing, an icon on each entry, and the right aisle of a store.
// Pure and unit-tested; names in French and English.

import { type Aisle, normalize, parseEntry } from './lists';

export const SHELVES = [
  'veg', 'fruit', 'meat', 'fish', 'dairy', 'bakery', 'frozen', 'pantry', 'breakfast', 'sweets', 'drinks',
  'hygiene', 'cleaning', 'baby', 'pets', 'garden', 'diy', 'home', 'toys', 'office', 'tech', 'clothes', 'pharmacy', 'tobacco',
] as const;
export type Shelf = (typeof SHELVES)[number];

/** Each shelf: its name, the aisle of the default grouping, and the words that name it in a store. */
const SHELF: Record<Shelf, { fr: string; en: string; aisle: Aisle; words: string }> = {
  veg: { fr: 'Légumes', en: 'Vegetables', aisle: 'produce', words: 'légume, vegetable, veg, primeur, produce' },
  fruit: { fr: 'Fruits', en: 'Fruit', aisle: 'produce', words: 'fruit, primeur, produce' },
  meat: { fr: 'Viande', en: 'Meat', aisle: 'fresh', words: 'viande, boucherie, charcuterie, volaille, meat, butcher, poultry' },
  fish: { fr: 'Poisson', en: 'Fish', aisle: 'fresh', words: 'poisson, poissonnerie, marée, fruits de mer, fish, seafood' },
  dairy: { fr: 'Crèmerie', en: 'Dairy', aisle: 'fresh', words: 'crèmerie, laitier, produits laitiers, fromage, fromagerie, yaourt, oeuf, dairy, cheese' },
  bakery: { fr: 'Boulangerie', en: 'Bakery', aisle: 'pantry', words: 'boulangerie, pain, viennoiserie, pâtisserie, bakery, bread' },
  frozen: { fr: 'Surgelés', en: 'Frozen', aisle: 'fresh', words: 'surgelé, congelé, frozen, freezer' },
  pantry: { fr: 'Épicerie', en: 'Pantry', aisle: 'pantry', words: 'épicerie, conserve, pantry, tins, dry food' },
  breakfast: { fr: 'Petit-déjeuner', en: 'Breakfast', aisle: 'pantry', words: 'petit déjeuner, café, céréale, breakfast, coffee, cereal' },
  sweets: { fr: 'Épicerie sucrée', en: 'Sweets', aisle: 'pantry', words: 'sucré, biscuit, confiserie, gâteau, dessert, sweet, snack, candy' },
  drinks: { fr: 'Boissons', en: 'Drinks', aisle: 'drinks', words: 'boisson, eau, cave, vin, bière, alcool, drink, beverage, wine, beer, alcohol' },
  hygiene: { fr: 'Hygiène', en: 'Toiletries', aisle: 'hygiene', words: 'hygiène, beauté, toilette, soin, cosmétique, parfumerie, toiletries, beauty, hygiene, personal care' },
  cleaning: { fr: 'Entretien', en: 'Cleaning', aisle: 'hygiene', words: 'entretien, ménage, droguerie, lessive, nettoyage, cleaning, household, laundry' },
  baby: { fr: 'Bébé', en: 'Baby', aisle: 'hygiene', words: 'bébé, puériculture, baby, nursery' },
  pets: { fr: 'Animaux', en: 'Pets', aisle: 'pets', words: 'animal, animaux, animalerie, chat, chien, pet, cat, dog' },
  garden: { fr: 'Jardin', en: 'Garden', aisle: 'other', words: 'jardin, jardinage, jardinerie, plante, fleur, garden, gardening, plant, outdoor' },
  diy: { fr: 'Bricolage', en: 'DIY', aisle: 'other', words: 'bricolage, quincaillerie, outil, diy, hardware, tool' },
  home: { fr: 'Maison', en: 'Home', aisle: 'other', words: 'maison, déco, décoration, cuisine, vaisselle, bazar, art de la table, home, kitchen, homeware' },
  toys: { fr: 'Jouets', en: 'Toys', aisle: 'other', words: 'jouet, jeu, jeux, loisir, toy, game' },
  office: { fr: 'Papeterie', en: 'Stationery', aisle: 'other', words: 'papeterie, fourniture, bureau, scolaire, école, stationery, office, school' },
  tech: { fr: 'High-tech', en: 'Electronics', aisle: 'other', words: 'multimédia, électronique, high tech, informatique, électroménager, tech, electronic' },
  clothes: { fr: 'Vêtements', en: 'Clothes', aisle: 'other', words: 'vêtement, textile, habillement, mode, clothes, clothing, fashion' },
  pharmacy: { fr: 'Pharmacie', en: 'Pharmacy', aisle: 'pharmacy', words: 'pharmacie, parapharmacie, santé, médicament, pharmacy, health, medicine' },
  tobacco: { fr: 'Tabac', en: 'Tobacco', aisle: 'other', words: 'tabac, buraliste, bureau de tabac, tobacco, tobacconist' },
};

/** Shelves close enough to share a section: apples where the vegetables are. */
const NEAR: Partial<Record<Shelf, Shelf[]>> = {
  fruit: ['veg'], veg: ['fruit'], sweets: ['breakfast', 'pantry'], breakfast: ['sweets', 'pantry'], bakery: ['breakfast'],
  hygiene: ['cleaning'], cleaning: ['hygiene'], baby: ['hygiene'], garden: ['diy'], diy: ['garden', 'home'], home: ['diy'],
};

/** Words naming a whole aisle: "Frais" takes the meat, the cheese and the frozen peas when there is nothing narrower. */
const AISLE_WORDS: Partial<Record<Aisle, string>> = {
  produce: 'primeur, produce, fruits et légumes',
  fresh: 'frais, fresh, chilled, fridge, réfrigéré, traiteur, deli',
  pantry: 'épicerie, pantry, grocery, alimentation, food',
  drinks: 'boisson, drink',
  hygiene: 'droguerie, hygiène, drugstore',
  pharmacy: 'pharmacie, parapharmacie, health',
};

export const shelfName = (s: Shelf, fr: boolean) => (fr ? SHELF[s].fr : SHELF[s].en);
export const shelfAisle = (s: Shelf): Aisle => SHELF[s].aisle;

// icon | français | English | shelf | other names, comma separated
const RAW = `
🥕|Carottes|Carrots|veg
🍅|Tomates|Tomatoes|veg|tomates cerises,cherry tomatoes
🥔|Pommes de terre|Potatoes|veg|patates
🧅|Oignons|Onions|veg|oignon rouge
🧄|Ail|Garlic|veg
🧅|Échalotes|Shallots|veg
🥒|Concombre|Cucumber|veg
🥒|Courgettes|Courgettes|veg|zucchini
🍆|Aubergines|Aubergines|veg|eggplant
🫑|Poivrons|Bell peppers|veg
🌶️|Piments|Chillies|veg|chili
🥬|Salade|Lettuce|veg|laitue,batavia,iceberg
🥬|Épinards|Spinach|veg
🥦|Brocoli|Broccoli|veg
🥬|Chou|Cabbage|veg|chou rouge
🥦|Chou-fleur|Cauliflower|veg
🥬|Poireaux|Leeks|veg
🫛|Haricots verts|Green beans|veg
🫛|Petits pois|Peas|veg
🌽|Maïs|Sweetcorn|veg|corn
🍄|Champignons|Mushrooms|veg
🥗|Mâche|Lamb's lettuce|veg
🥬|Céleri|Celery|veg
🥗|Navets|Turnips|veg
🍠|Patates douces|Sweet potatoes|veg
🎃|Potiron|Pumpkin|veg|courge,butternut
🥑|Avocats|Avocados|veg
🌿|Persil|Parsley|veg
🌿|Basilic|Basil|veg
🌿|Coriandre|Coriander|veg|cilantro
🌿|Menthe|Mint|veg
🌿|Ciboulette|Chives|veg
🌿|Thym|Thyme|veg|romarin,rosemary
🫚|Gingembre|Ginger|veg
🥗|Radis|Radishes|veg
🥗|Endives|Chicory|veg
🥗|Artichauts|Artichokes|veg
🥗|Asperges|Asparagus|veg
🥗|Fenouil|Fennel|veg
🥗|Betteraves|Beetroot|veg
🥬|Roquette|Rocket|veg|arugula
🍎|Pommes|Apples|fruit
🍐|Poires|Pears|fruit
🍌|Bananes|Bananas|fruit
🍊|Oranges|Oranges|fruit
🍊|Clémentines|Clementines|fruit|mandarines
🍋|Citrons|Lemons|fruit|citrons verts,limes
🍓|Fraises|Strawberries|fruit
🫐|Myrtilles|Blueberries|fruit
🍇|Raisin|Grapes|fruit
🍑|Pêches|Peaches|fruit|nectarines
🍑|Abricots|Apricots|fruit
🍒|Cerises|Cherries|fruit
🍉|Pastèque|Watermelon|fruit
🍈|Melon|Melon|fruit
🍍|Ananas|Pineapple|fruit
🥭|Mangue|Mango|fruit
🥝|Kiwis|Kiwis|fruit
🥥|Noix de coco|Coconut|fruit
🍓|Framboises|Raspberries|fruit
🍑|Prunes|Plums|fruit
🍐|Figues|Figs|fruit
🍊|Pamplemousse|Grapefruit|fruit
🍓|Fruits rouges|Berries|fruit
🍗|Poulet|Chicken|meat|blanc de poulet,filet de poulet,chicken breast
🥩|Bœuf|Beef|meat|boeuf
🥩|Steak haché|Mince|meat|viande hachée,ground beef,minced beef
🥩|Steaks|Steaks|meat|entrecôte,bavette
🥓|Lardons|Lardons|meat
🥓|Bacon|Bacon|meat
🍖|Porc|Pork|meat|côtes de porc,filet mignon
🍖|Agneau|Lamb|meat
🍗|Dinde|Turkey|meat
🍖|Veau|Veal|meat
🌭|Saucisses|Sausages|meat|chipolatas,knacki
🌭|Merguez|Merguez|meat
🍖|Jambon|Ham|meat|jambon blanc
🥓|Jambon cru|Cured ham|meat|prosciutto
🍖|Chorizo|Chorizo|meat
🍖|Saucisson|Salami|meat
🍖|Pâté de campagne|Country pâté|meat|rillettes,terrine
🍗|Cordons bleus|Cordon bleu|meat
🍗|Canard|Duck|meat
🐟|Saumon|Salmon|fish
🐟|Saumon fumé|Smoked salmon|fish
🐟|Cabillaud|Cod|fish|colin,lieu
🐟|Poisson|Fish|fish
🦐|Crevettes|Prawns|fish|shrimp
🦪|Moules|Mussels|fish
🍣|Sushis|Sushi|fish
🐟|Truite|Trout|fish
🦑|Calamars|Squid|fish
🦀|Surimi|Crab sticks|fish
🥛|Lait|Milk|dairy|lait demi-écrémé,lait entier,lait écrémé
🧈|Beurre|Butter|dairy
🍞|Feuilles de brick|Brick pastry|dairy|brick,pâte filo
🥚|Œufs|Eggs|dairy|oeufs
🥛|Crème fraîche|Cream|dairy|crème liquide,crème épaisse
🥛|Yaourts|Yoghurts|dairy|yogourts,yogurt,yaourt nature
🥛|Skyr|Skyr|dairy
🥛|Fromage blanc|Fromage frais|dairy|quark,petits suisses
🍮|Crèmes dessert|Custard pots|dairy|danette,flan,mousse au chocolat
🧀|Fromage|Cheese|dairy
🧀|Fromage râpé|Grated cheese|dairy|gruyère râpé,emmental râpé
🧀|Emmental|Emmental|dairy|gruyère
🧀|Comté|Comté|dairy
🧀|Camembert|Camembert|dairy|brie
🧀|Mozzarella|Mozzarella|dairy|burrata
🧀|Parmesan|Parmesan|dairy
🧀|Chèvre|Goat's cheese|dairy
🧀|Feta|Feta|dairy
🧀|Raclette|Raclette cheese|dairy
🧀|Cheddar|Cheddar|dairy
🥧|Pâte feuilletée|Puff pastry|dairy|pâte brisée,pâte à tarte,pastry
🍕|Pâte à pizza|Pizza dough|dairy
🧈|Margarine|Margarine|dairy
🍝|Pâtes fraîches|Fresh pasta|dairy|ravioli,gnocchis,tortellini
🥡|Tofu|Tofu|dairy
🥙|Houmous|Hummus|dairy
🥗|Taboulé|Tabbouleh|dairy
🥧|Quiche|Quiche|dairy
🥖|Pain|Bread|bakery
🥖|Baguette|Baguette|bakery|tradition
🍞|Pain de mie|Sliced bread|bakery|sandwich bread
🥐|Croissants|Croissants|bakery
🥐|Pains au chocolat|Pains au chocolat|bakery|chocolatines
🍞|Brioche|Brioche|bakery
🫓|Tortillas|Wraps|bakery|tortillas
🍔|Pains burger|Burger buns|bakery
🍞|Biscottes|Rusks|breakfast|pain grillé,cracottes
🥞|Crêpes|Pancakes|bakery
🧊|Glaçons|Ice cubes|frozen
🍨|Glace|Ice cream|frozen|glaces,sorbet
🍕|Pizza|Pizza|frozen|pizzas
🍟|Frites|Fries|frozen|french fries,oven chips
🥦|Légumes surgelés|Frozen vegetables|frozen|poêlée
🐟|Poisson pané|Fish fingers|frozen|bâtonnets de poisson
🍗|Nuggets|Nuggets|frozen
🍝|Pâtes|Pasta|pantry|spaghetti,penne,coquillettes,tagliatelles,macaroni
🍚|Riz|Rice|pantry|riz basmati,riz complet
🌾|Farine|Flour|pantry
🍬|Sucre|Sugar|pantry|sucre en poudre,sucre en morceaux
🧂|Sel|Salt|pantry
🧂|Poivre|Black pepper|pantry
🫒|Huile d’olive|Olive oil|pantry
🌻|Huile|Oil|pantry|huile de tournesol,sunflower oil
🍶|Vinaigre|Vinegar|pantry|vinaigre balsamique
🫙|Moutarde|Mustard|pantry
🫙|Mayonnaise|Mayonnaise|pantry|mayo
🍅|Ketchup|Ketchup|pantry
🍅|Sauce tomate|Tomato sauce|pantry|coulis,passata,concentré de tomate
🫙|Pesto|Pesto|pantry
🫙|Sauce soja|Soy sauce|pantry
🥫|Conserves|Tins|pantry|canned food
🐟|Thon|Tuna|pantry
🐟|Sardines|Sardines|pantry|maquereaux
🫘|Lentilles|Lentils|pantry
🫘|Pois chiches|Chickpeas|pantry
🫘|Haricots rouges|Kidney beans|pantry|haricots blancs,baked beans
🍲|Soupe|Soup|pantry|velouté
🍲|Bouillon|Stock cubes|pantry|cube
🥣|Semoule|Couscous|pantry
🌾|Quinoa|Quinoa|pantry|boulgour
🥒|Cornichons|Gherkins|pantry
🫒|Olives|Olives|pantry
🥜|Cacahuètes|Peanuts|pantry
🌰|Noix|Walnuts|pantry|noisettes,noix de cajou
🌰|Amandes|Almonds|pantry
🥔|Chips|Crisps|pantry
🥨|Biscuits apéritif|Crackers|pantry|apéro,tuc
🍜|Nouilles|Noodles|pantry|ramen
🌶️|Épices|Spices|pantry|paprika,cumin,curry
🥥|Lait de coco|Coconut milk|pantry
🧁|Levure|Baking powder|pantry|levure chimique,levure boulangère
🍫|Chocolat pâtissier|Baking chocolate|pantry
🍞|Chapelure|Breadcrumbs|pantry
☕|Café|Coffee|breakfast|capsules,dosettes,café moulu
☕|Filtres à café|Coffee filters|breakfast|filtres café
🫖|Thé|Tea|breakfast|tisane,infusion
🍫|Chocolat en poudre|Cocoa powder|breakfast|cacao,nesquik
🥣|Céréales|Cereal|breakfast|corn flakes
🥣|Flocons d’avoine|Porridge oats|breakfast|avoine,oats,muesli,granola
🍯|Miel|Honey|breakfast
🍓|Confiture|Jam|breakfast
🫙|Pâte à tartiner|Chocolate spread|breakfast|nutella
🥜|Beurre de cacahuète|Peanut butter|breakfast
🍫|Chocolat|Chocolate|sweets|tablette de chocolat
🍪|Biscuits|Biscuits|sweets|gâteaux secs,cookies,petits beurre
🍬|Bonbons|Sweets|sweets|candy,sucettes
🍰|Gâteau|Cake|sweets|madeleines,quatre-quarts
🍎|Compote|Apple sauce|sweets|compotes,gourdes
🥜|Barres de céréales|Cereal bars|sweets|barres
💧|Eau|Water|drinks|eau minérale,eau gazeuse,eau pétillante,bouteilles d’eau
🧃|Jus d’orange|Orange juice|drinks
🧃|Jus de pomme|Apple juice|drinks
🧃|Jus de fruits|Fruit juice|drinks|jus
🥤|Soda|Fizzy drinks|drinks|coca,cola,limonade,coca zéro,soda zéro
🥤|Sirop|Squash|drinks|cordial
🧋|Thé glacé|Iced tea|drinks|ice tea
🥛|Lait d’amande|Almond milk|drinks
🥛|Lait d’avoine|Oat milk|drinks
🥛|Lait de soja|Soy milk|drinks
🍺|Bière|Beer|drinks|bières
🍷|Vin rouge|Red wine|drinks|vin
🥂|Vin blanc|White wine|drinks|rosé
🍾|Champagne|Champagne|drinks|crémant,prosecco
🍺|Cidre|Cider|drinks
🧼|Savon|Soap|hygiene|savon liquide
🧴|Gel douche|Shower gel|hygiene
🧴|Shampooing|Shampoo|hygiene|shampoing
🧴|Après-shampooing|Conditioner|hygiene
🪥|Dentifrice|Toothpaste|hygiene
🪥|Brosse à dents|Toothbrush|hygiene|brossettes
🦷|Fil dentaire|Dental floss|hygiene
🦷|Bain de bouche|Mouthwash|hygiene
🧴|Déodorant|Deodorant|hygiene
🪒|Rasoirs|Razors|hygiene|mousse à raser,lames
🧴|Crème hydratante|Moisturiser|hygiene|crème visage,crème mains
☁️|Cotons|Cotton pads|hygiene|coton,cotons-tiges,cotton buds
🌸|Serviettes hygiéniques|Sanitary pads|hygiene|protège-slips
🌸|Tampons|Tampons|hygiene
🧻|Papier toilette|Toilet paper|hygiene|pq,papier wc
🤧|Mouchoirs|Tissues|hygiene
🧻|Lingettes|Wipes|hygiene|lingettes démaquillantes
💄|Maquillage|Make-up|hygiene|mascara,rouge à lèvres
🧺|Lessive|Laundry detergent|cleaning|capsules de lessive
🧴|Adoucissant|Fabric softener|cleaning
🍽️|Liquide vaisselle|Washing-up liquid|cleaning
🍽️|Pastilles lave-vaisselle|Dishwasher tablets|cleaning|tablettes lave-vaisselle
🧽|Éponges|Sponges|cleaning
🧻|Essuie-tout|Kitchen roll|cleaning|sopalin,paper towels
🗑️|Sacs poubelle|Bin bags|cleaning|trash bags
🧴|Nettoyant|Cleaner|cleaning|produit ménager,multi-usages,spray
🧴|Javel|Bleach|cleaning|eau de javel
🧤|Gants ménage|Rubber gloves|cleaning
🧻|Papier aluminium|Tin foil|home|alu
🎞️|Film alimentaire|Cling film|home
🛍️|Sacs congélation|Freezer bags|home|sacs zip
🕯️|Bougies|Candles|home
🔥|Allumettes|Matches|home
🥤|Gobelets|Cups|home
🍽️|Assiettes en carton|Paper plates|home
🧺|Torchons|Tea towels|home
🎁|Papier cadeau|Wrapping paper|home
👶|Couches|Nappies|baby|diapers
🍼|Lait infantile|Baby milk|baby|formula
🍼|Petits pots|Baby food|baby
🧻|Lingettes bébé|Baby wipes|baby
🐱|Croquettes chat|Cat food|pets|nourriture chat
🐶|Croquettes chien|Dog food|pets|nourriture chien
🥫|Pâtée|Wet pet food|pets|sachets fraîcheur
🪨|Litière|Cat litter|pets
🦴|Friandises|Pet treats|pets
🌱|Terreau|Potting soil|garden
🌱|Graines|Seeds|garden
🪴|Plantes|Plants|garden
💐|Fleurs|Flowers|garden|bouquet
🧪|Engrais|Fertiliser|garden
🪴|Pots de fleurs|Plant pots|garden
🔥|Charbon de bois|Charcoal|garden
🔋|Piles|Batteries|diy
💡|Ampoules|Light bulbs|diy
🔩|Vis|Screws|diy|chevilles
🧸|Jouet|Toy|toys|jouets
🧩|Puzzle|Puzzle|toys
🎲|Jeu de société|Board game|toys
🎨|Pâte à modeler|Play-Doh|toys
🎈|Ballons|Balloons|toys
✏️|Crayons|Pencils|office
🖊️|Stylos|Pens|office
📓|Cahiers|Notebooks|office
📄|Papier|Paper|office|ramette
✉️|Enveloppes|Envelopes|office
📮|Timbres|Stamps|office
✂️|Ciseaux|Scissors|office
📎|Scotch|Sticky tape|office
🧴|Colle|Glue|office
🖨️|Cartouches d’encre|Ink cartridges|office
🔌|Chargeur|Charger|tech|câble
🎧|Écouteurs|Headphones|tech
🧦|Chaussettes|Socks|clothes
🩲|Sous-vêtements|Underwear|clothes|culottes,caleçons
👕|T-shirt|T-shirt|clothes
💊|Paracétamol|Paracetamol|pharmacy|doliprane,dafalgan,efferalgan
💊|Ibuprofène|Ibuprofen|pharmacy|advil,nurofen
💊|Médicaments|Medicine|pharmacy|médicament,ordonnance
🩹|Pansements|Plasters|pharmacy|bandages,compresses
🧴|Désinfectant|Antiseptic|pharmacy|bétadine,biseptine,alcool
💧|Sérum physiologique|Saline|pharmacy|sérum phy
💊|Vitamines|Vitamins|pharmacy|vitamine d,magnésium
🌡️|Thermomètre|Thermometer|pharmacy
😷|Masques|Masks|pharmacy
🩸|Bandelettes|Test strips|pharmacy|bandelettes glycémie,bandelettes cétones
🩸|Lancettes|Lancets|pharmacy
💉|Aiguilles|Pen needles|pharmacy
💉|Insuline|Insulin|pharmacy|stylos insuline
🩺|Capteurs|Sensors|pharmacy|capteur glycémie,cgm
💉|Cathéters|Infusion sets|pharmacy|réservoirs,reservoirs
🍬|Glucose|Glucose|pharmacy|sucre de raisin,dextro
💉|Glucagon|Glucagon|pharmacy
🩹|Patchs|Patches|pharmacy|adhésifs,overpatch
🧴|Gel hydroalcoolique|Hand sanitiser|pharmacy
🧴|Crème solaire|Sunscreen|pharmacy
🦟|Anti-moustique|Insect repellent|pharmacy
🍬|Pastilles pour la gorge|Throat lozenges|pharmacy
paper-bag|Tabac à rouler|Rolling tobacco|tobacco|tabac,blague,blague à tabac,pochette de tabac,tobacco pouch
cigarette|Cigarettes|Cigarettes|tobacco|paquet de cigarettes,cartouche de cigarettes,clopes,cigarette pack
scroll|Feuilles à rouler|Rolling papers|tobacco|feuilles,feuilles slim,papier à rouler,ocb,rizla
cylinder|Filtres|Filter tips|tobacco|filtres à cigarette,embouts
flame|Briquet|Lighter|tobacco|briquets,lighters,zippo
`;

export type Product = { icon: string; fr: string; en: string; shelf: Shelf; keys: string[] };

let table: { products: Product[]; keys: [string, Product][]; shelfWords: [string, Shelf][] } | undefined;

// Built on first use: lists.ts and this file import each other.
function load() {
  if (table) return table;
  const products = RAW.trim()
    .split('\n')
    .map((line): Product => {
      const [icon, fr, en, shelf, more = ''] = line.split('|');
      const keys = [fr, en, ...more.split(',')].map(normalize).filter(Boolean);
      return { icon, fr, en, shelf: shelf as Shelf, keys: [...new Set(keys)] };
    });
  const keys = products.flatMap((p) => p.keys.map((k): [string, Product] => [k, p]));
  const shelfWords = SHELVES.flatMap((s) => SHELF[s].words.split(',').map((w): [string, Shelf] => [normalize(w), s]));
  table = { products, keys, shelfWords };
  return table;
}

export const catalogue = (): Product[] => load().products;
export const productName = (p: Product, fr: boolean) => (fr ? p.fr : p.en);

const found = new Map<string, Product | null>();

/** The product a text names: the one found first, and at the same place the longest ("pomme de terre" over "pomme"). */
export function productOf(text: string): Product | undefined {
  const s = ` ${normalize(text)} `;
  const hit = found.get(s);
  if (hit !== undefined) return hit ?? undefined;
  let best: { at: number; len: number; p: Product } | undefined;
  for (const [key, p] of load().keys) {
    const at = s.indexOf(` ${key} `);
    if (at < 0) continue;
    if (!best || at < best.at || (at === best.at && key.length > best.len)) best = { at, len: key.length, p };
  }
  if (found.size > 2000) found.clear();
  found.set(s, best?.p ?? null);
  return best?.p;
}

export const iconOf = (text: string): string | undefined => productOf(text)?.icon;

/** Products whose name starts like what is typed (quantity left out), not already on the list. Own language first. */
/** True when the words are exactly a product's name or one of its other names. */
export function isProductName(text: string): boolean {
  const n = normalize(text);
  if (!n) return false;
  for (const [key] of load().keys) if (key === n) return true;
  return false;
}

export function suggestProducts(typed: string, onList: string[], fr: boolean, max = 8): Product[] {
  const q = normalize(parseEntry(typed).text);
  if (!q) return [];
  const taken = new Set(onList.map((t) => productOf(t)).filter(Boolean));
  const scored: { p: Product; score: number; name: string }[] = [];
  for (const p of load().products) {
    if (taken.has(p)) continue;
    const name = normalize(productName(p, fr));
    const score = name.startsWith(q) ? 0 : p.keys.some((k) => k.startsWith(q)) ? 1 : name.includes(` ${q}`) ? 2 : p.keys.some((k) => k.includes(` ${q}`)) ? 3 : -1;
    if (score >= 0) scored.push({ p, score, name });
  }
  return scored
    .sort((a, b) => a.score - b.score || a.name.length - b.name.length || a.name.localeCompare(b.name))
    .slice(0, max)
    .map((x) => x.p);
}

/** The shelves a store's section name covers: "Fruits et légumes" → fruit and veg. */
export function shelvesOf(name: string): Shelf[] {
  const s = ` ${normalize(name)} `;
  return [...new Set(load().shelfWords.filter(([w]) => s.includes(` ${w} `)).map(([, shelf]) => shelf))];
}

/**
 * The section of a store an entry belongs in: the one naming its shelf, else a
 * close shelf, else one naming its whole aisle ("Frais" takes the ham when
 * there is no butcher). None rather than a wrong one: milk is not meat.
 */
export function sectionFor(text: string, sections: string[], aisle: Aisle): string | undefined {
  const shelf = productOf(text)?.shelf;
  const covered = sections.map((name) => ({ name, shelves: shelvesOf(name) }));
  // The narrowest: "Fruits" before "Fruits de mer" for apples.
  const naming = (s: Shelf) => covered.filter((x) => x.shelves.includes(s)).sort((a, b) => a.shelves.length - b.shelves.length)[0]?.name;
  if (shelf) {
    for (const s of [shelf, ...(NEAR[shelf] ?? [])]) {
      const found = naming(s);
      if (found) return found;
    }
  }
  const words = AISLE_WORDS[aisle]?.split(',').map(normalize);
  if (!words) return undefined;
  return sections.find((name) => words.some((w) => ` ${normalize(name)} `.includes(` ${w} `)));
}

/** Usual store sections, to start one in a tap. */
export const shelfPresets = (fr: boolean): string[] => SHELVES.map((s) => shelfName(s, fr));
