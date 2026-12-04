// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
use lopdf::encryption::crypt_filters::{Aes256CryptFilter, CryptFilter};
use lopdf::{Document as LopdfDocument, EncryptionState, EncryptionVersion, Permissions};
use pdfium_bundled::pdfium_render::prelude::{
    PdfPage, PdfPageObjectCommon, PdfPageObjectsCommon, PdfPageRenderRotation, PdfPoints,
};
use rand::RngExt as _;
use serde::Deserialize;
use std::{
    collections::BTreeMap,
    fs::{self, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
    sync::Arc,
    sync::{Mutex, OnceLock},
};
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{Emitter, Manager, State};

static PDFIUM: OnceLock<Result<pdfium_bundled::pdfium_render::prelude::Pdfium, String>> =
    OnceLock::new();

struct PendingPdfPaths(Mutex<Vec<String>>);

fn is_pdf_path(path: &str) -> bool {
    Path::new(path)
        .extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| extension.eq_ignore_ascii_case("pdf"))
}

#[tauri::command]
fn take_pending_pdf_paths(state: State<'_, PendingPdfPaths>) -> Vec<String> {
    state
        .0
        .lock()
        .map(|mut paths| std::mem::take(&mut *paths))
        .unwrap_or_default()
}

fn shared_pdfium() -> Result<&'static pdfium_bundled::pdfium_render::prelude::Pdfium, String> {
    match PDFIUM.get_or_init(|| pdfium_bundled::bind_bundled().map_err(|error| error.to_string())) {
        Ok(pdfium) => Ok(pdfium),
        Err(error) => Err(error.clone()),
    }
}

fn decode_hex_utf8(encoded: &str) -> Result<String, String> {
    if encoded.len() % 2 != 0 || !encoded.is_ascii() {
        return Err("Valor inválido.".into());
    }
    let mut bytes = Vec::with_capacity(encoded.len() / 2);
    for index in (0..encoded.len()).step_by(2) {
        let piece = &encoded[index..index + 2];
        let value = u8::from_str_radix(piece, 16).map_err(|_| "Valor inválido.".to_string())?;
        bytes.push(value);
    }
    String::from_utf8(bytes).map_err(|_| "Valor inválido.".to_string())
}

/// Valor de una cabecera codificado en hexadecimal (UTF-8). Las cabeceras HTTP
/// solo admiten ASCII, así que rutas, contraseñas y textos viajan así.
fn hex_header(request: &Request<'_>, name: &str) -> Result<String, String> {
    let encoded = request
        .headers()
        .get(name)
        .and_then(|value| value.to_str().ok())
        .ok_or_else(|| format!("Falta el dato {name}."))?;
    decode_hex_utf8(encoded).map_err(|_| format!("El dato {name} no es válido."))
}

/// Cuerpo en crudo de la invocación. Enviar los PDF como bytes evita
/// convertirlos en arreglos JSON de números, lo que en archivos grandes
/// multiplicaba la memoria y el tiempo.
fn raw_body<'a>(request: &'a Request<'_>) -> Result<&'a [u8], String> {
    match request.body() {
        InvokeBody::Raw(bytes) => Ok(bytes.as_slice()),
        InvokeBody::Json(_) => Err("Se esperaban bytes en crudo en lugar de JSON.".into()),
    }
}

#[tauri::command]
fn read_pdf_file(path: String) -> Result<Response, String> {
    if !is_pdf_path(&path) {
        return Err("Solo se pueden abrir archivos PDF.".into());
    }
    fs::read(&path)
        .map(Response::new)
        .map_err(|error| format!("No se pudo leer el PDF: {error}"))
}

#[tauri::command]
fn save_binary_file(request: Request<'_>) -> Result<(), String> {
    let path = hex_header(&request, "x-file-path-hex")?;
    let output = Path::new(&path);
    let is_supported_export = output
        .extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| {
            extension.eq_ignore_ascii_case("pdf")
                || extension.eq_ignore_ascii_case("docx")
                || extension.eq_ignore_ascii_case("xlsx")
                || extension.eq_ignore_ascii_case("pptx")
                || extension.eq_ignore_ascii_case("html")
        });
    if !is_supported_export {
        return Err("Solo se permite guardar archivos .pdf, .docx, .xlsx, .pptx o .html con este comando.".into());
    }
    let bytes = raw_body(&request)?;
    std::fs::write(output, bytes).map_err(|error| error.to_string())
}

#[tauri::command]
fn open_exported_file(path: String) -> Result<(), String> {
    let target = Path::new(&path);
    let is_supported_export = target
        .extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| {
            extension.eq_ignore_ascii_case("docx")
                || extension.eq_ignore_ascii_case("xlsx")
                || extension.eq_ignore_ascii_case("pptx")
                || extension.eq_ignore_ascii_case("html")
        });
    if !is_supported_export || !target.is_file() {
        return Err("Solo se pueden abrir documentos Word, Excel, PowerPoint o HTML exportados.".into());
    }

    let program = if cfg!(target_os = "windows") {
        "explorer"
    } else if cfg!(target_os = "macos") {
        "open"
    } else {
        "xdg-open"
    };
    std::process::Command::new(program)
        .arg(target)
        .spawn()
        .map(|_| ())
        .map_err(|error| error.to_string())
}

