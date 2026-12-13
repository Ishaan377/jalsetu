/**
 * The guided simulation: a fictional evening in Danapur, Patna, modelled on the September 2026
 * Ganga flood. Every report, notice, place and person here is made up for the walkthrough.
 */
import type { MapReport, SafeSpot } from '../../core/area.js';
import type { Bi } from '../../core/types.js';

export const SIM_HOME = { lat: 25.6338, lng: 85.0478 };
export const SIM_VIEW = { lat: 25.618, lng: 85.052, zoom: 13 };
const T0 = Date.parse('2026-09-05T18:00:00+05:30');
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
  | { type: 'rain'; level: number }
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
  actions: SimAction[];
}

const official: Partial<MapReport> = {
  origin: 'official',
  sourceName: 'Sample notice: District administration',
};

export const SIM_STEPS: SimStep[] = [
  {
    title: { en: 'A simulated evening in Danapur', hi: 'दानापुर की एक काल्पनिक शाम' },
    caption: {
      en: 'You live near the Ganga in Danapur. Rain has been heavy all day. Everything you see here is a simulation, not real.',
      hi: 'आप दानापुर में गंगा के पास रहते हैं। दिन भर तेज़ बारिश हुई है। यहाँ सब कुछ काल्पनिक है, असली नहीं।',
    },
    seconds: 7,
    clock: min(0),
    actions: [
      { type: 'focus', lat: SIM_VIEW.lat, lng: SIM_VIEW.lng, zoom: SIM_VIEW.zoom },
      { type: 'rain', level: 0.5 },
    ],
  },
  {
    title: { en: 'Neighbours report what they see', hi: 'पड़ोसी जो देख रहे हैं, बताते हैं' },
    caption: {
      en: 'Each report pops onto the map. One report on its own shows an orange question mark: not confirmed yet. Hover or tap a marker to read it.',
      hi: 'हर रिपोर्ट नक्शे पर दिखती है। अकेली रिपोर्ट पर नारंगी प्रश्नचिह्न होता है: अभी पुष्टि नहीं। पढ़ने के लिए मार्कर पर होवर या टैप करें।',
    },
    seconds: 8,
    clock: min(20),
    actions: [
      {
        type: 'reports',
        reports: [
          r(
            's1',
            25.6402,
            85.0455,
            'flood',
            2,
            20,
            'Water coming up the ghat steps, river looks very high.',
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
    title: {
      en: 'Similar reports confirm each other',
      hi: 'मिलती-जुलती रिपोर्टें एक-दूसरे की पुष्टि करती हैं',
    },
    caption: {
      en: 'When 3 or more people report the same kind of problem within 500 m and 2 hours, the reports get a green tick: verified.',
      hi: 'जब 3 या ज़्यादा लोग 500 मीटर और 2 घंटे के भीतर एक जैसी समस्या बताते हैं, तो रिपोर्टों पर हरा निशान लगता है: पुष्टि हुई।',
    },
    seconds: 8,
    clock: min(40),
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
            'Lane behind the temple has knee-deep water.',
            'मंदिर के पीछे की गली में घुटनों तक पानी।',
            { photo: '/demo/sim-street.svg' },
          ),
          r(
            's4',
            25.6411,
            85.0521,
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
    title: { en: 'Danger zones appear', hi: 'ख़तरे वाले इलाके दिखते हैं' },
    caption: {
      en: 'Verified water reports close together form a danger zone, shown as a soft red ripple. It is drawn live with three.js and grows as more reports arrive.',
      hi: 'पास-पास की पुष्टि हुई पानी की रिपोर्टें ख़तरे का इलाका बनाती हैं, जो हल्की लाल लहर जैसा दिखता है। यह three.js से बनता है और नई रिपोर्टों के साथ बढ़ता है।',
    },
    seconds: 7,
    clock: min(45),
    actions: [{ type: 'focus', lat: 25.636, lng: 85.05, zoom: 14 }],
  },
  {
    title: { en: 'Trusted sources join the map', hi: 'भरोसेमंद स्रोत भी नक्शे पर' },
    caption: {
      en: 'Official notices get a trusted stamp and are verified by their source. In the live app, news items carry the outlet name and a link. These two are samples.',
      hi: 'सरकारी सूचना पर भरोसे की मुहर होती है। असली ऐप में ख़बरों के साथ अख़बार का नाम और लिंक होता है। ये दोनों नमूने हैं।',
    },
    seconds: 9,
    clock: min(60),
    actions: [
      {
        type: 'reports',
        reports: [
          r(
            's5',
            25.6455,
            85.0585,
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
    title: { en: 'Your area report', hi: 'आपके इलाके की रिपोर्ट' },
    caption: {
      en: '"My area report" checks everything within 1 km of you: the nearest danger zone, verified reports and the closest safe spot. You are close, so it says Watch, with what to prepare.',
      hi: '"मेरे इलाके की रिपोर्ट" आपके 1 किमी के भीतर सब देखती है: पास का ख़तरे वाला इलाका, पुष्टि हुई रिपोर्टें और सबसे नज़दीकी सुरक्षित जगह। आप पास हैं, इसलिए यह "सावधान" कहती है।',
    },
    seconds: 10,
    clock: min(70),
    actions: [{ type: 'rain', level: 0.8 }, { type: 'areaReport' }],
  },
  {
    title: { en: 'The water reaches your street', hi: 'पानी आपकी गली तक' },
    caption: {
      en: 'New reports come from your own street, so the zone now covers your home. The app asks you, calmly, to tell it how you are.',
      hi: 'आपकी गली से नई रिपोर्टें आती हैं, अब इलाका आपके घर तक है। ऐप शांति से पूछता है कि आप कैसे हैं।',
    },
    seconds: 10,
    clock: min(95),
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
    title: { en: 'Safe routes, spread out', hi: 'सुरक्षित रास्ते, अलग-अलग' },
    caption: {
      en: 'The app suggests a way out of the zone to a safe spot. Each person gets a different spot or street, so nobody crowds one road. The moving dots are other people.',
      hi: 'ऐप इलाके से बाहर सुरक्षित जगह तक का रास्ता सुझाता है। हर व्यक्ति को अलग जगह या गली मिलती है, ताकि एक सड़क पर भीड़ न हो। चलते बिंदु दूसरे लोग हैं।',
    },
    seconds: 11,
    clock: min(100),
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
      { type: 'focus', lat: 25.615, lng: 85.048, zoom: 13 },
    ],
  },
  {
    title: { en: 'On the way', hi: 'रास्ते में' },
    caption: {
      en: 'You follow your route. The line avoids the zones but cannot see every street, so keep to roads you know and avoid moving water.',
      hi: 'आप अपने रास्ते पर चलते हैं। रास्ता इलाकों से बचता है पर हर गली नहीं देख सकता, इसलिए जानी-पहचानी सड़कों पर चलें और बहते पानी से बचें।',
    },
    seconds: 12,
    clock: min(110),
    actions: [{ type: 'rain', level: 0.4 }, { type: 'walk' }],
  },
  {
    title: { en: 'You reached a safe spot', hi: 'आप सुरक्षित जगह पहुँच गए' },
    caption: {
      en: 'You are out of the zone. The area report turns calm and shows who to call if anyone needs help. That is the whole walkthrough.',
      hi: 'आप इलाके से बाहर हैं। रिपोर्ट शांत हो जाती है और मदद के लिए किसे कॉल करें, दिखाती है। यही पूरा वॉकथ्रू है।',
    },
    seconds: 10,
    clock: min(140),
    actions: [{ type: 'rain', level: 0.15 }, { type: 'arrive' }, { type: 'areaReport' }],
  },
];
