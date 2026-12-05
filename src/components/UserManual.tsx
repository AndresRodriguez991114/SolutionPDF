import { useMemo, useState, type ComponentType } from "react";
import {
  FolderOpen,
  Keyboard,
  Layers,
  PanelsTopLeft,
  PenLine,
  Rocket,
  Search,
  SearchX,
  X,
  type LucideProps,
} from "lucide-react";

interface ManualTopic {
  title: string;
  body: string;
  /** Atajos que se muestran como teclas: [combinación, acción]. */
  shortcuts?: [string, string][];
}

interface ManualSection {
  id: string;
  icon: ComponentType<LucideProps>;
  label: string;
  eyebrow: string;
  title: string;
  introduction: string;
  topics: ManualTopic[];
}

const sections: ManualSection[] = [
  {
    id: "inicio",
    icon: Rocket,
    label: "Primeros pasos",
    eyebrow: "01 / INICIO",
    title: "Trabaja con tus PDF",
    introduction: "SolutionsPDF reúne lectura, organización y anotación en una sola ventana. Abre un documento para comenzar; tus archivos permanecen en este dispositivo.",
    topics: [
      { title: "Abrir un documento", body: "Pulsa Abrir PDF en la barra de herramientas o elige Archivo > Abrir PDF. También puedes usar Ctrl+O o arrastrar un PDF a la ventana. Suelta un solo archivo PDF a la vez. Si el PDF está protegido, ingresa su contraseña para abrirlo. La contraseña solo se usa en este dispositivo y no se guarda. Los documentos que abras aparecerán en Documentos locales para volver a abrirlos rápidamente." },
      { title: "Recorrer el documento", body: "Desplázate por las páginas en el área central. El indicador superior muestra la página actual y el total. En el panel Páginas, selecciona una miniatura para saltar directamente a ella." },
      { title: "Guardar el trabajo", body: "Usa Archivo > Guardar o Ctrl+S para guardar los cambios en el archivo abierto. Guardar como... crea una copia en otra ubicación. Si intentas cerrar con cambios pendientes, la app te preguntará si quieres guardarlos." },
    ],
  },
  {
    id: "archivos",
    icon: FolderOpen,
    label: "Archivos",
    eyebrow: "02 / DOCUMENTOS",
    title: "Abrir, unir e imprimir",
    introduction: "Las operaciones de archivo están en la barra de herramientas y en el menú Archivo. Usa Guardar como... si quieres conservar intacto el original.",
    topics: [
      { title: "Documentos locales", body: "El panel izquierdo muestra archivos abiertos recientemente. Selecciona uno para abrirlo y usa la lupa para filtrar la lista. Se guardan rutas locales, no se suben los PDF a la nube." },
      { title: "Unir PDF", body: "Pulsa Unir PDF y selecciona los documentos que quieras combinar. Si hay un PDF abierto, también se incluye. Puedes ingresar la contraseña de los archivos protegidos. La copia unida queda sin contraseña; los originales no cambian. La app genera un archivo nuevo y te permite elegir dónde guardarlo." },
      { title: "Proteger con contraseña", body: "Abre un PDF y elige Archivo > Proteger PDF. Define y confirma una contraseña de al menos 8 caracteres. Se guardará una copia cifrada con AES-256 y el original permanecerá intacto. La contraseña será necesaria para abrir la copia; una vez abierta, se permite imprimir, editar y copiar. Guarda la contraseña en un lugar seguro: la aplicación no la conserva ni puede recuperarla." },
      { title: "Comprimir PDF", body: "Pulsa Comprimir PDF y elige entre compresión extrema, recomendada o baja compresión. Las páginas se convierten en imágenes, por lo que el texto ya no será seleccionable ni buscable. Se guarda una copia nueva y el original no cambia; si el resultado no es más pequeño, no se guarda." },
      { title: "Exportar a Word", body: "Pulsa Exportar Archivo PDF en la barra y selecciona Microsoft Word. Elige un modo: Fiel al PDF conserva el diseño como fondo y agrega texto editable; Imagen idéntica prioriza que cada página se vea igual, pero no permite editar el texto; Solo texto crea un documento editable sin imágenes ni gráficos. Puedes exportar todas las páginas o indicar rangos, por ejemplo 1-3, 5, y elegir la calidad del fondo. La exportación se guarda como .docx y, al terminar, intenta abrirse automáticamente." },
      { title: "OCR y fidelidad en Word", body: "Activa OCR para reconocer texto en páginas escaneadas sin texto seleccionable. El reconocimiento está disponible en español y puede tardar más; revisa el resultado porque el OCR puede cometer errores. El modo Fiel al PDF es una aproximación editable: Word puede sustituir fuentes que no estén instaladas y ajustar el diseño. Para conservar la apariencia con mayor exactitud, elige Imagen idéntica." },
      { title: "Exportar a Excel", body: "Pulsa Exportar Archivo PDF en la barra y selecciona Hoja de cálculo Excel. Elige todas las páginas o un rango, por ejemplo 1-3, 5. Se crea un archivo .xlsx con una hoja por página. SolutionsPDF intenta reconstruir filas y tablas según la posición del texto; las tablas detectadas quedan como tablas de Excel con filtros, y los números, porcentajes, monedas, enlaces y estilos básicos se conservan cuando se pueden reconocer. El texto que no forma una tabla queda en celdas editables. Revisa el resultado, ya que un PDF no siempre contiene datos tabulares estructurados. La exportación intenta abrir el libro automáticamente." },
      { title: "Exportar a PowerPoint", body: "Pulsa Exportar Archivo PDF y selecciona Microsoft PowerPoint. Imagen idéntica crea una diapositiva por página como imagen para conservar la apariencia; el texto no se puede editar. Texto editable + imágenes pone el texto del PDF como cuadros de texto de PowerPoint y conserva imágenes, fotos y gráficos como imagen de fondo de cada diapositiva (no se editan por separado). En páginas escaneadas, con OCR en español el texto reconocido pasa como texto y el resto queda como imagen; sin OCR la página queda como imagen. El OCR puede cometer errores, así que revisa el resultado. También puedes exportar todas las páginas o indicar rangos, elegir calidad en el modo de imagen, ver el progreso y cancelar. El archivo .pptx intenta abrirse automáticamente al terminar." },
      { title: "Exportar a HTML", body: "Pulsa Exportar Archivo PDF y selecciona Página web HTML. Fiel al PDF crea un único archivo .html sin dependencias externas: cada página se ve igual que en el PDF, con el texto seleccionable y los enlaces activos, y las imágenes y gráficos quedan como fondo. Página web limpia reconstruye títulos, párrafos, listas y tablas que se adaptan a cualquier pantalla, sin imágenes. En escaneados, con OCR en español el texto reconocido pasa como texto seleccionable. También puedes elegir páginas, calidad, ver el progreso y cancelar. El archivo intenta abrirse en tu navegador al terminar." },
      { title: "Imagen y otros formatos", body: "En Exportar Archivo PDF también puedes exportar todas las páginas como PNG o JPG. Más formatos aparece en el menú como opción próxima, pero todavía no está disponible." },
      { title: "OCR en Excel", body: "Activa OCR en español para intentar extraer texto de páginas escaneadas. Puede tardar más y el reconocimiento no siempre es exacto; comprueba los datos antes de usarlos. Excel recibe texto y tablas reconstruidas, no el diseño gráfico ni las imágenes originales del PDF. Los códigos con ceros iniciales se mantienen como texto para no cambiar su valor." },
      { title: "Cancelar una exportación", body: "Durante una exportación a Word, Excel, PowerPoint o HTML puedes pulsar Cancelar exportación. Si el PDF es grande o activaste OCR, la conversión puede tardar; la barra de progreso indica la página que se está procesando." },
      { title: "Imprimir y propiedades", body: "Pulsa Imprimir o usa Ctrl+P para abrir las opciones de impresión. En Archivo > Propiedades del archivo puedes consultar información del PDF abierto." },
    ],
  },
  {
    id: "paginas",
    icon: Layers,
    label: "Páginas",
    eyebrow: "03 / ORGANIZACIÓN",
    title: "Ordena y modifica páginas",
    introduction: "El botón Páginas abre las acciones para la página actual. También puedes trabajar directamente con las miniaturas del panel lateral.",
    topics: [
      { title: "Rotar, mover o eliminar", body: "En Páginas puedes rotar la página a izquierda o derecha, moverla una posición arriba o abajo, o eliminarla. Para rotar varias páginas, selecciónalas en las miniaturas y usa los botones de giro junto al contador. La rotación del grupo se aplica como una sola acción y se puede deshacer. Usa Eliminar selección para borrar varias páginas con una confirmación; el PDF debe conservar al menos una página. Las acciones individuales también aparecen con clic derecho o en el menú de tres puntos de una miniatura." },
      { title: "Seleccionar, extraer y reordenar", body: "Haz clic en una miniatura para navegar hasta la página. Usa Ctrl+clic (Cmd+clic en Mac) para agregar o quitar páginas de la selección, o Mayús+clic para seleccionar un rango. Al seleccionar páginas aparece una barra compacta con rotación y el menú Más acciones, donde puedes extraerlas a un nuevo PDF. Para moverlas juntas, arrastra una de las miniaturas seleccionadas a la posición de destino; se conserva el orden original del grupo. Arrastra una sola miniatura para mover una página." },
      { title: "Dividir y exportar páginas", body: "Abre Más acciones junto al título Páginas para dividir por rangos o crear un PDF por página. Dividir por rangos crea un PDF para cada rango indicado, por ejemplo 1-3, 5, 7-9; los rangos no pueden solaparse. Con una selección activa, abre Más acciones en la barra contextual para eliminar, extraer o exportar las páginas como PNG o JPG. Los archivos originales no se modifican." },
      { title: "Miniaturas de documentos grandes", body: "El panel carga las miniaturas visibles y algunas páginas cercanas; al desplazarte, las miniaturas ya renderizadas se reutilizan durante la sesión del documento." },
      { title: "Deshacer y rehacer", body: "Usa Editar > Deshacer (Ctrl+Z) y Rehacer (Ctrl+Y) para recorrer los cambios de páginas y anotaciones disponibles en el historial." },
    ],
  },
  {
    id: "anotar",
    icon: PenLine,
    label: "Texto y firmas",
    eyebrow: "04 / ANOTACIÓN",
    title: "Edita, resalta y firma",
    introduction: "Elige una herramienta en la barra y después interactúa con la página. Guarda el documento para incorporar los cambios al PDF.",
    topics: [
      { title: "Editar o agregar texto", body: "Activa Editar texto. Selecciona texto existente para reemplazarlo o haz clic en la página para insertar una anotación. Puedes moverla arrastrando, cambiar su tamaño desde el control de selección y editarla con doble clic. Ctrl+Enter confirma el texto." },
      { title: "Límites de edición", body: "La edición del texto original depende de que PDFium pueda reconocer el texto y la fuente. En documentos escaneados, texto convertido en imagen o fuentes no disponibles, la edición puede fallar; puedes agregar una anotación de texto sobre la página." },
      { title: "Resaltar", body: "Activa Resaltar y selecciona texto en la página. Selecciona el resaltado para moverlo o eliminarlo." },
      { title: "Firmar", body: "Pulsa Firmar para dibujar una firma nueva, subir una imagen de firma o elegir una guardada. Puedes asignar un nombre como “Abogado” o “Ing. García” y editarlo después. Pulsa Guardar y usar y haz clic en la página para colocarla. Las firmas guardadas se conservan localmente en este dispositivo." },
    ],
  },
  {
    id: "vista",
    icon: PanelsTopLeft,
    label: "Vista y paneles",
    eyebrow: "05 / VISUALIZACIÓN",
    title: "Ajusta el espacio de trabajo",
    introduction: "La vista se adapta a tu forma de trabajar y recuerda tus preferencias en este dispositivo.",
    topics: [
      { title: "Zoom del PDF", body: "En Ver, usa Aumentar zoom, Reducir zoom o Ajustar a la ventana. Ctrl++ acerca, Ctrl+- aleja y Ctrl+0 restablece el 100%. La rueda sobre la hoja ajusta el zoom; fuera de ella desplaza el documento." },
      { title: "Paneles laterales", body: "Usa la flecha de cada borde para contraer o expandir Documentos locales y Páginas por separado. Arrastra el divisor para cambiar el ancho. El estado y el ancho se guardan automáticamente." },
      { title: "Miniaturas y modo de lectura", body: "Ver > Mostrar/Ocultar miniaturas controla el panel de páginas. En Preferencias puedes decidir si aparecen al abrir un documento. Modo de lectura oculta las barras de la app para dar más espacio al documento." },
      { title: "Preferencias", body: "Abre Editar > Preferencias para elegir el zoom inicial y si se muestran miniaturas al abrir un PDF." },
    ],
  },
  {
    id: "atajos",
    icon: Keyboard,
    label: "Atajos y ayuda",
    eyebrow: "06 / REFERENCIA",
    title: "Atajos de teclado",
    introduction: "Los atajos principales también aparecen junto a las acciones correspondientes en los menús.",
    topics: [
      { title: "Buscar en un PDF", body: "Pulsa Ctrl+Espacio, escribe el texto y presiona Enter. El panel muestra fragmentos, coincidencias por página y resalta los resultados; selecciónalos o usa las flechas para recorrerlos. Ctrl+F sigue buscando documentos recientes. Los PDF escaneados sin texto reconocible requieren OCR y no se pueden buscar." },
      {
        title: "Archivos y edición",
        body: "Atajos para abrir, guardar, deshacer e imprimir.",
        shortcuts: [["Ctrl+O", "Abrir"], ["Ctrl+S", "Guardar"], ["Ctrl+Shift+S", "Guardar como"], ["Ctrl+Z", "Deshacer"], ["Ctrl+Y", "Rehacer"], ["Ctrl+P", "Imprimir"]],
      },
      {
        title: "Zoom y texto",
        body: "En algunos teclados, para escribir + hay que mantener Shift.",
        shortcuts: [["Ctrl++", "Acercar"], ["Ctrl+-", "Alejar"], ["Ctrl+0", "Restablecer zoom"], ["Ctrl+Enter", "Confirmar texto"], ["Ctrl+Espacio", "Buscar en el PDF"], ["Ctrl+F", "Buscar documentos"]],
      },
      { title: "Procesamiento local", body: "La lectura, edición, unión y optimización se procesan en este dispositivo. Se necesita conexión a Internet únicamente para buscar actualizaciones." },
    ],
  },
];

