#!/usr/bin/env bash
# Analiza una rama de MedSchedule en SonarCloud (sonarcloud.io) con el escaner
# en contenedor, sin instalar Java en la maquina.
#
# Uso:
#   export SONAR_TOKEN='...'        # token de SonarCloud, NUNCA en un archivo
#   bash scripts/sonarcloud-escanear.sh [rama]
#
# Si no se indica rama, se analiza la rama actual. Si se indica otra rama, el
# script la saca en un worktree temporal y analiza ESE arbol, de modo que el
# nombre de rama que aparece en SonarCloud corresponde al codigo analizado.
#
# Variables opcionales:
#   SONAR_ORG          organizacion en SonarCloud (por defecto joseortega8)
#   SONAR_PROJECT_KEY  clave del proyecto       (por defecto JoseOrtega8_MedSchedule-)
#   SONAR_SCM          false para reactivar el publicador SCM (por defecto desactivado)
set -euo pipefail

if [ -z "${SONAR_TOKEN:-}" ]; then
    echo "Falta SONAR_TOKEN." >&2
    echo "Generalo en sonarcloud.io > My Account > Security y exportalo en esta terminal." >&2
    echo "No lo escribas en ningun archivo del repositorio." >&2
    exit 1
fi

if ! command -v docker >/dev/null 2>&1; then
    echo "Docker no esta instalado o no esta en el PATH." >&2
    exit 1
fi

organizacion="${SONAR_ORG:-joseortega8}"
clave_proyecto="${SONAR_PROJECT_KEY:-JoseOrtega8_MedSchedule-}"

raiz="$(git rev-parse --show-toplevel)"
rama_actual="$(git -C "${raiz}" rev-parse --abbrev-ref HEAD)"
rama="${1:-${rama_actual}}"
directorio="${raiz}"

if [ "${rama}" != "${rama_actual}" ]; then
    referencia="${rama}"
    if ! git -C "${raiz}" rev-parse --verify -q "${referencia}^{commit}" >/dev/null; then
        git -C "${raiz}" fetch -q origin "${rama}"
        referencia="origin/${rama}"
    fi
    directorio="$(mktemp -d)"
    git -C "${raiz}" worktree add -q --detach "${directorio}" "${referencia}"
    trap 'git -C "${raiz}" worktree remove --force "${directorio}"' EXIT
fi

commit="$(git -C "${directorio}" rev-parse --short HEAD)"
echo "==> Analizando la rama ${rama} (commit ${commit}) en SonarCloud"
echo "    Organizacion: ${organizacion}   Proyecto: ${clave_proyecto}"

# Los parametros de fuentes y exclusiones van aqui y no solo en
# sonar-project.properties, porque las ramas antiguas (por ejemplo la del PR #96)
# no tienen ese archivo. Los -D tienen prioridad sobre el archivo si existe.
docker run --rm \
    -e SONAR_TOKEN="${SONAR_TOKEN}" \
    -v "${directorio}:/usr/src" \
    sonarsource/sonar-scanner-cli \
    -Dsonar.host.url=https://sonarcloud.io \
    -Dsonar.organization="${organizacion}" \
    -Dsonar.projectKey="${clave_proyecto}" \
    -Dsonar.branch.name="${rama}" \
    -Dsonar.sources=app,routes,resources/js,database \
    -Dsonar.tests=tests \
    -Dsonar.exclusions='vendor/**,node_modules/**,public/build/**,public/vendor/**,docs/**,storage/**,bootstrap/cache/**,database/migrations/**' \
    -Dsonar.test.exclusions='tests/playwright-report/**,tests/carga/**' \
    -Dsonar.sourceEncoding=UTF-8 \
    -Dsonar.scm.disabled="${SONAR_SCM:-true}"

echo ""
echo "Analisis terminado."
echo "Resultados: https://sonarcloud.io/summary/overall?id=${clave_proyecto}&branch=${rama}"
