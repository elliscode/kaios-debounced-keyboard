build:
	./tools/build_deploy.sh
	python3 tools/build_selfcontained_deploy.py
	cd build && shasum -a 256 deploy/application.zip deploy_selfcontained.js > SHA256SUMS.txt

# Gallery / Video: pull the stock apps once (phone connected), then build.
pull-stock:
	./tools/pull_stock.sh

media:
	python3 tools/build_media_apps.py

serve:
	python3 tools/serve.py

test:
	node tools/test_predict.mjs
	node tools/test_emoji.mjs
	node tools/test_debounce_keys.mjs

.PHONY: build serve test pull-stock media
