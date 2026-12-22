import { readFile } from 'node:fs/promises';
const r = JSON.parse(await readFile(new URL('./results.json', import.meta.url)));
const seen = new Map();
for (const s of r.screens) for (const x of s.strings) {
  if (x.data) continue;
  if (!seen.has(x.text)) seen.set(x.text, new Set());
  seen.get(x.text).add(`${s.id}${x.attr ? ' ['+x.attr+']' : ''}${x.sr ? ' (sr)' : ''}`);
}
const spanish = /(?:[áéíóúñü¿¡]|\b(?:el|la|los|las|un|una|unos|unas|de|del|en|a|al|con|por|para|que|se|su|sus|no|es|son|está|están|más|min|ruta|rutas|parada|paradas|estación|estaciones|línea|líneas|hacia|ahora|cada|entre|semana|sábado|domingo|horas?|salidas?|viaje|viajes|autobús|autobuses|tren|trenes|servicio|calle|norte|sur|este|oeste|cargando|carga|buscar|mapa|modo|red|vivo|ir|clave|cerrar|detalles|compartir|copiar|próxim[ao]s?|últim[ao]|primer|día|noche|mañana|tarde|disponible|asientos?|accesible|sin|conexión|reintentar|página|navegador|ubicación|permiso|distrito|acercar|alejar|oscuro|claro|ubicación|pantalla|resultados?|lugar|centro|tránsito|punto|referencia|estacionamiento|espacios|alerta|alertas|vehículos?|próxima|tiempo|horario|frecuencia|marcas?|más|solo|también|aquí|allí|hoy|ayer))/i;
const out = [...seen].filter(([t]) => !spanish.test(t) && t.length > 1).map(([t, where]) => ({ text: t, where: [...where].slice(0,3) }));
console.log(JSON.stringify(out, null, 1));
console.error(`${out.length} of ${seen.size}`);
