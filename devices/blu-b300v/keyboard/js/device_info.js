// What config.html needs to know about this phone's stock apps (helpkey_config.js).
window.KbdDevice = {
  name: "BLU B300V",
  // No flashlight LED: "flashlight" lights the outside screen instead
  // (media/helpkey_blu.js writes extlight.toggle; the System app's outside
  // page, media/extlight_remote.js, does the rest).
  flashlight: true,
  flashlightLabel: "Outside screen light on/off",
  // The "Outside screen light" section (its off timer, extlight.timeout).
  extLight: true,
  arrows: { up: "TracFone web page", down: "quick settings", left: "side menu", right: "Contacts" },
  sosHint: "If SOS is turned on, only 3 presses runs your action; the others are left to SOS.",
  sideHint: "An app that isn't installed is replaced by the phone: slot 1 KaiStore, 2 Browser, 3 Weather, 4 News, 5 Search.",
  // The Launcher's own list (firstCarouselApps), in order.
  sideMenu: [
    { name: "WhatsApp", manifestUrl: "http://whatsapp.localhost/manifest.webmanifest" },
    { name: "Facebook", manifestUrl: "http://facebook.localhost/manifest.webmanifest" },
    { name: "YouTube", manifestUrl: "http://youtube.localhost/manifest.webmanifest" },
    { name: "Maps", manifestUrl: "http://cached.localhost/maps/manifest.webmanifest" },
    { name: "Assistant", manifestUrl: "http://assistant.localhost/manifest.webmanifest" }
  ]
};
