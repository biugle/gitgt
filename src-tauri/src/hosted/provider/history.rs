use super::*;

pub(super) const MAX_FILES: usize = 100;
const MAX_COMMITS: usize = 100;
pub(super) const MAX_PATCH_BYTES: usize = 256 * 1024;
pub(super) const MAX_TOTAL_BYTES: usize = 1024 * 1024;

fn commit(entry: &Value) -> Option<Value> {
    let nested = entry["commit"].is_object();
    let data = if nested { &entry["commit"] } else { entry };
    let field = |role: &str, key: &str, flat: &str| {
        if nested {
            text(&data[role][key])
        } else {
            text(&entry[flat])
        }
    };
    let sha = text(&entry[if nested { "sha" } else { "id" }]);
    if sha.is_empty() || sha.len() > 64 {
        return None;
    }
    let parents = array(&entry[if nested { "parents" } else { "parent_ids" }])
        .iter()
        .map(|value| {
            if nested {
                text(&value["sha"])
            } else {
                text(value)
            }
        })
        .filter(|value| !value.is_empty() && value.len() <= 64)
        .collect::<Vec<_>>();
    let bounded = |s: &str| s.chars().take(256).collect::<String>();
    let author_date = field("author", "date", "authored_date");
    let committed = field("committer", "date", "committed_date");
    let date = if committed.is_empty() {
        author_date
    } else {
        committed
    };
    let message = data["message"]
        .as_str()
        .unwrap_or_else(|| text(&entry["title"]));
    let title = message
        .lines()
        .next()
        .unwrap_or_default()
        .chars()
        .take(1024)
        .collect::<String>();
    let mut item = json!({
        "sha":sha,"parents":parents,"title":title,
        "author":bounded(field("author","name","author_name")),
        "email":bounded(field("author","email","author_email")),
        "date":bounded(date),
    });
    if !author_date.is_empty() && author_date != date {
        item["authorDate"] = bounded(author_date).into();
    }
    let committer = field("committer", "name", "committer_name");
    if !committer.is_empty() {
        item["committer"] = bounded(committer).into();
        item["committerEmail"] = bounded(field("committer", "email", "committer_email")).into();
    }
    if message.len() > 8192 {
        item["messageTruncated"] = true.into();
    } else if message != title {
        item["message"] = message.into();
    }
    Some(item)
}

fn reference(entry: &Value) -> Option<Value> {
    let name = text(&entry["name"]);
    let sha = entry["commit"]["sha"]
        .as_str()
        .unwrap_or_else(|| text(&entry["commit"]["id"]));
    (valid_ref(name) && !sha.is_empty() && sha.len() <= 64).then(|| {
        json!({
            "name":name, "sha":sha, "protected":entry["protected"] == true
        })
    })
}

fn file_status(file: &Value, delta: &Value) -> &'static str {
    // A wrapped delta can leave the provider's status on the outer file.
    let status = delta["status"]
        .as_str()
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| text(&file["status"]));
    // Git name-status may append a similarity score to copies and renames.
    let scored = |letter: char| {
        status.strip_prefix(letter).is_some_and(|score| {
            score.len() <= 3
                && score.bytes().all(|b| b.is_ascii_digit())
                && score.parse::<u8>().is_ok_and(|n| n <= 100)
        })
    };
    // GitLab exposes the two modes. A change to the executable bit alone is M.
    let kind = |key: &str| match text(&delta[key]) {
        "100644" | "100755" => Some("file"),
        "120000" => Some("symlink"),
        "160000" => Some("gitlink"),
        _ => None,
    };
    match status {
        "added" | "new" | "A" => "A",
        "deleted" | "removed" | "D" => "D",
        "renamed" | "R" => "R",
        "copied" | "C" => "C",
        "T" => "T",
        _ if scored('C') => "C",
        _ if scored('R') => "R",
        _ if delta["new_file"] == true => "A",
        _ if delta["deleted_file"] == true => "D",
        _ if delta["renamed_file"] == true => "R",
        _ => match (kind("a_mode"), kind("b_mode")) {
            (Some(a), Some(b)) if a != b => "T",
            _ => "M",
        },
    }
}

