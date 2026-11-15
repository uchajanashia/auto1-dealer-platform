FROM maven:3.9.11-eclipse-temurin-21 AS build
WORKDIR /build
COPY pom.xml .
COPY services services
ARG MODULE
RUN mvn -B -ntp -pl services/${MODULE} -am package -DskipTests
COPY infra/docker/Healthcheck.java /tmp/Healthcheck.java
RUN javac -d /healthcheck /tmp/Healthcheck.java

FROM eclipse-temurin:21.0.9_10-jre-jammy
RUN groupadd --gid 10001 app && useradd --uid 10001 --gid app --no-create-home app
RUN mkdir -p /data/media && chown 10001:10001 /data/media
WORKDIR /app
ARG MODULE
COPY --from=build /build/services/${MODULE}/target/app.jar app.jar
COPY --from=build /healthcheck /opt/healthcheck
USER 10001:10001
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=65"
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
