import test from 'node:test';
import assert from 'node:assert/strict';
import { detectLanguage, translateString, translateParts, mapLocale, setLanguage, spanishStrings } from '../public/js/lang.js';
import { bubbleData } from '../public/js/go.js';

test('the device language chooses Spanish, and anything else stays English', () => {
  assert.equal(detectLanguage('es'), 'es');
  assert.equal(detectLanguage('es-MX'), 'es');
  assert.equal(detectLanguage('ES-es'), 'es');
  assert.equal(detectLanguage('en-US'), 'en');
  assert.equal(detectLanguage('fr-FR'), 'en');
  assert.equal(detectLanguage(''), 'en');
  assert.equal(detectLanguage(undefined), 'en');
});

test('the interface is translated, data is not', () => {
  assert.equal(translateString('es', 'Search routes, stations and stops'), 'Busca rutas, estaciones y paradas');
  assert.equal(translateString('es', 'Key'), 'Clave');
  assert.equal(translateString('es', 'Network'), 'Red');
  assert.equal(translateString('es', 'Loading…'), 'Cargando…');
  assert.equal(translateString('es', 'Train'), 'Tren');
  assert.equal(translateString('es', 'Bus'), 'Autobús');
  assert.equal(translateString('es', 'Union Station'), 'Union Station');
  assert.equal(translateString('es', 'Mountain View Blvd'), 'Mountain View Blvd');
});

test('sentences with RTD numbers or names keep the facts', () => {
  assert.equal(translateString('es', 'Every 15 min'), 'Cada 15 min');
  assert.equal(translateString('es', 'Route 15'), 'Ruta 15');
  assert.equal(translateString('es', 'A Line'), 'Línea A');
  assert.equal(translateString('es', 'Sheet 2 of 4'), 'Hoja 2 de 4');
  assert.equal(translateString('es', '3 results'), '3 resultados');
  assert.equal(translateString('es', 'Stop 12345'), 'Parada 12345');
  assert.equal(translateString('es', 'Bus stop 12345 · Eastbound'), 'Parada de autobús 12345 · Hacia el este');
  assert.equal(translateString('es', 'No departures in the next 3 hours'), 'No hay salidas en las próximas 3 horas');
  assert.equal(translateString('es', 'The schedule may be out of date: this map’s timetable runs through March 27, 2027. Check RTD’s site for current times.'), 'El horario puede estar desactualizado: el horario de este mapa llega hasta el 27 de marzo de 2027. Consulta los horarios actuales en el sitio de RTD.');
  assert.equal(translateString('es', 'C Line, Union Station to Mineral, Every 15 min'), 'Línea C, Union Station a Mineral, Cada 15 min');
  assert.equal(translateString('es', 'Union Station to Mineral · Every 15 min'), 'Union Station a Mineral · Cada 15 min');
  assert.equal(translateString('es', 'weekdays, 9am to 3pm'), 'Entre semana, 9am a 3pm');
  assert.equal(translateString('es', 'Union Station, Stop 33646, Southbound'), 'Union Station, Parada 33646, Hacia el sur');
  assert.equal(translateString('es', 'From here (map centre) · nothing heading this way'), 'Desde aquí (centro del mapa) · nada viene hacia aquí');
  assert.equal(translateString('es', 'Scheduled departures: Route 15 to East Colfax, in 5 minutes and 10 minutes'), 'Salidas programadas: Ruta 15 a East Colfax, en 5 minutos y 10 minutos');
  assert.equal(translateString('es', 'Union Station, Rail station, No trains this week'), 'Union Station, Estación de tren, Sin trenes esta semana');
});

test('the map title is translated for MapLibre too', () => {
  assert.match(mapLocale('es')['Map.Title'], /^Mapa del sistema/);
  assert.match(mapLocale('en')['Map.Title'], /^Map of RTD/);
});

test('parts translate without touching the whitespace that lays out the page', () => {
  assert.deepEqual(translateParts('es', ' Route ', ' Line'), [' Ruta ', ' Línea']);
});

