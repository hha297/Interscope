import type { TransportMode } from '@interscope/shared-types';

export type MobileLang = 'fi' | 'sv' | 'en' | 'vi';

export const MOBILE_LANGUAGES: Array<{ code: MobileLang; label: string; flag: string }> = [
  { code: 'fi', label: 'Suomi', flag: '🇫🇮' },
  { code: 'sv', label: 'Svenska', flag: '🇸🇪' },
  { code: 'en', label: 'English', flag: '🇬🇧' },
  { code: 'vi', label: 'Tiếng Việt', flag: '🇻🇳' },
];

export interface MobileStrings {
  searchPlaceholder: string;
  all: string;
  modes: Record<TransportMode, string>;
  liveIn: (count: number, city: string) => string;
  reconnecting: string;
  loadingMap: string;
  tapVehicleHint: string;
  underground: string;
  toward: (dest: string) => string;
  speed: string;
  schedule: string;
  heading: string;
  vehicle: string;
  follow: string;
  following: string;
  chase: string;
  pov: string;
  asphalt: string;
  satellite: string;
  officialTickets: string;
  archivedSatellite: string;
  archivedSatelliteLong: string;
  settingsEyebrow: string;
  settingsTitle: string;
  appearance: string;
  light: string;
  dark: string;
  language: string;
  mapStyle: string;
  styles: { light: string; dark: string; satellite: string };
  vehicleStyle: string;
  quality: string;
  regionCity: string;
  change: string;
  routeBadges: string;
  routeBadgesDesc: string;
  undergroundLines: string;
  undergroundLinesDesc: string;
  perspective3d: string;
  perspective3dDesc: string;
  dataSources: string;
  vizOnly: string;
  chooseCity: string;
  chooseCityEyebrow: string;
  chooseCitySub: string;
  searchCity: string;
  country: string;
  region: string;
  city: string;
  selectCountry: string;
  selectRegion: string;
  allCitiesOptional: string;
  allInRegion: string;
  countryFirst: string;
  regionFirst: string;
  searchCountry: string;
  searchRegion: string;
  searchCityOnly: string;
  noResults: string;
  live: string;
  partial: string;
  simulated: string;
  useMyLocation: string;
  skip: string;
  showLiveTransit: string;
  sourcePrefix: string;
}

