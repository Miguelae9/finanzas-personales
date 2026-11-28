# Guía de uso · Finanzas

Una app para apuntar tus gastos e ingresos, saber cuánto dinero tienes en cada sitio y ver cómo evoluciona tu patrimonio. Funciona en el móvil Android y en el PC con Windows, **sin conexión y sin nube**. Los dos dispositivos se ponen de acuerdo a través de **Syncthing**, que ya usas.

---

## 1. Instalar la app

Las descargas están en la página **Releases** del repositorio `finanzas-personales` en GitHub. También te las paso directamente.

### En Android
1. Descarga `Finanzas-1.0.0.apk` en el móvil.
2. Ábrelo. Si Android avisa de que es una app de origen desconocido, pulsa **Ajustes**, activa **Permitir de esta fuente** y vuelve atrás.
3. Pulsa **Instalar** y luego **Abrir**.

> Las versiones nuevas se instalan encima de la anterior y conservan tus datos.

### En Windows 11
1. Descarga `Finanzas-Instalador-1.0.0.exe` y ábrelo.
2. Si aparece «Windows protegió su PC», pulsa **Más información** y después **Ejecutar de todas formas**. Ocurre porque la app no está firmada con un certificado de pago.
3. Se instala sola y crea un acceso directo «Finanzas» en el escritorio.

Si prefieres no instalar nada, usa `Finanzas-Portable-1.0.0.exe`, que se abre con doble clic.

---

## 2. Primer arranque

La app te pregunta cómo quieres empezar:

- **Empezar vacía:** ve a **Patrimonio → Cuentas** y añade tus cuentas con su saldo de hoy: efectivo, banco, Trade Republic, etc. Después ve a **Inversiones** y añade tus fondos, ETFs o cripto con sus unidades.
- **Cargar demo:** carga los datos ficticios del Excel para probar la app. Se quitan en **Más → Importar, exportar y copias → Quitar demo**.
- **Ya uso la app en otro dispositivo:** te lleva directamente a conectar la carpeta de Syncthing (punto 3). Tus datos llegarán solos.

Los objetivos de **15 % líquido, 75 % fondos y 10 % ETFs y otros** ya vienen configurados. Se cambian en **Más → Objetivos**.

---

## 3. Conectar la sincronización con Syncthing (una sola vez)

La idea: una carpeta que Syncthing mantiene igual en el móvil y en el PC. La app deja ahí sus cambios y lee los del otro dispositivo.

### 3.1 En el móvil (Syncthing-Fork)
1. Con el explorador de archivos, crea una carpeta en el almacenamiento interno, por ejemplo **`Finanzas`**. No uses la carpeta `Download` directamente, porque Android no deja elegirla.
2. En **Syncthing-Fork**, pulsa **+ → Añadir carpeta**, elige esa carpeta `Finanzas` y ponle una etiqueta, por ejemplo «Finanzas».
3. En la misma pantalla, marca tu PC en la lista de dispositivos con los que compartirla y guarda.

### 3.2 En el PC (cliente Syncthing para Windows)
1. Si aún no lo tienes, instala un cliente de Syncthing para Windows. Dos opciones gratuitas: **Syncthing Tray**, o el instalador oficial que enlaza syncthing.net («Syncthing Windows Setup»).
2. Si el móvil y el PC aún no están enlazados, añade el móvil como dispositivo. Se hace con su ID, que aparece en Syncthing-Fork en **Menú → Mostrar ID del dispositivo**.
3. Cuando aparezca el aviso «el móvil quiere compartir la carpeta Finanzas», acéptalo y elige dónde guardarla. Por ejemplo: `C:\Users\TuNombre\Finanzas`.

### 3.3 En la app (en cada dispositivo)
1. Abre **Más → Sincronización**.
2. Pulsa **Elegir carpeta**:
   - **Android:** se abre el selector del sistema. Entra en la carpeta `Finanzas`, pulsa **Usar esta carpeta** y luego **Permitir**.
   - **Windows:** elige la carpeta `C:\Users\TuNombre\Finanzas`.
3. Verás «Acceso correcto». El permiso se guarda: no tendrás que volver a hacerlo al abrir la app ni al reiniciar.

Dentro de esa carpeta aparecerá una subcarpeta **`FinanzasSync`**. No la toques: es donde la app deja sus cambios.

---

## 4. Registrar movimientos

