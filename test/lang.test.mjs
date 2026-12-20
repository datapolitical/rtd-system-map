import test from 'node:test';
import assert from 'node:assert/strict';
import { detectLanguage, translateString, translateParts, mapLocale, setLanguage } from '../public/js/lang.js';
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
  assert.equal(translateString('es', 'You’re offline. Live needs a connection.'), 'Sin conexión. En vivo necesita conexión.');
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
