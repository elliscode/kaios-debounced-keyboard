// What config.html needs to know about this phone's stock apps (helpkey_config.js).
window.KbdDevice = {
  name: "BLU B300V",
  // The Launcher has no flashlight permission, so the choice isn't offered.
  flashlight: false,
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