### Un gasto (tres toques)
1. Pulsa **＋ Gasto** (en el PC, **Nuevo gasto**).
2. Escribe el **importe**, comprueba la **cuenta** (se recuerda la última que usaste) y toca una **categoría**.
   - Si dudas, pulsa el **?** junto a «Categoría» («¿Qué categoría pongo?»). Verás ejemplos de cada una.
3. La fecha ya es la de hoy y las notas son opcionales. Pulsa **Guardar**.

### Otros movimientos (desde Inicio)
- **Ingreso:** igual que un gasto.
- **Mover dinero:** por ejemplo, de **Efectivo → Trade Republic**. No cuenta como gasto ni como ingreso.
- **Comprar / vender → Vender y comprar:** por ejemplo, **Bitcoin → MSCI World**. Indicas lo que vendes (unidades, importe y comisión) y lo que compras. Los dos quedan vinculados y la app actualiza las unidades y los saldos.
- **Préstamo:** dinero que prestas. Sale de tu cuenta, pero queda como «te deben».
- **Devolución:** lo que te devuelven, aunque sea una parte. Se descuenta del préstamo y no cuenta como ingreso.
- **Actualizar valor** (en Patrimonio → Inversiones): escribe lo que vale hoy tu fondo, ETF o cripto.

Para **editar o borrar** un movimiento, tócalo en la lista.

En **Movimientos** puedes filtrar por día, semana, mes, año o un intervalo, y también por tipo, categoría y cuenta.

### Inversiones: el coste
Al dar de alta una inversión, en «Coste» indica **lo que pagaste en total** por todas las unidades. Si solo sabes el precio medio por unidad, pulsa **Sé el precio medio** y la app calcula el total. Si no sabes lo que pagaste, pon el valor actual.

Si el coste no cuadra con el valor (por ejemplo, el precio de una sola participación), la app te avisa con **⚠️ revisa el coste**.

La línea «+X € (Y %) vs coste» es tu **ganancia o pérdida**: valor actual − coste total.

### Gastos e ingresos fijos
Para lo que se repite, como Amazon Prime, el gimnasio o la nómina, ve a **Más → Gastos e ingresos fijos**.
1. Pulsa **+ Gasto fijo** o **+ Ingreso fijo**. Para mover dinero o invertir cada mes, usa **+ Traspaso o aportación**.
2. Escribe el nombre y el importe, y elige la cuenta desde la que se cobra (o en la que entra) y la categoría.
3. Elige la **frecuencia**: mensual, anual o cada N meses.
4. Pon la **fecha del primer cobro**. Esa fecha fija el día: si eliges el 31, en los meses más cortos se cobra el último día.
5. Opcional: indica cuándo termina (en una fecha o tras N cobros), o marca **Pedir confirmación** si el importe cambia cada mes, como la luz.

**Qué pasa después:**
- La app apunta el cobro sola cuando la abres ese día o después. Si un mes no la abres, lo registra al volver, con su fecha real.
- Si el primer cobro es anterior a hoy, puedes elegir si se registran también los cobros atrasados.
- Cada cobro registrado es un movimiento normal: puedes editarlo o borrarlo, y si lo borras no se vuelve a crear.
- Cambiar el importe del gasto fijo solo afecta a los cobros futuros.
- Las **aportaciones** a una inversión se apuntan con las participaciones estimadas al último precio. En Inicio aparecerán en **Por confirmar** para que escribas las reales.
- En Inicio verás los **Próximos cobros** del mes.
- Si un cobro va a dejar una cuenta en negativo, verás un aviso con un botón para **mover dinero** a tiempo.

Los cobros fijos no se duplican aunque tengas la app abierta en el móvil y en el PC.

### Presupuestos
En **Más → Categorías**, toca una categoría de gasto y pon un **presupuesto mensual**, por ejemplo Alcohol 40 €. En Inicio verás cuánto llevas y cuánto te queda, en naranja al pasar del 80 % y en rojo si te pasas.

### Valores por actualizar
Si una inversión lleva más de 15 días sin actualizar su valor, Inicio te lo recuerda con un botón directo. Puedes cambiar los días en **Más → Apariencia**.

---

## 5. Comprobar que se ha sincronizado (en los dos sentidos)

