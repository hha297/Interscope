/**
 * Official external ticket URLs per transit region/operator.
 * Interscope is a live visualization platform and never sells tickets directly.
 */
const REGION_TICKET_URLS: Record<string, string> = {
  'fi-hsl': 'https://www.hsl.fi/en/tickets-and-fares',
  'fi-rail': 'https://www.vr.fi/en/tickets',
  'fi-tampere': 'https://www.nysse.fi/en/tickets-and-fares.html',
  'fi-turku': 'https://www.foli.fi/en/tickets',
  'fi-oulu': 'https://www.osl.fi/en/tickets-and-fares',
  'fi-jyvaskyla': 'https://linkki.jyvaskyla.fi/en/tickets-and-prices',
  'fi-vaasa': 'https://www.vaasa.fi/en/living/traffic-and-streets/public-transport-in-vaasa/',
  'fi-rovaniemi': 'https://www.linkkari.fi/In-English/Tickets-and-fares',
  'fi-kuopio': 'https://vilkku.kuopio.fi/en/tickets-and-prices',
  'fi-lahti': 'https://www.lsl.fi/en/tickets-and-fares/',
  'fi-joensuu': 'https://jojo.joensuu.fi/en/tickets-and-fares',
  'fi-lappeenranta':
    'https://www.lappeenranta.fi/en/our-city/traffic-and-streets/public-transport',
  'ee-tallinn': 'https://tallinn.pilet.ee/',
  'no-bergen': 'https://www.skyss.no/en/tickets-and-prices/',
  'no-trondheim': 'https://www.atb.no/en/tickets/',
  'no-stavanger': 'https://www.kolumbus.no/en/tickets/',
  'no-oslo': 'https://www.entur.no/',
};

export function getOperatorTicketUrl(region: string, operator?: string | null): string {
  const op = (operator ?? '').toUpperCase();
  if (op === 'VR' || op === 'VR GROUP') return 'https://www.vr.fi/en/tickets';
  if (op === 'HSL') return 'https://www.hsl.fi/en/tickets-and-fares';
  if (op === 'SKY') return 'https://www.skyss.no/en/tickets-and-prices/';
  if (op === 'ATB') return 'https://www.atb.no/en/tickets/';
  if (op === 'KOL') return 'https://www.kolumbus.no/en/tickets/';

  const byRegion = REGION_TICKET_URLS[region];
  if (byRegion) return byRegion;

  if (region.startsWith('fi-')) return 'https://waltti.fi/en/';
  if (region.startsWith('ee-')) return 'https://tallinn.pilet.ee/';
  if (region.startsWith('no-')) return 'https://www.entur.no/';
  return 'https://www.hsl.fi/en/tickets-and-fares';
}
