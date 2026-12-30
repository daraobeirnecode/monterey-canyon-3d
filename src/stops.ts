import type { CreatureId } from './creatures';

export interface Source { label: string; url: string }
export interface Creature { id: CreatureId; name: string; latin: string; facts: [string, string][]; note: string; source: Source }
export interface Placement { id: CreatureId; at: [number, number, number]; atPhone?: [number, number, number]; yaw: number; scale: number; ground?: number }
export interface Stop {
  title: string; depth: number; zone: string; text: string;
  creatures: Creature[]; sources: Source[];
  /**
   * Camera framing in true metres. az: degrees from the outward wall direction. pitch: camera tilt, positive looks up.
   * drop: degrees the subject sits below the view centre. h: subject height above the seafloor (ledge and floor stops).
   * pad: radius of the cleared shelf under seafloor subjects.
   */
  view: { az: number; dist: number; pitch: number; drop: number; phoneDist?: number; phoneDrop?: number; phonePitch?: number; h?: number; pad?: number; lamp?: number };
  /** Height above the canyon floor on the flight to this stop, in true metres. Left out: set from the length of the flight. */
  cruise?: number;
  place: Placement[];
}

const canyonPage: Source = { label: 'MBARI: Monterey Canyon', url: 'https://www.mbari.org/know-your-ocean/monterey-canyon/' };
const usgs: Source = { label: 'USGS: Monterey Canyon and vicinity (OFR 2016-1072)', url: 'https://pubs.usgs.gov/publication/ofr20161072' };
const animal = (slug: string, name: string): Source => ({ label: `MBARI: ${name}`, url: `https://www.mbari.org/animal/${slug}/` });

export const ILLUSTRATION_NOTE = 'Stylized 3D illustration \u2022 Representative habitat & depth';

/** Title and subtitle for stop 0 while the water is switched on. */
export const WET_OPENING = { title: 'Above Monterey Bay', zone: 'Surface / Coastline' };

