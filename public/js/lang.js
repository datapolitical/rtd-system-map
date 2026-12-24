// The interface's words in the rider's language (DESIGN.md, "Later": Spanish).
//
// The map's names, routes, stops, streets and times are RTD's facts and are never
// translated here. This module only translates the words the page itself writes:
// static HTML, the words the map's controls and cards build, and the sentences a
// screen reader hears. `installLanguage()` watches the page so a card, a Live
// status or a departure list drawn later is translated too.

const SPANISH = {
  // Page chrome and controls
  'RTD system map': 'Mapa del sistema RTD',
  'RTD map': 'Mapa de RTD',
  'An easy-to-read map of RTD bus and rail service in the Denver region, showing how often each route runs.': 'Un mapa fácil de leer del servicio de autobús y tren de RTD en la región de Denver, que muestra con qué frecuencia pasa cada ruta.',
  'Dark map of central Denver: the colored rail lines fanning out from Union Station past Ball Arena and Empower Field.': 'Mapa oscuro del centro de Denver: las líneas de tren de colores que salen de Union Station y pasan por Ball Arena y Empower Field.',
  'Loading…': 'Cargando…',
  'Search the map': 'Buscar en el mapa',
  'Search routes, stations and stops': 'Busca rutas, estaciones y paradas',
  'Search routes, stations, stops': 'Busca rutas, estaciones, paradas',
  'Search routes, stations, places and stops': 'Busca rutas, estaciones, lugares y paradas',
  'Search routes, stations, places': 'Busca rutas, estaciones, lugares',
  'Clear search': 'Borrar búsqueda',
  'Search results': 'Resultados de la búsqueda',
  "List what's in view": 'Ver qué hay en pantalla',
  'List what’s in view': 'Ver qué hay en pantalla',
  'Key: what the marks on the map mean': 'Clave: qué significan las marcas del mapa',
  Key: 'Clave',
  'Close key': 'Cerrar la clave',
  'What the marks on the map mean, at the zoom you are looking at. Tap a line, a station or a stop for its routes and times.': 'Qué significan las marcas del mapa en el zoom que estás viendo. Toca una línea, una estación o una parada para ver sus rutas y horarios.',
  'Map mode': 'Modo del mapa',
  'Network: the usual map and its usual service': 'Red: el mapa y el servicio habituales',
  Network: 'Red',
  'Live positions · line widths show the usual schedule': 'Posiciones en vivo · el grosor de las líneas muestra el horario habitual',
  Live: 'En vivo',
  'Go: catch a bus. The vehicles heading your way, when and how far': 'Ir: toma un autobús. Los vehículos que vienen hacia ti, cuándo y a qué distancia',
  Go: 'Ir',
  'Live vehicle positions. Line widths show the usual schedule.': 'Posiciones de vehículos en vivo. El grosor de las líneas muestra el horario habitual.',
  'Vehicles heading your way': 'Vehículos que vienen hacia ti',
  'Show my location': 'Mostrar mi ubicación',
  'Show my location (long press, or the off button, turns it off)': 'Mostrar mi ubicación (mantén pulsado, o usa el botón de apagado, para desactivarla)',
  'My location shown. Press to centre again. Use Turn off my location, or long press, to turn off': 'Ubicación visible. Pulsa para centrar de nuevo. Usa Desactivar mi ubicación, o mantén pulsado, para desactivarla',
  'Turn off my location': 'Desactivar mi ubicación',
  'Turn location back on': 'Volver a activar la ubicación',
  'Dismiss tip': 'Cerrar el aviso',
  'Map zoom': 'Zoom del mapa',
  'Zoom out': 'Alejar',
  'Show whole district': 'Ver todo el distrito',
  'Whole district': 'Todo el distrito',
  'Zoom in': 'Acercar',
  'Dark mode': 'Modo oscuro',
  'Switch to dark mode': 'Cambiar al modo oscuro',
  'Switch to light mode': 'Cambiar al modo claro',
  'Unofficial. Data: RTD': 'No oficial. Datos: RTD',
  'To stop iPhone asking each time: open the page menu in the address bar, Website Settings, Location, Allow.': 'Para que el iPhone deje de preguntar cada vez: abre el menú de la página en la barra de direcciones, Ajustes del sitio web, Ubicación, Permitir.',
  'In the home-screen app iPhone may ask each time it opens. In Safari you can set Location to Allow.': 'En la app de la pantalla de inicio, el iPhone puede preguntar cada vez que se abre. En Safari puedes poner Ubicación en Permitir.',

  // Search
  Routes: 'Rutas',
  Stations: 'Estaciones',
  'Park-n-Rides and transit centers': 'Park-n-Ride y centros de tránsito',
  Places: 'Lugares',
  'Bus stops': 'Paradas de autobús',
  'Park-n-Ride': 'Park-n-Ride',
  'Transit center': 'Centro de tránsito',
  Landmark: 'Punto de referencia',
  'Looking…': 'Buscando…',
  'Search isn’t loading. Check your connection and try again.': 'La búsqueda no se carga. Revisa tu conexión e inténtalo otra vez.',
  'Rail station': 'Estación de tren',
  'Rail station · No trains this week': 'Estación de tren · Sin trenes esta semana',
  'No trains this week': 'Sin trenes esta semana',
  'No weekday service': 'Sin servicio entre semana',
  'Rush hours only': 'Solo en horas pico',
  'A few trips a day': 'Pocos viajes al día',
  'Each stop serves the routes of its letter': 'Cada parada sirve las rutas de su letra',
  'Zoom in for route numbers.': 'Acerca el mapa para ver los números de ruta.',
  Stop: 'Parada',
  Line: 'Línea',
  'Bus stop': 'Parada de autobús',

  // Route and place cards
  Route: 'Ruta',
  Bus: 'Autobús',
  Rail: 'Tren',
  'Light rail': 'Tren ligero',
  'Commuter rail': 'Tren de cercanías',
  'Routes on this street': 'Rutas en esta calle',
  'Bus · now separate routes': 'Autobús · ahora rutas separadas',
  'Routes at stops within a five-minute walk': 'Rutas en paradas a cinco minutos a pie',
  'Routes by the letter of their stop': 'Rutas por la letra de su parada',
  'Also on this street': 'También en esta calle',
  'Times through the week': 'Horarios durante la semana',
  Close: 'Cerrar',
  'Loading stops…': 'Cargando paradas…',
  'Stops aren’t loading. Tap this line again to retry.': 'Las paradas no se cargan. Toca esta línea otra vez para reintentar.',
  'Tap a stop for next arrivals': 'Toca una parada para ver las próximas llegadas',
  'No stops listed for this line': 'No hay paradas indicadas para esta línea',
  'Tap empty ground to clear': 'Toca el mapa vacío para borrar',
  'Tap a route to highlight it': 'Toca una ruta para resaltarla',
  'Tap to highlight this route': 'Toca para resaltar esta ruta',

  // Route panel
  '1 trip': '1 viaje',
  'A few trips': 'Pocos viajes',
  'No trips': 'Sin viajes',
  'No service': 'Sin servicio',
  'one direction': 'una dirección',
  Weekdays: 'Entre semana',
  Monday: 'Lunes',
  Tuesday: 'Martes',
  Wednesday: 'Miércoles',
  Thursday: 'Jueves',
  Friday: 'Viernes',
  Saturday: 'Sábado',
  Sunday: 'Domingo',
  'Timetable on RTD’s site': 'Horario en el sitio de RTD',
  '(opens in a new tab)': '(se abre en una pestaña nueva)',
  Directions: 'Indicaciones',
  'First trip': 'Primer viaje',
  'last': 'último',
  'on weekdays': 'entre semana',

  // Next departures
  'Next departures': 'Próximas salidas',
  'Loading departures…': 'Cargando salidas…',
  'Departure times aren’t loading. Check your connection.': 'Los horarios de salida no se cargan. Revisa tu conexión.',
  'RTD’s timetable lists no trips here.': 'El horario de RTD no indica viajes aquí.',
  'Trips end here. Nothing boards at this stop.': 'Los viajes terminan aquí. No se puede subir en esta parada.',
  'RTD’s timetable here doesn’t cover today. See RTD’s site for times.': 'El horario de RTD aquí no cubre hoy. Consulta los horarios en el sitio de RTD.',
  'Minutes live · clock times scheduled': 'Minutos en vivo · horas programadas',
  'Scheduled · live times unavailable': 'Programado · horas en vivo no disponibles',
  'Minutes live': 'Minutos en vivo',
  'clock times scheduled': 'horas programadas',
  Scheduled: 'Programado',
  'live times unavailable': 'horas en vivo no disponibles',
  'Show less': 'Mostrar menos',
  'All departures and lines': 'Todas las salidas y líneas',
  'Lines here': 'Líneas aquí',
  'No timetable for today': 'No hay horario para hoy',
  'Scheduled departures': 'Salidas programadas',
  'Departures, live where said': 'Salidas, en vivo donde se indica',
  'Wheelchair accessible': 'Accesible para sillas de ruedas',
  'Not wheelchair accessible': 'No accesible para sillas de ruedas',
  'to': 'a',
  'now': 'ahora',
  Cleared: 'Borrado',
  'Location permission denied. The map is unchanged.': 'Permiso de ubicación denegado. El mapa no cambia.',
  'Location is unavailable right now. The map is unchanged.': 'La ubicación no está disponible ahora. El mapa no cambia.',
  'Location is not available in this browser.': 'La ubicación no está disponible en este navegador.',
  'My location is off.': 'Mi ubicación está desactivada.',
  'Location denied, so this is from the map centre': 'Ubicación denegada, así que esto es desde el centro del mapa',
  'Location is off, so this is from the map centre': 'La ubicación está desactivada, así que esto es desde el centro del mapa',
  'You are shown as the blue dot.': 'Apareces como el punto azul.',

  // Key
  'How often buses come': 'Con qué frecuencia pasan los autobuses',
  'Along a street, all routes counted together. Thicker means more often.': 'A lo largo de una calle, todas las rutas juntas. Más grueso significa más frecuencia.',
  'Every 5 min or better': 'Cada 5 min o menos',
  'the busiest streets': 'las calles más concurridas',
  'Every 16 min or more': 'Cada 16 min o más',
  'Every 3 min or better': 'Cada 3 min o menos',
  'Every 4 to 5 min': 'Cada 4 a 5 min',
  'Every 6 to 10 min': 'Cada 6 a 10 min',
  'Every 11 to 15 min': 'Cada 11 a 15 min',
  'Every 16 to 30 min': 'Cada 16 a 30 min',
  'Every 31 min or more': 'Cada 31 min o más',
  'Light rail letter': 'Letra del tren ligero',
  'a circle: the light rail line’s letter, on its line. Smaller circles by a station’s name are the lines that stop there': 'un círculo: la letra de la línea de tren ligero, sobre su línea. Los círculos más pequeños junto al nombre de una estación son las líneas que paran allí',
  'Commuter rail letter': 'Letra del tren de cercanías',
  'a rounded square: the commuter rail line’s letter, on its line. Smaller squares by a station’s name are the lines that stop there': 'un cuadrado redondeado: la letra de la línea de tren de cercanías, sobre su línea. Los cuadrados más pequeños junto al nombre de una estación son las líneas que paran allí',
  'Letter bubble': 'Burbuja de letra',
  'the train line’s letter, on its line. Smaller bubbles by a station’s name are the lines that stop there': 'la letra de la línea de tren, sobre su línea. Las burbujas más pequeñas junto al nombre de una estación son las líneas que paran allí',
  Trains: 'Trenes',
  Train: 'Tren',
  'Train line': 'Línea de tren',
  'a solid line in the line’s colour': 'una línea continua del color de la línea',
  'Train station': 'Estación de tren',
  'a white tick across its lines, or a dot where one line stops': 'una marca blanca que cruza sus líneas, o un punto donde para una línea',
  'More bus marks': 'Más marcas de autobús',
  'Bright dashes down a bus line': 'Guiones brillantes a lo largo de una línea de autobús',
  'an express or airport bus that runs often, over its solid line — the dashes end where that bus thins out': 'un autobús exprés o al aeropuerto que pasa seguido, sobre su línea continua: los guiones terminan donde ese autobús se reduce',
  'Express bus': 'Autobús exprés',
  'rose line; the slanted shield along it carries its name': 'línea rosa; el escudo inclinado a lo largo lleva su nombre',
  'Airport bus': 'Autobús al aeropuerto',
  'indigo line with a small plane along it': 'línea añil con un avión pequeño a lo largo',
  'Numbers beside a street': 'Números junto a una calle',
  'the bus routes that run on that street': 'las rutas de autobús que pasan por esa calle',
  'Bus station hall': 'Sala de una estación de autobuses',
  'Bus station': 'Estación de autobuses',
  'a grey hall a bus station sits in': 'una sala gris donde está una estación de autobuses',
  'Lettered stop': 'Parada con letra',
  'a coloured letter square on a street, where a group of stops shares a corner — the small box lists which routes use each letter': 'un cuadro de letra de color en una calle, donde un grupo de paradas comparte una esquina — el recuadro pequeño indica qué rutas usan cada letra',
  Stops: 'Paradas',
  'a ring where a bus stops': 'un anillo donde para un autobús',
  'Buses that run only sometimes': 'Autobuses que solo pasan a veces',
  'Dashed or dotted wherever you are.': 'Con guiones o puntos en cualquier lugar.',
  'Dashed or dotted wherever you are. A street with no bus at this time is a faint hairline.': 'Con guiones o puntos en cualquier lugar. Una calle sin autobús a esta hora es una línea fina y tenue.',
  'A few trips at this time': 'Pocos viajes a esta hora',
  'buses only in the rush hours': 'autobuses solo en horas pico',
  'Other agencies’ buses': 'Autobuses de otras agencias',
  'Drawn like RTD’s buses of the same frequency, but run by another agency — not RTD.': 'Dibujados como los autobuses de RTD de la misma frecuencia, pero operados por otra agencia: no son de RTD.',

  // What's in view
  'In view': 'En pantalla',
  'No lines or stations here': 'No hay líneas ni estaciones aquí',
  'Rail lines': 'Líneas de tren',
  'Bus routes': 'Rutas de autobús',
  nothing: 'nada',
  station: 'estación',
  stations: 'estaciones',
  stop: 'parada',
  stops: 'paradas',
  'rail line': 'línea de tren',
  'rail lines': 'líneas de tren',
  'bus route': 'ruta de autobús',
  'bus routes': 'rutas de autobús',

  // Live and Go
  'You’re offline.': 'Estás sin conexión.',
  'You’re offline. The map will fill in when you reconnect.': 'Estás sin conexión. El mapa se completará cuando vuelvas a conectarte.',
  'The map can’t load right now. Retrying…': 'El mapa no se puede cargar ahora. Reintentando…',
  'You’re offline. Showing the last positions.': 'Estás sin conexión. Se muestran las últimas posiciones.',
  'Loading live positions…': 'Cargando posiciones en vivo…',
  'Live positions aren’t loading right now. Try Live again.': 'Las posiciones en vivo no se cargan ahora. Prueba En vivo otra vez.',
  'Live positions aren’t loading right now.': 'Las posiciones en vivo no se cargan ahora.',
  'Live positions aren’t loading. Showing the last positions.': 'Las posiciones en vivo no se cargan. Se muestran las últimas posiciones.',
  'Live needs a newer version of this page. Reload to get it.': 'En vivo necesita una versión más reciente de esta página. Recarga para obtenerla.',
  'A newer map is ready. Reload': 'Hay un mapa más reciente. Recargar',
  'Live positions can’t be drawn right now. Try Live again.': 'Las posiciones en vivo no se pueden dibujar ahora. Prueba En vivo otra vez.',
  'Live alerts aren’t loading right now. Positions are unaffected.': 'Las alertas en vivo no se cargan ahora. Las posiciones no se ven afectadas.',
  'No live positions reported right now.': 'No hay posiciones en vivo reportadas ahora.',
  'No more trips today': 'No hay más viajes hoy',
  'Not running now': 'No funciona ahora',
  'Zoom in to see the trains.': 'Acerca el mapa para ver los trenes.',
  'Trains are on the map. Zoom in for buses.': 'Los trenes están en el mapa. Acerca el mapa para ver los autobuses.',
  'Go: finding what is heading your way…': 'Ir: buscando qué viene hacia ti…',
  'Go can’t read the stop list right now. Tap Go to try again.': 'Ir no puede leer la lista de paradas ahora. Toca Ir para reintentar.',
  'Go couldn’t start. Tap Go to try again.': 'Ir no pudo iniciarse. Toca Ir para reintentar.',
  'Nothing is heading this way right now': 'Ahora mismo no viene nada hacia aquí',
  'Coming toward you': 'Vienen hacia ti',
  'Coming toward the map centre': 'Vienen hacia el centro del mapa',
  'Around you': 'A tu alrededor',
  'From here (map centre)': 'Desde aquí (centro del mapa)',
  'nothing heading this way': 'nada viene hacia aquí',
  'Nearest stop': 'Parada más cercana',
  'Northbound': 'Hacia el norte',
  'Eastbound': 'Hacia el este',
  'Southbound': 'Hacia el sur',
  'Westbound': 'Hacia el oeste',
  'Service alert': 'Alerta de servicio',
  'Alert details': 'Detalles de la alerta',
  'RTD alert': 'Alerta de RTD',

  // Departures, route and vehicle cards
  'Alerts': 'Alertas',
  'Vehicles now': 'Vehículos ahora',
  'next stop': 'próxima parada',
  'Next stop': 'Próxima parada',
  'On time': 'A tiempo',
  'Empty': 'Vacío',
  'Many seats available': 'Muchos asientos disponibles',
  'Few seats available': 'Pocos asientos disponibles',
  'Standing room only': 'Solo de pie',
  'Crushed standing room only': 'Apretado, solo de pie',
  'Full': 'Lleno',
  'Not accepting passengers': 'No acepta pasajeros',
  ', live': ', en vivo',
  'Last trip tonight:': 'Último viaje esta noche:',
  'after midnight': 'después de medianoche',
  'none left today': 'no quedan hoy',

  // Key time chooser
  'Time of service shown': 'Horario de servicio mostrado',
  'Weekday daytime': 'Entre semana de día',
  'Weekday evenings': 'Entre semana por la noche',
  'next 90 minutes': 'próximos 90 minutos',

  // Startup failures
  'Your browser is too old to run this map. Update your device, or open the map on a newer one.': 'Tu navegador es demasiado antiguo para este mapa. Actualiza tu dispositivo o abre el mapa en uno más nuevo.',
  'The map couldn’t load. Reload the page to try again.': 'El mapa no pudo cargarse. Recarga la página para intentarlo de nuevo.',
  'This map needs WebGL (graphics acceleration), and this browser couldn’t provide it, so the map cannot draw here. Reloading will not fix that — try turning on hardware acceleration in your browser settings, updating your browser, or opening the map in another browser. RTD’s schedules are at': 'Este mapa necesita WebGL (aceleración gráfica), y este navegador no pudo proporcionarlo, así que el mapa no puede dibujarse aquí. Recargar no lo arreglará: prueba a activar la aceleración de hardware en los ajustes del navegador, actualizar el navegador o abrir el mapa en otro navegador. Los horarios de RTD están en',
  'rtd-denver.com': 'rtd-denver.com',

  // Load details (the small details button)
  'Details': 'Detalles',
  'Load details': 'Detalles de carga',
  'The last loads on this device. Nothing leaves it unless you share it.': 'Las últimas cargas en este dispositivo. Nada sale de él a menos que lo compartas.',
  'Press Enter for load details': 'Pulsa Intro para ver los detalles de carga',
  Share: 'Compartir',
  Copy: 'Copiar',
  'Copy failed': 'No se pudo copiar',
  Copied: 'Copiado',
  'Load timing (ms from tap)': 'Tiempo de carga (ms desde el toque)',
  'Copied.': 'Copiado.',
  'Couldn’t copy. Select the text above and copy it.': 'No se pudo copiar. Selecciona el texto de arriba y cópialo.',
  'Sharing isn’t available here. Use Copy.': 'Compartir no está disponible aquí. Usa Copiar.',
  'Couldn’t share. Use Copy.': 'No se pudo compartir. Usa Copiar.',
  'RTD system map: load details': 'Mapa del sistema RTD: detalles de carga',
};