const STRINGS: Record<MobileLang, MobileStrings> = {
  en: {
    searchPlaceholder: 'Search route or line…',
    all: 'All',
    modes: { bus: 'Bus', tram: 'Tram', metro: 'Metro', train: 'Train', ferry: 'Ferry' },
    liveIn: (c, city) => `${c} live in ${city}`,
    reconnecting: 'Reconnecting to feed…',
    loadingMap: 'Loading 3D map…',
    tapVehicleHint: 'Tap any vehicle to inspect route & follow',
    underground: 'UNDERGROUND',
    toward: (d) => `Toward ${d}`,
    speed: 'SPEED',
    schedule: 'SCHEDULE',
    heading: 'HEADING',
    vehicle: 'VEHICLE',
    follow: 'Follow',
    following: 'Following',
    chase: 'Chase',
    pov: 'POV',
    asphalt: 'Asphalt',
    satellite: 'Satellite',
    officialTickets: 'Official Tickets',
    archivedSatellite: 'Archived satellite imagery · Vehicles are live',
    archivedSatelliteLong: 'Satellite imagery is archived (non-real-time). Only transit vehicles are live.',
    settingsEyebrow: 'DISPLAY & LAYERS',
    settingsTitle: 'Map Settings',
    appearance: 'Appearance',
    light: 'Light',
    dark: 'Dark',
    language: 'Language',
    mapStyle: 'Map Style',
    styles: { light: 'Street', dark: 'Dark', satellite: 'Satellite' },
    vehicleStyle: 'Vehicle Style',
    quality: 'Rendering Quality',
    regionCity: 'Region & City',
    change: 'Change',
    routeBadges: 'Route Badges',
    routeBadgesDesc: 'Floating route pills across zoom levels',
    undergroundLines: 'Underground Lines',
    undergroundLinesDesc: 'Translucent ghost style for tunnel segments',
    perspective3d: '3D Perspective (52°)',
    perspective3dDesc: 'Tilt camera for grounded 3D models',
    dataSources: 'Data Sources & Licenses',
    vizOnly: 'Visualization only. Official tickets and fares are sold exclusively by transit operators.',
    chooseCity: 'Choose your city',
    chooseCityEyebrow: 'LIVE TRANSIT NETWORK',
    chooseCitySub: 'Select country, region, and optional city to load live vehicles.',
    searchCity: 'Search country, region, or city…',
    country: 'Country',
    region: 'Region',
    city: 'City / Town (optional)',
    selectCountry: 'Select country',
    selectRegion: 'Select region',
    allCitiesOptional: 'All cities in region (optional)',
    allInRegion: 'All in region',
    countryFirst: 'Choose a country first',
    regionFirst: 'Choose a region first',
    searchCountry: 'Search country…',
    searchRegion: 'Search region or operator…',
    searchCityOnly: 'Search city or town…',
    noResults: 'No matching results.',
    live: 'Live',
    partial: 'Partial',
    simulated: 'Simulated',
    useMyLocation: 'Use my location',
    skip: 'Skip',
    showLiveTransit: 'Show Live Transit',
    sourcePrefix: 'Source',
  },
  fi: {
    searchPlaceholder: 'Hae linjaa tai reittiä…',
    all: 'Kaikki',
    modes: { bus: 'Bussi', tram: 'Raitiovaunu', metro: 'Metro', train: 'Juna', ferry: 'Lautta' },
    liveIn: (c, city) => `${c} ajossa · ${city}`,
    reconnecting: 'Yhdistetään uudelleen…',
    loadingMap: 'Ladataan 3D-karttaa…',
    tapVehicleHint: 'Valitse ajoneuvo nähdäksesi reitin ja seurannan',
    underground: 'MAAN ALLA',
    toward: (d) => `Suunta: ${d}`,
    speed: 'NOPEUS',
    schedule: 'AIKATAULU',
    heading: 'SUUNTA',
    vehicle: 'AJONEUVO',
    follow: 'Seuraa',
    following: 'Seurataan',
    chase: 'Läheltä',
    pov: 'POV',
    asphalt: 'Asfaltti',
    satellite: 'Satelliitti',
    officialTickets: 'Viralliset liput',
    archivedSatellite: 'Arkistoitu satelliittikuva · Ajoneuvot ovat live',
    archivedSatelliteLong: 'Satelliittikuva on arkistoitu (ei reaaliaikainen). Vain ajoneuvot ovat live.',
    settingsEyebrow: 'NÄKYMÄ & TASOT',
    settingsTitle: 'Kartan asetukset',
    appearance: 'Teema',
    light: 'Vaalea',
    dark: 'Tumma',
    language: 'Kieli',
    mapStyle: 'Karttatyyli',
    styles: { light: 'Katu', dark: 'Tumma', satellite: 'Satelliitti' },
    vehicleStyle: 'Ajoneuvotyyli',
    quality: 'Piirtolaatu',
    regionCity: 'Alue & kaupunki',
    change: 'Vaihda',
    routeBadges: 'Linjakyltit',
    routeBadgesDesc: 'Kelluvat linjatunnukset kaikilla zoom-tasoilla',
    undergroundLines: 'Maanalaiset linjat',
    undergroundLinesDesc: 'Läpikuultava tyyli tunneliosuuksille',
    perspective3d: '3D-perspektiivi (52°)',
    perspective3dDesc: 'Kallista kameraa 3D-malleille',
    dataSources: 'Tietolähteet & lisenssit',
    vizOnly: 'Vain visualisointi. Viralliset liput myyvät liikennöitsijät.',
    chooseCity: 'Valitse kaupunkisi',
    chooseCityEyebrow: 'LIVE-JOUKKOLIIKENNE',
    chooseCitySub: 'Valitse maa, alue ja halutessasi kaupunki nähdäksesi liikenteen.',
    searchCity: 'Hae maata, aluetta tai kaupunkia…',
    country: 'Maa',
    region: 'Alue',
    city: 'Kaupunki / kunta (valinnainen)',
    selectCountry: 'Valitse maa',
    selectRegion: 'Valitse alue',
    allCitiesOptional: 'Kaikki alueen kaupungit (valinnainen)',
    allInRegion: 'Koko alue',
    countryFirst: 'Valitse ensin maa',
    regionFirst: 'Valitse ensin alue',
    searchCountry: 'Hae maata…',
    searchRegion: 'Hae aluetta tai liikennöitsijää…',
    searchCityOnly: 'Hae kaupunkia…',
    noResults: 'Ei tuloksia.',
    live: 'Live',
    partial: 'Osittainen',
    simulated: 'Simuloitu',
    useMyLocation: 'Käytä sijaintiani',
    skip: 'Ohita',
    showLiveTransit: 'Näytä live-liikenne',
    sourcePrefix: 'Lähde',
  },
  sv: {
    searchPlaceholder: 'Sök linje eller rutt…',
    all: 'Alla',
    modes: { bus: 'Buss', tram: 'Spårvagn', metro: 'Metro', train: 'Tåg', ferry: 'Färja' },
    liveIn: (c, city) => `${c} aktiva i ${city}`,
    reconnecting: 'Återansluter…',
    loadingMap: 'Laddar 3D-karta…',
    tapVehicleHint: 'Tryck på ett fordon för att se rutt och följa',
    underground: 'UNDERJORDISK',
    toward: (d) => `Mot ${d}`,
    speed: 'HASTIGHET',
    schedule: 'TIDTABELL',
    heading: 'RIKTNING',
    vehicle: 'FORDON',
    follow: 'Följ',
    following: 'Följer',
    chase: 'Nära',
    pov: 'POV',
    asphalt: 'Asfalt',
    satellite: 'Satellit',
    officialTickets: 'Officiella biljetter',
    archivedSatellite: 'Arkiverade satellitbilder · Fordon är live',
    archivedSatelliteLong: 'Satellitbilder är arkiverade (ej realtid). Endast fordon är live.',
    settingsEyebrow: 'VISNING & LAGER',
    settingsTitle: 'Kartinställningar',
    appearance: 'Utseende',
    light: 'Ljust',
    dark: 'Mörkt',
    language: 'Språk',
    mapStyle: 'Kartstil',
    styles: { light: 'Gata', dark: 'Mörk', satellite: 'Satellit' },
    vehicleStyle: 'Fordonsstil',
    quality: 'Renderingskvalitet',
    regionCity: 'Region & stad',
    change: 'Byt',
    routeBadges: 'Linjeskyltar',
    routeBadgesDesc: 'Svävande linjebrickor i alla zoomnivåer',
    undergroundLines: 'Underjordiska linjer',
    undergroundLinesDesc: 'Halvtransparent stil i tunnlar',
    perspective3d: '3D-perspektiv (52°)',
    perspective3dDesc: 'Luta kameran för 3D-modeller',
    dataSources: 'Datakällor & licenser',
    vizOnly: 'Endast visualisering. Biljetter säljs av trafikoperatörerna.',
    chooseCity: 'Välj din stad',
    chooseCityEyebrow: 'LIVETRAFIK',
    chooseCitySub: 'Välj land, region och valfri stad för att visa fordon i realtid.',
    searchCity: 'Sök land, region eller stad…',
    country: 'Land',
    region: 'Region',
    city: 'Stad / kommun (valfritt)',
    selectCountry: 'Välj land',
    selectRegion: 'Välj region',
    allCitiesOptional: 'Alla städer i regionen (valfritt)',
    allInRegion: 'Hela regionen',
    countryFirst: 'Välj ett land först',
    regionFirst: 'Välj en region först',
    searchCountry: 'Sök land…',
    searchRegion: 'Sök region eller operatör…',
    searchCityOnly: 'Sök stad…',
    noResults: 'Inga träffar.',
    live: 'Live',
    partial: 'Delvis',
    simulated: 'Simulerad',
    useMyLocation: 'Använd min plats',
    skip: 'Hoppa över',
    showLiveTransit: 'Visa livetrafik',
    sourcePrefix: 'Källa',
  },
  vi: {
    searchPlaceholder: 'Tìm tuyến hoặc số xe…',
    all: 'Tất cả',
    modes: { bus: 'Xe buýt', tram: 'Tàu điện', metro: 'Metro', train: 'Tàu hỏa', ferry: 'Phà' },
    liveIn: (c, city) => `${c} xe đang chạy · ${city}`,
    reconnecting: 'Đang kết nối lại…',
    loadingMap: 'Đang tải bản đồ 3D…',
    tapVehicleHint: 'Chạm vào xe bất kỳ để xem tuyến và theo dõi',
    underground: 'NGẦM',
    toward: (d) => `Hướng ${d}`,
    speed: 'TỐC ĐỘ',
    schedule: 'LỊCH TRÌNH',
    heading: 'HƯỚNG',
    vehicle: 'LOẠI XE',
    follow: 'Theo dõi',
    following: 'Đang theo dõi',
    chase: 'Bám sát',
    pov: 'POV',
    asphalt: 'Đường nhựa',
    satellite: 'Vệ tinh',
    officialTickets: 'Mua vé chính thức',
    archivedSatellite: 'Ảnh vệ tinh lưu trữ · Phương tiện là live',
    archivedSatelliteLong: 'Ảnh vệ tinh là ảnh lưu trữ (không phải thời gian thực). Chỉ phương tiện là live.',
    settingsEyebrow: 'HIỂN THỊ & LỚP',
    settingsTitle: 'Cài đặt bản đồ',
    appearance: 'Giao diện',
    light: 'Sáng',
    dark: 'Tối',
    language: 'Ngôn ngữ',
    mapStyle: 'Kiểu bản đồ',
    styles: { light: 'Đường phố', dark: 'Tối', satellite: 'Vệ tinh' },
    vehicleStyle: 'Hiển thị xe',
    quality: 'Chất lượng đồ họa',
    regionCity: 'Khu vực & thành phố',
    change: 'Đổi',
    routeBadges: 'Nhãn số tuyến',
    routeBadgesDesc: 'Hiển thị nhãn tuyến theo từng mức zoom',
    undergroundLines: 'Tuyến đi ngầm',
    undergroundLinesDesc: 'Làm mờ phương tiện trong hầm',
    perspective3d: 'Góc nghiêng 3D (52°)',
    perspective3dDesc: 'Nghiêng camera cho mô hình 3D',
    dataSources: 'Nguồn dữ liệu & giấy phép',
    vizOnly: 'Chỉ trực quan hóa dữ liệu. Vé chính thức do nhà vận hành bán.',
    chooseCity: 'Chọn thành phố của bạn',
    chooseCityEyebrow: 'MẠNG LƯỚI TRỰC TIẾP',
    chooseCitySub: 'Chọn quốc gia, khu vực và thành phố (tùy chọn) để xem phương tiện live.',
    searchCity: 'Tìm quốc gia, khu vực hoặc thành phố…',
    country: 'Quốc gia',
    region: 'Khu vực',
    city: 'Thành phố (tùy chọn)',
    selectCountry: 'Chọn quốc gia',
    selectRegion: 'Chọn khu vực',
    allCitiesOptional: 'Tất cả thành phố trong khu vực (tùy chọn)',
    allInRegion: 'Toàn bộ khu vực',
    countryFirst: 'Hãy chọn quốc gia trước',
    regionFirst: 'Hãy chọn khu vực trước',
    searchCountry: 'Tìm quốc gia…',
    searchRegion: 'Tìm khu vực hoặc hãng…',
    searchCityOnly: 'Tìm thành phố…',
    noResults: 'Không tìm thấy kết quả.',
    live: 'Trực tiếp',
    partial: 'Một phần',
    simulated: 'Mô phỏng',
    useMyLocation: 'Dùng vị trí của tôi',
    skip: 'Bỏ qua',
    showLiveTransit: 'Xem giao thông trực tiếp',
    sourcePrefix: 'Nguồn',
  },
};

export function getMobileStrings(lang: MobileLang): MobileStrings {
  return STRINGS[lang] ?? STRINGS.en;
}
