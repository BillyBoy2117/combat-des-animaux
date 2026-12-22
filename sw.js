/*
  Service worker : garde le jeu en mémoire dans l'appareil pour qu'il marche sans Internet.
  - À l'installation, il range tout le jeu et les polices dans le cache.
  - Ensuite, le jeu s'ouvre toujours depuis le cache.
  - Quand une nouvelle version est en ligne, il la télécharge en arrière-plan : elle s'affiche à l'ouverture suivante.
  « npm run build » remplace f155be0e1f par une empreinte des fichiers (voir vite.config.js).
  La sauvegarde (localStorage) n'est jamais touchée ici.
*/
var PREFIXE = "combat-des-animaux-";
var CACHE_JEU = PREFIXE + "jeu-f155be0e1f";
var CACHE_POLICES = PREFIXE + "polices";
var FICHIERS = ["index.html", "manifest.webmanifest", "icone-192.png", "icone-512.png", "icone-ronde-512.png", "icone-iphone-180.png"];

function adresse(f) { return new URL(f, self.registration.scope).href; }

// Tout le jeu : si un seul fichier manque, l'installation échoue et l'ancienne version reste en place
function rangerJeu() {
  return caches.open(CACHE_JEU).then(function (c) {
    return c.addAll(FICHIERS.map(function (f) { return new Request(adresse(f), { cache: "reload" }); }));
  });
}

function rangerPolice(url) {
  return caches.open(CACHE_POLICES).then(function (c) {
    return c.match(url, { ignoreVary: true }).then(function (deja) {
      return deja || fetch(url).then(function (r) {
        if (!r.ok) return r;
        return c.put(url, r.clone()).then(function () { return r; });
      });
    });
  });
}

// Les polices Google : on lit leur adresse dans index.html, puis les fichiers de police dans la feuille de style
function rangerPolices() {
  return caches.match(adresse("index.html")).then(function (r) { return r.text(); }).then(function (html) {
    var m = html.match(/https:\/\/fonts\.googleapis\.com\/css2[^"]+/);
    if (!m) return;
    return rangerPolice(m[0].replace(/&amp;/g, "&")).then(function (r) { return r.text(); }).then(function (css) {
      return Promise.all((css.match(/https:\/\/fonts\.gstatic\.com\/[^)"']+/g) || []).map(rangerPolice));
    });
  }).catch(function () {}); // sans les polices, le jeu marche quand même
}

self.addEventListener("install", function (e) {
  self.skipWaiting();
  e.waitUntil(rangerJeu().then(rangerPolices));
});

// On efface les anciennes versions du jeu (seulement nos caches : l'adresse peut être partagée avec d'autres sites)
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (noms) {
    return Promise.all(noms.filter(function (n) {
      return n.indexOf(PREFIXE) === 0 && n !== CACHE_JEU && n !== CACHE_POLICES;
    }).map(function (n) { return caches.delete(n); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (e) {
  if (e.request.method !== "GET") return;
  var u = new URL(e.request.url);
  if (u.hostname === "fonts.googleapis.com" || u.hostname === "fonts.gstatic.com") { e.respondWith(rangerPolice(u.href)); return; }
  var propre = u.origin + u.pathname; // sans ce qui suit le « ? »
  if (propre === self.registration.scope) propre = adresse("index.html");
  if (!FICHIERS.some(function (f) { return adresse(f) === propre; })) return;
  e.respondWith(caches.open(CACHE_JEU).then(function (c) { return c.match(propre); }).then(function (r) { return r || fetch(e.request); }));
});
