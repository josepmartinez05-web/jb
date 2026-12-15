# J & B

App para el móvil de **Bali y Julia**: apuntáis los gastos y la app calcula quién debe a quién.
Interfaz en catalán, colores rosa neón y negro.

- Web instalable en el móvil (Android e iPhone): https://josepmartinez05-web.github.io/jb/
- Datos compartidos al momento entre los dos móviles (Firebase).
- Avisos al móvil del otro cuando alguien apunta un gasto, marca un Bizum o lo confirma
  (los envía GitHub cada 5 minutos, sin ningún ordenador encendido).

## Cómo funciona

- **Saldo** arriba: «Julia et deu 40,00 €», «Deus a Julia…» o «Esteu en paus 💗».
- **+ Despesa**: importe, concepto, quién ha pagado, categoría, fecha y reparto.
  Por defecto 50/50, con una barra para elegir otro % (botones rápidos: 50/50, tot de Bali, tot de Julia).
- **✓ Pagat**: quien debe dinero lo pulsa cuando ha hecho el Bizum (todo o una parte).
  La otra persona recibe un aviso y en su pantalla sale un recuadro amarillo:
  **«Sí, m'ha arribat»** (se descuenta del saldo) o **«No m'ha arribat»** (no cuenta y se avisa a quien lo envió).
  Mientras no se confirma, el Bizum sale como *Pendent* y no se resta.
- **Moviments** del mes con flechas ‹ › para ver otros meses. Toca un gasto para editarlo o borrarlo.
- **Resum del mes**: total gastado, por categorías (con %), comparación con el mes anterior y cuánto ha pagado
  y cuánto le tocaba a cada uno. El día 1 de cada mes os llega un aviso con el resumen del mes anterior.

## Puesta en marcha (una sola vez)

1. **Firebase**: crear el proyecto `jb` en https://console.firebase.google.com
   - *Authentication → Método de inicio de sesión → Correo electrónico/contraseña*: activar.
   - *Firestore Database → Crear base de datos* (ubicación `eur3`, modo producción).
   - *Firestore → Reglas*: pegar el contenido de `firestore.rules` y publicar.
   - *Configuración del proyecto → Tus apps → Web (</>)*: registrar la app y copiar la configuración
     en `src/firebase-config.js`.
2. **GitHub Pages**: en el repositorio, *Settings → Pages → Source: GitHub Actions*.
3. **Móviles**: abrir https://josepmartinez05-web.github.io/jb/
   - iPhone: Safari → Compartir → *Afegeix a la pantalla d'inici*. Android: Chrome → *Instalar app*.
   - Cada uno crea su cuenta (correo + contraseña) y elige «Bali» o «Julia».
   - ⚙️ → **Activa els avisos** (en el iPhone, desde la app instalada).
4. **Avisos desde GitHub**: en uno de los móviles, ⚙️ → **Prepara l'enviament d'avisos**.
   Copia la clave y guárdala en GitHub como secreto `AVISOS_CLAU`
   (*Settings → Secrets and variables → Actions → New repository secret*).
   En unos minutos, en ⚙️ saldrá «✅ Funcionant».

## Para desarrolladores

- `npm test` — pruebas de los cálculos (saldo, % de reparto, Bizums, resumen).
- `npm run build:web` — prepara `dist-web/` (lo hace GitHub al subir a `main`).
- `npm run build:firebase` — regenera `src/vendor/firebase.js`.
- Probar en local con el emulador: `firebase emulators:start --only auth,firestore --project demo-jb`
  y abrir la web con `?emu=127.0.0.1:9099:8080`.
- Los avisos: `scripts/avisos.js` (lo ejecuta `.github/workflows/avisos.yml`).
