# Keyboard, every device. One only: make build DEVICE=blu-b300v
build:
	./tools/build_deploy.sh $(DEVICE)

# Gallery / Video: pull the stock apps once (phone connected), then build.
pull-stock:
	./tools/pull_stock.sh

# make media = Nokia gallery + video; make media DEVICE=blu-b300v = the BLU's
media:
	python3 tools/build_media_apps.py $(if $(DEVICE),--device $(DEVICE))

# Launcher (quick dial key actions): only when asked for. See HOMESCREEN.md.
launcher:
	python3 tools/build_media_apps.py $(if $(DEVICE),--device $(DEVICE)) launcher

# System app: only when asked for. If it doesn't start: factory reset.
system:
	python3 tools/build_media_apps.py $(if $(DEVICE),--device $(DEVICE)) system

serve:
	python3 tools/serve.py

test:
	node tools/test_predict.mjs
	node tools/test_predict_rules.mjs
	node tools/test_emoji.mjs
	node tools/test_debounce_keys.mjs
	node tools/test_helpkey.mjs
	node tools/test_clatfix.mjs
	node tools/test_extlight.mjs
	node tools/test_callscreen_fix.mjs
	node tools/test_dial_debounce.mjs
	node tools/test_nokia2760.mjs
	node tools/test_loadbar.mjs
	node tools/test_helpkey_config.mjs
	node tools/test_voice.mjs
	node tools/test_devices.mjs
	node tools/test_deploy.mjs

.PHONY: build serve test pull-stock media launcher system