pub(super) fn changes(files: &Value, commits: &Value, mut truncated: bool) -> Output {
    let entries = files.as_array().ok_or("failed")?;
    let revisions = array(commits);
    truncated |= entries.len() > MAX_FILES || revisions.len() > MAX_COMMITS;
    let mut bytes = 0;
    let mut normalized = Vec::new();
    for file in entries.iter().take(MAX_FILES) {
        // Gitee's PR files contain a GitLab-shaped delta inside patch. The same
        // provider's commit and comparison files use a plain unified patch.
        let delta = if file["patch"].is_object() {
            &file["patch"]
        } else {
            file
        };
        let path = delta["new_path"]
            .as_str()
            .unwrap_or_else(|| text(&file["filename"]));
        if path.is_empty() || path.len() > 4096 || path.matches('/').count() > 256 {
            truncated = true;
            continue;
        }
        let old = file["previous_filename"]
            .as_str()
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| text(&delta["old_path"]));
        let mut item = json!({"path":path, "status":file_status(file, delta)});
        if !old.is_empty() && old.len() <= 4096 && old != path {
            item["oldPath"] = json!(old);
        }
        for key in ["additions", "deletions"] {
            if file[key].is_u64() {
                item[key] = file[key].clone();
            }
        }
        let patch = file["patch"]
            .as_str()
            .unwrap_or_else(|| text(&delta["diff"]));
        if file["truncated"] == true
            || delta["too_large"] == true
            || delta["collapsed"] == true
            || patch.is_empty()
            || patch.len() > MAX_PATCH_BYTES
            || bytes + patch.len() > MAX_TOTAL_BYTES
        {
            truncated = true;
        } else {
            bytes += patch.len();
            item["patch"] = json!(patch);
        }
        normalized.push(item);
    }
    let commits = revisions
        .iter()
        .take(MAX_COMMITS)
        .filter_map(commit)
        .collect::<Vec<_>>();
    Ok(json!({"files":normalized, "commits":commits, "truncated":truncated}))
}

