# Roadmap de SolutionsPDF

Lista de mejoras propuestas para avanzar paso a paso. Marca cada elemento con `[x]`
cuando esté terminado.

## Fase 1: Base y calidad

- [x] Actualizar el `README.md` con propósito, funciones, instalación y compilación.
- [x] Documentar la arquitectura de React, Tauri, Rust y procesamiento local.
- [x] Añadir un comando `test` para ejecutar las pruebas del proyecto.
- [x] Crear pruebas frontend para apertura y cierre de documentos.
- [x] Crear pruebas para guardar, guardar como y descartar cambios.
- [x] Crear pruebas para deshacer y rehacer.
- [x] Crear pruebas para anotaciones y resaltados en las utilidades PDF.
- [x] Crear pruebas de interfaz para herramientas, panel de documentos y estado del documento.
- [x] Crear prueba de redimensionado de paneles mediante teclado.
- [x] Crear pruebas de interfaz para firmas y resaltados.
- [x] Crear pruebas para unión de PDFs.
- [x] Crear pruebas para compresión y protección de PDFs.
- [x] Extraer y probar preferencias, archivos recientes y mensajes de error.
- [x] Revisar etiquetas, roles y anuncios de estado en las superficies principales.
- [x] Revisar foco, navegación por teclado, contraste base y lectores de pantalla en las superficies principales.
- [x] Revisar mensajes de error y estados de carga en las operaciones principales.

## Fase 2: Flujo de trabajo con páginas

- [x] Añadir arrastrar y soltar PDFs dentro de la ventana.
- [x] Permitir seleccionar varias miniaturas a la vez.
- [x] Rotar varias páginas en una sola operación.
- [x] Eliminar varias páginas en una sola operación.
- [x] Extraer páginas seleccionadas a un nuevo PDF.
- [x] Dividir un PDF por rangos de páginas.
- [x] Crear un PDF separado por cada página.
- [x] Reordenar grupos de páginas.
- [x] Añadir exportación de páginas como PNG o JPG.
- [x] Añadir caché y renderizado virtualizado para miniaturas.

## Fase 3: Varios documentos

- [ ] Añadir pestañas para abrir varios PDFs.
- [ ] Permitir cerrar una pestaña sin cerrar la aplicación.
- [ ] Mantener cambios y estado de cada documento por separado.
- [ ] Copiar páginas entre documentos abiertos.
- [ ] Mover páginas entre documentos abiertos.
- [ ] Comparar dos documentos lado a lado.
- [x] Permitir seleccionar varios archivos desde el explorador para unirlos.

## Fase 4: OCR y búsqueda

> Estado: el OCR local (Tesseract, en español) ya funciona al exportar a Word,
> Excel, PowerPoint y HTML, con progreso y cancelación. Falta llevarlo al visor:
> capa de texto, búsqueda y selección de idioma.

- [x] Investigar una solución OCR que funcione localmente.
- [ ] Añadir selección de idioma para OCR.
- [ ] Reconocer texto en documentos escaneados.
- [ ] Crear una capa de texto seleccionable sobre las páginas.
- [ ] Permitir buscar texto reconocido.
- [ ] Permitir editar texto reconocido.
- [ ] Mostrar claramente cuándo un documento no tiene texto reconocible.
- [x] Añadir progreso y cancelación para OCR en documentos grandes.

## Fase 5: Edición y anotaciones

- [ ] Añadir subrayado.
- [ ] Añadir tachado.
- [ ] Añadir notas adhesivas y comentarios.
- [ ] Añadir dibujo libre.
- [ ] Añadir líneas, flechas, rectángulos y círculos.
- [ ] Permitir configurar color, grosor y opacidad.
- [ ] Crear un panel con la lista de anotaciones.
- [ ] Mostrar autor y fecha de cada comentario.
- [ ] Permitir responder o eliminar comentarios.
- [ ] Mejorar la edición de texto en documentos con fuentes o diseños complejos.

## Fase 6: Seguridad y privacidad

- [ ] Añadir una herramienta de redacción permanente.
- [ ] Eliminar el texto subyacente al aplicar una redacción.
- [ ] Mostrar una advertencia antes de aplicar redacciones irreversibles.
- [ ] Añadir sanitización de PDFs.
- [ ] Eliminar metadatos, JavaScript, adjuntos y capas ocultas.
- [ ] Permitir editar título, autor, asunto y palabras clave.
- [ ] Configurar permisos de impresión, copia y edición.
- [x] Mostrar claramente el tipo de cifrado utilizado.
- [ ] Investigar validación de firmas digitales.
- [ ] Investigar firma digital mediante certificado.

