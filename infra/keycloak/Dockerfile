FROM quay.io/keycloak/keycloak:26.8.4@sha256:787cf57bff6f1b363a17e15bb87e08b9807159c67c22dc643cf794b740157504 AS build
ENV KC_DB=postgres KC_HEALTH_ENABLED=true KC_METRICS_ENABLED=true
RUN /opt/keycloak/bin/kc.sh build
FROM quay.io/keycloak/keycloak:26.8.4@sha256:787cf57bff6f1b363a17e15bb87e08b9807159c67c22dc643cf794b740157504
COPY --from=build /opt/keycloak/ /opt/keycloak/
COPY --chown=keycloak:keycloak --chmod=0555 infra/keycloak/start.sh /opt/avaz/start.sh
COPY --chown=keycloak:keycloak --chmod=0555 infra/keycloak/health.sh /opt/avaz/health.sh
COPY --chown=keycloak:keycloak infra/keycloak/avaz-realm.json /opt/avaz/avaz-realm.json
ENV KC_DB=postgres KC_HEALTH_ENABLED=true KC_METRICS_ENABLED=true
ENTRYPOINT ["/bin/bash", "/opt/avaz/start.sh"]

