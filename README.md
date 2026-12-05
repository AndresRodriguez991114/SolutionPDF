# SolutionsPDF

SolutionsPDF es una aplicación de escritorio para leer, organizar, editar y
anotar documentos PDF. Está construida con React, TypeScript, Vite y Tauri, y
prioriza el procesamiento local de los archivos.

## Novedades de la 0.5.1

- **Recuperación tras un cierre inesperado**: mientras hay cambios sin
  guardar, la aplicación guarda una copia de recuperación (sin tocar el PDF
  original) y, al volver a abrirla, ofrece recuperarlos.
- **Hora del último guardado** y de la última copia de recuperación en la
  barra de estado.
- **Nueva preferencia** para activar o desactivar las copias de recuperación.
- **Pruebas automáticas** en GitHub Actions en cada cambio.

## Novedades de la 0.5.0

La versión 0.5.0 renueva la interfaz sin cambiar la identidad de la aplicación.

- **Nueva pantalla de inicio**: saludo según la hora, zona para arrastrar o
  abrir un PDF, documentos recientes y accesos rápidos.
- **Accesos rápidos**: unir, convertir a Word, firmar, comprimir, proteger y
  organizar páginas directamente desde el inicio; la aplicación pide el PDF y
  abre la herramienta elegida.
- **Barra de herramientas agrupada** por tipo de tarea, con indicador de la
  herramienta activa y adaptada a ventanas estrechas.
- **Diálogos rediseñados** para exportar, comprimir, proteger, desbloquear,
  ver propiedades y confirmar el cierre, con opciones más claras.
- **Contraseñas más cómodas**: botón para mostrar u ocultar lo escrito y
  requisitos visibles al proteger un PDF.
- **Manual con buscador**: encuentra temas en todas las secciones; los atajos
  de teclado se muestran como teclas.
- **Preferencias más simples**: selector de zoom e interruptor de miniaturas.
- **Aviso de cambios sin guardar** en la barra de estado.
- **Estilo unificado** en toda la aplicación: colores, bordes y animaciones
  coherentes, con animaciones reducidas si el sistema lo pide.

## Funciones actuales

- Abrir PDFs locales y consultar archivos recientes.
- Abrir un PDF arrastrándolo a la ventana.
- Navegar por páginas con miniaturas, zoom y búsqueda de texto.
- Seleccionar varias páginas con Ctrl/Cmd + clic o rangos con Mayús + clic.
- Rotar, mover y eliminar páginas.
- Rotar varias páginas seleccionadas en una sola operación.
- Eliminar páginas seleccionadas y extraerlas a un PDF nuevo.
- Dividir documentos por rangos o guardar un PDF por cada página.
- Reordenar grupos de páginas y exportarlas como PNG o JPG.
- Navegar miniaturas con renderizado virtualizado y caché local.
- Editar o agregar texto, resaltar contenido y colocar firmas.
- Unir, comprimir y proteger documentos con contraseña.
- Exportar a Word, Excel, PowerPoint, HTML e imagen, con OCR en español para
  páginas escaneadas.
- Guardar, guardar como e imprimir.
- Recuperar anotaciones editables mientras el archivo original no cambie.
- Guardar automáticamente una copia de recuperación mientras hay cambios sin
  guardar y ofrecer recuperarla si la aplicación se cierra de forma inesperada.
- Buscar actualizaciones desde la aplicación.

Consulta [ROADMAP.md](./ROADMAP.md) para ver las mejoras planificadas.

## Requisitos

- Node.js 20 o superior.
- npm.
- Rust y Cargo.
- Dependencias de desarrollo de Tauri para Windows.

Para configurar el entorno de escritorio, sigue la
[guía oficial de Tauri](https://v2.tauri.app/start/prerequisites/).

## Desarrollo

Instala las dependencias:

```bash
npm install
```

Inicia la aplicación web:

```bash
npm run dev
```

Inicia la aplicación de escritorio con Tauri:

```bash
npm run tauri dev
```

## Verificación

Ejecuta las pruebas de utilidades frontend:

```bash
npm test
```

Ejecuta TypeScript y la compilación de producción:

```bash
npm run build
```

Las pruebas y la compilación se ejecutan automáticamente en GitHub Actions en
cada push a `main` y en cada pull request (`.github/workflows/ci.yml`).

Las pruebas Rust del backend se pueden ejecutar desde `src-tauri`:

```bash
cargo test --manifest-path src-tauri/Cargo.toml
```

## Arquitectura

### Interfaz

- `src/App.tsx` coordina el documento abierto, el historial, las preferencias,
  los diálogos y las operaciones de archivo.
- `src/PDF/PdfViewer.tsx` renderiza el documento, miniaturas, navegación,
  búsqueda y la interacción con anotaciones.
- `src/PDF/pdfUtils.ts` contiene operaciones PDF reutilizables como mover,
  rotar, unir, comprimir y aplicar anotaciones.
- `src/components` contiene la pantalla de inicio, la barra de herramientas,
  los paneles, el manual, la barra de estado y piezas reutilizables de los
  diálogos (encabezado y campo de contraseña).
- `src/App.css` define la interfaz completa; los colores, radios y sombras
  están centralizados como variables CSS al inicio del archivo.

### Aplicación nativa

- `src-tauri/src/lib.rs` expone comandos nativos para guardar, desbloquear,
  proteger y editar PDFs mediante PDFium.
- `src-tauri/src/main.rs` inicia la aplicación en producción.
- `src-tauri/pdf-thumbnailer` contiene el componente nativo de miniaturas para
  la integración con Windows.

### Datos locales y privacidad

Los PDFs se leen y procesan en el dispositivo. Las rutas recientes y las
preferencias se almacenan localmente en `localStorage`; el estado editable y
las anotaciones se guardan en IndexedDB, igual que la copia de recuperación de
los cambios sin guardar, que se borra al guardar o descartar. Los documentos
abiertos con contraseña no generan copia, para no dejar su contenido descifrado
en el disco. La aplicación solo necesita conexión
para consultar actualizaciones.

## Configuración recomendada del IDE

- [VS Code](https://code.visualstudio.com/)
- [Extensión Tauri](https://marketplace.visualstudio.com/items?itemName=tauri-apps.tauri-vscode)
- [rust-analyzer](https://marketplace.visualstudio.com/items?itemName=rust-lang.rust-analyzer)
