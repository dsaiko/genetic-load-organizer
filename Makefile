.PHONY: help install dev build preview verify screenshots clean distclean \
        reinstall all deploy-s3 deploy-s3-dryrun deploy-invalidate deploy

# Lokální overrides (AWS_PROFILE, S3_BUCKET, S3_PATH, CLOUDFRONT_DIST).
# Soubor Makefile.local není součástí gitu — viz .gitignore.
-include Makefile.local

NPM ?= npm

# Cíl deploye. S3_PATH je podadresář pod bucketem a MUSÍ končit lomítkem
# (např. "load-organizer/"). Web se nasazuje pod www.saiko.cz/load-organizer/.
S3_BUCKET        ?=
S3_PATH          ?=
AWS_PROFILE      ?=
CLOUDFRONT_DIST  ?=

PREVIEW_PORT     ?= 4173

help:
	@echo "Genetic Load Organizer (web) — dostupné cíle:"
	@echo "  make install            — nainstaluje závislosti (npm install)"
	@echo "  make dev                — vývojový server na http://localhost:5173"
	@echo "  make build              — statický build do dist/ (relativní cesty, base ./)"
	@echo "  make preview            — náhled produkčního buildu z dist/"
	@echo "  make verify             — headless kontrola korektnosti enginu"
	@echo "  make screenshots        — vygeneruje screenshoty do docs/ (headless Chromium)"
	@echo "  make all                — verify + build"
	@echo "  make clean              — smaže dist/"
	@echo "  make distclean          — clean + smaže node_modules/"
	@echo "  make reinstall          — distclean + install"
	@echo ""
	@echo "  make deploy             — build + sync na S3 + CloudFront invalidace"
	@echo "  make deploy-s3          — nahraje dist/ do s3://$(S3_BUCKET)/$(S3_PATH)"
	@echo "  make deploy-s3-dryrun   — totéž nanečisto (--dryrun, nic nezmění)"
	@echo "  make deploy-invalidate  — invalidace CloudFront na cestě /$(S3_PATH)*"
	@echo ""
	@echo "Konfigurace deploye je v Makefile.local (mimo git)."

install:
	$(NPM) install

dev:
	$(NPM) run dev

# base: "./" ve vite.config.ts dělá všechny cesty relativní, takže dist/
# funguje pod libovolnou cestou (/, /load-organizer/, ...) bez další úpravy.
build:
	$(NPM) run build

preview:
	$(NPM) run preview

verify:
	$(NPM) run verify

# Spustí náhled produkčního buildu a proti němu vygeneruje screenshoty.
screenshots: build
	@npm run preview -- --port $(PREVIEW_PORT) --strictPort >/tmp/load-organizer-preview.log 2>&1 & \
	PREVIEW_PID=$$!; \
	trap "kill $$PREVIEW_PID 2>/dev/null" EXIT; \
	sleep 2; \
	node scripts/screenshots.mjs http://localhost:$(PREVIEW_PORT)/

all: verify build

clean:
	rm -rf dist

distclean: clean
	rm -rf node_modules

reinstall: distclean install

# --- deploy ---------------------------------------------------------------
# S3_PATH se kontroluje záměrně: prázdná hodnota by s --delete smazala kořen
# bucketu (celé www.saiko.cz).

deploy-s3: build
	@test -n "$(AWS_PROFILE)" || { echo "AWS_PROFILE není nastaven — vytvoř Makefile.local"; exit 1; }
	@test -n "$(S3_BUCKET)"   || { echo "S3_BUCKET není nastaven — vytvoř Makefile.local"; exit 1; }
	@test -n "$(S3_PATH)"     || { echo "S3_PATH není nastaven — deploy do kořene bucketu by smazal celý web. Nastav např. load-organizer/ v Makefile.local"; exit 1; }
	@echo "→ s3://$(S3_BUCKET)/$(S3_PATH)"
	aws s3 sync --profile $(AWS_PROFILE) ./dist/ s3://$(S3_BUCKET)/$(S3_PATH) --delete

deploy-s3-dryrun: build
	@test -n "$(AWS_PROFILE)" || { echo "AWS_PROFILE není nastaven — vytvoř Makefile.local"; exit 1; }
	@test -n "$(S3_BUCKET)"   || { echo "S3_BUCKET není nastaven — vytvoř Makefile.local"; exit 1; }
	@test -n "$(S3_PATH)"     || { echo "S3_PATH není nastaven — vytvoř Makefile.local"; exit 1; }
	aws s3 sync --profile $(AWS_PROFILE) ./dist/ s3://$(S3_BUCKET)/$(S3_PATH) --delete --dryrun

deploy-invalidate:
	@test -n "$(AWS_PROFILE)"     || { echo "AWS_PROFILE není nastaven — vytvoř Makefile.local"; exit 1; }
	@test -n "$(CLOUDFRONT_DIST)" || { echo "CLOUDFRONT_DIST není nastaven — vytvoř Makefile.local"; exit 1; }
	@test -n "$(S3_PATH)"         || { echo "S3_PATH není nastaven — vytvoř Makefile.local"; exit 1; }
	@echo "→ invalidace /$(S3_PATH)*"
	aws cloudfront create-invalidation \
		--profile $(AWS_PROFILE) \
		--distribution-id $(CLOUDFRONT_DIST) \
		--paths "/$(S3_PATH)*"

deploy: deploy-s3 deploy-invalidate