struct ExportFile {
    name: String,
    bytes: Vec<u8>,
}

/// Desempaqueta los archivos enviados en un solo cuerpo binario. Por cada
/// archivo: longitud del nombre (u32 LE), nombre UTF-8, longitud de los datos
/// (u64 LE) y los datos.
fn unpack_export_files(mut body: &[u8]) -> Result<Vec<ExportFile>, String> {
    fn take<'a>(body: &mut &'a [u8], length: usize) -> Result<&'a [u8], String> {
        if body.len() < length {
            return Err("El paquete de archivos exportados está incompleto.".into());
        }
        let (head, tail) = body.split_at(length);
        *body = tail;
        Ok(head)
    }

    let mut files = Vec::new();
    while !body.is_empty() {
        let name_length = u32::from_le_bytes(take(&mut body, 4)?.try_into().unwrap()) as usize;
        let name = String::from_utf8(take(&mut body, name_length)?.to_vec())
            .map_err(|_| "El nombre de un archivo exportado no es válido.".to_string())?;
        let data_length = u64::from_le_bytes(take(&mut body, 8)?.try_into().unwrap());
        let data_length = usize::try_from(data_length)
            .map_err(|_| "Un archivo exportado es demasiado grande.".to_string())?;
        let bytes = take(&mut body, data_length)?.to_vec();
        files.push(ExportFile { name, bytes });
    }
    Ok(files)
}

fn save_export_files(directory: &Path, files: Vec<ExportFile>) -> Result<Vec<String>, String> {
    if files.is_empty() {
        return Err("No hay archivos para exportar.".into());
    }
    if !directory.is_dir() {
        return Err("La carpeta de destino no existe o no se puede abrir.".into());
    }

    let mut written_paths = Vec::<PathBuf>::new();
    for file in files {
        if file.name.is_empty()
            || file.name == "."
            || file.name == ".."
            || file.name.contains('/')
            || file.name.contains('\\')
            || Path::new(&file.name)
                .file_name()
                .and_then(|name| name.to_str())
                != Some(file.name.as_str())
        {
            rollback_export_files(&written_paths)?;
            return Err("El nombre de un archivo exportado no es válido.".into());
        }

        let path = directory.join(&file.name);
        let mut output = match OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(output) => output,
            Err(error) => {
                let rollback_result = rollback_export_files(&written_paths);
                return Err(match rollback_result {
                    Ok(()) => format!("No se pudo crear {}: {error}", path.display()),
                    Err(rollback_error) => format!(
                        "No se pudo crear {}: {error}. Además, no se pudieron retirar todos los archivos parciales: {rollback_error}",
                        path.display()
                    ),
                });
            }
        };
        if let Err(error) = output.write_all(&file.bytes) {
            drop(output);
            let mut rollback_paths = written_paths.clone();
            rollback_paths.push(path.clone());
            let rollback_result = rollback_export_files(&rollback_paths);
            return Err(match rollback_result {
                Ok(()) => format!("No se pudo crear {}: {error}", path.display()),
                Err(rollback_error) => format!(
                    "No se pudo crear {}: {error}. Además, no se pudieron retirar todos los archivos parciales: {rollback_error}",
                    path.display()
                ),
            });
        }
        written_paths.push(path);
    }

    Ok(written_paths
        .into_iter()
        .map(|path| path.to_string_lossy().into_owned())
        .collect())
}

fn rollback_export_files(paths: &[PathBuf]) -> Result<(), String> {
    let mut failures = Vec::new();
    for path in paths.iter().rev() {
        if let Err(error) = fs::remove_file(path) {
            failures.push(format!("{}: {error}", path.display()));
        }
    }
    if failures.is_empty() {
        Ok(())
    } else {
        Err(failures.join("; "))
    }
}

#[tauri::command]
fn save_page_exports(request: Request<'_>) -> Result<Vec<String>, String> {
    let directory = hex_header(&request, "x-directory-hex")?;
    let files = unpack_export_files(raw_body(&request)?)?;
    save_export_files(Path::new(&directory), files)
}

#[tauri::command]
fn unlock_pdf(request: Request<'_>) -> Result<Response, String> {
    let password = hex_header(&request, "x-password-hex")?;
    unlock_pdf_bytes(raw_body(&request)?.to_vec(), password).map(Response::new)
}

#[tauri::command]
fn protect_pdf(request: Request<'_>) -> Result<Response, String> {
    let password = hex_header(&request, "x-password-hex")?;
    protect_pdf_bytes(raw_body(&request)?, password).map(Response::new)
}

