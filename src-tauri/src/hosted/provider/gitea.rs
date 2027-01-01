//! Gitea's commit and PR endpoints return Git's unified patch as text.
//! Never check out files, run Git, or trust a download link from the provider.
use super::*;
use history::{MAX_FILES, MAX_PATCH_BYTES, MAX_TOTAL_BYTES};

impl<T: Transport> Project<'_, T> {
    pub(super) async fn gitea_diff(&self, request: &Request) -> Output {
        if request.operation == "commit" {
            let sha = expected_sha(request, "sha")?;
            let diff = self
                .read(&["git", "commits", &format!("{sha}.diff")], &[])
                .await?;
            return changes(&diff, &Value::Null, false);
        }
        let head = ref_param(request, "source")?;
        let base = ref_param(request, "target")?;
        let range = format!("{base}...{head}");
        let route = ["compare", &range];
        let options = [("verification", "false"), ("files", "false")];
        let diff = self
            .read(&route, &[options[0], options[1], ("output", "diff")])
            .await?;
        // Older instances only return comparison commits. Preserve those and
        // explicitly mark unavailable patches, never synthesize a net patch.
        if diff["commits"].is_array() {
            return history::changes(&json!([]), &diff["commits"], true);
        }
        let metadata = self.read(&route, &options).await?;
        let commits = &metadata["commits"];
        let partial = metadata["total_commits"]
            .as_u64()
            .is_some_and(|n| n > array(commits).len() as u64);
        changes(&diff, commits, partial)
    }
}

// Git quotes non-ASCII UTF-8 bytes using C octal escapes by default.
fn filename(raw: &str) -> Option<String> {
    let raw = raw.trim_end_matches('\t');
    if raw.is_empty() || raw.len() > 16384 {
        return None;
    }
    if !raw.starts_with('"') {
        return Some(raw.to_owned());
    }
    let mut input = raw.strip_prefix('"')?.strip_suffix('"')?.bytes();
    let mut bytes = Vec::new();
    while let Some(byte) = input.next() {
        bytes.push(if byte != b'\\' {
            byte
        } else {
            match input.next()? {
                b't' => b'\t',
                b'n' => b'\n',
                b'r' => b'\r',
                b'a' => 7,
                b'b' => 8,
                b'f' => 12,
                b'v' => 11,
                c @ (b'"' | b'\\') => c,
                c @ b'0'..=b'3' => {
                    let digit = |b: u8| (b'0'..=b'7').contains(&b).then(|| b - b'0');
                    (c - b'0') * 64 + digit(input.next()?)? * 8 + digit(input.next()?)?
                }
                _ => return None,
            }
        });
    }
    String::from_utf8(bytes).ok()
}

fn side(raw: &str, prefix: &str) -> Option<String> {
    Some(filename(raw)?.strip_prefix(prefix)?.to_owned())
}

fn file(section: &str, remaining: &mut usize) -> Option<Value> {
    let (names, content) = section.split_once('\n')?;
    let mut old = None;
    let mut new = None;
    let mut status = "modified";
    let mut patch = "";
    let mut rest = content;
    while !rest.is_empty() {
        if rest.starts_with("@@ ") {
            patch = rest;
            break;
        }
        let (line, next) = rest.split_once('\n').unwrap_or((rest, ""));
        rest = next;
        if line.starts_with("new file mode ") || line == "--- /dev/null" {
            status = "added";
        } else if line.starts_with("deleted file mode ") || line == "+++ /dev/null" {
            status = "deleted";
        } else if let Some(path) = line.strip_prefix("--- ") {
            old = side(path, "a/");
        } else if let Some(path) = line.strip_prefix("+++ ") {
            new = side(path, "b/");
        } else if let Some(path) = line
            .strip_prefix("rename from ")
            .or_else(|| line.strip_prefix("copy from "))
        {
            old = filename(path);
            status = if line.starts_with("rename ") {
                "renamed"
            } else {
                "copied"
            };
        } else if let Some(path) = line
            .strip_prefix("rename to ")
            .or_else(|| line.strip_prefix("copy to "))
        {
            new = filename(path);
        }
    }
    // Binary, mode-only and empty files may omit both --- and +++.
    if old.is_none() && new.is_none() {
        if names.len() > 32768 {
            return None;
        }
        let (a, b) = if let Some(parts) = names.split_once(" b/") {
            (parts.0, format!("b/{}", parts.1))
        } else {
            let (a, b) = names.split_once(" \"b/")?;
            (a, format!("\"b/{b}"))
        };
        old = side(a, "a/");
        new = side(&b, "b/");
        if old != new {
            return None;
        }
    }
    let path = new.as_ref().or(old.as_ref())?;
    let mut file = json!({"filename": path, "previous_filename": old, "status":status});
    if !patch.is_empty() && patch.len() <= MAX_PATCH_BYTES && patch.len() <= *remaining {
        *remaining -= patch.len();
        let mut adds = 0;
        let mut dels = 0;
        for line in patch.lines() {
            match line.as_bytes().first() {
                Some(b'+') => adds += 1,
                Some(b'-') => dels += 1,
                _ => (),
            }
        }
        file["patch"] = patch.into();
        file["additions"] = adds.into();
        file["deletions"] = dels.into();
    }
    Some(file)
}

pub(super) fn changes(diff: &Value, commits: &Value, mut truncated: bool) -> Output {
    let raw = diff.as_str().ok_or("unsupported")?;
    let mut files = Vec::new();
    let mut remaining = MAX_TOTAL_BYTES;
    if !raw.is_empty() {
        let mut rest = raw.strip_prefix("diff --git ").ok_or("unsupported")?;
        for _ in 0..MAX_FILES {
            let end = rest.find("\ndiff --git ").map_or(rest.len(), |n| n + 1);
            if let Some(item) = file(&rest[..end], &mut remaining) {
                files.push(item);
            } else {
                truncated = true;
            }
            rest = rest[end..].strip_prefix("diff --git ").unwrap_or_default();
            if rest.is_empty() {
                break;
            }
        }
        truncated |= !rest.is_empty();
    }
    history::changes(&Value::Array(files), commits, truncated)
}
