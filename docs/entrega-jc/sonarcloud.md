# Análisis estático del PR #96 con SonarCloud

**Autor:** José Carlos Calles Ortega (`JoseOrtega8`)
**PR analizado:** [#96](https://github.com/JoseOrtega8/MedSchedule-/pull/96), rama `feat/josecarlos-sdd-terraform` (spec piloto de infraestructura con Terraform, entrega de la unidad 1)
**Fecha del análisis:** 2026-12-09
**Herramienta:** SonarQube Cloud (sonarcloud.io), plan Free, proyecto privado `JoseOrtega8_MedSchedule-`

---

## 1. Por qué SonarCloud y no el stack local

El primer intento fue levantar el stack local de SonarQube del equipo (`infra/sonarqube/docker-compose.yml`, PR de Ramón). No quedó operativo en mi máquina, y lo documento en lugar de omitirlo:

| Intento | Síntoma | Causa encontrada |
|---|---|---|
| 1 y 2 | El script esperó 40 intentos y SonarQube nunca respondió | Memoria justa: 5.6 GB de RAM y swap lleno. Se limitaron los heaps de Java (`SONAR_*_JAVAOPTS`) y se agregó swap |
| 3 | Elasticsearch sin shards disponibles | **Disco al 100 %**: Elasticsearch bloquea los índices al superar el 95 % de ocupación (*flood stage watermark*). Se liberó espacio hasta el 63 % |
| 4 | El proceso web terminó con `exit value 1` | La traza apuntaba a la capa de base de datos (`org.apache.ibatis`), no a Elasticsearch. No se resolvió |

En lugar de seguir depurando el stack local se pasó a SonarCloud, que ejecuta el servidor de análisis en la nube y solo requiere el escáner en la máquina. **El escáner es el mismo** (`sonarsource/sonar-scanner-cli`), así que el análisis del código es equivalente; lo que cambia es dónde vive el servidor y qué perfil de reglas aplica (ver sección 6).

## 2. Configuración

1. Inicio de sesión en sonarcloud.io con GitHub e importación del repositorio `JoseOrtega8/MedSchedule-` en la organización `joseortega8`, plan Free.
2. Definición de código nuevo: *Previous version*.
3. **Administration → Analysis Method → Automatic Analysis desactivado.** Con el análisis automático encendido, SonarCloud rechaza los análisis enviados desde un escáner.
4. Token personal generado en *My Account → Security*. El token se exporta como variable de entorno en la terminal y **no se escribe en ningún archivo del repositorio**.

## 3. Script de análisis

Archivo: [`scripts/sonarcloud-escanear.sh`](../../scripts/sonarcloud-escanear.sh)

```bash
export SONAR_TOKEN='<token>'          # solo en la terminal
bash scripts/sonarcloud-escanear.sh feat/josecarlos-sdd-terraform
```

Qué hace y por qué:

| Decisión | Motivo |
|---|---|
| Escáner en contenedor Docker | No hace falta instalar Java en la máquina |
| Si la rama pedida no es la actual, la saca en un **worktree temporal** y analiza ese árbol | Garantiza que el nombre de rama que aparece en SonarCloud corresponde al código analizado. El script local del equipo etiqueta con la rama indicada pero analiza el directorio actual, así que puede reportar una rama con el código de otra |
| `sonar.sources`, exclusiones y cobertura pasan por `-D` | La rama del PR #96 no tiene `sonar-project.properties`; así el script funciona en cualquier rama |
| `sonar.branch.name` | SonarCloud sí analiza ramas en el plan Free (la edición Community local no). No hace falta inventar una clave de proyecto por rama |
| `sonar.scm.disabled=true` | Mismo criterio que el script del equipo: el publicador SCM se cuelga en este repositorio y no afecta a las reglas |
| `SONAR_TOKEN` obligatorio y solo por entorno | Evita versionar credenciales |

Fuentes analizadas: `app`, `routes`, `resources/js`, `database`. Excluidos: `vendor`, `node_modules`, compilados, `docs`, `storage`, migraciones y `tests/carga`.

Resultado de la ejecución: `ANALYSIS SUCCESSFUL`, `EXECUTION SUCCESS`, **1 min 12 s** en total (59.6 s de análisis), 86 archivos procesados por el analizador de texto y secretos, 14 archivos JavaScript y 134 grafos de flujo PHP simulados por el análisis de *taint*.

## 4. Resultados

### 4.1 Tamaño y estructura

| Métrica | Valor |
|---|---|
| Líneas de código | 5 615 |
| Archivos | 64 |
| Clases | 48 |
| Funciones | 491 |
| Complejidad ciclomática | 1 116 |
| Complejidad cognitiva | 529 |
| Densidad de comentarios | 2.8 % |
| Duplicación | 2.8 % (12 bloques) |
| Cobertura | 0.0 % |

![Resumen de la rama en SonarCloud: puerta de calidad fallida, 0 incidencias de seguridad con nota A, 7 de fiabilidad con nota C, 0 de mantenibilidad con nota A, cobertura 0 %, duplicación 2.8 % y 168 riesgos de dependencias con nota D](evidencia/sonarcloud-01-resumen.png)

### 4.2 Calidad

| Cualidad | Incidencias | Nota |
|---|---|---|
| Seguridad | 0 | A |
| Fiabilidad | **7** | **C** |
| Mantenibilidad | 0 | A |
| Security hotspots | 0 | — |
| Riesgos de dependencias | **168** | **D** |
| Deuda técnica total | 50 min | — |

Las 7 incidencias son de severidad **media** (MAJOR); no hay bloqueantes, críticas ni de seguridad.

### 4.3 Las 7 incidencias de fiabilidad

| # | Regla | Archivo:línea | Qué señala | Esfuerzo |
|---|---|---|---|---|
| 1 | `javascript:S8786` | `resources/js/admin-rbac.js:30` | Expresión regular con rendimiento super-lineal por *backtracking* | 20 min |
| 2 | `javascript:S9383` | `resources/js/agenda.js:358` | Promesa sin `await` ni `.catch` (`updateAppointmentStatus`) | 5 min |
| 3 | `javascript:S9383` | `resources/js/agenda.js:363` | Igual, misma función | 5 min |
| 4 | `javascript:S9383` | `resources/js/especialidades.js:383` | Promesa sin manejar (`deleteSpecialty`) | 5 min |
| 5 | `javascript:S9383` | `resources/js/patient-dashboard.js:7` | Promesa sin manejar (`loadDashboardData`) | 5 min |
| 6 | `javascript:S9383` | `resources/js/patient-dashboard.js:57` | Igual, misma función | 5 min |
| 7 | `javascript:S9383` | `resources/js/patient-dashboard.js:136` | Promesa sin manejar (`loadAvailability`) | 5 min |

![Lista de las 7 incidencias de fiabilidad: una de expresión regular en admin-rbac.js y seis de promesas no manejadas en agenda.js, especialidades.js y patient-dashboard.js](evidencia/sonarcloud-02-incidencias.png)

## 5. Lectura de los resultados

### 5.1 Las promesas (6 incidencias): riesgo real bajo

Revisé las cuatro funciones señaladas. **Las cuatro son `async` y envuelven su `fetch` en un `try/catch` propio**, así que un error de red no termina como rechazo sin manejar: se captura dentro de la función. La regla se dispara porque desde el punto de llamada no se ve ese manejo.

La corrección es barata (anteponer `void` o encadenar `.catch`) y deja explícita la intención, pero **no hay un fallo que hoy rompa la aplicación**. Son 30 minutos de deuda, no un bug en producción.

### 5.2 La expresión regular (1 incidencia): no es explotable en este contexto

La línea señalada es la última de una cadena de normalización:

```js
.replace(/[^a-z0-9]+/g, "_")   // línea 29: cualquier racha de caracteres no alfanuméricos → un solo "_"
.replace(/^_+|_+$/g, "");      // línea 30: quitar "_" al inicio y al final
```

El patrón `_+$` es cuadrático frente a cadenas con muchos `_` seguidos que no están al final. Pero la línea 29 colapsa cualquier racha de caracteres no alfanuméricos, incluidos los propios `_`, en **un solo** `_`. Cuando la entrada llega a la línea 30 ya no puede contener dos guiones bajos consecutivos, así que el caso caro no puede ocurrir.

Conclusión: la herramienta tiene razón en que el patrón es super-lineal en abstracto, pero **en este flujo no es un vector de denegación de servicio (ReDoS)**. Se puede reemplazar por dos `replace` anclados sin cuantificador ambiguo para silenciar la regla, sin urgencia.

### 5.3 La puerta de calidad falla por dos condiciones

Consulta a `api/qualitygates/project_status` sobre la rama (puerta *Sonar way*):

| Condición (código nuevo) | Umbral | Valor | Estado |
|---|---|---|---|
| Nota de fiabilidad | A | **C** | **ERROR** |
| Cobertura | ≥ 80 % | **0.0 %** | **ERROR** |
| Nota de seguridad | A | A | OK |
| Nota de mantenibilidad | A | A | OK |
| Duplicación | ≤ 3 % | 2.3 % | OK |
| Hotspots revisados | 100 % | 100 % | OK |

Por qué todo el proyecto cuenta como "código nuevo": es el primer análisis y la rama se compara contra una rama principal que nunca se analizó (aparece como `master`; la principal real del repositorio es `main`). SonarCloud reporta **5.6k líneas nuevas**, es decir, el árbol completo.

- **Fiabilidad C:** la provocan las 7 incidencias de la sección 4.3. Corrigiéndolas, la condición pasa.
- **Cobertura 0 %:** SonarCloud no mide cobertura; la lee de un informe que genera la suite. No se generó porque `php artisan test --coverage-clover=coverage.xml` necesita Xdebug o PCOV, ausentes en la máquina. **El proyecto sí tiene pruebas PHPUnit**; el 0 % significa "sin informe", no "sin pruebas".

### 5.4 Riesgos de dependencias: 168, nota D

SonarCloud incluye análisis de composición de software (SCA): leyó `composer.json`, `composer.lock`, `package.json` y `package-lock.json` y reportó **168 riesgos con nota D**. Es el hallazgo más grande del análisis y **no aparece en el stack local**, que no tiene esa función. No se desglosa aquí; el siguiente paso es revisar en la pestaña *Dependency risks* cuáles son vulnerabilidades conocidas y cuáles son avisos de licencia o de versiones desactualizadas, y priorizar con `composer audit` y `npm audit`.

## 6. Comparación con el análisis local del equipo

El mismo árbol de código se analizó con SonarQube local (documento `08-sonarqube.md`, PR #104 de Ramón) y con SonarCloud:

| | SonarQube local (Ramón) | SonarCloud (este análisis) |
|---|---|---|
| Líneas / archivos / funciones | 5 615 / 64 / 491 | 5 615 / 64 / 491 |
| Duplicación | 2.8 % | 2.8 % |
| Seguridad | 0 (A) | 0 (A) |
| Fiabilidad | 2 (C) | **7 (C)** |
| Mantenibilidad | 94 (A) | **0 (A)** |
| Riesgos de dependencias | no disponible | **168 (D)** |
| Puerta de calidad | Passed | **Failed** |

Las métricas de tamaño coinciden exactamente, lo que confirma que **las dos herramientas analizaron el mismo código**. Lo que cambia es **qué reglas se aplicaron**:

- SonarCloud asigna al proyecto el perfil **"Sonar way core"** para todos los lenguajes (consulta a `api/qualityprofiles/search`: 97 reglas activas para PHP y 257 para JavaScript). Reglas que en local generaron decenas de incidencias sobre el mismo código, como `php:S1192` (literales repetidos, 9) o `javascript:S7761` (usar `.dataset`, 11), aquí no generaron ninguna. Como el código es idéntico, la explicación más directa es que esas reglas no están activas en el perfil *core*. No revisé la lista de reglas regla por regla, así que queda como inferencia y no como dato verificado.
- A la inversa, SonarCloud tiene una regla más reciente, `javascript:S9383`, que no aparece en el análisis local y genera 6 de las 7 incidencias.
- La puerta de calidad local probablemente pasó porque, en el primer análisis de un proyecto, no existe periodo de código nuevo y las condiciones sobre código nuevo no se evalúan. En SonarCloud la rama se compara contra la principal y todo el árbol cuenta como nuevo, así que esas condiciones sí aplican.

**Lección:** una nota "A" o "0 incidencias" no significa nada sin decir con qué perfil de reglas se obtuvo. Para que los resultados del equipo sean comparables entre máquinas y herramientas, el perfil debe fijarse y documentarse, no dejarse en el que asigna la herramienta por defecto.

## 7. Limitaciones declaradas

1. **El PR #96 es solo markdown** (tres archivos de `specs/003-infra-terraform/`). SonarCloud no analiza markdown, así que lo que se evalúa es el **árbol completo de la rama**, no la aportación del PR. Las cifras describen el estado del sistema en ese punto.
2. **Cobertura sin informe**, explicado en 5.3.
3. **Publicador SCM desactivado**: no hay atribución de autor por línea.
4. Los 168 riesgos de dependencias se reportan pero **no se desglosaron** en este documento.

## 8. Evidencia

| Archivo | Contenido |
|---|---|
| `evidencia/sonarcloud-01-resumen.png` | Resumen de la rama |
| `evidencia/sonarcloud-02-incidencias.png` | Las 7 incidencias de fiabilidad |
| `evidencia/sonarcloud-metricas.json` | Respuesta de `api/measures/component` |
| `evidencia/sonarcloud-incidencias.json` | Respuesta de `api/issues/search` |
| `evidencia/sonarcloud-quality-gate.json` | Respuesta de `api/qualitygates/project_status` |