#[tauri::command]
fn replace_pdf_text(request: Request<'_>) -> Result<Response, String> {
    let page_number = hex_header(&request, "x-page-number-hex")?
        .parse::<i32>()
        .map_err(|_| "La página seleccionada no es válida.".to_string())?;
    let selection_rects: Vec<SelectionRect> =
        serde_json::from_str(&hex_header(&request, "x-selection-rects-hex")?)
            .map_err(|_| "La selección de texto no es válida.".to_string())?;
    let selected_text = hex_header(&request, "x-selected-text-hex")?;
    let replacement_text = hex_header(&request, "x-replacement-text-hex")?;
    replace_pdf_text_bytes(
        raw_body(&request)?.to_vec(),
        page_number,
        selection_rects,
        selected_text,
        replacement_text,
    )
    .map(Response::new)
}

fn unlock_pdf_bytes(bytes: Vec<u8>, password: String) -> Result<Vec<u8>, String> {
    let pdfium = shared_pdfium()?;
    let source = pdfium
        .load_pdf_from_byte_vec(bytes, Some(&password))
        .map_err(|_| "La contraseña es incorrecta o el PDF no se puede desbloquear.".to_string())?;
    let page_count = source.pages().len();
    if page_count == 0 {
        return Err("El PDF protegido no contiene páginas.".into());
    }

    let mut unlocked = pdfium.create_new_pdf().map_err(|error| error.to_string())?;
    unlocked
        .pages_mut()
        .copy_pages_from_document(&source, &format!("1-{page_count}"), 0)
        .map_err(|error| error.to_string())?;
    unlocked.save_to_bytes().map_err(|error| error.to_string())
}

fn protect_pdf_bytes(bytes: &[u8], password: String) -> Result<Vec<u8>, String> {
    if password.chars().count() < 8 || password.len() > 127 {
        return Err(
            "La contraseña debe tener al menos 8 caracteres y no superar 127 bytes UTF-8.".into(),
        );
    }

    let mut document = LopdfDocument::load_mem(bytes)
        .map_err(|error| format!("No se pudo preparar el PDF: {error}"))?;
    if document.is_encrypted() {
        return Err("El PDF debe estar desbloqueado antes de protegerlo.".into());
    }

    let crypt_filter: Arc<dyn CryptFilter> = Arc::new(Aes256CryptFilter);
    let mut file_encryption_key = [0u8; 32];
    rand::rng().fill(&mut file_encryption_key);
    let encryption = EncryptionState::try_from(EncryptionVersion::V5 {
        encrypt_metadata: true,
        crypt_filters: BTreeMap::from([(b"StdCF".to_vec(), crypt_filter)]),
        file_encryption_key: &file_encryption_key,
        stream_filter: b"StdCF".to_vec(),
        string_filter: b"StdCF".to_vec(),
        owner_password: &password,
        user_password: &password,
        permissions: Permissions::all(),
    })
    .map_err(|error| format!("No se pudo configurar el cifrado del PDF: {error}"))?;

    document
        .encrypt(&encryption)
        .map_err(|error| format!("No se pudo proteger el PDF: {error}"))?;

    let mut protected = Vec::new();
    document
        .save_to(&mut protected)
        .map_err(|error| format!("No se pudo guardar el PDF protegido: {error}"))?;
    Ok(protected)
}

#[derive(Deserialize)]
struct SelectionRect {
    x: f32,
    y: f32,
    width: f32,
    height: f32,
}

fn normalized_text_with_ranges(text: &str) -> (String, Vec<(usize, usize)>) {
    let mut normalized = String::new();
    let mut ranges = Vec::new();
    let mut whitespace_start = None;

    for (byte_index, character) in text.char_indices() {
        if character.is_whitespace() {
            if !normalized.is_empty() && whitespace_start.is_none() {
                whitespace_start = Some(byte_index);
            }
            continue;
        }

        if let Some(start) = whitespace_start.take() {
            normalized.push(' ');
            ranges.push((start, byte_index));
        }
        normalized.push(character);
        ranges.push((byte_index, byte_index + character.len_utf8()));
    }

    (normalized, ranges)
}

fn replace_text_fragment(existing: &str, selected: &str, replacement: &str) -> Option<String> {
    let (normalized_existing, existing_ranges) = normalized_text_with_ranges(existing);
    let (normalized_selected, _) = normalized_text_with_ranges(selected);
    if normalized_selected.is_empty() {
        return None;
    }

    let byte_start = normalized_existing.find(&normalized_selected)?;
    let char_start = normalized_existing[..byte_start].chars().count();
    let char_end = char_start + normalized_selected.chars().count();
    let original_start = existing_ranges.get(char_start)?.0;
    let original_end = existing_ranges.get(char_end.checked_sub(1)?)?.1;

    Some(format!(
        "{}{}{}",
        &existing[..original_start],
        replacement,
        &existing[original_end..]
    ))
}