/** The Spanish dictionary, exported so the coverage test can check every entry. */
export const spanishStrings = SPANISH;

// Full sentences whose facts (a route, a stop, a number, a time) must survive the
// translation. Each is anchored, and its captured facts are translated no further,
// except a nested age or frequency that is itself interface wording.
const MONTH_ES = { January: 'enero', February: 'febrero', March: 'marzo', April: 'abril', May: 'mayo', June: 'junio', July: 'julio', August: 'agosto', September: 'septiembre', October: 'octubre', November: 'noviembre', December: 'diciembre' };
const dateEs = (text) => {
  const m = /^([A-Za-z]+) (\d{1,2}), (\d{4})$/.exec(String(text));
  return m ? `${m[2]} de ${MONTH_ES[m[1]] ?? m[1]} de ${m[3]}` : text;
};
const PATTERNS = [
  [/^Every (\d+) min now$/, (m) => `Cada ${m[1]} min ahora`],
  [/^Every (\d+) min or better$/, (m) => `Cada ${m[1]} min o menos`],
  [/^Every (\d+) min or more$/, (m) => `Cada ${m[1]} min o más`],
  [/^Every (\d+) to (\d+) min$/, (m) => `Cada ${m[1]} a ${m[2]} min`],
  [/^Every (\d+) min at rush hours$/, (m) => `Cada ${m[1]} min en horas pico`],
  [/^Every (\d+) min in the morning peak$/, (m) => `Cada ${m[1]} min en hora pico de la mañana`],
  [/^Every (\d+) min in the afternoon peak$/, (m) => `Cada ${m[1]} min en hora pico de la tarde`],
  [/^Every (\d+) min in the evening$/, (m) => `Cada ${m[1]} min por la noche`],
  [/^(\d+) trips a day$/, (m) => `${m[1]} viajes al día`],
  [/^Every (\d+) min$/, (m) => `Cada ${m[1]} min`],
  [/^A bus about every (\d+) minutes on this street, weekday midday$/, (m) => `Un autobús aproximadamente cada ${m[1]} minutos en esta calle, a mediodía entre semana`],
  [/^Not running now, starts tomorrow at (.+)$/, (m) => `No funciona ahora, empieza mañana a las ${m[1]}`],
  [/^Not running now, starts (Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday) at (.+)$/, (m) => `No funciona ahora, empieza el ${translateCore(m[1]).toLowerCase()} a las ${m[2]}`],
  [/^Not running now, starts in (\d+) days at (.+)$/, (m) => `No funciona ahora, empieza en ${m[1]} días a las ${m[2]}`],
  [/^Not running now, starts (.+)$/, (m) => `No funciona ahora, empieza a las ${m[1]}`],
  [/^Live, (.+)$/, (m) => `En vivo, ${translateCore(m[1])}`],
  [/^Showing (.+)$/, (m) => `Mostrando ${translateCore(m[1])}`],
  [/^Show (.+)$/, (m) => `Mostrar ${translateCore(m[1])}`],
  [/^Weekday evenings, (.+)$/, (m) => `Entre semana por la noche, ${translateCore(m[1])}`],
  [/^every (\d+) min$/, (m) => `cada ${m[1]} min`],
  [/^and (\d+) more$/, (m) => `y ${m[1]} más`],
  [/^Last trip tonight: route (.+) to (.+) at (.+?)(, after midnight)?$/, (m) => `Último viaje esta noche: ruta ${m[1]} a ${m[2]} a las ${m[3]}${m[4] ? ', después de medianoche' : ''}`],
  [/^Alerts: (.+)$/, (m) => `Alertas: ${m[1]}`],
  [/^(.+) service, operated by (.+) — not RTD$/, (m) => `Servicio de ${m[1]}, operado por ${m[2]} — no es RTD`],
  [/^operated by (.+)$/, (m) => `operado por ${m[1]}`],
  [/^The (.+) on the (.+)’s site$/, (m) => `El ${m[1]} en el sitio de ${m[2]}`],
  [/^(\d+) min late$/, (m) => `${m[1]} min tarde`],
  [/^(\d+) min early$/, (m) => `${m[1]} min antes`],
  [/^Live positions last updated (.+)\. Waiting for an update\.$/, (m) => `Posiciones en vivo actualizadas por última vez ${translateCore(m[1])}. Esperando una actualización.`],
  [/^(\d+) min ago$/, (m) => `hace ${m[1]} min`],
  [/^(\d+) hr ago$/, (m) => `hace ${m[1]} h`],
  [/^just now$/, () => 'ahora mismo'],
  [/^over a day ago$/, () => 'hace más de un día'],
  [/^Sheet (\d+) of (\d+)$/, (m) => `Hoja ${m[1]} de ${m[2]}`],
  [/^Zoom (.+)$/, (m) => `Zoom ${m[1]}`],
  [/^Route (.+) shown, the rest faded$/, (m) => `Ruta ${m[1]} resaltada, el resto atenuado`],
  [/^([A-Z0-9]+) Line shown, the rest faded$/, (m) => `Línea ${m[1]} resaltada, el resto atenuado`],
  [/^([A-Z0-9]+) Line, (.+) to (.+), (.+)$/, (m) => `Línea ${m[1]}, ${m[2]} a ${m[3]}, ${translateCore(m[4])}`],
  [/^Route (\S+), (.+), (.+)$/, (m) => `Ruta ${m[1]}, ${m[2]}, ${translateCore(m[3])}`],
  [/^(.+), Rail station(, .+)?$/, (m) => `${m[1]}, Estación de tren${m[2] ? `, ${translateCore(m[2].slice(2))}` : ''}`],
  [/^(.+), Nearest to (.+), Stop (\S+)(, .+)?$/, (m) => `${m[1]}, Más cercana a ${m[2].replace(/\band\b/g, 'y')}, Parada ${m[3]}${m[4] ? `, ${translateCore(m[4].slice(2))}` : ''}`],
  [/^Nearest to (.+?) · Stop (\S+)(?: · (.+))?$/, (m) => `Más cercana a ${m[1].replace(/\band\b/g, 'y')} · Parada ${m[2]}${m[3] ? ` · ${translateCore(m[3])}` : ''}`],
  [/^(.+), Stop (\S+)(, .+)?$/, (m) => `${m[1]}, Parada ${m[2]}${m[3] ? `, ${translateCore(m[3].slice(2))}` : ''}`],
  [/^(.+), (Park-n-Ride|Transit center), (.+)$/, (m) => `${m[1]}, ${translateCore(m[2])}, ${translateCore(m[3])}`],
  [/^(.+), Landmark, (.+)$/, (m) => `${m[1]}, Punto de referencia, ${m[2]}`],
  [/^(.+), Landmark$/, (m) => `${m[1]}, Punto de referencia`],
  [/^(.+) to (.+) · (.+)$/, (m) => `${m[1]} a ${m[2]} · ${translateCore(m[3])}`],
  [/^(.+)\. Rail station\. (\d+) routes$/, (m) => `${m[1]}. Estación de tren. ${m[2]} rutas`],
  [/^Route (.+)$/, (m) => `Ruta ${m[1]}`],
  [/^([A-Z0-9]+) Line$/, (m) => `Línea ${m[1]}`],
  [/^(.+) and (.+) Lines$/, (m) => `Líneas ${m[1]} y ${m[2]}`],
  [/^(.+) Lines$/, (m) => `Líneas ${m[1]}`],
  [/^Stop (.+)$/, (m) => `Parada ${m[1]}`],
  [/^Bus stop (.+) · (Northbound|Eastbound|Southbound|Westbound)$/, (m) => `Parada de autobús ${m[1]} · ${translateCore(m[2])}`],
  [/^Bus stop (.+)$/, (m) => `Parada de autobús ${m[1]}`],
  [/^Rail station · (.+)$/, (m) => `Estación de tren · ${translateCore(m[1])}`],
  [/^(\d+) parking spaces$/, (m) => `${m[1]} espacios de estacionamiento`],
  [/^(\d+) results$/, (m) => `${m[1]} resultados`],
  [/^(\d+) result$/, (m) => `${m[1]} resultado`],
  [/^No results for (.+)$/, (m) => `Sin resultados para ${m[1]}`],
  [/^Nothing matches “(.+)”\. Try a route number, a station, a place or a stop\.$/, (m) => `Nada coincide con “${m[1]}”. Prueba con un número de ruta, una estación, un lugar o una parada.`],
  [/^No stop at “(.+)”\. Try one street on its own\.$/, (m) => `No hay parada en “${m[1]}”. Prueba con una sola calle.`],
  [/^weekdays(, .+)?$/, (m) => `Entre semana${m[1] ? `, ${translateCore(m[1].slice(2))}` : ''}`],
  [/^Weekdays, (.+)$/, (m) => `Entre semana, ${translateCore(m[1])}`],
  [/^Saturday, (.+)$/, (m) => `Sábado, ${translateCore(m[1])}`],
  [/^Sunday, (.+)$/, (m) => `Domingo, ${translateCore(m[1])}`],
  [/^Sunday · holiday(?:, (.+))?$/, (m) => `Domingo · día festivo${m[1] ? `, ${translateCore(m[1])}` : ''}`],
  [/^(\d{1,2}(?::\d{2})?(?:[ap]m)?) to (\d{1,2}(?::\d{2})?[ap]m)$/, (m) => `${m[1]} a ${m[2]}`],
  [/^First trip (.+), last (.+) on weekdays$/, (m) => `Primer viaje ${m[1]}, último ${m[2]} entre semana`],
  [/^No departures in the next (\d+) hours$/, (m) => `No hay salidas en las próximas ${m[1]} horas`],
  [/^No departures in the next (\d+) hours, next trip at (.+)$/, (m) => `No hay salidas en las próximas ${m[1]} horas, próximo viaje a las ${m[2]}`],
  [/^No departures in the next (\d+) hours\. Next trip (.+)$/, (m) => `No hay salidas en las próximas ${m[1]} horas. Próximo viaje ${m[2]}`],
  [/^The schedule may be out of date: this map’s timetable runs through (.+)\. Check RTD’s site for current times\.?$/, (m) => `El horario puede estar desactualizado: el horario de este mapa llega hasta el ${dateEs(m[1])}. Consulta los horarios actuales en el sitio de RTD.`],
  [/^and (\d+) more (?:route|routes) in the next (\d+) hours$/, (m) => `y ${m[1]} ${Number(m[1]) === 1 ? 'ruta más' : 'rutas más'} en las próximas ${m[2]} horas`],
  [/^Next departures( · (.+))?, (live|scheduled)$/, (m) => `Próximas salidas${m[1] ? ` · ${m[2]}` : ''}, ${translateCore(m[3])}`],
  [/^(\d+) heading this way$/, (m) => `${m[1]} ${Number(m[1]) === 1 ? 'viene' : 'vienen'} hacia aquí`],
  [/^\+(\d+) more heading this way$/, (m) => `+${m[1]} más vienen hacia aquí`],
  [/^Nearest stop: (.+) · (.+)$/, (m) => `Parada más cercana: ${m[1]} · ${m[2]}`],
  [/^(\d+) alerts nearby$/, (m) => `${m[1]} alertas cerca`],
  [/^1 alert nearby$/, () => '1 alerta cerca'],
  [/^Around you$/i, () => 'A tu alrededor'],
  [/^From here \(map centre\)$/i, () => 'Desde aquí (centro del mapa)'],
  [/^Coming toward you$/i, () => 'Vienen hacia ti'],
  [/^Coming toward the map centre$/i, () => 'Vienen hacia el centro del mapa'],
  [/^Nothing is heading this way right now$/i, () => 'Ahora mismo no viene nada hacia aquí'],
  [/^nothing heading this way$/i, () => 'nada viene hacia aquí'],
  [/^In view: (.+)$/, (m) => `En pantalla: ${translateCounts(m[1])}`],
  [/^(\d+) stations?$/, (m) => `${m[1]} ${Number(m[1]) === 1 ? 'estación' : 'estaciones'}`],
  [/^(\d+) stops?$/, (m) => `${m[1]} ${Number(m[1]) === 1 ? 'parada' : 'paradas'}`],
  [/^(\d+) rail lines?$/, (m) => `${m[1]} ${Number(m[1]) === 1 ? 'línea de tren' : 'líneas de tren'}`],
  [/^(\d+) bus routes?$/, (m) => `${m[1]} ${Number(m[1]) === 1 ? 'ruta de autobús' : 'rutas de autobús'}`],
  [/^Scheduled departures: (.+)\. And (\d+) more$/, (m) => `Salidas programadas: ${translateSaid(m[1])}. Y ${m[2]} más`],
  [/^Departures, live where said: (.+)\. And (\d+) more$/, (m) => `Salidas, en vivo donde se indica: ${translateSaid(m[1])}. Y ${m[2]} más`],
  [/^Scheduled departures: (.+)$/, (m) => `Salidas programadas: ${translateSaid(m[1])}`],
  [/^Departures, live where said: (.+)$/, (m) => `Salidas, en vivo donde se indica: ${translateSaid(m[1])}`],
  [/^Route (.+) to (.+)$/, (m) => `Ruta ${m[1]} a ${m[2]}`],
];

