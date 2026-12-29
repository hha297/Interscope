/**
 * Authoritative external official ticket portals per region/operator.
 * Interscope never performs in-app checkout or ticket sales.
 */
export function getOperatorTicketUrl(region: string, operator?: string): string {
  const op = (operator ?? '').toUpperCase();
  if (op === 'VR' || region === 'fi-rail') return 'https://www.vr.fi/en/tickets';
  switch (region) {
    case 'fi-hsl':
      return 'https://www.hsl.fi/en/tickets-and-fares';
    case 'fi-tampere':
      return 'https://www.nysse.fi/en/tickets-and-fares.html';
    case 'fi-turku':
      return 'https://www.foli.fi/en/tickets';
    case 'fi-oulu':
      return 'https://www.osl.fi/en/tickets-and-fares';
    case 'fi-jyvaskyla':
      return 'https://linkki.jyvaskyla.fi/en/tickets';
    case 'fi-kuopio':
      return 'https://vilkku.kuopio.fi/en/tickets';
    case 'fi-lahti':
      return 'https://www.lsl.fi/en/tickets/';
    case 'fi-joensuu':
      return 'https://jojo.joensuu.fi/en/';
    case 'fi-rovaniemi':
      return 'https://linkkari.fi/en/';
    case 'ee-tallinn':
      return 'https://tallinn.pilet.ee/';
    case 'no-bergen':
      return 'https://www.skyss.no/en/tickets-and-prices/';
    case 'no-trondheim':
      return 'https://www.atb.no/en/tickets/';
    case 'no-stavanger':
      return 'https://www.kolumbus.no/en/tickets/';
    default:
      if (region.startsWith('no-')) return 'https://www.entur.no/';
      return 'https://waltti.fi/en/';
  }
}

export function formatDelayDelta(delaySeconds: number | null): {
  text: string;
  delayed: boolean;
  early: boolean;
} {
  if (delaySeconds === null) return { text: 'N/A', delayed: false, early: false };
  if (Math.abs(delaySeconds) < 30) return { text: 'On time', delayed: false, early: false };
  const sign = delaySeconds > 0 ? '+' : '−';
  const abs = Math.abs(delaySeconds);
  const formatted =
    abs >= 60
      ? abs % 60 > 0
        ? `${sign}${Math.floor(abs / 60)}m ${abs % 60}s`
        : `${sign}${Math.floor(abs / 60)}m`
      : `${sign}${abs}s`;
  return {
    text: formatted,
    delayed: delaySeconds >= 180,
    early: delaySeconds <= -30,
  };
}
