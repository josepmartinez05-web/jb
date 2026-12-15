// Prepara la web per al mòbil a dist-web/ (es publica a GitHub Pages amb cada canvi a main).
const fs = require('fs');
const path = require('path');

const arrel = path.join(__dirname, '..');
const origen = path.join(arrel, 'src');
const desti = path.join(arrel, 'dist-web');
const { version } = require(path.join(arrel, 'package.json'));
const marca = version + '-' + Date.now().toString(36);

fs.rmSync(desti, { recursive: true, force: true });
fs.cpSync(origen, desti, { recursive: true });

// Cada publicació té la seva còpia al mòbil: així s'actualitza sola
const sw = path.join(desti, 'sw.js');
fs.writeFileSync(sw, fs.readFileSync(sw, 'utf8').replace('__VERSION__', marca));
const app = path.join(desti, 'app.js');
fs.writeFileSync(app, fs.readFileSync(app, 'utf8').replace('__APP_VERSION__', version));
// Noms amb la versió (?v=) perquè el navegador no faci servir fitxers vells
const idx = path.join(desti, 'index.html');
fs.writeFileSync(idx, fs.readFileSync(idx, 'utf8').replace(/(src|href)="((?!https?:)[^"?]+\.(?:js|css|png|webmanifest))"/g, (_, at, f) => `${at}="${f}?v=${marca}"`));
fs.writeFileSync(path.join(desti, '.nojekyll'), '');
console.log('Web ' + version + ' a punt a dist-web/');
