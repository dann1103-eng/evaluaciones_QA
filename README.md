# Evaluaciones de calidad

App web para evaluar al personal con un banco de preguntas. Calcula la nota, guarda el historial y muestra reportes por área y por tema.

Es un sitio estático (GitHub Pages) que guarda sus datos en Supabase. Cada persona entra con su usuario:

| Rol | Qué puede hacer |
|---|---|
| Administrador | Todo: usuarios, personal, preguntas, evaluaciones, grupos de enfoque y reportes de todas las áreas |
| Supervisor | Evaluar a las personas de su área, corregir sus propias evaluaciones, agregar preguntas para su área, registrar sus grupos de enfoque y ver los reportes de su área |

Los permisos los aplica la base de datos (políticas RLS en `supabase/1_esquema.sql`), no la pantalla.

## Este repositorio es público

Aquí solo va el código. **Nunca subás** nombres del personal, notas, preguntas con respuestas, correos, contraseñas ni la clave secreta de Supabase. La dirección y la clave publicable de `config.js` sí pueden estar a la vista.

## Montarla desde cero

1. En Supabase, **SQL Editor**, corré `supabase/1_esquema.sql`.
2. En **Authentication**, desactivá el registro de usuarios nuevos y creá solo el primer administrador, con «Auto Confirm User» marcado. Se entra con usuario y contraseña, sin correo: como Supabase pide uno, escribí `usuario@evaluaciones.local`. En la app se entra solo con `usuario`.
3. Corré `supabase/2_usuarios.sql` con ese usuario, para darle el rol de administrador.
4. En **Edge Functions**, creá una función llamada `usuarios` con el contenido de `supabase/functions/usuarios/index.ts`, dejando activa la verificación de JWT. Si la página está en otra dirección, cambiá `ORIGEN`. Los demás usuarios se crean dentro de la app: tocá tu nombre y después **Usuarios**.
5. Para probar, corré `supabase/3_personas_de_prueba.sql`.
6. Poné la dirección del proyecto y la clave publicable en `config.js`, y la misma dirección en `connect-src` dentro de `index.html`.

## Usuarios y contraseñas

El administrador crea usuarios, les cambia la contraseña y les quita el acceso desde su perfil, en **Usuarios**. Cada quien cambia la suya tocando su nombre. Como no hay correos reales, nadie puede recuperarla por correo.

Si el único administrador olvida la suya, corré esto en el SQL Editor de Supabase con una contraseña temporal, y no guardés la consulta:

```sql
update auth.users set encrypted_password = extensions.crypt('CONTRASEÑA-TEMPORAL', extensions.gen_salt('bf'))
where email = 'usuario@evaluaciones.local';
```

## Borrar evaluaciones y grupos

Solo el administrador, en **Reportes, Borrar evaluaciones** y en **Grupos, Borrar grupos**. Se filtra por mes, fechas, área o nombre, se marcan y se confirma. No se pueden recuperar.

Las preguntas también las elimina solo el administrador, en **Preguntas, Eliminar**. Las evaluaciones ya hechas conservan su copia de la pregunta y la nota.

## Instalar en tablets

No pasa por ninguna tienda: se instala desde la página, con **Instalar en este dispositivo** (en la pantalla de entrada o tocando tu nombre). En Android sale el botón de instalar; en iPad se agrega desde Safari, con Compartir y **Agregar a Inicio**.

## Archivos

- `manifest.webmanifest`, `iconos/` e `instalar.js`: nombre, ícono e instalación en tablets.
- `logic.js`: nota, sorteo de preguntas y reportes. Sin pantalla ni red.
- `excel.js`: arma los archivos de Excel que se descargan, sin librerías.
- `app.js`: pantallas.
- `datos.js`: conexión con Supabase.
- `entrada.js`: inicio de sesión.
- `supabase/functions/usuarios/index.ts`: función que crea y cambia usuarios. Corre en Supabase con la clave secreta, que nunca llega al navegador.
- `vendor/supabase.js`: cliente oficial `@supabase/supabase-js` 2.121.0, sin modificar.

Al publicar un cambio, subí también el número `?v=` de `index.html`, para que nadie se quede con archivos viejos en el navegador.
