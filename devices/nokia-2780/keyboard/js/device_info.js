// What config.html needs to know about this phone's stock apps (helpkey_config.js).
window.KbdDevice = {
  name: "Nokia 2780",
  // The Launcher may switch the flashlight.
  flashlight: true,
  arrows: { up: "flashlight on/off", down: "quick settings", left: "side menu", right: "Contacts" },
  sosHint: "If SOS is turned on, 2 presses and long press always start SOS.",
  sideHint: "",
  // The Launcher's own list (firstCarouselApps), in order.
  sideMenu: [
    { name: "Contacts", manifestUrl: "http://contact.localhost/manifest.webmanifest" },
    { name: "Maps", manifestUrl: "http://cached.localhost/maps/manifest.webmanifest" },
    { name: "Search", manifestUrl: "http://googlesearch.localhost/manifest.webmanifest" },
    { name: "YouTube", manifestUrl: "http://youtube.localhost/manifest.webmanifest" },
    { name: "Settings", manifestUrl: "http://settings.localhost/manifest.webmanifest" }
  ]
};
