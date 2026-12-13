/**
 * The guided simulation: a fictional night in Danapur, Patna. Every report, notice, place and person here is made up for the walkthrough.
 */
import type { MapReport, SafeSpot } from '../../core/area.js';
import type { Bi } from '../../core/types.js';

export const SIM_HOME = { lat: 25.6338, lng: 85.0478 };
export const SIM_VIEW = { lat: 25.636, lng: 85.049, zoom: 14 };
const T0 = Date.parse('2026-09-05T22:00:00+05:30');
const min = (m: number) => T0 + m * 60_000;

const r = (
  id: string,
  lat: number,
  lng: number,
  kind: MapReport['kind'],
  severity: MapReport['severity'],
  at: number,
  en: string,
  hi: string,
  extra: Partial<MapReport> = {},
): MapReport => ({
  id,
  lat,
  lng,
  kind,
  severity,
  at: min(at),
  origin: 'resident',
  text: { en, hi },
  ...extra,
});

export const SIM_SPOTS: SafeSpot[] = [
  {
    id: 'spot-khagaul',
    name: {
      en: 'Khagaul school ground (fictional relief point)',
      hi: 'खगौल स्कूल मैदान (काल्पनिक राहत स्थल)',
    },
    lat: 25.5835,
    lng: 85.0455,
    capacity: 3,
    note: { en: 'Higher ground, away from the river.', hi: 'नदी से दूर, ऊँची जगह।' },
  },
  {
    id: 'spot-saguna',
    name: { en: 'Saguna More community hall (fictional)', hi: 'सगुना मोड़ सामुदायिक भवन (काल्पनिक)' },
    lat: 25.6105,
    lng: 85.0655,
    capacity: 3,
    note: { en: 'Upper floor open for families.', hi: 'परिवारों के लिए ऊपरी मंज़िल खुली।' },
  },
  {
    id: 'spot-west',
    name: {
      en: 'Danapur west college (fictional relief point)',
      hi: 'दानापुर पश्चिम कॉलेज (काल्पनिक राहत स्थल)',
    },
    lat: 25.6075,
    lng: 85.0215,
    capacity: 3,
    note: { en: 'Drinking water and first aid.', hi: 'पीने का पानी और प्राथमिक उपचार।' },
  },
];

export const SIM_PEOPLE = [
  { id: 'p1', lat: 25.6352, lng: 85.0442 },
  { id: 'p2', lat: 25.6361, lng: 85.0512 },
  { id: 'p3', lat: 25.6326, lng: 85.0531 },
  { id: 'p4', lat: 25.6344, lng: 85.0418 },
  { id: 'p5', lat: 25.6371, lng: 85.0478 },
  { id: 'p6', lat: 25.6318, lng: 85.0452 },
  { id: 'p7', lat: 25.6357, lng: 85.0555 },
];

export type SimAction =
  | { type: 'reports'; reports: MapReport[] }
  | { type: 'notice'; title: Bi; body: Bi; urgent?: boolean }
  | { type: 'areaReport' }
  | { type: 'askReport' }
  | { type: 'routes' }
  | { type: 'walk' }
  | { type: 'arrive' }
  | { type: 'focus'; lat: number; lng: number; zoom: number };

export interface SimStep {
  title: Bi;
  caption: Bi;
  /** Seconds before moving on by itself. */
  seconds: number;
  clock: number;
  gauge: number;
  rainMm: number;
  actions: SimAction[];
}

const official: Partial<MapReport> = {
  origin: 'official',
  sourceName: 'Sample notice: District administration',
};

