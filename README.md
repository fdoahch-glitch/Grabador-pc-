# Grabador PC

Grabador de pantalla para Windows que guarda en **MP4** de alta calidad, con formatos listos para redes sociales.

## Qué hace (v0.1)

- Al abrir pregunta el formato: **YouTube 16:9**, **Instagram Reels 9:16**, **TikTok 9:16** o **Pantalla completa**.
- Eliges una **pantalla** (recuadro fijo sobre una zona) o una **ventana** (el recuadro se pega a esa ventana: puedes tapar la ventana con otras y seguir trabajando, pero no minimizarla).
- Recuadro 9:16 / 16:9 visible sobre la vista previa: se mueve y se redimensiona con el mouse.
- Graba **sonido del PC** y/o **micrófono**, a 30 o 60 fps.
- Atajo global **Ctrl + Shift + R** para iniciar/detener aunque el programa esté minimizado.
- Los videos quedan en `Videos/Grabador PC`.

## Pendiente

- Subtítulos automáticos (Whisper local) con diseños.

## Usar

```
npm install
npm start
```

## Crear el .exe

El flujo de GitHub Actions (`Compilar para Windows`) genera `Grabador-PC-*.exe` portable en cada push a `main`; se descarga en Actions → artefactos.
También se puede localmente en Windows con `npm run dist`.

## Prueba corta

```
xvfb-run -a npm test   # Linux
npm test               # Windows
```
