FROM node:24-alpine AS deps

WORKDIR /app

RUN apk add --no-cache libc6-compat

COPY package.json package-lock.json* ./

RUN npm ci --frozen-lockfile

FROM node:24-alpine AS builder

WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

ENV NEXT_TELEMETRY_DISABLED=1

RUN npm run build && npm run db:bundle

FROM node:24-alpine AS browser

RUN apk add --no-cache chromium nss freetype harfbuzz ttf-freefont
COPY docker/pack-browser.sh /pack-browser.sh
RUN sh /pack-browser.sh

FROM node:24-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium-browser
ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true
# Anonymous update-check endpoint (see src/lib/telemetry). Empty by default, so
# an image built from source phones home to nobody; only the official CI build
# passes the real URL as a build-arg (Option B). Overridable/disable at runtime
# via PRISM_TELEMETRY_URL / PRISM_DISABLE_TELEMETRY.
ARG PRISM_TELEMETRY_URL=""
ENV PRISM_TELEMETRY_URL=${PRISM_TELEMETRY_URL}

# The commit this image was built from, so "what is actually deployed" is one
# command away instead of a BUILD_ID comparison. Empty for builds that do not
# pass it (CI, a plain `docker build`), which is why nothing depends on it
# being set.
ARG PRISM_GIT_SHA=""
ENV PRISM_GIT_SHA=${PRISM_GIT_SHA}

RUN apk add --no-cache postgresql-client ca-certificates tzdata
COPY --from=browser /browser /

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

# Third-party notices. The bundled Twemoji artwork is CC-BY 4.0, which — unlike
# the OFL fonts — genuinely requires attribution from anyone redistributing it.
# That obligation attaches to the distributed artifact, so the notices have to
# be in the image; sitting in the repository does not discharge it.
COPY --from=builder /app/NOTICE ./NOTICE
COPY --from=builder /app/third-party ./third-party

# Migration runner and SQL files
COPY --from=builder /app/drizzle ./drizzle
COPY --from=builder /app/scripts/migrate.js ./scripts/migrate.js
# reset-pin.js: offline PIN recovery, run via `docker compose exec`.
COPY --from=builder /app/scripts/reset-pin.js ./scripts/reset-pin.js
# postgres (postgres.js) and bcryptjs are bundled into Next.js server chunks and
# not included in the standalone node_modules — copy them explicitly for the
# migration runner and the reset-pin recovery script.
COPY --from=builder /app/node_modules/postgres ./node_modules/postgres
COPY --from=builder /app/node_modules/bcryptjs ./node_modules/bcryptjs
# Bundled DB scripts (seed + clear) for the Settings → Backups buttons.
# Self-contained CJS bundles with all deps inlined via esbuild — no need
# to ship src/ or the dev node_modules.
COPY --from=builder /app/dist/db ./dist/db
COPY docker/entrypoint.sh ./entrypoint.sh
RUN chmod +x ./entrypoint.sh

RUN mkdir -p /app/config /app/uploads /app/cache/photos
RUN chown -R nextjs:nodejs /app/config /app/uploads /app/cache /app/drizzle /app/scripts /app/entrypoint.sh

# Nothing in the running app calls npm or esbuild, so leave them out of the
# image along with the CVEs they carry. npm/npx come with the node base image.
# esbuild is a build tool that file tracing pulls into the standalone output
# (an optional peer of terser-webpack-plugin); the db bundles above were built
# with it in the builder stage and do not load it.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx \
           /app/node_modules/esbuild /app/node_modules/@esbuild

USER nextjs

EXPOSE 3000

ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3000/api/health', (r) => process.exit(r.statusCode === 200 ? 0 : 1))"

CMD ["/bin/sh", "./entrypoint.sh"]

# Everything in one container, for `docker run` and app hosts: the image above
# plus Postgres, Redis and https. Built only when asked for by name
# (--target all-in-one).
#
# The Postgres major is named, never the unversioned `postgresql`, so an Alpine
# update cannot strand the databases people already have (#1570).
FROM runner AS all-in-one

USER root
RUN apk add --no-cache postgresql19 postgresql19-client postgresql19-contrib redis nginx openssl tini && \
    pg_versions set-default 19

COPY --from=builder /app/src/lib/db/init ./db-init
COPY docker/nginx.conf /etc/nginx/http.d/default.conf
# Alpine's own nginx.conf already has an SSL cache called SSL, and logs every
# request to a file that nothing trims.
RUN sed -i -e 's#http://prism-app:3000#http://127.0.0.1:3000#' -e 's#/etc/nginx/certs/#/data/certs/#' \
        -e 's#shared:SSL:#shared:prism:#' /etc/nginx/http.d/default.conf && \
    ln -sf /dev/null /var/log/nginx/access.log && ln -sf /dev/stderr /var/log/nginx/error.log
COPY docker/all-in-one/prism.mjs ./prism.mjs
RUN chmod +x prism.mjs && ln -s /app/prism.mjs /usr/local/bin/prism

# PRISM_DEPLOYMENT is only a label in the anonymous install count; a host such
# as PikaPods sets its own.
ENV PRISM_ALL_IN_ONE=1 PRISM_DEPLOYMENT=all-in-one NODE_OPTIONS=--dns-result-order=ipv4first

VOLUME /data
EXPOSE 443
HEALTHCHECK --interval=30s --timeout=10s --start-period=90s --retries=3 \
  CMD node -e "require('http').get('http://127.0.0.1:3000/api/health/ready',(r)=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["prism"]

# The image `docker build` makes when no target is named, and Docker Compose uses.
FROM runner
