# Plan de implementación de la prueba de carga (JoseOrtega8)

Plan individual que complementa el plan del equipo (`docs/entrega-u2/06-plan-implementacion-k6.md`,
PR #103), que define la herramienta, la instalación y el script `jri-prueba.js`. Este
documento agrega mi prueba con la nomenclatura `iniciales+prueba.js`.

## 1. Herramienta

**k6**, igual que el equipo: los scripts están en JavaScript, mantiene sesión y token CSRF
(cosa que `ab` no puede) y sus umbrales devuelven el código de salida 99, así que sirven
de compuerta en el pipeline.

## 2. Instalación (Linux)

```bash
sudo gpg -k
sudo gpg --no-default-keyring --keyring /usr/share/keyrings/k6-archive-keyring.gpg \
    --keyserver hkp://keyserver.ubuntu.com:80 \
    --recv-keys C5AD17C747E3415A3642D57D77C6C491D6AC1D69
echo "deb [signed-by=/usr/share/keyrings/k6-archive-keyring.gpg] https://dl.k6.io/deb stable main" \
    | sudo tee /etc/apt/sources.list.d/k6.list
sudo apt-get update
sudo apt-get install -y k6
k6 version        # verificado: k6 v2.3.0
```

## 3. Endpoint elegido

| Endpoint | Método | Autenticación | Por qué |
|---|---|---|---|
| `/dashboard/data` | GET | Sí, rol admin | Lo carga el panel del administrador cada vez que se abre. Lo optimicé con `DashboardStatsService` (caché de 120 s, PR #78, de 19 consultas a 1). La prueba comprueba si la mejora se sostiene con usuarios concurrentes |

El endpoint de paciente (`/patient/dashboard/data`) ya lo cubre `jri-prueba.js`; elegir el
de administrador evita duplicar la prueba del equipo.

## 4. Diseño

| Parámetro | Valor | Por qué |
|---|---|---|
| Script | `tests/carga/jc-prueba.js` | Nomenclatura `iniciales+prueba.js` |
| Usuarios virtuales | 10 | El requisito pide más de 5 |
| Duración | 1 minuto | |
| Login | Una sola vez en `setup()` | `/login` está limitado a 5 intentos por minuto |
| Ritmo | Pausa de 12 s por VU | `/dashboard/data` tiene `throttle:60,1` por usuario y los VUs comparten un admin |
| Redirecciones | Desactivadas | Si la sesión falla, un 302 al login no debe contarse como un 200 válido |

## 5. Métricas que se recogen

- Propias: `duracion_dashboard_data` (Trend), `tasa_dashboard_json_valido` (Rate) y `respuestas_limitadas_429` (Counter).
- De k6: `http_req_duration` (avg, min, med, max, p90, p95 y p99), `http_req_failed`, `http_reqs`, `iterations`, `iteration_duration`, `vus`, `vus_max`, `checks`, `data_received` y `data_sent`.

## 6. Ejecución

```bash
php artisan db:seed            # crea admin@test.com
php artisan serve
export K6_PASSWORD='...'       # nunca en un archivo
k6 run tests/carga/jc-prueba.js
```

## 7. Criterios de aceptación

- [x] Más de 5 usuarios virtuales (10).
- [x] Al menos un endpoint.
- [x] `duracion_dashboard_data` p95 < 5000 ms.
- [x] Más del 99 % de las respuestas del dashboard en JSON válido, no la página de login.
- [x] Ninguna credencial en el repositorio.
- [x] Resultados commiteados en markdown (`resultados-k6.md`).
