// What config.html needs to know about this phone's stock apps (helpkey_config.js).
window.KbdDevice = {
  name: "Nokia 2760 Flip",
  // The Launcher may switch the flashlight.
  flashlight: true,
  // Stock Up opened myportal.tracfone.com; our Launcher build makes it the
  // flashlight, as on the 2780 (NOKIA-2760.md).
  arrows: { up: "flashlight on/off", down: "quick settings", left: "side menu", right: "Contacts" },
  sosHint: "If SOS is turned on, 2 presses and long press always start SOS.",
  sideHint: "An app that isn't installed is replaced by the phone: slot 1 KaiStore, 2 Browser, 3 Search, 4 News, 5 Weather. FM isn't installed, so slot 3 shows Search.",
  // The Launcher's own list (firstCarouselApps), in order.
  sideMenu: [
    { name: "Contacts", manifestUrl: "http://contact.localhost/manifest.webmanifest" },
    { name: "Maps", manifestUrl: "http://cached.localhost/maps/manifest.webmanifest" },
    { name: "FM", manifestUrl: "http://fm.localhost/manifest.webmanifest" },
    { name: "YouTube", manifestUrl: "http://youtube.localhost/manifest.webmanifest" },
    { name: "Settings", manifestUrl: "http://settings.localhost/manifest.webmanifest" }
  ]
};
