use super::git_graph::{bounded, read_job, strings, valid_sha};
use crate::{
    error::{AppError, AppResult},
    state::AppState,
};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::Read,
    sync::atomic::{AtomicBool, Ordering},
};
use tauri::{State, Window};

#[derive(Serialize)]
pub struct ImageSide {
    data: Option<String>,
    skipped: bool,
}
#[derive(Serialize)]
pub struct ImageComparison {
    mime: String,
    before: ImageSide,
    after: ImageSide,
}
fn mime(rel: &str) -> Option<&'static str> {
    match rel.rsplit('.').next()?.to_ascii_lowercase().as_str() {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "gif" => Some("image/gif"),
        "webp" => Some("image/webp"),
        "bmp" => Some("image/bmp"),
        "svg" => Some("image/svg+xml"),
        _ => None,
    }
}
fn base64(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut result = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let n = ((chunk[0] as u32) << 16)
            | ((chunk.get(1).copied().unwrap_or(0) as u32) << 8)
            | chunk.get(2).copied().unwrap_or(0) as u32;
        result.push(TABLE[(n >> 18) as usize] as char);
        result.push(TABLE[((n >> 12) & 63) as usize] as char);
        result.push(if chunk.len() > 1 {
            TABLE[((n >> 6) & 63) as usize] as char
        } else {
            '='
        });
        result.push(if chunk.len() > 2 {
            TABLE[(n & 63) as usize] as char
        } else {
            '='
        });
    }
    result
}
fn dimensions(bytes: &[u8], mime: &str) -> Option<(u32, u32)> {
    let be = |at: usize| {
        bytes
            .get(at..at + 4)
            .map(|s| u32::from_be_bytes(s.try_into().unwrap()))
    };
    let le = |at: usize| {
        bytes
            .get(at..at + 4)
            .map(|s| u32::from_le_bytes(s.try_into().unwrap()))
    };
    match mime {
        "image/png"
            if bytes.starts_with(b"\x89PNG\r\n\x1a\n")
                && !bytes.windows(4).any(|s| s == b"acTL") =>
        {
            Some((be(16)?, be(20)?))
        }
        "image/gif" if bytes.starts_with(b"GIF8") => Some((
            u16::from_le_bytes(bytes.get(6..8)?.try_into().ok()?) as u32,
            u16::from_le_bytes(bytes.get(8..10)?.try_into().ok()?) as u32,
        )),
        "image/bmp" if bytes.starts_with(b"BM") => Some((le(18)?, (le(22)? as i32).unsigned_abs())),
        "image/webp" if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") => {
            match bytes.get(12..16)? {
                b"VP8X" if bytes.get(20)? & 2 == 0 => {
                    Some((1 + (le(24)? & 0xffffff), 1 + (le(27)? & 0xffffff)))
                }
                b"VP8L" if bytes.get(20) == Some(&0x2f) => {
                    let n = le(21)?;
                    Some((1 + (n & 0x3fff), 1 + ((n >> 14) & 0x3fff)))
                }
                b"VP8 " if bytes.get(23..26) == Some(b"\x9d\x01\x2a") => Some((
                    (u16::from_le_bytes(bytes.get(26..28)?.try_into().ok()?) & 0x3fff) as u32,
                    (u16::from_le_bytes(bytes.get(28..30)?.try_into().ok()?) & 0x3fff) as u32,
                )),
                _ => None,
            }
        }
        "image/jpeg" if bytes.starts_with(b"\xff\xd8") => {
            let mut at = 2;
            while at + 4 < bytes.len() {
                if bytes[at] != 0xff {
                    return None;
                }
                let marker = bytes[at + 1];
                at += 2;
                if marker == 0xff {
                    at -= 1;
                    continue;
                }
                if matches!(marker, 0xd8 | 0x01 | 0xd0..=0xd7) {
                    continue;
                }
                if marker == 0xda || marker == 0xd9 {
                    return None;
                }
                let len = u16::from_be_bytes(bytes.get(at..at + 2)?.try_into().ok()?) as usize;
                if matches!(marker, 0xc0..=0xc3 | 0xc5..=0xc7 | 0xc9..=0xcb | 0xcd..=0xcf) {
                    return Some((
                        u16::from_be_bytes(bytes.get(at + 5..at + 7)?.try_into().ok()?) as u32,
                        u16::from_be_bytes(bytes.get(at + 3..at + 5)?.try_into().ok()?) as u32,
                    ));
                }
                if len < 2 {
                    return None;
                }
                at = at.checked_add(len)?;
            }
            None
        }
        _ => None,
    }
}
fn side(bytes: Option<Vec<u8>>, kind: &str, limit: usize) -> ImageSide {
    let Some(bytes) = bytes else {
        return ImageSide {
            data: None,
            skipped: false,
        };
    };
    let safe = bytes.len() <= limit
        && if kind == "image/svg+xml" {
            std::str::from_utf8(&bytes).is_ok_and(|s| {
                !s.to_ascii_lowercase().contains("<!doctype")
                    && !s.to_ascii_lowercase().contains("<!entity")
            })
        } else {
            dimensions(&bytes, kind).is_some_and(|(w, h)| {
                w > 0 && h > 0 && w <= 4096 && h <= 4096 && w as u64 * h as u64 <= 16_777_216
            })
        };
    ImageSide {
        data: safe.then(|| base64(&bytes)),
        skipped: !safe,
    }
}
fn revision(
    root: &str,
    rel: &str,
    revision: &str,
    limit: usize,
    cancel: &AtomicBool,
) -> AppResult<Option<Vec<u8>>> {
    let object = format!("{revision}:{rel}");
    let size = match bounded(
        root,
        &strings(&["cat-file", "-s", &object]),
        1024,
        Some(cancel),
    ) {
        Ok(bytes) => String::from_utf8_lossy(&bytes)
            .trim()
            .parse::<usize>()
            .map_err(|_| AppError::c("git.readFailed"))?,
        Err(error)
            if error
                .params
                .get("exitCode")
                .is_some_and(|code| code == "128") =>
        {
            return Ok(None)
        }
        Err(error) => return Err(error),
    };
    if size > limit {
        return Ok(Some(vec![0; limit + 1]));
    }
    bounded(
        root,
        &strings(&["cat-file", "blob", &object]),
        limit + 1,
        Some(cancel),
    )
    .map(Some)
}
#[tauri::command(async)]
pub fn git_image_comparison(
    state: State<'_, AppState>,
    window: Window,
    root: String,
    request_id: String,
    rel: String,
    sha: Option<String>,
    parent: Option<String>,
    staged: Option<bool>,
    limit: usize,
) -> AppResult<ImageComparison> {
    if !(1024..=8 * 1024 * 1024).contains(&limit) {
        return Err(AppError::c("git.invalidQuery"));
    }
    let kind = mime(&rel).ok_or_else(|| AppError::c("git.invalidQuery"))?;
    let path = state.authorize_window(window.label(), &root)?;
    let absolute = crate::state::resolve_in_root(&path, &rel)?;
    crate::state::assert_inside(&path, &absolute)?;
    let guard = read_job(&state, &window, &root, &request_id)?;
    let (before, after) = if let Some(sha) = sha {
        valid_sha(&sha)?;
        if let Some(parent) = parent.as_deref() {
            valid_sha(parent)?;
        }
        (
            parent
                .as_deref()
                .map(|parent| revision(&root, &rel, parent, limit, &guard.job.cancel))
                .transpose()?
                .flatten(),
            revision(&root, &rel, &sha, limit, &guard.job.cancel)?,
        )
    } else if staged == Some(true) {
        (
            revision(&root, &rel, "HEAD", limit, &guard.job.cancel)?,
            revision(&root, &rel, "", limit, &guard.job.cancel)?,
        )
    } else {
        let before = revision(
            &root,
            &rel,
            if staged == Some(false) { "" } else { "HEAD" },
            limit,
            &guard.job.cancel,
        )?;
        let after = match fs::symlink_metadata(&absolute) {
            Ok(metadata) if metadata.is_file() => {
                let mut bytes = Vec::new();
                fs::File::open(&absolute)?
                    .take((limit + 1) as u64)
                    .read_to_end(&mut bytes)?;
                Some(bytes)
            }
            Ok(_) => return Err(AppError::c("git.invalidQuery")),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => None,
            Err(error) => return Err(AppError::io(&absolute, error)),
        };
        (before, after)
    };
    if guard.job.cancel.load(Ordering::Relaxed) {
        return Err(AppError::c("git.readCancelled"));
    }
    Ok(ImageComparison {
        mime: kind.into(),
        before: side(before, kind, limit),
        after: side(after, kind, limit),
    })
}
#[tauri::command]
pub fn git_avatar_url(email: String) -> AppResult<String> {
    if email.len() > 320 || email.chars().any(char::is_control) {
        return Err(AppError::c("git.invalidIdentity"));
    }
    Ok(format!(
        "https://www.gravatar.com/avatar/{:x}?s=96&d=identicon",
        Sha256::digest(email.trim().to_lowercase().as_bytes())
    ))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn image_limits_apply_before_encoding_and_svg_cannot_expand_entities() {
        assert_eq!(base64(b"abc"), "YWJj");
        assert_eq!(base64(b"ab"), "YWI=");
        assert!(
            side(
                Some(b"<!DOCTYPE svg [<!ENTITY x 'bad'>]><svg/>".to_vec()),
                "image/svg+xml",
                1024
            )
            .skipped
        );
        let mut bytes = b"\x89PNG\r\n\x1a\n\0\0\0\x0dIHDR".to_vec();
        bytes.extend(8192u32.to_be_bytes());
        bytes.extend(8192u32.to_be_bytes());
        assert!(side(Some(bytes), "image/png", 1024).skipped);
        assert!(side(Some(vec![0; 2048]), "image/svg+xml", 1024).skipped);
        assert!(git_avatar_url("someone@example.test".into())
            .unwrap()
            .starts_with("https://www.gravatar.com/avatar/"));
    }
}