// A few fragments recur inside otherwise data-bearing sentences. They are the
// page's own words, not RTD's, so they are safe to replace wherever they appear.
const FRAGMENTS = [
  [/\bNorthbound\b/g, 'Hacia el norte'],
  [/\bEastbound\b/g, 'Hacia el este'],
  [/\bSouthbound\b/g, 'Hacia el sur'],
  [/\bWestbound\b/g, 'Hacia el oeste'],
  [/\bNothing is heading this way right now\b/g, 'Ahora mismo no viene nada hacia aquí'],
  [/\bnothing heading this way\b/g, 'nada viene hacia aquí'],
  [/\bComing toward the map centre\b/g, 'Vienen hacia el centro del mapa'],
  [/\bComing toward you\b/g, 'Vienen hacia ti'],
  [/\bFrom here \(map centre\)/g, 'Desde aquí (centro del mapa)'],
  [/\bAround you\b/g, 'A tu alrededor'],
  [/\bmore heading this way\b/g, 'más vienen hacia aquí'],
  [/\bheading this way\b/g, 'vienen hacia aquí'],
  [/\bTrips end here\. Nothing boards at this stop\b/g, 'Los viajes terminan aquí. No se puede subir en esta parada'],
  [/\b([A-Z0-9]+) Line\b/g, 'Línea $1'],
  [/\bRail\b(?=\.)/g, 'Tren'],
  [/\bLine\b(?=\.)/g, 'Línea'],
  // Go's status line puts these sentences after " · " with the place, so the
  // whole string is not a dictionary key; the sentence itself still translates.
  [/\bLive positions aren’t loading\. Showing the last positions\b/g, 'Las posiciones en vivo no se cargan. Se muestran las últimas posiciones'],
  [/\bLive positions aren’t loading right now\b/g, 'Las posiciones en vivo no se cargan ahora'],
  [/\bLive positions last updated (.+)$/g, (m) => `Posiciones en vivo actualizadas por última vez ${translateCore(m[1])}`],
  [/\bLoading live positions…/g, 'Cargando posiciones en vivo…'],
  [/\bYou’re offline\. Showing the last positions\b/g, 'Estás sin conexión. Se muestran las últimas posiciones'],
  [/\bYou’re offline\b/g, 'Estás sin conexión'],
  [/\b(\d+) alerts nearby\b/g, (m) => `${m[1]} alertas cerca`],
  [/\b1 alert nearby\b/g, '1 alerta cerca'],
  [/\bNearest stop\b/g, 'Parada más cercana'],
  [/\bNearest station\b/g, 'Estación más cercana'],
  [/\bRoutes at stops within a five-minute walk\b/g, 'Rutas en paradas a cinco minutos a pie'],
  [/\bshown, the rest faded\b/g, 'resaltada, el resto atenuado'],
  [/\bFirst trip (\d{1,2}(?::\d{2})?[ap]m)\b/g, 'Primer viaje $1'],
  [/\blast (\d{1,2}(?::\d{2})?[ap]m) on weekdays\b/g, 'último $1 entre semana'],
  [/\bweekdays\b/g, 'entre semana'],
  [/\bWeekdays\b/g, 'Entre semana'],
  [/\bSaturday\b/g, 'Sábado'],
  [/\bSunday\b/g, 'Domingo'],
  [/\b(\d{1,2}(?::\d{2})?(?:[ap]m)?) to (\d{1,2}(?::\d{2})?[ap]m)\b/g, '$1 a $2'],
  [/\bRail station\b/g, 'Estación de tren'],
  [/\bLast trip tonight\b/g, 'Último viaje esta noche'],
  [/\bevery (\d+) min\b/g, (m) => `cada ${m[1]} min`],
  [/, live\b/g, ', en vivo'],
  [/\bBus stop\b/g, 'Parada de autobús'],
  [/\bNext stop\b/g, 'Próxima parada'],
  [/\bnext stop\b/g, 'próxima parada'],
  [/\b(\d+) min late\b/g, (m) => `${m[1]} min tarde`],
  [/\b(\d+) min early\b/g, (m) => `${m[1]} min antes`],
  [/\bOn time\b/g, 'A tiempo'],
  [/\bMany seats available\b/g, 'Muchos asientos disponibles'],
  [/\bFew seats available\b/g, 'Pocos asientos disponibles'],
  [/\bCrushed standing room only\b/g, 'Apretado, solo de pie'],
  [/\bStanding room only\b/g, 'Solo de pie'],
  [/\bNot accepting passengers\b/g, 'No acepta pasajeros'],
  [/\bEmpty\b/g, 'Vacío'],
  [/\bFull\b/g, 'Lleno'],
  [/\bafter midnight\b/g, 'después de medianoche'],
  [/\bnone left today\b/g, 'no quedan hoy'],
  [/\bRoute\b(?=\.)/g, 'Ruta'],
  [/\bBus\b(?=\.)/g, 'Autobús'],
  [/\buncommitted\b/g, 'sin confirmar'],
  [/\best\./g, 'aprox.'],
  [/\bNow\b/g, 'Ahora'],
  [/\bEvery (\d+) min now\b/g, (m) => `Cada ${m[1]} min ahora`],
  [/\bEvery (\d+) min at rush hours\b/g, (m) => `Cada ${m[1]} min en horas pico`],
  [/\bEvery (\d+) min in the morning peak\b/g, (m) => `Cada ${m[1]} min en hora pico de la mañana`],
  [/\bEvery (\d+) min in the afternoon peak\b/g, (m) => `Cada ${m[1]} min en hora pico de la tarde`],
  [/\bEvery (\d+) min in the evening\b/g, (m) => `Cada ${m[1]} min por la noche`],
  [/\b(\d+) trips a day\b/g, (m) => `${m[1]} viajes al día`],
  [/\bEvery (\d+) min\b/g, (m) => `Cada ${m[1]} min`],
  [/\bRoute (\S+)\b/g, 'Ruta $1'],
  [/\bmore routes? in the next\b/g, 'rutas más en las próximas'],
  [/\bmore route in the next\b/g, 'ruta más en las próximas'],
  [/^Routes$/, 'Rutas'],
  [/^Stations$/, 'Estaciones'],
  [/^Stops$/, 'Paradas'],
  [/^Rail lines$/, 'Líneas de tren'],
  [/^Bus routes$/, 'Rutas de autobús'],
  [/^Next departures\b/, 'Próximas salidas'],
  [/^Live\b/, 'En vivo'],
  [/^Go\b/, 'Ir'],
  [/^Key\b/, 'Clave'],
  [/^Network\b/, 'Red'],
  [/^Scheduled\b/, 'Programado'],
  [/^live$/, 'en vivo'],
  [/^scheduled$/, 'programado'],
  [/^live\b/, 'en vivo'],
  [/^scheduled\b/, 'programado'],
  [/^just now$/, 'ahora mismo'],
  [/^over a day ago$/, 'hace más de un día'],
  [/^to\b/, 'a'],
  // Load details (developer diagnostics, translated as one block).
  [/\bRTD system map: load details\b/g, 'Mapa del sistema RTD: detalles de carga'],
  [/\bNo loads recorded on this device yet\./g, 'Todavía no hay cargas registradas en este dispositivo.'],
  [/^Marks:\s*(.+)$/gm, (m) => `Marcas: ${m[1].replace(/\bmain\b/g, 'principal').replace(/\bmap-made\b/g, 'mapa creado').replace(/\bload\b/g, 'carga').replace(/\bidle\b/g, 'inactivo')}`],
  [/\bLast load\b/g, 'Última carga'],
  [/\bLoad (\d+) back\b/g, (m) => `Carga ${m[1]} atrás`],
  [/\(first visit\)/g, '(primera visita)'],
  [/\(return visit\)/g, '(visita recurrente)'],
  [/\bunknown time\b/g, 'hora desconocida'],
  [/\bMap ready\b/g, 'Mapa listo'],
  [/\bFirst paint\b/g, 'Primer pintado'],
  [/\bpage arrived\b/g, 'página recibida'],
  [/\bparsed\b/g, 'analizada'],
  [/\bfirst sheet drawn\b/g, 'primera hoja dibujada'],
  [/\bmap idle\b/g, 'mapa inactivo'],
  [/\bSlowest requests \(start\u2013end ms, KB\):/g, 'Solicitudes más lentas (inicio–fin ms, KB):'],
  [/\bRequests\b/g, 'Solicitudes'],
  [/\bStart\b/g, 'Inicio'],
  [/\bservice worker reached\b/g, 'service worker alcanzado'],
  [/\brequest left\b/g, 'solicitud enviada'],
  [/\bfirst byte\b/g, 'primer byte'],
  [/\bhidden before ready\b/g, 'oculto antes de estar listo'],
  [/\bfrom saved copy\b/g, 'desde copia guardada'],
  [/\btype unknown\b/g, 'tipo desconocido'],
  [/\bnavigate\b/g, 'navegación'],
  [/\breload\b/g, 'recarga'],
  [/\bback_forward\b/g, 'atrás/adelante'],
  [/\bprerender\b/g, 'prerrender'],
  [/\bConnection\b/g, 'Conexión'],
  [/\bround trip\b/g, 'ida y vuelta'],
  [/\bdata saver on\b/g, 'ahorro de datos activado'],
  [/\bnot reported\b/g, 'no informado'],
  [/\bScreen\b/g, 'Pantalla'],
  [/\blight theme\b/g, 'tema claro'],
  [/\bdark theme\b/g, 'tema oscuro'],
  [/\bBuild\b/g, 'Compilación'],
  [/\bunknown\b/g, 'desconocido'],
];