export const SIM_STEPS: SimStep[] = [
  {
    title: { en: 'Nightfall in Danapur', hi: 'दानापुर में रात' },
    caption: {
      en: 'It’s still raining by the Ganga. The blue dot is your home. Watch the water level at Gandhi Ghat.',
      hi: 'गंगा के पास बारिश जारी है। नीला बिंदु आपका घर है। गांधी घाट पर पानी का स्तर देखें।',
    },
    seconds: 6,
    clock: min(0),
    gauge: 48.36,
    rainMm: 8,
    actions: [{ type: 'focus', lat: SIM_VIEW.lat, lng: SIM_VIEW.lng, zoom: SIM_VIEW.zoom }],
  },
  {
    title: { en: 'Two neighbours check in', hi: 'पड़ोसियों की दो रिपोर्टें' },
    caption: {
      en: '“Ghat ki seedhiyon tak paani aa gaya.” Tap a question mark to read a report awaiting confirmation.',
      hi: '“घाट की सीढ़ियों तक पानी आ गया।” जिन रिपोर्टों की पुष्टि बाकी है, उन्हें पढ़ने के लिए प्रश्नचिह्न दबाएँ।',
    },
    seconds: 7,
    clock: min(24),
    gauge: 48.43,
    rainMm: 13,
    actions: [
      {
        type: 'reports',
        reports: [
          r(
            's1',
            25.6402,
            85.0478,
            'flood',
            2,
            20,
            'Ghat ki seedhiyon tak paani aa gaya. River level is rising.',
            'घाट की सीढ़ियों तक पानी आ गया, नदी बहुत ऊपर है।',
          ),
          r(
            's2',
            25.6268,
            85.0612,
            'road_blocked',
            1,
            24,
            'Tree fallen on the market road, one lane open.',
            'बाज़ार वाली सड़क पर पेड़ गिरा, एक लेन खुली है।',
          ),
        ],
      },
    ],
  },
  {
    title: { en: 'Three accounts agree', hi: 'तीन रिपोर्टें मेल खाती हैं' },
    caption: {
      en: 'Three devices report flooding within 500 m in two hours. A green tick marks a confirmed report.',
      hi: 'दो घंटे में 500 मीटर के भीतर तीन डिवाइस से बाढ़ की रिपोर्ट मिली। हरा निशान पुष्टि दिखाता है।',
    },
    seconds: 8,
    clock: min(40),
    gauge: 48.51,
    rainMm: 17,
    actions: [
      {
        type: 'reports',
        reports: [
          r(
            's3',
            25.6394,
            85.0498,
            'flood',
            2,
            36,
            'Mandir ke peeche wali gali mein ghutne tak paani.',
            'मंदिर के पीछे की गली में घुटनों तक पानी।',
            { photo: '/demo/sim-street.svg' },
          ),
          r(
            's4',
            25.6411,
            85.0515,
            'flood',
            3,
            40,
            'Family on the roof next door, water entering ground floors.',
            'बगल में परिवार छत पर है, निचली मंज़िलों में पानी घुस रहा है।',
          ),
        ],
      },
    ],
  },
  {
    title: { en: 'Flooding along the river', hi: 'नदी के किनारे बाढ़' },
    caption: {
      en: 'More streets report water. The red area estimates the extent of flooding from nearby reports.',
      hi: 'और गलियों से पानी की ख़बर आई। लाल घेरा रिपोर्टों के आधार पर बाढ़ के इलाके का अनुमान है।',
    },
    seconds: 7,
    clock: min(50),
    gauge: 48.58,
    rainMm: 20,
    actions: [
      { type: 'focus', lat: 25.638, lng: 85.055, zoom: 14 },
      {
        type: 'reports',
        reports: [
          r(
            'east-1',
            25.642,
            85.061,
            'flood',
            2,
            44,
            'Water on the riverside road.',
            'नदी के पास सड़क पर पानी आ गया।',
          ),
          r(
            'east-2',
            25.643,
            85.063,
            'flood',
            2,
            46,
            'Paani badh raha hai near the jetty.',
            'घाट के पास पानी बढ़ रहा है।',
          ),
          r(
            'east-3',
            25.644,
            85.064,
            'waterlogging',
            2,
            49,
            'Water has reached the bus stop.',
            'बस स्टॉप तक पानी पहुँच गया।',
          ),
        ],
      },
    ],
  },
  {
    title: { en: 'The river crosses 48.60 m', hi: 'नदी 48.60 मीटर के पार' },
    caption: {
      en: 'A sample district notice appears with a star. The news pin is an unverified mention.',
      hi: 'तारे से ज़िले की नमूना सूचना दिखती है। ख़बर के पिन की पुष्टि नहीं हुई है।',
    },
    seconds: 8,
    clock: min(60),
    gauge: 48.63,
    rainMm: 24,
    actions: [
      {
        type: 'reports',
        reports: [
          r(
            's5',
            25.6455,
            85.065,
            'flood',
            2,
            58,
            'Sample notice: Ganga is above the danger mark near the Danapur ghats. Keep away from the riverbank.',
            'नमूना सूचना: दानापुर घाटों के पास गंगा ख़तरे के निशान से ऊपर है। नदी किनारे से दूर रहें।',
            { ...official, zoneM: 700 },
          ),
          r(
            's6',
            25.6245,
            85.0405,
            'waterlogging',
            1,
            59,
            'Sample news item: waterlogging reported on the station road after heavy rain.',
            'नमूना ख़बर: तेज़ बारिश के बाद स्टेशन रोड पर जलजमाव।',
            { origin: 'news', sourceName: 'Sample news outlet' },
          ),
        ],
      },
      {
        type: 'notice',
        title: { en: 'Notice from the district (sample)', hi: 'ज़िला प्रशासन की सूचना (नमूना)' },
        body: {
          en: 'The Ganga is above the danger mark near Danapur. Keep away from the riverbank and keep your phone charged.',
          hi: 'दानापुर के पास गंगा ख़तरे के निशान से ऊपर है। नदी किनारे से दूर रहें और फ़ोन चार्ज रखें।',
        },
      },
    ],
  },
  {
    title: { en: 'Water is close to home', hi: 'पानी घर के करीब है' },
    caption: {
      en: 'Your home is just outside the red area. Your area report shows the distance and what to prepare.',
      hi: 'आपका घर लाल घेरे से थोड़ा बाहर है। इलाके की रिपोर्ट में दूरी और तैयारी के कदम देखें।',
    },
    seconds: 8,
    clock: min(70),
    gauge: 48.68,
    rainMm: 27,
    actions: [{ type: 'areaReport' }],
  },
  {
    title: { en: 'Your street is affected', hi: 'आपकी गली में पानी' },
    caption: {
      en: '“Paani darwaze tak aa gaya.” The zone now covers your home. Try a check-in below.',
      hi: '“पानी दरवाज़े तक आ गया।” आपका घर अब घेरे में है। नीचे अपनी स्थिति चुनें।',
    },
    seconds: 12,
    clock: min(95),
    gauge: 48.77,
    rainMm: 36,
    actions: [
      {
        type: 'reports',
        reports: [
          r(
            's7',
            25.6352,
            85.0462,
            'flood',
            2,
            88,
            'Water up to the doorstep on our lane.',
            'हमारी गली में दरवाज़े तक पानी।',
          ),
          r(
            's8',
            25.6331,
            85.0503,
            'flood',
            2,
            92,
            'Ground floor shops flooding, people moving up.',
            'नीचे की दुकानों में पानी, लोग ऊपर जा रहे हैं।',
          ),
          r(
            's9',
            25.6366,
            85.0489,
            'rescue',
            3,
            94,
            'Elderly man needs help to leave house.',
            'बुज़ुर्ग व्यक्ति को घर से निकलने में मदद चाहिए।',
          ),
        ],
      },
      { type: 'areaReport' },
      { type: 'askReport' },
    ],
  },
  {
    title: { en: 'An urgent district notice', hi: 'ज़िले की ज़रूरी सूचना' },
    caption: {
      en: 'The green line shows your example route. Dotted lines spread neighbours between relief points.',
      hi: 'हरा रास्ता आपके लिए एक उदाहरण है। बिंदीदार रेखाएँ पड़ोसियों को अलग-अलग राहत स्थलों तक ले जाती हैं।',
    },
    seconds: 8,
    clock: min(100),
    gauge: 48.8,
    rainMm: 31,
    actions: [
      {
        type: 'notice',
        urgent: true,
        title: { en: 'Your area is now in a flood zone', hi: 'आपका इलाका अब बाढ़ क्षेत्र में है' },
        body: {
          en: 'Move to higher ground calmly. A suggested way to the nearest safe spot is on the map.',
          hi: 'शांति से ऊँची जगह जाएँ। पास की सुरक्षित जगह का सुझाया रास्ता नक्शे पर है।',
        },
      },
      { type: 'routes' },
    ],
  },
  {
    title: { en: 'Heading to higher ground', hi: 'ऊँची जगह की ओर' },
    caption: {
      en: 'Follow the blue dot. These example paths don’t check actual roads or water depth.',
      hi: 'नीला बिंदु देखें। ये काल्पनिक रास्ते असली सड़कों या पानी की गहराई की जाँच नहीं करते।',
    },
    seconds: 11,
    clock: min(120),
    gauge: 48.84,
    rainMm: 18,
    actions: [{ type: 'walk' }],
  },
  {
    title: { en: 'You reached a safe spot', hi: 'आप सुरक्षित जगह पहुँच गए' },
    caption: {
      en: 'Your blue dot is outside the flood zone. End the simulation to return to the live map.',
      hi: 'नीला बिंदु बाढ़ के घेरे से बाहर है। असली नक्शे पर लौटने के लिए सिमुलेशन बंद करें।',
    },
    seconds: 5,
    clock: min(150),
    gauge: 48.86,
    rainMm: 5,
    actions: [{ type: 'arrive' }, { type: 'areaReport' }],
  },
];