fn shift_following_text_on_same_line(
    selected: (f32, f32, f32, f32),
    following: (f32, f32, f32, f32),
    delta_x: f32,
) -> f32 {
    let (selected_left, selected_right, selected_bottom, selected_top) = selected;
    let (following_left, following_right, following_bottom, following_top) = following;

    if delta_x == 0.0 || following_left < selected_left {
        return 0.0;
    }

    let selected_center_y = (selected_bottom + selected_top) * 0.5;
    let following_center_y = (following_bottom + following_top) * 0.5;

    if (selected_center_y - following_center_y).abs() <= 2.0 && following_right >= selected_right {
        delta_x
    } else {
        0.0
    }
}

/// Página tal como la muestra el visor: el CropBox (recortado al MediaBox) en
/// espacio de usuario y el giro /Rotate. Las selecciones llegan normalizadas
/// sobre esa vista, con (0, 0) arriba a la izquierda.
#[derive(Clone, Copy, Debug, PartialEq)]
struct PageView {
    left: f32,
    bottom: f32,
    right: f32,
    top: f32,
    rotation: u16,
}

impl PageView {
    /// Punto del PDF (espacio de usuario) → punto normalizado de la vista.
    fn to_view(&self, x: f32, y: f32) -> (f32, f32) {
        let width = self.right - self.left;
        let height = self.top - self.bottom;
        match self.rotation {
            90 => ((y - self.bottom) / height, (x - self.left) / width),
            180 => ((self.right - x) / width, (y - self.bottom) / height),
            270 => ((self.top - y) / height, (self.right - x) / width),
            _ => ((x - self.left) / width, (self.top - y) / height),
        }
    }

    /// Rectángulo del PDF → (izquierda, arriba, derecha, abajo) normalizados en la vista.
    fn rect_to_view(&self, left: f32, bottom: f32, right: f32, top: f32) -> (f32, f32, f32, f32) {
        let (u1, v1) = self.to_view(left, bottom);
        let (u2, v2) = self.to_view(right, top);
        (u1.min(u2), v1.min(v2), u1.max(u2), v1.max(v2))
    }
}

fn page_view(page: &PdfPage<'_>) -> PageView {
    let rotation = match page.rotation() {
        Ok(PdfPageRenderRotation::Degrees90) => 90,
        Ok(PdfPageRenderRotation::Degrees180) => 180,
        Ok(PdfPageRenderRotation::Degrees270) => 270,
        _ => 0,
    };
    // FPDF_GetPageBoundingBox: intersección del CropBox y el MediaBox, igual
    // que el área que dibuja pdf.js.
    let bounds = page
        .boundaries()
        .bounding()
        .or_else(|_| page.boundaries().media())
        .map(|boundary| boundary.bounds)
        .ok()
        .filter(|rect| rect.width().value > 0.0 && rect.height().value > 0.0);
    match bounds {
        Some(rect) => PageView {
            left: rect.left().value,
            bottom: rect.bottom().value,
            right: rect.right().value,
            top: rect.top().value,
            rotation,
        },
        None => {
            // width()/height() de PDFium ya vienen girados.
            let (width, height) = if rotation % 180 == 0 {
                (page.width().value, page.height().value)
            } else {
                (page.height().value, page.width().value)
            };
            PageView { left: 0.0, bottom: 0.0, right: width, top: height, rotation }
        }
    }
}

fn left_shift_to_fit_page(
    original_left: f32,
    updated_right: f32,
    previous_right: Option<f32>,
    following_right: Option<f32>,
    growth: f32,
    page_left: f32,
    page_right: f32,
) -> Result<f32, String> {
    const MAX_ALIGNMENT_SHIFT: f32 = 4.0;

    let line_right = following_right
        .map(|right| right + growth)
        .unwrap_or(updated_right)
        .max(updated_right);
    let overflow = (line_right - (page_right - 2.0)).max(0.0);
    if overflow == 0.0 {
        return Ok(0.0);
    }

    let available_space = (original_left - previous_right.unwrap_or(page_left) - 2.0)
        .max(0.0)
        .min(MAX_ALIGNMENT_SHIFT);
    if overflow > available_space {
        return Err("El reemplazo excede el renglón y moverlo más alteraría la alineación del párrafo. Prueba con un texto más corto.".into());
    }

    Ok(overflow)
}