export const STOPS: Stop[] = [
  {
    title: 'Monterey Canyon, Drained', depth: 0, zone: 'Above Monterey Bay, water removed',
    text: 'Take away the sea and you find a canyon on the scale of the Grand Canyon. Its walls rise up to 1,700 m. The Grand Canyon averages 1,600 m deep. This one starts about 150 m off Moss Landing Harbor and descends to a deep fan more than 3,000 m down.',
    creatures: [], sources: [canyonPage, { label: 'National Park Service: Grand Canyon statistics', url: 'https://www.nps.gov/grca/learn/management/statistics.htm' }, usgs],
    view: { az: 0, dist: 0, pitch: 0, drop: 0 }, place: [],
  },
  {
    title: 'The Plunge: Canyon Head off Moss Landing', depth: 80, zone: 'Sunlit / Epipelagic Zone',
    text: 'The canyon begins about 150 m off Moss Landing Harbor. Waves sweep sand along the coast and pile it up here. When the pile slumps, it becomes a turbidity current: an underwater avalanche clocked at up to 7 m per second.',
    creatures: [],
    sources: [canyonPage, usgs],
    view: { az: 30, dist: 9, pitch: 23, drop: 12, phonePitch: 20 },
    place: [{ id: 'sediment', at: [0, 0, 0], yaw: 0, scale: 1, ground: 0 }],
  },
  {
    title: 'Upper Canyon & Mucus Palaces', depth: 280, zone: 'Upper Twilight / Mesopelagic Zone',
    text: 'Sunlight is already failing. A tadpole-like animal, related to the sea squirts in tide pools, spins a house of mucus and strains its food from the water.',
    creatures: [{
      id: 'larvacean', name: 'Giant larvacean', latin: 'Bathochordaeus charon',
      facts: [['Size', 'up to about 9 cm'], ['First described', '1900']],
      note: 'Its mucus \u201chouse\u201d has two filters, and the outer one can be up to a meter across. MBARI documented this species in Monterey Bay a century after the 1900 description, the first definitive record since then.',
      source: { label: 'MBARI: Rediscovery of a prevalent deep-sea animal', url: 'https://www.mbari.org/news/taking-a-closer-look-leads-to-rediscovery-of-a-prevalent-deep-sea-animal/' },
    }],
    sources: [{ label: 'MBARI: Larvacean houses and \u201csinkers\u201d', url: 'https://www.mbari.org/news/sinkers-provide-missing-piece-in-deep-sea-puzzle/' }],
    view: { az: 24, dist: 1.25, pitch: 16, drop: 7, phoneDist: 2.1, phoneDrop: 4, lamp: 1.1 },
    place: [{ id: 'larvacean', at: [0, 0, 0], yaw: 25, scale: 0.3 }],
  },
  {
    title: 'Twilight Canyon Walls', depth: 580, zone: 'Twilight / Mesopelagic Zone',
    text: 'Only faint blue light gets this far. The barreleye hangs almost motionless, eyes turned up, watching for the silhouettes of its prey.',
    creatures: [{
      id: 'barreleye', name: 'Barreleye fish', latin: 'Macropinna microstoma',
      facts: [['Depth', '460\u2013800 m'], ['Size', 'up to 15 cm']],
      note: 'Its tubular eyes rotate inside a transparent head. Green lenses help it tell faint sunlight from the bioluminescence of its prey.',
      source: animal('barreleye-fish', 'Barreleye fish'),
    }],
    sources: [],
    view: { az: -28, dist: 0.55, pitch: 15, drop: 6, phoneDist: 0.62, lamp: 1.7 },
    place: [{ id: 'barreleye', at: [0, 0, 0], yaw: 28, scale: 0.0625 }],
  },
  {
    title: 'The Oxygen Minimum Zone', depth: 750, zone: 'Twilight / Oxygen Minimum Zone',
    text: 'Oxygen drops to a fraction of its surface level. Few predators can hunt here. The vampire squid thrives by spending almost no energy.',
    creatures: [
      {
        id: 'vampire', name: 'Vampire squid', latin: 'Vampyroteuthis infernalis',
        facts: [['Depth', '600\u2013900 m'], ['Size', 'up to 30 cm']],
        note: 'Neither vampire nor squid, it is the last survivor of an ancient cephalopod group. It collects marine snow with two long, sticky filaments.',
        source: animal('vampire-squid', 'Vampire squid'),
      },
      {
        id: 'comb', name: 'Bloody-belly comb jelly', latin: 'Lampocteis cruentiventer',
        facts: [['Depth', '250\u20131,500 m'], ['Size', 'up to 16 cm']],
        note: 'Red is nearly invisible in the deep sea, so its blood-red stomach hides the glow of the prey inside.',
        source: animal('bloody-belly-comb-jelly', 'Bloody-belly comb jelly'),
      },
    ],
    sources: [],
    view: { az: 20, dist: 1.05, pitch: 12, drop: 4, phoneDist: 1.35, lamp: 1.5 },
    place: [
      { id: 'vampire', at: [-0.17, 0.0, 0], atPhone: [0.02, 0.17, 0], yaw: 35, scale: 0.13 },
      { id: 'comb', at: [0.26, 0.07, 0.12], atPhone: [0.03, -0.17, 0], yaw: -20, scale: 0.08 },
    ],
  },
  {
    title: 'Cold-Seep Clam Fields', depth: 880, zone: 'Twilight / Canyon Wall Bench',
    text: 'No sunlight needed. Sulfide-rich fluid seeps from the seafloor and feeds a whole community. Surveys found cold seeps at three sites in Monterey Bay between 600 and 1,000 m.',
    creatures: [{
      id: 'clams', name: 'Vesicomyid clams & bacterial mats', latin: 'Calyptogena spp. & Beggiatoa',
      facts: [['Seep depth', '600\u20131,000 m'], ['Energy', 'chemosynthesis']],
      note: 'Clams packed into the mud live among pale mats of chemosynthetic bacteria. Both depend on chemistry in the seeping fluid instead of light.',
      source: { label: 'Barry et al. (1996), Deep-Sea Research I 43: 1739\u20131762', url: 'https://doi.org/10.1016/S0967-0637(96)00075-1' },
    }],
    sources: [],
    view: { az: 34, dist: 3.1, pitch: -3, drop: 13, h: 0.05, pad: 3.2, phoneDist: 4.8, phoneDrop: 10 },
    place: [{ id: 'clams', at: [0, 0, 0], yaw: 0, scale: 0.9, ground: 0 }],
  },
  {
    title: 'Old-Growth Coral Slopes', depth: 1080, zone: 'Upper Midnight / Bathypelagic Zone',
    text: 'Sunlight ends here. Corals fan into the current to catch drifting food, growing about a centimeter a year. Some are centuries old.',
    creatures: [
      {
        id: 'coral', name: 'Bubblegum coral', latin: 'Paragorgia arborea',
        facts: [['Depth', '50\u20131,800 m'], ['Size', 'up to 3 m tall']],
        note: 'The largest colonies are hundreds, if not thousands, of years old. MBARI calls them the old-growth forests of the ocean.',
        source: animal('bubblegum-coral', 'Bubblegum coral'),
      },
      {
        id: 'siphonophore', name: 'Red siphonophore', latin: 'Marrus claudanielis',
        facts: [['Depth', '500\u20131,500 m'], ['Size', 'up to 30 cm']],
        note: 'Like all siphonophores, it is a colony of specialized units working as one animal. MBARI researchers and collaborators described this species in 2005.',
        source: animal('red-siphonophore', 'Red siphonophore'),
      },
    ],
    sources: [],
    view: { az: -30, dist: 3.9, pitch: 11, drop: 7, h: 0.95, pad: 2.4, phoneDist: 6.2, phonePitch: 4, phoneDrop: 5 },
    place: [
      { id: 'coral', at: [-0.5, 0, 0.2], atPhone: [-0.15, 0, 0.3], yaw: 0, scale: 1, ground: 0 },
      { id: 'siphonophore', at: [0.42, 0.15, -2.0], atPhone: [-0.12, 0.74, -3.0], yaw: 24, scale: 0.15 },
    ],
  },
  {
    title: 'The 53-Month Brood Ledge', depth: 1400, zone: 'Midnight / Bathypelagic Zone',
    text: 'One octopus. One clutch of eggs. Four and a half years. Researchers returned to this rock near MBARI\u2019s Midwater 1 site 18 times and found her there every time.',
    creatures: [{
      id: 'octopus', name: 'Warty deep-sea octopus', latin: 'Graneledone boreopacifica',
      facts: [['Depth', '90\u20133,000 m'], ['Size', 'up to 81 cm']],
      note: 'She brooded about 160 eggs from May 2007 to September 2011. At 53 months, it is the longest egg-brooding period known for any animal (Robison et al., 2014).',
      source: animal('warty-deep-sea-octopus', 'Warty deep-sea octopus'),
    }],
    sources: [
      { label: 'MBARI: Octopus broods eggs for over four years', url: 'https://www.mbari.org/news/deep-sea-octopus-broods-eggs-for-over-four-years-longer-than-any-known-animal/' },
      { label: 'Robison et al. (2014), PLOS ONE', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4116195/' },
    ],
    view: { az: 26, dist: 1.75, pitch: 9, drop: 9, h: 0.42, pad: 1.7, phoneDist: 3.1, phoneDrop: 4.5 },
    place: [{ id: 'octopus', at: [0, 0, 0], yaw: 68, scale: 0.58, ground: 0 }],
  },
  {
    title: 'Abyssal Ambush Midwater', depth: 2100, zone: 'Midnight / Bathypelagic Zone',
    text: 'More than two kilometers down, the only natural light comes from living things. Some animals drift like curtains. Others hide in ultra-black skin and wait.',
    creatures: [
      {
        id: 'phantom', name: 'Giant phantom jelly', latin: 'Stygiomedusa gigantea',
        facts: [['Depth', 'surface\u20136,700 m'], ['Size', 'bell over 1 m, arms over 10 m']],
        note: 'It trails four ribbon-like oral arms. MBARI has logged thousands of ROV dives and seen it only nine times.',
        source: animal('giant-phantom-jelly', 'Giant phantom jelly'),
      },
      {
        id: 'dragonfish', name: 'Dragonfish', latin: 'family Stomiidae, e.g. Idiacanthus antrostomus',
        facts: [['Depth', 'surface\u20134,500 m'], ['Size', 'up to 50 cm']],
        note: 'Its skin is among the blackest blacks known in nature. Some species dangle a luminescent lure from the chin to draw prey close.',
        source: animal('dragonfish', 'Dragonfish'),
      },
    ],
    sources: [],
    view: { az: -20, dist: 6.2, lamp: 0.8, pitch: 6, drop: 1, phoneDist: 8.4 }, cruise: 230,
    place: [
      { id: 'phantom', at: [-0.6, 1.0, 0.6], atPhone: [-0.5, 0.75, 0.6], yaw: 20, scale: 0.95 },
      { id: 'dragonfish', at: [0.36, -0.32, -4.4], atPhone: [0.22, -0.55, -5.2], yaw: 30, scale: 0.2 },
    ],
  },
  {
    title: 'Whale Fall on the Deep Floor', depth: 2950, zone: 'Lower Midnight / Deep Canyon & Fan',
    text: 'A dead whale feeds the deep floor for years. In 2002, on a carcass almost 3,000 m down in this canyon, MBARI found worms that eat bone. They were announced in 2004.',
    creatures: [
      {
        id: 'whalefall', name: 'Osedax bone-eating worms', latin: 'Osedax spp.',
        facts: [['Found', '2002, almost 3,000 m'], ['Known here', '15 species']],
        note: 'Red-plumed worms devour the bones, joined by bone-eating Rubyspira snails. Whale falls here may decompose in under 10 years (Lundsten et al., 2010).',
        source: { label: 'MBARI: Life histories of dead whales', url: 'https://www.mbari.org/news/fleshing-out-the-life-histories-of-dead-whales/' },
      },
      {
        id: 'angler', name: 'Deep-sea anglerfish', latin: 'order Lophiiformes',
        facts: [['Depth', '300\u20134,000 m'], ['Size', 'up to 1.2 m']],
        note: 'A sac of glowing bacteria, the esca, lures small fishes and crustaceans toward its mouth. Ultra-black skin hides the rest of the fish.',
        source: animal('deep-sea-anglerfish', 'Deep-sea anglerfish'),
      },
    ],
    sources: [],
    view: { az: 30, dist: 4.0, pitch: 4, drop: 11, h: 0.35, pad: 5.5, phoneDist: 7.6, phoneDrop: 7 }, cruise: 240,
    place: [
      { id: 'whalefall', at: [-1.0, 0, 0.7], atPhone: [-0.5, 0, 0.4], yaw: 24, scale: 2.0, ground: 0 },
      { id: 'angler', at: [0.55, 0.5, -1.9], atPhone: [0.2, 1.1, -3.2], yaw: 155, scale: 0.15 },
    ],
  },
];

export const allSources = (s: Stop): Source[] => [...s.creatures.map((c) => c.source), ...s.sources];
export const depthText = (s: Stop) => (s.depth === 0 ? 'Shore to 3,283 m deep' : `~${s.depth.toLocaleString('en-US')} m depth`);
export const zoneOf = (depth: number) => (depth < 0 ? 'Above Bay' : depth < 200 ? 'Sunlit' : depth < 1000 ? 'Twilight' : 'Midnight');
