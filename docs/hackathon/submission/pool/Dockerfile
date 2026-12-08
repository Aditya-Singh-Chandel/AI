FROM postgres:16-alpine
RUN apk add --no-cache pgbouncer
COPY pgbouncer.ini /etc/pgbouncer-demo.ini
USER postgres
ENTRYPOINT ["sh", "-ec", "umask 077; printf '\"postgres\" \"%s\"\n' \"$POOL_DEMO_PASSWORD\" > /tmp/pool-users; exec pgbouncer /etc/pgbouncer-demo.ini"]
