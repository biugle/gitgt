//! One bounded scan for control characters, line counts and original line endings.
//! Only opening a document normalizes it. Menu checks and save validation don't
//! need to allocate a second string or change the original bytes.
use super::{check_cancel, invalid, EditorMetadata};
use crate::{
    commands::git,
    error::{AppError, AppResult},
};
use std::{borrow::Cow, sync::atomic::AtomicBool};

pub(super) const CHUNK: usize = 64 * 1024;
const BOM: &str = "\u{feff}";

pub(super) fn too_large(limit: usize) -> AppError {
    AppError::p("editor.tooLarge", [("maxBytes", limit.to_string())])
}

#[derive(Default)]
struct Endings {
    lf: usize,
    cr: usize,
    crlf: usize,
}

fn scan(text: &str, cancel: &AtomicBool) -> AppResult<Endings> {
    let max = git::preview_defaults().editor_lines;
    let mut counts = Endings::default();
    let mut after_cr = false;
    for chunk in text.as_bytes().chunks(CHUNK) {
        check_cancel(cancel)?;
        for &byte in chunk {
            match byte {
                b'\n' => {
                    counts.lf += 1;
                    counts.crlf += usize::from(after_cr);
                    if counts.lf >= max {
                        return Err(AppError::p(
                            "editor.tooManyLines",
                            [("maxLines", max.to_string())],
                        ));
                    }
                }
                b'\r' => counts.cr += 1,
                b'\t' | 0x0c | b' '..=255 => {}
                _ => return Err(AppError::c("editor.binary")),
            }
            after_cr = byte == b'\r';
        }
    }

    // A mistaken selection must never reveal private key material in an IPC document.
    for (index, line) in text.lines().enumerate() {
        if index % 2048 == 0 {
            check_cancel(cancel)?;
        }
        if line.len() < "PuTTY-User-Key-File-".len() {
            continue;
        }
        let line = line.trim_start();
        if (line.starts_with("-----BEGIN ") && line.contains("PRIVATE KEY-----"))
            || line.starts_with("PuTTY-User-Key-File-")
            || line.starts_with("---- BEGIN SSH2 ENCRYPTED PRIVATE KEY ----")
        {
            return Err(invalid());
        }
    }
    check_cancel(cancel)?;
    Ok(counts)
}

pub(super) fn decode(
    bytes: Vec<u8>,
    log: bool,
    raw_log: bool,
    cancel: &AtomicBool,
) -> AppResult<(&'static str, &'static str, String)> {
    let text = String::from_utf8(bytes).map_err(|_| AppError::c("editor.encoding"))?;
    let (encoding, body) = match text.strip_prefix(BOM) {
        Some(body) => ("utf8-bom", body),
        None => ("utf8", text.as_str()),
    };
    let counts = scan(body, cancel)?;
    let eol = if log && raw_log {
        "raw"
    } else if counts.cr == 0 {
        "lf"
    } else if counts.cr == counts.crlf && counts.cr == counts.lf {
        "crlf"
    } else if log {
        "raw"
    } else {
        return Err(AppError::c("editor.mixedEol"));
    };
    Ok((encoding, eol, text))
}

pub(super) fn normalize(mut text: String, info: &EditorMetadata) -> String {
    if info.encoding == "utf8-bom" {
        text.drain(..BOM.len());
    }
    if info.eol == "crlf" {
        text.retain(|ch| ch != '\r');
    }
    text
}

pub(super) fn encode<'a>(info: &EditorMetadata, text: &'a str) -> AppResult<Cow<'a, [u8]>> {
    let bom = info.encoding == "utf8-bom";
    let crlf = info.eol == "crlf";
    let length = text.len() + if bom { BOM.len() } else { 0 };
    if length > info.max_bytes {
        return Err(too_large(info.max_bytes));
    }
    let counts = scan(text, &AtomicBool::new(false))?;
    if info.eol != "raw" && counts.cr != 0 {
        return Err(AppError::c("editor.mixedEol"));
    }
    if !bom && text.starts_with(BOM) {
        return Err(AppError::c("editor.encoding"));
    }
    if !bom && (!crlf || counts.lf == 0) {
        return Ok(Cow::Borrowed(text.as_bytes()));
    }
    let length = length + if crlf { counts.lf } else { 0 };
    if length > info.max_bytes {
        return Err(too_large(info.max_bytes));
    }
    let mut bytes = Vec::with_capacity(length);
    if bom {
        bytes.extend_from_slice(BOM.as_bytes());
    }
    if crlf {
        for line in text.split_inclusive('\n') {
            if let Some(body) = line.strip_suffix('\n') {
                bytes.extend_from_slice(body.as_bytes());
                bytes.extend_from_slice(b"\r\n");
            } else {
                bytes.extend_from_slice(line.as_bytes());
            }
        }
    } else {
        bytes.extend_from_slice(text.as_bytes());
    }
    Ok(Cow::Owned(bytes))
}