test('canvas labels and the load details block use the chosen language', () => {
  setLanguage('es');
  try {
    const label = bubbleData([{ id: 'v1', route: '15', at: [-105, 39.7], minutes: 3, est: true, dist: 900 }]);
    assert.equal(label.features[0].properties.label, '3 min aprox. · 0.6 mi');
    assert.match(translateString('Last load: x (first visit)\nMap ready: 1.3 s\nMarks: main 201 ms\nBuild: unknown'), /Última carga: x \(primera visita\)\nMapa listo: 1.3 s\nMarcas: principal 201 ms\nCompilación: desconocido/);
  } finally {
    setLanguage('en');
  }
});

// The interface strings the map builds (#989). Each must come out in Spanish,
// whether it is a dictionary entry or a pattern, and none may keep the English
// wording the Spanish walk found.
const UI_KEYS = [
  // Key: the time chooser and the legend
  'Time of service shown', 'Weekday daytime', 'Weekday evenings', 'next 90 minutes',
  'Showing Weekdays, 9am to 3pm', 'Show Weekday evenings, 7pm to 10pm',
  'Bright dashes down a bus line',
  'an express or airport bus that runs often, over its solid line — the dashes end where that bus thins out',
  'Dashed or dotted wherever you are.',
  'Dashed or dotted wherever you are. A street with no bus at this time is a faint hairline.',
  'A few trips at this time', 'Other agencies’ buses',
  'Drawn like RTD’s buses of the same frequency, but run by another agency — not RTD.',
  'operated by Via Mobility Services',
  // Cards and what a screen reader hears
  'every 30 min', ', live', 'Last trip tonight:', 'Alerts', 'Vehicles now', 'and 6 more',
  'next stop Colfax Station', 'Next stop Union Station', '1 min late', '4 min early', 'On time',
  'Empty', 'Many seats available', 'Few seats available', 'Standing room only',
  'Crushed standing room only', 'Full', 'Not accepting passengers',
  'City of Boulder service, operated by Via Mobility Services — not RTD',
  'The HOP on the City of Boulder’s site',
  'Union Station. Bus stop 33646, Southbound. FreeRide',
  'Route 15 shown, the rest faded. Route. Bus. Route 15',
  // Go's status line: a place, then a sentence, joined with " · " (#1212)
  'From here (map centre) · Live positions aren’t loading right now',
  'Around you · Live positions aren’t loading. Showing the last positions',
  'Around you · Live positions last updated 5 min ago',
  'Around you · Loading live positions…',
  'Around you · You’re offline. Showing the last positions',
  // Directions links
  'Directions',
  // Cards, location and offline notices (#1212)
  'Bus station', 'My location is off.', 'Whole district',
  'You’re offline. The map will fill in when you reconnect.',
  'The map can’t load right now. Retrying…',
  'Location denied, so this is from the map centre',
  'Location is off, so this is from the map centre',
  'Trips end here. Nothing boards at this stop',
  'Line. Rail. E Line',
  'No departures in the next 3 hours, next trip at 5:00am',
  'No departures in the next 3 hours. Next trip 5:00am',
  // Load details
  'Build: c7dce1e (uncommitted)',
];

// English wording that must never survive inside a Spanish translation. Proper
// nouns (RTD, HOP, station and operator names) are not on this list.
const LEFT_ENGLISH = [
  'Showing', 'Weekday', 'Alerts', 'Vehicles', 'next stop', 'Next stop', 'min late', 'min early',
  'On time', 'uncommitted', 'operated by', 'Other agencies', 'Bright dashes', 'Dashed or dotted',
  'Last trip tonight', 'Many seats available', 'Few seats available', 'Standing room only',
  'Crushed standing room only', 'Not accepting passengers', 'Bus stop',
  'Live positions', 'Directions', 'offline',
];

test('every interface key the map builds has a Spanish entry', () => {
  for (const key of UI_KEYS) {
    const es = translateString('es', key);
    assert.notEqual(es, key, `missing Spanish for: ${key}`);
    for (const word of LEFT_ENGLISH) assert.ok(!es.includes(word), `${key} -> ${es} still has "${word}"`);
  }
});

test('every Spanish dictionary entry is filled in and holds no English wording', () => {
  for (const [key, es] of Object.entries(spanishStrings)) {
    // A few words are the same in both languages (Park-n-Ride, a brand name);
    // an empty or missing value is what fails here.
    assert.ok(typeof es === 'string' && es.length > 0, `no Spanish for: ${key}`);
    for (const word of LEFT_ENGLISH) assert.ok(!es.includes(word), `${key} -> ${es} still has "${word}"`);
  }
});