const mapTitles = {
  en: "Map of RTD bus and rail service. Tap a line, a station or a stop to hear what it is, or use the next button, List what's in view",
  es: 'Mapa del sistema de autobús y tren de RTD. Toca una línea, una estación o una parada para saber qué es, o usa el botón siguiente, Ver qué hay en pantalla',
};

const supported = (tag) => /^es(?:-|$)/i.test(String(tag ?? ''));

export function detectLanguage(tag) {
  return supported(tag) ? 'es' : 'en';
}

let language = detectLanguage(
  globalThis.document?.documentElement?.dataset?.lang
  ?? globalThis.document?.documentElement?.lang
  ?? globalThis.navigator?.languages?.[0]
  ?? globalThis.navigator?.language,
);

export const getLanguage = () => language;

export function setLanguage(tag) {
  language = detectLanguage(tag);
  return language;
}

function translateCounts(text) {
  const parts = String(text).split(', ');
  const out = parts.map((part) => {
    const m = /^(\d+) (stations?|stops?|rail lines?|bus routes?)$/.exec(part);
    if (!m) return translateCore(part);
    const n = Number(m[1]);
    const words = { station: ['estación', 'estaciones'], stop: ['parada', 'paradas'], 'rail line': ['línea de tren', 'líneas de tren'], 'bus route': ['ruta de autobús', 'rutas de autobús'] };
    const one = m[2].replace(/s$/, '');
    return `${n} ${n === 1 ? words[one][0] : words[one][1]}`;
  });
  return out.join(', ');
}