impl<T: Transport> Project<'_, T> {
    pub(super) async fn history(&self, request: &Request) -> Output {
        let mut query = Vec::new();
        let kind = match request.operation.as_str() {
            "branches" => "branches",
            "tags" => "tags",
            _ => "commits",
        };
        if kind == "commits" && !param(request, "ref").is_empty() {
            query.push((
                if self.site == GitLab {
                    "ref_name"
                } else {
                    "sha"
                },
                ref_param(request, "ref")?,
            ));
        }
        if self.site == Gitea && kind == "commits" {
            query.extend([
                ("stat", "false"),
                ("verification", "false"),
                ("files", "false"),
            ]);
        }
        let route: &[&str] = if self.site == GitLab {
            &["repository", kind]
        } else {
            &[kind]
        };
        self.read_page(
            route,
            &query,
            PAGE_SIZE,
            if kind == "commits" { commit } else { reference },
        )
        .await
    }

    pub(super) async fn diff(&self, request: &Request) -> Output {
        if self.site == Gitea {
            return self.gitea_diff(request).await;
        }
        let lab = self.site == GitLab;
        let data = if request.operation == "compare" {
            let head = ref_param(request, "source")?;
            let base = ref_param(request, "target")?;
            if lab {
                self.read(&["repository", "compare"], &[("from", base), ("to", head)])
                    .await?
            } else {
                self.read(&["compare", &format!("{base}...{head}")], &[])
                    .await?
            }
        } else {
            let sha = expected_sha(request, "sha")?;
            if lab {
                let data = self
                    .read(
                        &["repository", "commits", sha, "diff"],
                        &[("per_page", "100")],
                    )
                    .await?;
                return changes(&data, &Value::Null, array(&data).len() >= MAX_FILES);
            }
            self.read(&["commits", sha], &[]).await?
        };
        let files = &data[if lab { "diffs" } else { "files" }];
        let truncated = data["truncated"] == true
            || data["compare_timeout"] == true
            || data["total_commits"]
                .as_u64()
                .is_some_and(|total| total > array(&data["commits"]).len() as u64);
        changes(files, &data["commits"], truncated)
    }

    async fn checked_branch(&self, name: &str, sha: &str) -> Output {
        let data = if self.site == GitLab {
            self.read(&["repository", "branches", name], &[]).await?
        } else {
            self.read(&["branches", name], &[]).await?
        };
        let current = reference(&data).ok_or("stale")?;
        if current["name"] != name || current["sha"] != sha {
            return Err("stale".into());
        }
        Ok(data)
    }

    async fn create_ref(&self, tag: bool, name: &str, sha: &str) -> Output {
        let kind = if tag { "tags" } else { "branches" };
        match self.site {
            GitLab => {
                let field = if tag { "tag_name" } else { "branch" };
                self.write(
                    "POST",
                    &["repository", kind],
                    json!({(field):name,"ref":sha}),
                )
                .await?
            }
            GitHub => {
                let prefix = if tag { "tags" } else { "heads" };
                self.write(
                    "POST",
                    &["git", "refs"],
                    json!({"ref":format!("refs/{prefix}/{name}"), "sha":sha}),
                )
                .await?
            }
            Gitea => {
                let body = if tag {
                    json!({"tag_name":name, "target":sha})
                } else {
                    json!({"new_branch_name":name, "old_ref_name":sha})
                };
                self.write("POST", &[kind], body).await?
            }
            Gitee => {
                let field = if tag { "tag_name" } else { "branch_name" };
                self.write("POST", &[kind], json!({(field):name,"refs":sha}))
                    .await?
            }
        };
        Ok(Value::Null)
    }

    // These APIs have no atomic compare-and-delete. Check pending PRs first and
    // then resolve the exact, unprotected ref as close as possible to the DELETE.
    async fn delete_ref(&self, tag: bool, name: &str, sha: &str, info: &Value) -> Output {
        if self.site == Gitee {
            return Err("unsupported".into());
        }
        if !tag {
            if info["defaultBranch"] == name || text(&info["defaultBranch"]).is_empty() {
                return Err("denied".into());
            }
            self.ensure_no_open_pull(name).await?;
            let data = self.checked_branch(name, sha).await?;
            if data["protected"] != false || data["default"] == true {
                return Err("denied".into());
            }
        }
        if self.site == Gitea {
            let path = [if tag { "tags" } else { "branches" }, name];
            if tag {
                let data = self.read(&path, &[]).await?;
                if data["name"] != name || data["commit"]["sha"] != sha {
                    return Err("stale".into());
                }
                if data["id"] != sha {
                    return Err("unsupported".into());
                }
            }
            self.write("DELETE", &path, Value::Null).await?;
        } else if self.site == GitLab {
            let path = ["repository", if tag { "tags" } else { "branches" }, name];
            if tag {
                let data = self.read(&path, &[]).await?;
                if data["protected"] != false {
                    return Err("denied".into());
                }
                if data["name"] != name || data["commit"]["id"] != sha {
                    return Err("stale".into());
                }
                // Annotated tags have a separate target object. The commit SHA
                // selected by the user does not prove that object is unchanged.
                if data["target"] != sha {
                    return Err("unsupported".into());
                }
            }
            self.write("DELETE", &path, Value::Null).await?;
        } else {
            let mut path = vec!["git", "refs", if tag { "tags" } else { "heads" }];
            path.extend(name.split('/'));
            if tag {
                path[1] = "ref";
                let data = self.read(&path, &[]).await?;
                if data["object"]["type"] != "commit" {
                    return Err("unsupported".into());
                }
                if data["ref"] != format!("refs/tags/{name}") || data["object"]["sha"] != sha {
                    return Err("stale".into());
                }
                path[1] = "refs";
            }
            self.write("DELETE", &path, Value::Null).await?;
        }
        Ok(Value::Null)
    }

    async fn merge_branch(&self, request: &Request, sha: &str) -> Output {
        if self.site != GitHub {
            return Err("unsupported".into());
        }
        let source = ref_param(request, "source")?;
        let target = ref_param(request, "target")?;
        if source == target {
            return Err("invalid".into());
        }
        self.checked_branch(source, sha).await?;
        let data = self
            .checked_branch(target, expected_sha(request, "targetSha")?)
            .await?;
        if data["name"] != target || data["protected"] != false {
            return Err("denied".into());
        }
        self.write("POST", &["merges"], json!({"head":sha,"base":target}))
            .await?;
        Ok(Value::Null)
    }

    pub(super) async fn mutate_refs(&self, request: &Request) -> Output {
        let sha = expected_sha(request, "sha")?;
        let info = self.info(false).await?;
        if info["writable"] != true {
            return Err("denied".into());
        }
        if request.operation == "mergeBranch" {
            return self.merge_branch(request, sha).await;
        }
        let name = ref_param(request, "name")?;
        match request.operation.as_str() {
            "createBranch" | "createTag" => {
                self.create_ref(request.operation == "createTag", name, sha)
                    .await
            }
            "deleteBranch" | "deleteTag" => {
                self.delete_ref(request.operation == "deleteTag", name, sha, &info)
                    .await
            }
            _ => Err("unsupported".into()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn commit_graph_inputs_match_across_services() {
        let json = json!({"sha":"A", "parents":[{"sha":"B"},{"sha":"C"}],
            "commit":{"message":"change\n\nbody", "author":{"name":"ann","date":"today"}}});
        let lab = json!({"id":"A","parent_ids":["B","C"],"author_name":"ann","authored_date":"today","title":"change","message":"change\n\nbody"});
        assert_eq!(commit(&json), commit(&lab));
        assert_eq!(commit(&json).unwrap()["title"], "change");
        for field in ["id", "sha"] {
            let name = "feature/a";
            let entry = json!({"name":name,"commit":{(field):"B"},"protected":true});
            assert_eq!(
                reference(&entry).unwrap(),
                json!({"name":name,"sha":"B","protected":true})
            );
        }
    }

    #[test]
    fn commit_dates_and_messages_keep_author_and_commit_metadata_separate() {
        for size in [1, 8192, 8193] {
            let message = "m".repeat(size);
            for data in [
                json!({"id":"a","author_email":"x@y","committed_date":"later","authored_date":"first","message":message}),
                json!({"sha":"a","commit":{"message":message,"author":{"email":"x@y","date":"first"},"committer":{"date":"later"}}}),
            ] {
                let value = commit(&data).unwrap();
                assert_eq!(value["date"], "later");
                assert_eq!(value["email"], "x@y");
                assert_eq!(value["authorDate"], "first");
                assert_eq!(value["messageTruncated"] == true, size > 8192);
                assert_eq!(value["message"].is_string(), size > 1024 && size <= 8192);
            }
        }
    }

    #[test]
    fn file_status_keeps_copies_and_type_changes_distinct_from_edits() {
        for (status, expected) in [
            ("copied", "C"),
            ("C", "C"),
            ("C075", "C"),
            ("R100", "R"),
            ("T", "T"),
            ("changed", "M"),
            ("C101", "M"),
            ("unknown", "M"),
        ] {
            for file in [
                json!({"filename":"dest","previous_filename":"source","status":status,"patch":"diff"}),
                json!({"status":status,"previous_filename":"","patch":{"new_path":"dest","old_path":"source","diff":"diff"}}),
            ] {
                let data = changes(&json!([file]), &Value::Null, false).unwrap();
                let row = &data["files"][0];
                assert_eq!(row["path"], "dest");
                assert_eq!(row["oldPath"], "source");
                assert_eq!(row["status"], expected);
            }
        }
        for (old, new, expected) in [
            ("100644", "100755", "M"),
            ("100755", "120000", "T"),
            ("120000", "160000", "T"),
            ("160000", "100644", "T"),
            ("000000", "120000", "M"),
            ("invalid", "100644", "M"),
        ] {
            let files = json!([{"new_path":"path","old_path":"path","a_mode":old,"b_mode":new}]);
            let data = changes(&files, &Value::Null, false).unwrap();
            assert_eq!(data["files"][0]["status"], expected);
            assert!(data["files"][0]["oldPath"].is_null());
        }
    }

    #[test]
    fn file_diffs_preserve_names_and_mark_missing_or_bounded_patches() {
        let patch = "@@ -1 +1 @@\n-a\n+b";
        let github =
            json!([{"status":"renamed","filename":"b","previous_filename":"a","patch":patch}]);
        let lab = json!([{"old_path":"a","new_path":"b","renamed_file":true,"diff":patch}]);
        let expected = changes(&github, &Value::Null, false).unwrap();
        assert_eq!(changes(&lab, &Value::Null, false).unwrap(), expected);
        let gitee = json!([{"filename":"b","status":null,"patch":lab[0]}]);
        assert_eq!(changes(&gitee, &Value::Null, false).unwrap(), expected);
        assert_eq!(expected["files"][0]["oldPath"], "a");
        assert_eq!(expected["truncated"], false);
        for file in [
            json!({"filename":"x"}),
            json!({"filename":"x","patch":"a".repeat(MAX_PATCH_BYTES+1)}),
            json!({"new_path":"x","diff":patch,"collapsed":true}),
            json!({"filename":"x","patch":patch,"truncated":true}),
        ] {
            let result = changes(&json!([file]), &Value::Null, false).unwrap();
            assert_eq!(result["truncated"], true);
            assert!(result["files"][0]["patch"].is_null());
        }
        for bad in ["x".repeat(4097), "nested/".repeat(257)] {
            let data = changes(
                &json!([{"filename":bad,"patch":patch}]),
                &Value::Null,
                false,
            )
            .unwrap();
            assert!(array(&data["files"]).is_empty());
            assert_eq!(data["truncated"], true);
        }
        let item = json!({"filename":"x","patch":patch});
        let large = changes(&json!(vec![item; MAX_FILES + 1]), &Value::Null, false).unwrap();
        assert_eq!(array(&large["files"]).len(), MAX_FILES);
        assert_eq!(large["truncated"], true);
    }
}
