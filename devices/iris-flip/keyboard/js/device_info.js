// What config.html needs to know about this phone's stock apps (helpkey_config.js).
window.KbdDevice = {
  name: "Iris Flip",
  // No quick dial key in the Launcher, so that section is hidden.
  sideKey: false,
  // The heart ("Favorites") key can be given an action.
  heartKey: true,
  // Holding OK on the home screen can be given an action.
  holdOk: true,
  // The Launcher has no flashlight permission, so the choice isn't offered.
  flashlight: false,
  arrows: { up: "quick settings", down: "Messages", left: "side menu", right: "Contacts" },
  sosHint: "",
  sideHint: "An app that isn't installed is replaced by the phone: slot 1 KaiStore, 2 Browser, 3 YouTube, 4 News, 5 Weather.",
  // The Launcher's own list (firstCarouselApps), in order.
  sideMenu: [
    { name: "WhatsApp", manifestUrl: "http://whatsapp.localhost/manifest.webmanifest" },
    { name: "Facebook", manifestUrl: "http://facebook.localhost/manifest.webmanifest" },
    { name: "Assistant", manifestUrl: "http://assistant.localhost/manifest.webmanifest" },
    { name: "Maps", manifestUrl: "http://cached.localhost/maps/manifest.webmanifest" },
    { name: "Search", manifestUrl: "http://googlesearch.localhost/manifest.webmanifest" }
  ]
};