## Fase 7: Conversión y productividad

- [x] Exportar a Word con modos fiel al PDF, imagen idéntica y solo texto.
- [x] Exportar a Excel con una hoja por página y tablas reconstruidas.
- [x] Exportar a PowerPoint como imagen o con texto editable.
- [x] Exportar a HTML fiel al PDF o como página web limpia.
- [ ] Convertir imágenes PNG, JPG y TIFF a PDF.
- [ ] Permitir ordenar imágenes antes de crear el PDF.
- [ ] Configurar orientación, márgenes y tamaño de página al importar imágenes.
- [ ] Añadir compresión configurable para imágenes.
- [ ] Añadir marca de agua de texto.
- [ ] Añadir marca de agua de imagen.
- [ ] Añadir numeración de páginas.
- [ ] Añadir encabezados y pies de página.
- [ ] Añadir plantillas de nombre para archivos exportados.
- [x] Mostrar el tamaño antes y después de comprimir.

## Fase 8: Experiencia de usuario

- [ ] Añadir modo oscuro.
- [ ] Añadir opción para seguir el tema del sistema.
- [ ] Añadir modo de alto contraste.
- [ ] Permitir ajustar el tamaño de la interfaz.
- [ ] Mejorar la navegación completa con teclado.
- [ ] Añadir una paleta de comandos (`Ctrl+K`).
- [ ] Permitir personalizar atajos de teclado.
- [ ] Añadir historial visible de acciones recientes.
- [x] Añadir guardado automático opcional (copia de recuperación; nunca sobrescribe el PDF original).
- [x] Añadir recuperación después de un cierre inesperado.
- [x] Mostrar cuándo se guardó el documento por última vez.
- [ ] Añadir versiones anteriores del documento.

## Fase 8b: Renovación de la interfaz (0.5.0)

Trabajo completado en la versión 0.5.0, fuera del plan original.

- [x] Unificar colores, radios y sombras en variables CSS.
- [x] Agrupar la barra de herramientas por tipo de tarea.
- [x] Crear una pantalla de inicio con zona para soltar, recientes y accesos rápidos.
- [x] Abrir directamente una herramienta desde los accesos rápidos del inicio.
- [x] Rediseñar los diálogos de exportación, compresión, contraseña, propiedades y cierre.
- [x] Mostrar u ocultar la contraseña y ver sus requisitos al proteger un PDF.
- [x] Añadir búsqueda al manual de usuario y mostrar los atajos como teclas.
- [x] Simplificar las preferencias con selector de zoom e interruptor de miniaturas.
- [x] Mostrar en la barra de estado cuando hay cambios sin guardar.
- [x] Respetar la preferencia del sistema de reducir animaciones.

## Fase 9: Rendimiento

- [ ] Probar PDFs de cientos y miles de páginas.
- [ ] Probar PDFs de gran tamaño.
- [ ] Medir consumo de memoria durante zoom y navegación.
- [ ] Optimizar la carga de documentos grandes.
- [ ] Ejecutar unión y compresión sin bloquear la interfaz.
- [ ] Añadir cancelación a las operaciones largas (ya existe en las exportaciones; falta en unión y compresión).
- [x] Mejorar el progreso de unión, compresión y OCR.
- [ ] Medir y reducir el tiempo de generación de miniaturas.

## Fase 10: Distribución y mantenimiento

- [ ] Revisar el flujo de actualización de la aplicación.
- [ ] Añadir notas de versión visibles después de una actualización.
- [x] Crear una pantalla de información de la aplicación.
- [ ] Añadir un mecanismo para reportar errores.
- [ ] Documentar el proceso de publicación para Windows.
- [ ] Verificar instalador, desinstalador y asociación con archivos PDF.
- [x] Verificar que los artefactos generados no se incluyan accidentalmente en Git.
- [x] Configurar validaciones automáticas en CI.
- [x] Ejecutar compilación y pruebas automáticamente en cada cambio (`.github/workflows/ci.yml`).

## Próximo ciclo recomendado

Para empezar con entregas de alto impacto, se recomienda este orden:

- [x] Actualizar documentación y añadir pruebas base.
- [x] Añadir arrastrar y soltar.
- [x] Añadir selección múltiple y extracción de páginas.
- [x] Añadir guardado automático y recuperación.
- [ ] Añadir pestañas.
- [ ] Añadir OCR.
- [ ] Añadir redacción segura.