1. En el **móvil**, apunta un gasto de prueba, por ejemplo «Prueba móvil», de 1 €.
2. En el **PC**, apunta otro, «Prueba PC», de 2 €.
3. Espera a que Syncthing muestre ambos dispositivos «Sincronizado», o «Al día». Suele tardar unos segundos si los dos están encendidos y en la misma red o con internet.
4. Abre la app (o vuelve a ella) en cada dispositivo. Se actualiza sola al abrirse, al volver a primer plano y cada 20 segundos.
5. En **Movimientos** de los dos dispositivos deberías ver **los dos gastos, una sola vez**.
6. Arriba aparece «Act. hace un momento». En **Más → Sincronización** verás «Última actualización aplicada… de PC», o de tu móvil.

Después borra los dos gastos de prueba. El borrado también se sincroniza.

**Si editas el mismo movimiento en los dos dispositivos a la vez**, la app se queda con la versión más reciente y muestra un aviso naranja «Se resolvió un conflicto de edición». Pulsa **Revisar** para ver las dos versiones y elegir la que prefieras. Tu elección llega también al otro dispositivo.

---

## 6. Copias de seguridad y recuperación

- **Automática:** cada semana la app deja una copia completa en `FinanzasSync/copias/` dentro de la carpeta de Syncthing. Además, todos tus cambios están en esa carpeta en los dos dispositivos.
- **Manual:** ve a **Más → Importar, exportar y copias → Guardar copia**. Guarda el archivo `.json` donde quieras, por ejemplo en un pendrive.

### Recuperar una copia
1. Ve a **Más → Importar, exportar y copias → Restaurar copia…**
2. Elige el archivo `.json`, ya sea uno tuyo o uno de `FinanzasSync/copias/`.
3. Revisa el resumen (cuántos movimientos, cuentas, inversiones…) y pulsa **Restaurar → Sí, sustituir mis datos**.

La restauración también llega al otro dispositivo por Syncthing.

**Si cambias de móvil o reinstalas la app:** instálala, elige **Ya uso la app en otro dispositivo** y conecta la misma carpeta de Syncthing. Todos tus datos vuelven solos.

### CSV
- **Exportar CSV:** gastos, ingresos y traspasos, listos para abrir en Excel.
- **Importar CSV:** antes de importar, la app enseña una vista previa. Marca las filas con errores y las duplicadas. Si tienes dos movimientos legítimos iguales, por ejemplo dos cañas de 5 € el mismo día, puedes marcarlos para importarlos.

---

## 7. Personalizar la app

En **Más → Apariencia**:
- **Tema:** 14 oscuros (Miami 80, Synthwave, Océano, Terminal, Grafito, Alto contraste, Vaporwave, Cyberpunk, Drácula, Ártico, Bosque, Volcán, Art déco y Aurora) y 2 claros (Arena y Nube). Cada dispositivo guarda el suyo, así que el móvil y el PC pueden tener temas distintos.
- **Modo discreto:** oculta todos los importes (•••• €). También se activa con el botón 👁 de arriba.
- **Aviso de valores antiguos:** cuántos días pueden pasar sin actualizar el valor de una inversión antes de que te avise.

**Alcohol y Ocio:** desde la versión 1.1, «Alcohol» es una categoría aparte. La primera vez que abras la app verás un aviso para revisar tus gastos antiguos de Ocio. La app preselecciona los que mencionan cerveza, tinto, copas, etc. Revísalos y pulsa **Pasar a Alcohol**. Si te lo saltas, puedes volver a hacerlo en **Más → Categorías → Revisar**.

---

## Preguntas rápidas

- **Actualiza el móvil y el PC a la misma versión.** Si uno tiene una versión anterior, guarda los cambios nuevos que no entiende y los aplica al actualizarse.
- **¿Pierdo datos al actualizar la app?** No: la versión nueva se instala encima de la anterior. Por precaución, guarda antes una copia en **Más → Importar, exportar y copias → Guardar copia**.
- **¿Necesito internet?** No para usar la app. Syncthing solo necesita que los dos dispositivos puedan verse en algún momento.
- **¿Dónde están mis datos?** En cada dispositivo, dentro de la app, y en la carpeta de Syncthing. No hay ninguna nube ni cuenta de usuario.
- **«Sin acceso a carpeta»:** en Android, vuelve a **Más → Sincronización → Volver a dar acceso**. En Windows, comprueba que la carpeta no se ha movido.
- **El saldo no coincide con el banco:** en **Patrimonio → Cuentas**, toca la cuenta y pulsa **Ajustar saldo al real…**
