// Prueba de carga del autor (JoseOrtega8) para la unidad de pipeline/CI-CD de MedSchedule.
// Objetivo: medir el endpoint del dashboard de administrador (/dashboard/data),
// cacheado con DashboardStatsService (ver PR #78, Cache::remember TTL 120s).
//
// Nivel de servicio acordado: p95 de la latencia por debajo de 5 s.
//
// Uso:
//   php artisan serve                       # entorno levantado (o el entorno de liberacion)
//   export K6_PASSWORD='...'                 # password del admin de prueba, nunca en este archivo
//   k6 run tests/carga/jc-prueba.js
//
// Notas de diseno:
// 1. /login esta limitado a 5 intentos por minuto (throttle de Breeze). El login se
//    hace UNA sola vez en setup() y los VUs reutilizan esa sesion.
// 2. /dashboard/data esta en el grupo role:admin + throttle:60,1, es decir, 60
//    peticiones por minuto POR USUARIO. Como todos los VUs comparten un admin, el
//    ritmo total se fija por debajo de ese limite (10 VUs con pausa de 12 s, unas
//    50 peticiones por minuto). Asi se mide el endpoint y no el limitador. Si
//    aparece algun 429 se cuenta aparte en respuestas_limitadas_429.
// 3. Las peticiones al dashboard NO siguen redirecciones (redirects: 0). Si la
//    sesion no es valida, Laravel responde 302 hacia /login; siguiendo la
//    redireccion, k6 recibiria un 200 con el HTML del login y la prueba mediria
//    la pagina de login creyendo que mide el dashboard. Por eso tambien se
//    comprueba que la respuesta sea JSON.
import http from 'k6/http';
import { check, sleep, fail } from 'k6';
import { Trend, Rate, Counter } from 'k6/metrics';

const duracion_dashboard = new Trend('duracion_dashboard_data', true);
const tasa_json_valido = new Rate('tasa_dashboard_json_valido');
const respuestas_limitadas = new Counter('respuestas_limitadas_429');

const url_base = __ENV.URL_BASE || 'http://127.0.0.1:8000';
const email = __ENV.K6_EMAIL || 'admin@test.com';
const password = __ENV.K6_PASSWORD;

export const options = {
	vus: 10, // el requisito pide MAS de 5 usuarios virtuales
	duration: '1m',
	summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
	thresholds: {
		duracion_dashboard_data: ['p(95)<5000'], // nivel de servicio acordado
		tasa_dashboard_json_valido: ['rate>0.99'], // el dashboard debe devolver JSON, no el login
	},
};

// setup() corre una sola vez, antes de que arranquen los usuarios virtuales.
export function setup() {
	if (!password) {
		fail('Falta K6_PASSWORD. Ejecutar con: K6_PASSWORD=... k6 run tests/carga/jc-prueba.js');
	}

	// 1. GET /login: k6 guarda en su almacen de cookies la sesion y el XSRF-TOKEN.
	const paginaLogin = http.get(`${url_base}/login`);
	const match = paginaLogin.body.match(/name="_token" value="([^"]+)"/);
	if (paginaLogin.status !== 200 || !match) {
		fail(`No se pudo leer el formulario de login (status ${paginaLogin.status}).`);
	}

	// 2. POST /login. Las cookies del paso anterior las envia el almacen de k6
	//    automaticamente; no se pasan a mano.
	const respuestaLogin = http.post(
		`${url_base}/login`,
		{ email, password, _token: match[1] },
		{ redirects: 0 },
	);
	const destino = respuestaLogin.headers['Location'] || '';
	const loginCorrecto = respuestaLogin.status === 302 && !destino.includes('/login');
	check(respuestaLogin, { 'login correcto (302 fuera de /login)': () => loginCorrecto });
	if (!loginCorrecto) {
		fail(
			`Login fallido: status ${respuestaLogin.status}, destino "${destino}". ` +
				'Revisar que admin@test.com exista (php artisan db:seed) y que K6_PASSWORD sea correcta.',
		);
	}

	// 3. Se copian las cookies de sesion como { nombre: valor }, el formato que
	//    acepta el parametro cookies de cada peticion.
	const almacen = http.cookieJar().cookiesForURL(url_base);
	const cookies = {};
	for (const nombre of Object.keys(almacen)) {
		cookies[nombre] = almacen[nombre][0];
	}
	return { cookies };
}

// default() corre repetidamente, una vez por iteracion, para cada usuario virtual.
export default function (data) {
	const respuesta = http.get(`${url_base}/dashboard/data`, {
		cookies: data.cookies,
		redirects: 0,
		headers: { Accept: 'application/json' },
	});

	if (respuesta.status === 429) {
		respuestas_limitadas.add(1);
	} else {
		const esJson = String(respuesta.headers['Content-Type'] || '').includes('application/json');
		const valido = respuesta.status === 200 && esJson;
		tasa_json_valido.add(valido);
		check(respuesta, {
			'dashboard responde 200': (r) => r.status === 200,
			'dashboard devuelve JSON (no el login)': () => esJson,
		});
		if (valido) {
			duracion_dashboard.add(respuesta.timings.duration);
		}
	}

	sleep(12);
}