function translateSaid(text) {
  return String(text)
    .replace(/\bRoute (\S+) to\b/g, 'Ruta $1 a')
    .replace(/\bin (\d+) minutes?\b/g, (_, n) => `en ${n} ${Number(n) === 1 ? 'minuto' : 'minutos'}`)
    .replace(/\b(\d+) minutes?\b/g, (_, n) => `${n} ${Number(n) === 1 ? 'minuto' : 'minutos'}`)
    .replace(/\bnow\b/g, 'ahora')
    .replace(/\band\b/g, 'y');
}

function translateCore(key) {
  if (SPANISH[key] !== undefined) return SPANISH[key];
  for (const [re, replacement] of PATTERNS) {
    const m = re.exec(key);
    if (m) return typeof replacement === 'function' ? replacement(m) : key.replace(re, replacement);
  }
  let out = key;
  for (const [re, replacement] of FRAGMENTS) {
    re.lastIndex = 0;
    out = out.replace(re, typeof replacement === 'function' ? (...args) => replacement(args) : replacement);
  }
  return out;
}

/** `text` in `lang`, preserving the whitespace around it that lays out the page. */
export function translateString(lang, text) {
  if (text === undefined) { text = lang; lang = language; }
  const original = String(text ?? '');
  if (detectLanguage(lang) !== 'es') return original;
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(original);
  if (!m || !m[2]) return original;
  const translated = translateCore(m[2]);
  return translated === m[2] ? original : `${m[1]}${translated}${m[3]}`;
}