interface UserManualProps {
  onClose: () => void;
}

/** Quita tildes y pasa a minúsculas para buscar sin distinguir acentos. */
function normalize(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** "Ctrl+Shift+S" → ["Ctrl", "Shift", "S"]; "Ctrl++" → ["Ctrl", "+"]. */
function shortcutKeys(combo: string): string[] {
  if (combo.endsWith("++")) return [...combo.slice(0, -2).split("+"), "+"];
  return combo.split("+");
}

function TopicBody({ topic }: { topic: ManualTopic }) {
  return (
    <>
      <p>{topic.body}</p>
      {topic.shortcuts && (
        <dl className="manual-shortcuts">
          {topic.shortcuts.map(([combo, action]) => (
            <div className="manual-shortcut" key={combo}>
              <dt>
                {shortcutKeys(combo).map((key, index) => (
                  <kbd key={`${key}-${index}`}>{key}</kbd>
                ))}
              </dt>
              <dd>{action}</dd>
            </div>
          ))}
        </dl>
      )}
    </>
  );
}

function UserManual({ onClose }: UserManualProps) {
  const [activeSectionId, setActiveSectionId] = useState(sections[0].id);
  const [query, setQuery] = useState("");
  const activeSection = sections.find((section) => section.id === activeSectionId) || sections[0];
  const searchTerm = normalize(query.trim());

  const results = useMemo(() => {
    if (!searchTerm) return [];
    // Coincide al inicio de palabra: "firma" no debe encontrar "confirma".
    const words = (text: string) => ` ${normalize(text).replace(/[^a-z0-9+]+/g, " ")}`;
    const needle = words(searchTerm);
    return sections.flatMap((section) => section.topics
      .filter((topic) => words([
        topic.title,
        topic.body,
        ...(topic.shortcuts ?? []).flat(),
      ].join(" ")).includes(needle))
      .map((topic) => ({ section, topic })));
  }, [searchTerm]);

  return (
    <div className="dialog-backdrop manual-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="app-dialog user-manual" role="dialog" aria-modal="true" aria-labelledby="manual-title">
        <header className="manual-header">
          <div>
            <span className="manual-kicker">GUÍA DE USO</span>
            <h2 id="manual-title">Manual de SolutionsPDF</h2>
          </div>
          <div className="manual-header-actions">
            <label className="manual-search">
              <Search size={15} aria-hidden="true" />
              <input
                type="search"
                value={query}
                placeholder="Buscar en el manual..."
                aria-label="Buscar en el manual"
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape" && query) {
                    event.stopPropagation();
                    setQuery("");
                  }
                }}
              />
            </label>
            <button type="button" className="manual-close" aria-label="Cerrar manual" title="Cerrar" onClick={onClose}>
              <X size={18} />
            </button>
          </div>
        </header>

        <div className="manual-layout">
          <nav className="manual-nav" aria-label="Secciones del manual" role="tablist" aria-orientation="vertical">
            {sections.map((section) => {
              const Icon = section.icon;
              const active = !searchTerm && activeSectionId === section.id;
              return (
                <button
                  key={section.id}
                  id={`manual-tab-${section.id}`}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-controls="manual-panel"
                  className={active ? "active" : ""}
                  onClick={() => {
                    setQuery("");
                    setActiveSectionId(section.id);
                  }}
                >
                  <Icon size={16} aria-hidden="true" />
                  <span>{section.label}</span>
                  <small>{section.topics.length}</small>
                </button>
              );
            })}
          </nav>

          {searchTerm ? (
            <article className="manual-content" id="manual-panel" aria-live="polite">
              <span className="manual-eyebrow">RESULTADOS</span>
              <h3>“{query.trim()}”</h3>
              <p className="manual-introduction">
                {results.length === 1 ? "1 tema coincide" : `${results.length} temas coinciden`} con tu búsqueda.
              </p>
              {results.length > 0 ? (
                <div className="manual-topics">
                  {results.map(({ section, topic }) => (
                    <section className="manual-topic" key={`${section.id}-${topic.title}`}>
                      <span className="manual-topic-index"><section.icon size={14} aria-hidden="true" /></span>
                      <div>
                        <button
                          type="button"
                          className="manual-result-section"
                          onClick={() => {
                            setQuery("");
                            setActiveSectionId(section.id);
                          }}
                        >
                          {section.label}
                        </button>
                        <h4>{topic.title}</h4>
                        <TopicBody topic={topic} />
                      </div>
                    </section>
                  ))}
                </div>
              ) : (
                <div className="manual-empty">
                  <SearchX size={26} aria-hidden="true" />
                  <p>No encontramos temas con esas palabras. Prueba con otra, como “firma”, “Word” o “rotar”.</p>
                </div>
              )}
            </article>
          ) : (
            <article
              className="manual-content"
              id="manual-panel"
              role="tabpanel"
              aria-labelledby={`manual-tab-${activeSection.id}`}
              key={activeSection.id}
            >
              <span className="manual-eyebrow">{activeSection.eyebrow}</span>
              <h3>{activeSection.title}</h3>
              <p className="manual-introduction">{activeSection.introduction}</p>
              <div className="manual-topics">
                {activeSection.topics.map((topic, index) => (
                  <section className="manual-topic" key={topic.title}>
                    <span className="manual-topic-index">{String(index + 1).padStart(2, "0")}</span>
                    <div>
                      <h4>{topic.title}</h4>
                      <TopicBody topic={topic} />
                    </div>
                  </section>
                ))}
              </div>
            </article>
          )}
        </div>

        <footer className="manual-footer">
          <span>Los cambios se guardan en el PDF al usar Guardar.</span>
          <button type="button" className="dialog-primary" onClick={onClose}>Listo</button>
        </footer>
      </section>
    </div>
  );
}

export default UserManual;
