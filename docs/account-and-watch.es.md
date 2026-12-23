# Tu cuenta y tu reloj

Español · [English](account-and-watch.en.md) · [Беларуская](account-and-watch.be.md)

La cuenta es opcional. Los entrenamientos, las rutinas y las copias de seguridad funcionan sin ella.

## Lo que aún no funciona

- **La mayoría de las compilaciones no tienen cuenta.** Solo aparece en una compilación configurada con un servidor. La compilación por defecto no la tiene, y todavía no hay ningún servidor desplegado.
- **La app no sube tus entrenamientos.** La sincronización es solo un interruptor: no guarda ni transfiere nada. Para conservar o mover tus datos, usa **Ajustes → Copia de seguridad**.
- **El servidor actual no implementa la sincronización.** Al activarla verás **La sincronización aún no está disponible.** Sin sincronización no puedes vincular un reloj.
- **El soporte de relojes es un borrador, solo en un servidor de pruebas (staging).** Este proyecto no tiene app para el reloj, y un reloj vinculado no tiene nada que cargar desde la nube. Los apartados sobre relojes describen cómo funcionan las pantallas cuando el servidor lo admite.
- **Plus no se puede comprar en la app.**

## Iniciar sesión con un código por email

1. Abre **Ajustes → Cuenta**.
2. Escribe tu email y pulsa **Enviar código**.
3. Introduce el código de seis dígitos del email. Si tarda, revisa el correo no deseado.
4. Pulsa **Verificar**.

No hay contraseñas. Si aún no hay una cuenta con ese email, se crea. **Cambiar email** te devuelve al paso anterior. **Cerrar sesión** cierra la sesión en este dispositivo; tus entrenamientos se quedan.

## Si un código no funciona

Un código puede fallar porque es **incorrecto**, ha **caducado** o ha sido **sustituido por uno más reciente**. Usa solo el último email.

- Un código deja de funcionar tras **cinco intentos fallidos**; la app avisa a partir del tercero. Después, pide uno nuevo.
- **Reenviar código** tiene una cuenta atrás (**Reenviar código en …**). Su duración la fija el servidor.
- Tras demasiados intentos verás **Demasiados intentos. Inténtalo de nuevo en …**. Espera ese tiempo. Si la espera supera los 15 minutos, la app dice **Inténtalo más tarde.**
- Necesitas conexión para iniciar sesión.

## Eliminar y restaurar tu cuenta

Pulsa **Eliminar cuenta** y confirma. La cuenta y sus datos en el servidor se eliminan dentro de **15 días**. Los datos de este dispositivo no cambian.

Para conservar la cuenta, dentro de esos 15 días:

1. Inicia sesión, si no la tienes iniciada.
2. Pulsa **Restaurar cuenta**. Recibirás un código nuevo por email.
3. Introdúcelo y pulsa **Verificar**.

Si acaban de enviarte un código, puede que tengas que esperar antes de pedir otro (**Podrás pedir un código nuevo en …**).

Pasada la fecha de eliminación, la cuenta no se puede restaurar. Si inicias sesión con el mismo email, se crea una cuenta nueva y vacía.

**Tu reloj:** mientras la eliminación está pendiente, los relojes vinculados se pausan y conservan lo que registraron. Si no restauras la cuenta, los entrenamientos del reloj que aún no se hayan sincronizado **se pierden**.

## Activar o desactivar la sincronización

La sincronización es una función de Plus. En **Cuenta**, usa **Activar** o **Desactivar** en la fila **Sincronización**. Sin Plus sigue desactivada.

**Todavía no sube tus entrenamientos.**

Al desactivarla se pide confirmación (**Desactivar sincronización**). Entonces:

- se elimina la copia de tus datos guardada en la nube para esta cuenta;
- los relojes vinculados siguen vinculados, pero no pueden iniciar sesiones nuevas hasta que vuelvas a activar la sincronización; conservan lo que registraron;
- los datos de este dispositivo no cambian.

## Vincular un reloj

Vincular requiere Plus y la sincronización activada.

1. Abre Gym Rutina en tu reloj Zepp OS; muestra un código de seis dígitos.
2. En **Cuenta → Dispositivos**, pulsa **Añadir**.
3. Introduce el código del reloj y pulsa **Vincular**.

Si el código no es correcto o ha caducado, mira el reloj para ver uno nuevo. Si no existe el apartado **Dispositivos**, el servidor no admite relojes.

## Desvincular un reloj

Pulsa el icono de la papelera junto al reloj y confirma con **Desvincular**. No requiere ni Plus ni sincronización.

El reloj se desconecta de tu cuenta y **borra sus datos locales la próxima vez que se conecte**. Las sesiones que aún no se hayan sincronizado en el reloj se pierden. Los datos de esta app no cambian.

## Qué se guarda y qué no

| Dónde | Qué |
|---|---|
| En el servidor | Tu email, los relojes que vincules y si la sincronización está activada. |
| En este dispositivo | Tus entrenamientos y tu sesión iniciada. La sesión no se incluye en las copias de seguridad. |
| En ningún sitio | Contraseñas: no hay. |

La app no envía tus entrenamientos al servidor.
