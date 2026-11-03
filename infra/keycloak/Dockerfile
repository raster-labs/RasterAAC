FROM quay.io/keycloak/keycloak:26.8.1@sha256:3f3c5f8e03c614774b4bd9173b88391fefa4153bfc010d8012d59ad825377332 AS build
ENV KC_DB=postgres KC_HEALTH_ENABLED=true KC_METRICS_ENABLED=true
RUN /opt/keycloak/bin/kc.sh build
FROM quay.io/keycloak/keycloak:26.8.1@sha256:3f3c5f8e03c614774b4bd9173b88391fefa4153bfc010d8012d59ad825377332
COPY --from=build /opt/keycloak/ /opt/keycloak/
COPY --chown=keycloak:keycloak --chmod=0555 infra/keycloak/start.sh /opt/avaz/start.sh
COPY --chown=keycloak:keycloak --chmod=0555 infra/keycloak/health.sh /opt/avaz/health.sh
COPY --chown=keycloak:keycloak infra/keycloak/avaz-realm.json /opt/avaz/avaz-realm.json
ENV KC_DB=postgres KC_HEALTH_ENABLED=true KC_METRICS_ENABLED=true
ENTRYPOINT ["/bin/bash", "/opt/avaz/start.sh"]