/** Translate each part of a split visual line, keeping each part's whitespace. */
export function translateParts(lang, ...parts) {
  return parts.map((text) => translateString(lang, text));
}

/** MapLibre's own words (its canvas title), in `lang`. */
export function mapLocale(lang = language) {
  return { 'Map.Title': mapTitles[detectLanguage(lang)] };
}

const ATTRIBUTES = ['title', 'placeholder', 'aria-label', 'aria-description', 'alt', 'content'];
const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'CODE', 'PRE']);
const skipped = (el) => !el || SKIP.has(el.tagName) || el.closest?.('[translate="no"], .notranslate') != null;

function translateTextNode(node) {
  if (!node?.data || skipped(node.parentElement)) return;
  const next = translateString(language, node.data);
  if (next !== node.data) node.data = next;
}

function translateAttributes(element) {
  if (!element?.getAttribute || skipped(element)) return;
  for (const name of ATTRIBUTES) {
    const value = element.getAttribute(name);
    if (!value) continue;
    const next = translateString(language, value);
    if (next !== value) element.setAttribute(name, next);
  }
}

function translateElement(element) {
  if (element?.nodeType === 3) { translateTextNode(element); return; }
  if (element?.nodeType !== 1 || skipped(element)) return;
  translateAttributes(element);
  if (!element.childNodes?.length) return;
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === 3) { translateTextNode(node); continue; }
    translateAttributes(node);
  }
}

let watching = false;

/**
 * Translate the page now and keep translating what the map draws later. Safe to
 * call more than once; only the first call starts the observer.
 */
export function installLanguage() {
  if (typeof document === 'undefined') return language;
  if (!watching) {
    language = detectLanguage(document.documentElement.dataset.lang ?? navigator.languages?.[0] ?? navigator.language);
    document.documentElement.lang = language;
    document.documentElement.dataset.lang = language;
    if (language === 'es') {
      translateElement(document.documentElement);
      const observer = new MutationObserver((records) => {
        for (const record of records) {
          if (record.type === 'characterData') translateTextNode(record.target);
          else if (record.type === 'attributes') translateAttributes(record.target);
          else for (const node of record.addedNodes) {
            if (node.nodeType === 3) translateTextNode(node);
            else if (node.nodeType === 1) translateElement(node);
          }
        }
      });
      observer.observe(document.documentElement, {
        childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES,
      });
    }
    watching = true;
  }
  return language;
}
