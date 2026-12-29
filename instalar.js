// Instalar la app en la tablet: botón directo en Android y pasos a mano en iPad y iPhone.
const Instalar = (() => {
  const instalada = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  // El iPad se presenta como Mac; se distingue por la pantalla táctil.
  const apple = /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const android = /Android/.test(navigator.userAgent);
  let aviso = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); aviso = e; });
  addEventListener('appinstalled', () => { aviso = null; document.querySelectorAll('[data-instalar]').forEach(b => { b.hidden = true; }); });

  const PASOS = {
    apple: ['Abrí esta página en Safari.', 'Tocá Compartir, el cuadrado con una flecha hacia arriba. Si no lo ves, tocá primero el botón de los tres puntos.', 'Bajá en la lista y tocá «Agregar a Inicio». Si no aparece, tocá «Ver más».', 'Si sale «Abrir como app web», dejalo activado. Después tocá «Agregar».'],
    android: ['Abrí esta página en Chrome.', 'Tocá el menú de los tres puntos, arriba a la derecha.', 'Tocá «Agregar a la pantalla principal» y después «Instalar».'],
  };
  const lista = k => `<ol class="pasos">${PASOS[k].map(p => `<li>${p}</li>`).join('')}</ol>`;
  function pasos() {
    const d = document.createElement('dialog');
    d.innerHTML = `<div class="caja"><h2>Instalar en este dispositivo</h2><p>Queda con su ícono en la pantalla de inicio y se abre como cualquier otra app.</p>
      ${apple ? lista('apple') : android ? lista('android') : `<h3>iPad o iPhone</h3>${lista('apple')}<h3>Android</h3>${lista('android')}`}
      <p class="soft">La primera vez que la abrás te pide tu usuario y contraseña. Necesita internet para funcionar.</p><div class="acts"><button class="go">Entendido</button></div></div>`;
    d.querySelector('button').addEventListener('click', () => d.close());
    d.addEventListener('close', () => d.remove());
    document.body.append(d); d.showModal();
  }
  document.addEventListener('click', async e => {
    if (!e.target.closest('[data-instalar]')) return;
    if (!aviso) return pasos();
    const a = aviso; aviso = null; a.prompt();
    if ((await a.userChoice).outcome !== 'accepted') pasos();
  });

  // Instalada no hay botón de recargar: al volver después de varias horas se abre la versión nueva.
  let oculta = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) oculta = Date.now();
    else if (instalada && oculta && Date.now() - oculta > 4 * 3600e3 && navigator.onLine && !document.querySelector('dialog[open]')) location.reload();
  });

  return { instalada, apple, boton: clase => instalada ? '' : `<button type="button" class="${clase}" data-instalar>Instalar en este dispositivo</button>` };
})();