fn replace_pdf_text_bytes(
    bytes: Vec<u8>,
    page_number: i32,
    selection_rects: Vec<SelectionRect>,
    selected_text: String,
    replacement_text: String,
) -> Result<Vec<u8>, String> {
    if page_number <= 0 || selected_text.trim().is_empty() {
        return Err("La selección de texto no es válida.".into());
    }

    let pdfium = shared_pdfium()?;
    let mut document = pdfium
        .load_pdf_from_byte_vec(bytes, None)
        .map_err(|error| error.to_string())?;
    if page_number > document.pages().len() {
        return Err("La página seleccionada no existe en el PDF.".into());
    }

    let mut page = document
        .pages_mut()
        .get(page_number - 1)
        .map_err(|error| error.to_string())?;
    let view = page_view(&page);
    let objects = page.objects_mut();
    let mut best_match: Option<(usize, String, f32)> = None;

    for index in 0..objects.len() {
        let object = objects.get(index).map_err(|error| error.to_string())?;
        let Some(text_object) = object.as_text_object() else {
            continue;
        };
        let existing_text = text_object.text();
        let Some(updated_text) =
            replace_text_fragment(&existing_text, &selected_text, &replacement_text)
        else {
            continue;
        };

        let Ok(bounds) = object.bounds() else {
            continue;
        };
        let bounds = bounds.to_rect();
        let (object_left, object_top, object_right, object_bottom) = view.rect_to_view(
            bounds.left().value,
            bounds.bottom().value,
            bounds.right().value,
            bounds.top().value,
        );

        let overlap = selection_rects
            .iter()
            .map(|selection| {
                let width = (object_right.min(selection.x + selection.width)
                    - object_left.max(selection.x))
                .max(0.0);
                let height = (object_bottom.min(selection.y + selection.height)
                    - object_top.max(selection.y))
                .max(0.0);
                width * height
            })
            .sum::<f32>();

        if best_match
            .as_ref()
            .is_none_or(|(_, _, best_overlap)| overlap > *best_overlap)
        {
            best_match = Some((index, updated_text, overlap));
        }
    }

    let Some((index, updated_text, overlap)) = best_match else {
        return Err("PDFium no encontró texto editable en la selección. Puede ser una imagen, texto convertido en trazos o una fuente no reconocida.".into());
    };
    if overlap <= 0.0 {
        return Err("No se encontró un objeto de texto debajo de la selección.".into());
    }

    let mut object = objects.get(index).map_err(|error| error.to_string())?;
    let original_bounds = object.bounds().map_err(|error| error.to_string())?;
    let original_left = original_bounds.left().value;
    let original_right = original_bounds.right().value;
    let original_bottom = original_bounds.bottom().value;
    let original_top = original_bounds.top().value;

    let previous_right = (0..index)
        .filter_map(|candidate_index| objects.get(candidate_index).ok())
        .filter_map(|candidate| {
            let bounds = candidate.bounds().ok()?.to_rect();
            let same_line = ((bounds.bottom().value + bounds.top().value)
                - (original_bottom + original_top))
                .abs()
                <= 4.0;
            (candidate.as_text_object().is_some()
                && same_line
                && bounds.right().value <= original_left)
                .then_some(bounds.right().value)
        })
        .max_by(f32::total_cmp);
    let following_right = (index + 1..objects.len())
        .filter_map(|candidate_index| objects.get(candidate_index).ok())
        .filter_map(|candidate| {
            let bounds = candidate.bounds().ok()?.to_rect();
            let same_line = ((bounds.bottom().value + bounds.top().value)
                - (original_bottom + original_top))
                .abs()
                <= 4.0;
            (candidate.as_text_object().is_some()
                && same_line
                && bounds.left().value >= original_left)
                .then_some(bounds.right().value)
        })
        .max_by(f32::total_cmp);

    let text_object = object
        .as_text_object_mut()
        .ok_or_else(|| "El objeto seleccionado dejó de ser texto editable.".to_string())?;
    text_object
        .set_text(updated_text)
        .map_err(|error| error.to_string())?;

    let updated_bounds = object.bounds().map_err(|error| error.to_string())?;
    let left_shift = left_shift_to_fit_page(
        original_left,
        updated_bounds.right().value,
        previous_right,
        following_right,
        updated_bounds.right().value - original_right,
        view.left,
        view.right,
    )?;
    if left_shift > 0.0 {
        object
            .translate(PdfPoints::new(-left_shift), PdfPoints::new(0.0))
            .map_err(|error| error.to_string())?;
    }
    let delta_x = updated_bounds.right().value - original_right - left_shift;

    for candidate_index in index + 1..objects.len() {
        let mut candidate = objects
            .get(candidate_index)
            .map_err(|error| error.to_string())?;
        let Some(candidate_bounds) = candidate.bounds().ok() else {
            continue;
        };
        let candidate_left = candidate_bounds.left().value;
        let candidate_right = candidate_bounds.right().value;
        let candidate_bottom = candidate_bounds.bottom().value;
        let candidate_top = candidate_bounds.top().value;

        let shift = shift_following_text_on_same_line(
            (original_left, original_right, original_bottom, original_top),
            (
                candidate_left,
                candidate_right,
                candidate_bottom,
                candidate_top,
            ),
            delta_x,
        );

        if shift == 0.0 {
            continue;
        }

        let current_matrix = candidate.matrix().map_err(|error| error.to_string())?;
        let translated = current_matrix
            .translate(PdfPoints::new(shift), PdfPoints::new(0.0))
            .map_err(|error| error.to_string())?;
        candidate
            .apply_matrix(translated)
            .map_err(|error| error.to_string())?;
    }

    page.regenerate_content()
        .map_err(|error| error.to_string())?;
    drop(page);

    document.save_to_bytes().map_err(|error| error.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let startup_paths = std::env::args()
        .skip(1)
        .filter(|argument| is_pdf_path(argument))
        .collect();

    tauri::Builder::default()
        .manage(PendingPdfPaths(Mutex::new(startup_paths)))
        .plugin(tauri_plugin_single_instance::init(
            |app, arguments, _cwd| {
                let paths: Vec<String> = arguments
                    .into_iter()
                    .skip(1)
                    .filter(|argument| is_pdf_path(argument))
                    .collect();
                if !paths.is_empty() {
                    if let Some(pending_paths) = app.try_state::<PendingPdfPaths>() {
                        if let Ok(mut pending_paths) = pending_paths.0.lock() {
                            pending_paths.extend(paths);
                        }
                    }
                    let _ = app.emit("open-pdf-requested", ());
                }
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.set_focus();
                }
            },
        ))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            read_pdf_file,
            save_binary_file,
            save_page_exports,
            open_exported_file,
            unlock_pdf,
            protect_pdf,
            replace_pdf_text,
            take_pending_pdf_paths
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::{
        left_shift_to_fit_page, protect_pdf_bytes, replace_pdf_text_bytes, save_export_files,
        shared_pdfium, shift_following_text_on_same_line, unlock_pdf_bytes, unpack_export_files, ExportFile,
        PageView, SelectionRect,
    };
    use pdfium_bundled::pdfium_render::prelude::PdfPageObjectsCommon;
    use std::fs;

    #[test]
    fn save_export_files_does_not_overwrite_and_rolls_back_partial_output() {
        let directory = std::env::temp_dir().join(format!(
            "solutionspdf-export-test-{}-{}",
            std::process::id(),
            rand::random::<u64>()
        ));
        fs::create_dir(&directory).expect("create temp export directory");
        fs::write(directory.join("existing.pdf"), b"original").expect("create existing file");

        let result = save_export_files(
            &directory,
            vec![
                ExportFile {
                    name: "new.pdf".into(),
                    bytes: b"new".to_vec(),
                },
                ExportFile {
                    name: "existing.pdf".into(),
                    bytes: b"overwrite".to_vec(),
                },
            ],
        );

        assert!(result.is_err());
        assert!(!directory.join("new.pdf").exists());
        assert_eq!(
            fs::read(directory.join("existing.pdf")).expect("read existing file"),
            b"original"
        );
        fs::remove_dir_all(directory).expect("remove temp export directory");
    }

    #[test]
    fn save_export_files_rejects_path_components() {
        let directory = std::env::temp_dir().join(format!(
            "solutionspdf-export-test-{}-{}",
            std::process::id(),
            rand::random::<u64>()
        ));
        fs::create_dir(&directory).expect("create temp export directory");

        let result = save_export_files(
            &directory,
            vec![ExportFile {
                name: "..\\outside.pdf".into(),
                bytes: b"invalid".to_vec(),
            }],
        );

        assert!(result.is_err());
        assert_eq!(
            fs::read_dir(&directory)
                .expect("list temp directory")
                .count(),
            0
        );
        fs::remove_dir_all(directory).expect("remove temp export directory");
    }

    fn minimal_text_pdf_at(text_x: i32) -> Vec<u8> {
        minimal_text_pdf_with(text_x, "")
    }

    fn minimal_text_pdf_with(text_x: i32, page_extra: &str) -> Vec<u8> {
        let content = format!("BT /F1 12 Tf {text_x} 700 Td (old value) Tj ET");
        let stream = format!(
            "<< /Length {} >>\nstream\n{}\nendstream",
            content.len(),
            content
        );
        let objects = [
            "<< /Type /Catalog /Pages 2 0 R >>".to_string(),
            "<< /Type /Pages /Kids [3 0 R] /Count 1 >>".to_string(),
            format!("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] {page_extra} /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>"),
            "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>".to_string(),
            stream,
        ];
        let mut pdf = b"%PDF-1.4\n".to_vec();
        let mut offsets = Vec::with_capacity(objects.len() + 1);
        offsets.push(0usize);

        for (index, object) in objects.iter().enumerate() {
            offsets.push(pdf.len());
            pdf.extend_from_slice(format!("{} 0 obj\n{}\nendobj\n", index + 1, object).as_bytes());
        }

        let xref_offset = pdf.len();
        pdf.extend_from_slice(format!("xref\n0 {}\n", offsets.len()).as_bytes());
        pdf.extend_from_slice(b"0000000000 65535 f \n");
        for offset in offsets.iter().skip(1) {
            pdf.extend_from_slice(format!("{offset:010} 00000 n \n").as_bytes());
        }
        pdf.extend_from_slice(
            format!(
                "trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{xref_offset}\n%%EOF",
                offsets.len()
            )
            .as_bytes(),
        );
        pdf
    }

    fn minimal_text_pdf() -> Vec<u8> {
        minimal_text_pdf_at(72)
    }

    #[test]
    fn copies_pdfium_document_pages_into_an_editable_pdf() {
        let bytes = unlock_pdf_bytes(minimal_text_pdf(), String::new()).unwrap();
        let document = shared_pdfium()
            .unwrap()
            .load_pdf_from_byte_vec(bytes, None)
            .unwrap();

        assert_eq!(document.pages().len(), 1);
    }

    fn encrypt_with_passwords(bytes: Vec<u8>, user_password: &str, owner_password: &str) -> Vec<u8> {
        use lopdf::encryption::crypt_filters::{Aes256CryptFilter, CryptFilter};
        use lopdf::{EncryptionState, EncryptionVersion, Permissions};
        use std::{collections::BTreeMap, sync::Arc};

        let mut document = lopdf::Document::load_mem(&bytes).unwrap();
        let crypt_filter: Arc<dyn CryptFilter> = Arc::new(Aes256CryptFilter);
        let key = [7u8; 32];
        let encryption = EncryptionState::try_from(EncryptionVersion::V5 {
            encrypt_metadata: true,
            crypt_filters: BTreeMap::from([(b"StdCF".to_vec(), crypt_filter)]),
            file_encryption_key: &key,
            stream_filter: b"StdCF".to_vec(),
            string_filter: b"StdCF".to_vec(),
            owner_password,
            user_password,
            permissions: Permissions::PRINTABLE,
        })
        .unwrap();
        document.encrypt(&encryption).unwrap();
        let mut output = Vec::new();
        document.save_to(&mut output).unwrap();
        output
    }

    #[test]
    fn opens_restriction_only_encrypted_pdf_without_a_password() {
        // PDF con contraseña de propietario pero sin contraseña de apertura:
        // cualquier visor lo abre sin preguntar, así que la app también debe.
        let restricted = encrypt_with_passwords(minimal_text_pdf(), "", "owner-secret");
        let bytes = unlock_pdf_bytes(restricted, String::new())
            .expect("a PDF without an open password should unlock with an empty password");
        let document = shared_pdfium()
            .unwrap()
            .load_pdf_from_byte_vec(bytes, None)
            .unwrap();
        assert_eq!(document.pages().len(), 1);
    }

    #[test]
    fn rebuilds_pdf_with_a_broken_cross_reference_table() {
        let mut damaged = minimal_text_pdf();
        let xref = damaged
            .windows(4)
            .rposition(|window| window == b"xref")
            .expect("test PDF has an xref table");
        damaged.truncate(xref);
        damaged.extend_from_slice(b"xref\n0 1\n0000000000 65535 f \ntrailer\n<< /Size 99 /Root 1 0 R >>\nstartxref\n9999999\n%%EOF");

        let bytes = unlock_pdf_bytes(damaged, String::new())
            .expect("PDFium should repair a PDF whose cross-reference table is wrong");
        let document = shared_pdfium()
            .unwrap()
            .load_pdf_from_byte_vec(bytes, None)
            .unwrap();
        assert_eq!(document.pages().len(), 1);
    }

    #[test]
    fn protects_pdf_with_a_password_and_allows_full_access_after_unlocking() {
        let password = "test-password";
        let protected = protect_pdf_bytes(&minimal_text_pdf(), password.into()).unwrap();
        let pdfium = shared_pdfium().unwrap();

        assert!(pdfium
            .load_pdf_from_byte_vec(protected.clone(), None)
            .is_err());
        assert!(pdfium
            .load_pdf_from_byte_vec(protected.clone(), Some("wrong-password"))
            .is_err());

        let unlocked = unlock_pdf_bytes(protected, password.into()).unwrap();
        let document = pdfium.load_pdf_from_byte_vec(unlocked, None).unwrap();
        assert_eq!(document.pages().len(), 1);
    }

    #[test]
    fn replaces_selected_text_inside_pdf_content() {
        let updated = replace_pdf_text_bytes(
            minimal_text_pdf(),
            1,
            vec![SelectionRect {
                x: 0.11,
                y: 0.10,
                width: 0.25,
                height: 0.04,
            }],
            "old".into(),
            "new".into(),
        )
        .expect("PDFium should replace the selected source text");

        let pdfium = super::shared_pdfium().expect("bundled PDFium should bind");
        let document = pdfium
            .load_pdf_from_byte_vec(updated, None)
            .expect("updated PDF should reopen");
        let page = document.pages().get(0).expect("PDF should retain its page");
        let object_text = page
            .objects()
            .iter()
            .filter_map(|object| object.as_text_object().map(|text| text.text()))
            .collect::<String>();

        assert_eq!(object_text, "new value");
    }

    #[test]
    fn shifts_following_text_on_the_same_line_when_replacement_grows() {
        let selected = (50.0, 120.0, 700.0, 720.0);
        let following = (200.0, 260.0, 700.0, 720.0);
        let shift = shift_following_text_on_same_line(selected, following, 40.0);

        assert_eq!(shift, 40.0);
    }

    #[test]
    fn uses_available_space_before_text_to_fit_the_page_edge() {
        let shift = left_shift_to_fit_page(500.0, 614.0, Some(450.0), None, 4.0, 0.0, 612.0)
            .expect("a small adjustment should preserve paragraph alignment");

        assert_eq!(shift, 4.0);
    }

    #[test]
    fn refuses_to_shift_text_into_the_previous_fragment() {
        let error = left_shift_to_fit_page(500.0, 650.0, Some(480.0), None, 50.0, 0.0, 612.0)
            .expect_err("the replacement should not overlap preceding text");

        assert!(error.contains("alteraría la alineación"));
    }

    #[test]
    fn fits_downstream_text_as_part_of_the_same_line() {
        let shift = left_shift_to_fit_page(500.0, 580.0, Some(450.0), Some(605.0), 5.0, 0.0, 612.0)
            .expect("the complete line should fit after a small adjustment");

        assert_eq!(shift, 0.0);
    }

    #[test]
    fn rejects_edge_replacement_that_would_misalign_the_paragraph() {
        let error = replace_pdf_text_bytes(
            minimal_text_pdf_at(500),
            1,
            vec![SelectionRect {
                x: 0.79,
                y: 0.08,
                width: 0.18,
                height: 0.05,
            }],
            "old".into(),
            "a much longer replacement string".into(),
        )
        .expect_err("a large left shift should not distort the paragraph layout");

        assert!(error.contains("alteraría la alineación"));
    }

    #[test]
    fn maps_pdf_points_to_the_rotated_view_shown_by_the_viewer() {
        let view = PageView { left: 0.0, bottom: 0.0, right: 600.0, top: 800.0, rotation: 90 };
        // Esquina inferior izquierda del PDF = arriba a la izquierda en pantalla.
        assert_eq!(view.to_view(0.0, 0.0), (0.0, 0.0));
        assert_eq!(view.to_view(0.0, 800.0), (1.0, 0.0));
        assert_eq!(view.to_view(600.0, 0.0), (0.0, 1.0));

        let cropped = PageView { left: 50.0, bottom: 100.0, right: 450.0, top: 500.0, rotation: 0 };
        assert_eq!(cropped.to_view(50.0, 500.0), (0.0, 0.0));
        assert_eq!(cropped.rect_to_view(50.0, 100.0, 250.0, 300.0), (0.0, 0.5, 0.5, 1.0));
    }

    #[test]
    fn replaces_text_selected_on_a_rotated_page() {
        // Texto en x=72, y≈700 de una página 612x792 con /Rotate 90. En la
        // vista (792 de ancho, 612 de alto) queda arriba a la derecha:
        // u ≈ 700/792 ≈ 0.88, v ≈ 72/612 ≈ 0.12 hacia abajo.
        let updated = replace_pdf_text_bytes(
            minimal_text_pdf_with(72, "/Rotate 90"),
            1,
            vec![SelectionRect { x: 0.86, y: 0.10, width: 0.06, height: 0.15 }],
            "old".into(),
            "new".into(),
        )
        .expect("the selection on the rotated view should hit the text object");

        let document = shared_pdfium()
            .unwrap()
            .load_pdf_from_byte_vec(updated, None)
            .unwrap();
        let page = document.pages().get(0).unwrap();
        let text = page
            .objects()
            .iter()
            .filter_map(|object| object.as_text_object().map(|text| text.text()))
            .collect::<String>();
        assert_eq!(text, "new value");
    }

    #[test]
    fn unpacks_export_files_sent_as_one_binary_body() {
        let mut body = Vec::new();
        for (name, data) in [("uno.pdf", &b"%PDF-1"[..]), ("dós.png", &b""[..])] {
            body.extend_from_slice(&(name.len() as u32).to_le_bytes());
            body.extend_from_slice(name.as_bytes());
            body.extend_from_slice(&(data.len() as u64).to_le_bytes());
            body.extend_from_slice(data);
        }

        let files = unpack_export_files(&body).expect("valid package");
        assert_eq!(files.len(), 2);
        assert_eq!(files[0].name, "uno.pdf");
        assert_eq!(files[0].bytes, b"%PDF-1");
        assert_eq!(files[1].name, "dós.png");
        assert!(files[1].bytes.is_empty());

        assert!(unpack_export_files(&body[..body.len() - 3]).is_err());
    }
}
