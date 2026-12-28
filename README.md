# Evaluaciones de calidad

App web para evaluar al personal con un banco de preguntas. Calcula la nota, guarda el historial y muestra reportes por área y por tema.

Es un sitio estático (GitHub Pages) que guarda sus datos en Supabase. Cada persona entra con su usuario:

| Rol | Qué puede hacer |
|---|---|
| Administrador | Todo: personal, preguntas, evaluaciones y reportes de todas las áreas |
| Supervisor | Evaluar a las personas de su área, corregir sus propias evaluaciones y ver los reportes de su área |

Los permisos los aplica la base de datos (políticas RLS en `supabase/1_esquema.sql`), no la pantalla.

## Este repositorio es público

Aquí solo va el código. **Nunca subás** nombres del personal, notas, preguntas con respuestas, correos, contraseñas ni la clave secreta de Supabase. La dirección y la clave publicable de `config.js` sí pueden estar a la vista.

## Montarla desde cero

1. En Supabase, **SQL Editor**, corré `supabase/1_esquema.sql`.
2. En **Authentication**, desactivá el registro de usuarios nuevos y creá a mano cada usuario con su correo y contraseña.
3. Corré `supabase/2_usuarios.sql` con los correos reales, para dar a cada uno su rol y su área.
4. Para probar, corré `supabase/3_personas_de_prueba.sql`.
5. Poné la dirección del proyecto y la clave publicable en `config.js`, y la misma dirección en `connect-src` dentro de `index.html`.

Para quitarle el acceso a alguien, borrá su usuario en **Authentication, Users**.

## Archivos

- `logic.js`: nota, sorteo de preguntas y reportes. Sin pantalla ni red.
- `app.js`: pantallas.
- `datos.js`: conexión con Supabase.
- `entrada.js`: inicio de sesión.
- `vendor/supabase.js`: cliente oficial `@supabase/supabase-js` 2.121.0, sin modificar.
