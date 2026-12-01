import type { CacheDefinition } from '../../src/world';

/**
 * Beta card caches: Everett and Seattle, then the 25
 * largest US cities, one public landmark each (parks and plazas you can stand
 * in). Coordinates were checked with the beta server's reverse geocoder; still
 * eyeball a spot before posting its QR code there. Adding caches later needs no
 * app update: players discover them by position.
 *
 * Cards rotate through the three variants, so collectors want more than one.
 */
const spots: Omit<CacheDefinition, 'card' | 'supply'>[] = [
  { id: 'everett-grand-avenue-park', name: 'Everett · Grand Avenue Park', location: { lat: 47.9816, lng: -122.2196 } },
  { id: 'seattle-pike-place', name: 'Seattle · Pike Place Market', location: { lat: 47.6097, lng: -122.3422 } },
  { id: 'new-york-bethesda-terrace', name: 'New York · Bethesda Terrace', location: { lat: 40.774, lng: -73.9711 } },
  { id: 'los-angeles-grand-park', name: 'Los Angeles · Grand Park', location: { lat: 34.0558, lng: -118.246 } },
  { id: 'chicago-cloud-gate', name: 'Chicago · Cloud Gate', location: { lat: 41.8827, lng: -87.6233 } },
  { id: 'houston-discovery-green', name: 'Houston · Discovery Green', location: { lat: 29.7535, lng: -95.3593 } },
  { id: 'phoenix-civic-space-park', name: 'Phoenix · Civic Space Park', location: { lat: 33.4529, lng: -112.0735 } },
  { id: 'philadelphia-love-park', name: 'Philadelphia · LOVE Park', location: { lat: 39.9542, lng: -75.1656 } },
  { id: 'san-antonio-alamo-plaza', name: 'San Antonio · Alamo Plaza', location: { lat: 29.426, lng: -98.4861 } },
  { id: 'san-diego-balboa-park', name: 'San Diego · Balboa Park', location: { lat: 32.7316, lng: -117.1516 } },
  { id: 'dallas-klyde-warren-park', name: 'Dallas · Klyde Warren Park', location: { lat: 32.7894, lng: -96.8016 } },
  { id: 'jacksonville-james-weldon-johnson-park', name: 'Jacksonville · James Weldon Johnson Park', location: { lat: 30.3283, lng: -81.6597 } },
  { id: 'austin-capitol-grounds', name: 'Austin · Capitol grounds', location: { lat: 30.2747, lng: -97.7404 } },
  { id: 'fort-worth-sundance-square', name: 'Fort Worth · Sundance Square Plaza', location: { lat: 32.7536, lng: -97.332 } },
  { id: 'san-jose-plaza-de-cesar-chavez', name: 'San Jose · Plaza de César Chávez', location: { lat: 37.3328, lng: -121.8895 } },
  { id: 'columbus-scioto-mile', name: 'Columbus · Scioto Mile', location: { lat: 39.9605, lng: -83.0046 } },
  { id: 'charlotte-romare-bearden-park', name: 'Charlotte · Romare Bearden Park', location: { lat: 35.2268, lng: -80.8466 } },
  { id: 'indianapolis-monument-circle', name: 'Indianapolis · Monument Circle', location: { lat: 39.7684, lng: -86.1581 } },
  { id: 'san-francisco-union-square', name: 'San Francisco · Union Square', location: { lat: 37.788, lng: -122.4075 } },
  { id: 'denver-civic-center-park', name: 'Denver · Civic Center Park', location: { lat: 39.7393, lng: -104.9877 } },
  { id: 'oklahoma-city-myriad-gardens', name: 'Oklahoma City · Myriad Botanical Gardens', location: { lat: 35.4645, lng: -97.518 } },
  { id: 'nashville-centennial-park', name: 'Nashville · Centennial Park', location: { lat: 36.1497, lng: -86.8133 } },
  { id: 'washington-national-mall', name: 'Washington · National Mall', location: { lat: 38.8895, lng: -77.0353 } },
  { id: 'el-paso-san-jacinto-plaza', name: 'El Paso · San Jacinto Plaza', location: { lat: 31.7592, lng: -106.4891 } },
  { id: 'las-vegas-fremont-street', name: 'Las Vegas · Fremont Street', location: { lat: 36.1707, lng: -115.143 } },
  { id: 'boston-common', name: 'Boston · Boston Common', location: { lat: 42.3554, lng: -71.0656 } },
  { id: 'portland-pioneer-courthouse-square', name: 'Portland · Pioneer Courthouse Square', location: { lat: 45.5189, lng: -122.6793 } },
  { id: 'detroit-campus-martius', name: 'Detroit · Campus Martius Park', location: { lat: 42.3315, lng: -83.0466 } },
];

const VARIANTS = ['neon', 'holo', 'foil'] as const;
const SUITS = ['spades', 'hearts', 'diamonds', 'clubs'] as const;
const RANKS = [2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14] as const;

export const BETA_CACHES: CacheDefinition[] = spots.map((s, i) => ({
  ...s,
  card: { kind: 'card', rank: RANKS[(i * 5) % RANKS.length], suit: SUITS[i % SUITS.length], variant: VARIANTS[i % VARIANTS.length] },
  supply: 25,
}));
