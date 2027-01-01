//! One bounded snapshot per explicit request. No local checkout or per-line fetch.
use super::*;

const BLOB_LIMIT: usize = 1024 * 1024;
const GITHUB_BLAME: &str = r#"
query FileBlame($owner:String!,$repo:String!,$oid:GitObjectID!,$path:String!) {
  repository(owner:$owner,name:$repo) {
    object(oid:$oid) {
      ... on Commit {
        oid
        file(path:$path) { object { ... on Blob { text isBinary isTruncated } } }
        blame(path:$path) {
          ranges { startingLine endingLine commit { oid authoredDate messageHeadline author { name email } } }
        }
      }
    }
  }
}"#;

fn valid_file(path: &str) -> bool {
    path.len() <= 2048
        && !path.chars().any(char::is_control)
        && !path.contains('\\')
        && path
            .split('/')
            .all(|p| !matches!(p, "" | "." | "..") && !p.eq_ignore_ascii_case(".git"))
}

impl<T: Transport> Project<'_, T> {
    pub(super) async fn blame(&self, request: &Request) -> Output {
        let sha = expected_sha(request, "sha")?;
        let path = param(request, "path");
        if !valid_file(path) {
            return Err("invalid".into());
        }
        let limit = if request.params.get("light").and_then(Value::as_bool) == Some(true) {
            1500
        } else {
            3000
        };
        match self.site {
            Gitea => Err("unsupported".into()),
            GitHub => {
                let (owner, repo) = self.path.split_once('/').ok_or("invalid")?;
                let body = json!({"query":GITHUB_BLAME,"variables":{"owner":owner,"repo":repo,"oid":sha,"path":path}});
                let (data, _) = self.session.send("POST", &["graphql"], &[], body).await?;
                github(&data, sha, limit)
            }
            GitLab | Gitee => {
                let route: &[&str] = if self.site == GitLab {
                    &["repository", "files", path, "blame"]
                } else {
                    &["blame", path]
                };
                let data = self.read(route, &[("ref", sha)]).await?;
                groups(&data, limit)
            }
        }
    }
}

fn attribution(commit: &Value, start: usize, count: usize) -> Output {
    let sha = ["oid", "id", "sha"]
        .iter()
        .find_map(|key| commit[*key].as_str())
        .ok_or("failed")?;
    if !matches!(sha.len(), 40 | 64) || !sha.bytes().all(|c| c.is_ascii_hexdigit()) {
        return Err("failed".into());
    }
    let pick = |flat: &str, child: &str| {
        commit[flat]
            .as_str()
            .unwrap_or_else(|| text(&commit["author"][child]))
            .chars()
            .take(256)
            .collect::<String>()
    };
    let summary = ["messageHeadline", "title", "message"]
        .iter()
        .find_map(|key| commit[*key].as_str())
        .unwrap_or_default()
        .lines()
        .next()
        .unwrap_or_default()
        .chars()
        .take(256)
        .collect::<String>();
    Ok(json!({
        "startLine":start,"lineCount":count,"sha":sha,
        "author":pick("author_name","name"), "email":pick("author_email","email"),
        "date":if commit["authoredDate"].is_string(){pick("authoredDate","date")}else{pick("authored_date","date")},
        "summary":summary
    }))
}

fn github(data: &Value, sha: &str, limit: usize) -> Output {
    if let Some(error) = array(&data["errors"]).first() {
        return Err(match text(&error["type"]) {
            "FORBIDDEN" => "denied",
            "RATE_LIMITED" => "limited",
            "NOT_FOUND" => "missing",
            _ => "failed",
        }
        .into());
    }
    let commit = &data["data"]["repository"]["object"];
    if commit["oid"] != sha {
        return Err("stale".into());
    }
    let blob = &commit["file"]["object"];
    if blob["isBinary"] == true {
        return Err("unsupported".into());
    }
    let contents = blob["text"].as_str().ok_or("unsupported")?;
    if blob["isTruncated"] == true || contents.len() > BLOB_LIMIT {
        return Err("large".into());
    }
    if contents.contains('\0') {
        return Err("unsupported".into());
    }
    let mut lines = contents.lines().take(limit + 1).collect::<Vec<_>>();
    let truncated = lines.len() > limit;
    lines.truncate(limit);
    let mut ranges = Vec::new();
    let mut covered = 0;
    for block in commit["blame"]["ranges"].as_array().ok_or("failed")? {
        if covered == lines.len() {
            break;
        }
        let first = block["startingLine"].as_u64().ok_or("failed")? as usize;
        let last = block["endingLine"].as_u64().ok_or("failed")? as usize;
        if first != covered + 1 || last < first || (!truncated && last > lines.len()) {
            return Err("stale".into());
        }
        let end = last.min(lines.len());
        ranges.push(attribution(&block["commit"], first, end - covered)?);
        covered = end;
    }
    if covered != lines.len() {
        return Err("stale".into());
    }
    Ok(json!({"lines":lines,"ranges":ranges,"truncated":truncated}))
}

fn groups(data: &Value, limit: usize) -> Output {
    let mut lines = Vec::new();
    let mut ranges = Vec::new();
    let mut bytes = 0;
    let mut truncated = false;
    for group in data.as_array().ok_or("failed")? {
        let start = lines.len();
        for line in group["lines"].as_array().ok_or("failed")? {
            if lines.len() >= limit {
                truncated = true;
                break;
            }
            let value = line.as_str().ok_or("failed")?;
            if value.contains('\0') {
                return Err("unsupported".into());
            }
            bytes += value.len() + 1;
            if bytes > BLOB_LIMIT {
                return Err("large".into());
            }
            lines.push(value);
        }
        if lines.len() > start {
            ranges.push(attribution(
                &group["commit"],
                start + 1,
                lines.len() - start,
            )?);
        }
        if truncated {
            break;
        }
    }
    Ok(json!({"lines":lines,"ranges":ranges,"truncated":truncated}))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn blame_ranges_are_ordered_bounded_and_consistent_between_providers() {
        let sha = "a".repeat(40);
        let commit = json!({"oid":sha,"author":{"name":"demo","email":"a@local","date":"today"},"message":"hello"});
        for limit in 1..=4 {
            let graph = json!({"data":{"repository":{"object":{"oid":sha,"file":{"object":{"text":"first\n\nlast\n"}},"blame":{"ranges":[{"startingLine":1,"endingLine":2,"commit":commit},{"startingLine":3,"endingLine":3,"commit":commit}]}}}}});
            let output = github(&graph, &sha, limit).unwrap();
            for revision in [
                json!({"sha":sha,"author":commit["author"],"message":"hello"}),
                json!({"id":sha,"author_name":"demo","author_email":"a@local","authored_date":"today","title":"hello"}),
            ] {
                let rest = json!([{"commit":revision,"lines":["first",""]},{"commit":revision,"lines":["last"]}]);
                assert_eq!(groups(&rest, limit).unwrap(), output);
            }
            assert_eq!(output["truncated"], limit < 3);
            let mut wrong = graph;
            wrong["data"]["repository"]["object"]["blame"]["ranges"][0]["startingLine"] = 2.into();
            assert_eq!(github(&wrong, &sha, limit).unwrap_err(), "stale");
        }
        assert_eq!(
            github(&json!({"errors":[{"type":"FORBIDDEN"}]}), &sha, 10).unwrap_err(),
            "denied"
        );
        for file in [
            "/root",
            "../secret",
            "dir/.git/x",
            "dir//file",
            "x\nabc",
            "foo\\bar",
        ] {
            assert!(!valid_file(file));
        }
        assert!(valid_file("源 码/README#1.md"));
    }
}
