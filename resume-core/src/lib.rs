//! Local DOCX text extraction; no network, filesystem or AI access.
use quick_xml::{Reader, escape::unescape, events::Event};
use std::io::{Cursor, Read};
use zip::ZipArchive;

const MAX_FILE: usize = 5 * 1024 * 1024;
const MAX_XML: u64 = 8 * 1024 * 1024;
const MAX_TEXT: usize = 20_000;

/// Extract editable text in document order from a Word document.
pub fn extract_docx(bytes: &[u8]) -> Result<String, &'static str> {
    if bytes.is_empty() || bytes.len() > MAX_FILE {
        return Err("Invalid document size");
    }
    let mut archive = ZipArchive::new(Cursor::new(bytes)).map_err(|_| "Invalid DOCX")?;
    let file = archive
        .by_name("word/document.xml")
        .map_err(|_| "Missing document")?;
    if file.size() > MAX_XML {
        return Err("Document content too large");
    }
    let mut xml = Vec::new();
    file.take(MAX_XML + 1)
        .read_to_end(&mut xml)
        .map_err(|_| "Cannot read document")?;
    if xml.len() as u64 > MAX_XML {
        return Err("Document content too large");
    }
    parse_document(&xml)
}

fn parse_document(xml: &[u8]) -> Result<String, &'static str> {
    let mut reader = Reader::from_reader(xml);
    let mut text = String::new();
    let mut units = 0;
    loop {
        let event = reader.read_event().map_err(|_| "Invalid document XML")?;
        let fragment = match event {
            Event::Start(element) if element.local_name().as_ref() == "t" => {
                let raw = reader
                    .read_text(element.name())
                    .map_err(|_| "Invalid document text")?;
                let decoded = raw.xml_content(quick_xml::XmlVersion::Implicit1_0);
                if decoded.contains('<') {
                    return Err("Invalid document text");
                }
                unescape(&decoded)
                    .map_err(|_| "Invalid document text")?
                    .into_owned()
            }
            Event::End(element) if element.local_name().as_ref() == "p" => "\n".into(),
            Event::Empty(element) if element.local_name().as_ref() == "tab" => "\t".into(),
            Event::Empty(element) if element.local_name().as_ref() == "br" => "\n".into(),
            Event::DocType(_) => return Err("Unsupported document declaration"),
            Event::Eof => break,
            _ => continue,
        };
        units += fragment.encode_utf16().count();
        if units > MAX_TEXT {
            return Err("Resume exceeds 20,000 characters");
        }
        text.push_str(&fragment);
    }
    let text = text.trim().to_owned();
    if text.is_empty() {
        return Err("No extractable text");
    }
    Ok(text)
}

// Each browser worker owns a separate WASM instance. JS writes into the input
// vector between calls and reads the output before the next call.
#[cfg(target_arch = "wasm32")]
mod wasm {
    use super::{MAX_FILE, extract_docx};
    use std::cell::RefCell;

    thread_local! {
        static INPUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
        static OUTPUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn input_buffer(length: usize) -> *mut u8 {
        if length == 0 || length > MAX_FILE {
            return std::ptr::null_mut();
        }
        INPUT.with(|input| {
            let mut input = input.borrow_mut();
            input.resize(length, 0);
            input.as_mut_ptr()
        })
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn extract() -> i32 {
        let result = INPUT.with(|input| extract_docx(&input.borrow()));
        OUTPUT.with(|output| {
            let mut output = output.borrow_mut();
            match result {
                Ok(text) => {
                    *output = text.into_bytes();
                    output.len() as i32
                }
                Err(message) => {
                    *output = message.as_bytes().to_vec();
                    -(output.len() as i32)
                }
            }
        })
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn output_buffer() -> *const u8 {
        OUTPUT.with(|output| output.borrow().as_ptr())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use zip::{ZipWriter, write::SimpleFileOptions};

    fn docx(xml: &str) -> Vec<u8> {
        let mut writer = ZipWriter::new(Cursor::new(Vec::new()));
        writer
            .start_file("word/document.xml", SimpleFileOptions::default())
            .unwrap();
        writer.write_all(xml.as_bytes()).unwrap();
        writer.finish().unwrap().into_inner()
    }

    #[test]
    fn extracts_paragraphs_and_escaped_text() {
        let bytes = docx(
            r#"<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Java &amp; Rust</w:t></w:r><w:r><w:tab/><w:t>2026</w:t></w:r></w:p><w:p><w:r><w:t>工程</w:t></w:r></w:p></w:body></w:document>"#,
        );
        assert_eq!(extract_docx(&bytes), Ok("Java & Rust\t2026\n工程".into()));
    }

    #[test]
    fn rejects_invalid_empty_and_overlong_documents() {
        assert!(extract_docx(b"not a zip").is_err());
        assert!(extract_docx(&docx("<w:p/>")).is_err());
        let long = format!("<w:p><w:t>{}</w:t></w:p>", "a".repeat(MAX_TEXT + 1));
        assert!(extract_docx(&docx(&long)).is_err());
    }
}
