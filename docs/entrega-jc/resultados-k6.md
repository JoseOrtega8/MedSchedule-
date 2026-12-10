# Resultados de la prueba de carga — Dashboard del administrador (JoseOrtega8)

## Endpoint probado

`GET /dashboard/data`: estadísticas del dashboard del administrador, cacheadas con
`DashboardStatsService` (`Cache::remember`, TTL de 120 s). Ver PR #78, donde se redujo
de 19 a 1 consulta por carga gracias al caché.

## Nivel de servicio acordado

p95 de la latencia por debajo de 5 segundos (5000 ms).

## Configuración de la prueba

| Parámetro | Valor | Por qué |
|---|---|---|
| Herramienta | k6 v2.3.0 | |
| Usuarios virtuales | **10** | El requisito pide más de 5 |
| Duración | 1 minuto | |
| Pausa por iteración | 12 s | `/dashboard/data` tiene `throttle:60,1` por usuario y los 10 VUs comparten un admin: el ritmo total se mantiene bajo 60 peticiones/min para medir el endpoint y no el limitador |
| Autenticación | Login único en `setup()` con el almacén de cookies de k6; la prueba aborta si el login no responde 302 fuera de `/login` | `/login` está limitado a 5 intentos/min |
| Redirecciones en el dashboard | Desactivadas (`redirects: 0`) | Una redirección al login no debe contarse como un 200 válido |
| Umbrales | `duracion_dashboard_data: p(95)<5000` y `tasa_dashboard_json_valido: rate>0.99` | El nivel de servicio y la garantía de que se midió el endpoint correcto |

```bash
php artisan db:seed
php artisan serve
export K6_PASSWORD='...'      # nunca en un archivo
k6 run tests/carga/jc-prueba.js
```

## Resultado

| Métrica | Valor |
|---|---|
| p95 `duracion_dashboard_data` | **191.6 ms** ✅ (umbral: < 5000 ms) |
| Respuestas JSON válidas | **100 %** (50 de 50) ✅ (umbral: > 99 %) |
| Promedio / mediana | 72.13 ms / 66.26 ms |
| Mínimo / máximo | 15.63 ms / 233.28 ms |
| p90 / p99 | 149.85 ms / 224.97 ms |
| Checks | 101 de 101 (100 %) |
| Peticiones HTTP | 52 (2 del login + 50 del dashboard), 0 fallidas |
| Respuestas 429 | 0 |
| Usuarios virtuales | 10 sostenidos |

```
✓ 'p(95)<5000' p(95)=191.6ms
✓ 'rate>0.99' rate=100.00%
```

## Evidencia

![Resultado de k6 con 10 usuarios virtuales: ambos umbrales cumplidos](evidencia/k6-dashboard-resultado.png)

## Corrección respecto a la primera corrida

La primera versión de este script (5 VUs, 30 s) reportó p95 = 539 ms y 100 % de respuestas
200, pero **no medía el dashboard**:

- Hubo 222 peticiones = 2 del login + 110 iteraciones × 2. Cada visita al dashboard
  producía dos peticiones.
- El check del login (302) falló y la única petición fallida fue el POST del login.

El login nunca funcionó: las cookies de la sesión se pasaban en un formato que el
parámetro `cookies` de k6 no acepta. Cada petición a `/dashboard/data` recibía un 302 hacia
`/login`, k6 seguía la redirección y obtenía un 200 con el HTML del login. La primera
corrida midió la página de login. Además, 5 VUs no cumplían el requisito de **más** de 5.

La versión actual corrige las dos cosas. Ahora las cuentas cuadran: 52 peticiones, una por
iteración, todas JSON.

## Conclusión

El endpoint cacheado cumple el nivel de servicio con margen amplio: un p95 de 191.6 ms,
**26 veces por debajo** del límite, con 10 usuarios virtuales concurrentes. La limitación es
el tamaño de la muestra (50 peticiones), impuesto por el limitador de 60 peticiones por
minuto por usuario. Para una muestra mayor habría que sembrar una cuenta de administrador
por usuario virtual.
