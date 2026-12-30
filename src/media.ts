import type { CreatureId } from './creatures';

/**
 * Real photographs for the tour cards. Files live in public/media (480 x 300 JPEG).
 * Every entry was checked on its source page on 2026-12-29. Animals without a photo whose license
 * could be verified are left out: vampire squid and giant phantom jelly.
 */
export interface Photo {
  /** Path under public/, relative to the page. */
  file: string; width: number; height: number;
  /** What the photo shows. This is not always the exact species in the tour, so `match` says how close it is. */
  species: string; match: 'species' | 'genus' | 'family' | 'group' | 'habitat';
  alt: string; caption: string;
  sourceUrl: string; credit: string; license: string; licenseUrl: string;
  /** Edits made to the original. CC BY asks for these to be stated. */
  changes: string;
}

const NOAA = 'https://oceanexplorer.noaa.gov/multimedia/', COMMONS = 'https://commons.wikimedia.org/wiki/File:';
/** NOAA states that site content is public domain unless noted, and asks for the listed credit. */
const PD = { license: 'Public domain', licenseUrl: 'https://oceanexplorer.noaa.gov/about/faqs/' };
const CC0 = { license: 'CC0 1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/' };
const base = (name: string) => ({ file: `media/${name}.jpg`, width: 480, height: 300, changes: 'Cropped and resized' });

export const PHOTOS: Partial<Record<CreatureId, Photo[]>> = {
  larvacean: [{ ...base('larvacean'), ...PD, species: 'Larvacean (species not stated)', match: 'group',
    alt: 'A larvacean house: two coiled, transparent filters inside a speckled mucus veil.', caption: 'A larvacean in its mucus house, off Alaska. The species is not stated.',
    sourceUrl: `${NOAA}okeanos-explorations-seascape-alaska-ex2304-gallery-media-dive01-larvacean/`, credit: 'NOAA Ocean Exploration, Seascape Alaska' }],
  barreleye: [{ ...base('barreleye'), ...PD, species: 'Barreleye, family Opisthoproctidae', match: 'family',
    alt: 'A small dark barreleye fish with a clear head shield, held in a hand.', caption: 'A barreleye from the same family, collected by trawl in the Gulf of Alaska.',
    sourceUrl: `${NOAA}explorations-24skq-ak-seamounts-gallery-media-barreleye/`, credit: 'Exploring Pelagic Biodiversity of the Gulf of Alaska and the Impact of Its Seamounts (NOAA Ocean Exploration)' }],
  comb: [{ ...base('comb'), ...CC0, species: 'Lampocteis', match: 'genus',
    alt: 'A red comb jelly with eight ladder-like comb rows and two rounded lobes.', caption: 'A Lampocteis comb jelly on display at the Monterey Bay Aquarium.',
    sourceUrl: `${COMMONS}Lampocteis_at_the_Monterey_Bay_Aquarium.jpg`, credit: 'Ryan Schwark, via Wikimedia Commons' }],
  clams: [{ ...base('clams'), ...PD, species: 'Chemosynthetic clams (species not stated)', match: 'group',
    alt: 'Densely packed pale and olive clams standing in the mud among thin tubeworms.', caption: 'Chemosynthetic clams at a gas seep off Alaska.',
    sourceUrl: `${NOAA}okeanos-explorations-seascape-alaska-ex2304-features-summary-media-clams/`, credit: 'NOAA Ocean Exploration, Seascape Alaska' }],
  coral: [{ ...base('coral'), ...PD, species: 'Paragorgia arborea', match: 'species',
    alt: 'A large, finely branched red bubblegum coral on a rocky slope.', caption: 'A bubblegum coral in the North Atlantic, estimated to be about 100 years old.',
    sourceUrl: `${NOAA}okeanos-explorations-ex2104-dives-dive19-media-bubblegum-coral/`, credit: 'NOAA Ocean Exploration, 2021 North Atlantic Stepping Stones' }],
  siphonophore: [{ ...base('siphonophore'), ...PD, species: 'Marrus orthocanna', match: 'genus',
    alt: 'A bright orange siphonophore in blue water with loose swimming bells drifting nearby.', caption: 'A close relative, Marrus orthocanna, at 700 m off Alaska.',
    sourceUrl: `${NOAA}okeanos-explorations-seascape-alaska-ex2304-gallery-media-dive01-siphonophore/`, credit: 'NOAA Ocean Exploration, Seascape Alaska' }],
  octopus: [{ ...base('octopus'), ...PD, species: 'Warty octopus (species not stated)', match: 'group',
    alt: 'A pale purple octopus curled in a rock crevice with eggs hanging beside its arm.', caption: 'A warty octopus brooding eggs in a rock crevice.',
    sourceUrl: `${NOAA}okeanos-explorations-ex1903-dailyupdates-july9-media-octopus/`, credit: 'NOAA Ocean Exploration, Windows to the Deep 2019' }],
  dragonfish: [{ ...base('dragonfish'), ...CC0, species: 'Idiacanthus antrostomus', match: 'species',
    alt: 'Side view of a black dragonfish head with long, clear teeth and a trailing chin barbel.', caption: 'Pacific blackdragon, Idiacanthus antrostomus.',
    sourceUrl: `${COMMONS}Idiacanthus_antrostomus_photograph_head_black_13.jpg`, credit: 'J. Stone, N. Mallick, A. Barth, R. Rykaczewski and A. Schmidt / Smithsonian National Museum of Natural History' }],
  whalefall: [
    { ...base('whalefall'), species: 'Whale fall with octopuses', match: 'habitat', license: 'CC BY 2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0/',
      alt: 'A whale skeleton on the dark seafloor with several octopuses on the bones.', caption: 'A whale fall in Monterey Bay National Marine Sanctuary, October 2019.',
      sourceUrl: `${COMMONS}MBNMS_Whale_Fall_Octopuses_(49050941487).jpg`, credit: 'OET/NOAA, National Marine Sanctuaries' },
    { ...base('osedax'), species: 'Osedax braziliensis', match: 'genus', license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
      alt: 'Dark red plumes of bone-eating worms on a pale whale vertebra.', caption: 'Osedax braziliensis, a South Atlantic relative, on a whale vertebra.', changes: 'Cropped and resized. A crab in the background was removed in the Commons version',
      sourceUrl: `${COMMONS}Osedax_braziliensis_(10.3897-zookeys.814.28869)_Figure_2_(cropped).jpg`, credit: 'Fujiwara et al. (2019), ZooKeys 814: 53\u201369' }],
  angler: [{ ...base('angler'), ...PD, species: 'Chaunacops', match: 'group',
    alt: 'A small pinkish anglerfish swimming in black water.', caption: 'A different kind of anglerfish, genus Chaunacops, off Halifax, Canada.',
    sourceUrl: `${NOAA}daily-image-media-20210113/`, credit: 'NOAA Ocean Exploration, Deep Connections 2019' }],
};
export const photosOf = (id: CreatureId): Photo[] => PHOTOS[id] ?? [];
