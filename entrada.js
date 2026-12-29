// Pantalla de inicio de sesión. Entrada.lista se cumple cuando hay un usuario con permiso.
const Entrada = (() => {
  const main = document.querySelector('#main');
  const tarjeta = html => { main.innerHTML = `<section class="glass entrada">${html}</section>`; };
  let abrir; const lista = new Promise(ok => { abrir = ok; });

  function formulario() {
    tarjeta(`<h1>Evaluaciones de calidad</h1><p class="soft">Entrá con el usuario que te dio el encargado de calidad.</p>
      <form id="entrar"><label>Usuario<input id="u-usuario" required autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false"></label>
      <label>Contraseña<input id="u-clave" type="password" required autocomplete="current-password"></label>
      <p class="err" id="u-err" role="alert" hidden></p><button class="go big">Entrar</button></form>${Instalar.boton('txt')}`);
    document.querySelector('#entrar').addEventListener('submit', async e => {
      e.preventDefault(); e.stopPropagation();
      const b = e.target.querySelector('button'), er = document.querySelector('#u-err'); if (b.disabled) return;
      b.disabled = true; b.textContent = 'Entrando…'; er.hidden = true;
      try { await Datos.entrar(document.querySelector('#u-usuario').value, document.querySelector('#u-clave').value); await revisar(); }
      catch (x) {
        er.textContent = x.code === 'invalid_credentials' ? 'El usuario o la contraseña no coinciden.' : x.status === 429 ? 'Demasiados intentos. Esperá unos minutos.' : 'No se pudo entrar. Revisá tu internet e intentá de nuevo.';
        er.hidden = false; b.disabled = false; b.textContent = 'Entrar';
      }
    });
  }
  async function revisar() {
    const p = await Datos.cargarPerfil();
    if (!p) return formulario();
    if (!p.rol) {
      tarjeta('<h2>Tu usuario todavía no tiene permiso</h2><p>Pedile al encargado de calidad que lo active.</p><button>Salir</button>');
      main.querySelector('button').addEventListener('click', Datos.salir); return;
    }
    main.innerHTML = ''; document.body.dataset.rol = p.rol;
    document.querySelector('#cuenta').textContent = p.nombre; document.querySelector('#top').hidden = false;
    abrir(p);
  }
  if (!Datos.listo) tarjeta('<h2>Falta conectar la base de datos</h2><p>Completá la dirección y la clave publicable en config.js.</p>');
  else revisar().catch(() => { tarjeta('<h2>No hay conexión</h2><p>Revisá tu internet y volvé a intentar.</p><button class="go">Reintentar</button>'); main.querySelector('button').addEventListener('click', () => location.reload()); });
  return { lista };
})();
