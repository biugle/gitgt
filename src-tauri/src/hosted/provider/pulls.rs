use super::*;

const INLINE_ISSUE_BYTES: usize = 64 * 1024;
const COMMENT_PAGE_SIZE: usize = 10;

fn valid_number(site: Site, pull: bool, number: &str) -> bool {
    if site == Gitee && !pull {
        return !number.is_empty()
            && number.len() <= 32
            && number.bytes().all(|b| b.is_ascii_alphanumeric());
    }
    numeric_id(number)
}

fn state(item: &Value) -> &'static str {
    if item["merged"] == true || item["state"] == "merged" || item["merged_at"].is_string() {
        "merged"
    } else if matches!(text(&item["state"]), "open" | "opened" | "progressing") {
        "open"
    } else {
        "closed"
    }
}

fn mergeable(item: &Value) -> Option<bool> {
    if item["has_conflicts"] == true
        || matches!(
            text(&item["mergeable_state"]),
            "blocked" | "dirty" | "behind" | "draft"
        )
    {
        return Some(false);
    }
    match text(&item["detailed_merge_status"]) {
        "mergeable" => Some(true),
        "conflict"
        | "not_approved"
        | "requested_changes"
        | "need_rebase"
        | "draft_status"
        | "discussions_not_resolved"
        | "ci_must_pass"
        | "ci_still_running" => Some(false),
        _ => item["mergeable"].as_bool(),
    }
}

fn author(site: Site, item: &Value) -> &str {
    if site == GitLab {
        text(&item["author"]["username"])
    } else {
        text(&item["user"]["login"])
    }
}

fn comment(site: Site, item: &Value) -> Option<Value> {
    let id = identifier(&item["id"]);
    if !numeric_id(&id) || item["system"] == true {
        return None;
    }
    let date = item["created_at"]
        .as_str()
        .unwrap_or_else(|| text(&item["updated_at"]));
    let body = item["body"].as_str()?;
    Some(json!({"id":id, "author":author(site, item), "body":body, "date":date}))
}

fn ticket(site: Site, item: &Value, pull: bool, detail: bool, web: &str) -> Option<Value> {
    let lab = site == GitLab;
    let number = identifier(&item[if lab { "iid" } else { "number" }]);
    if !valid_number(site, pull, &number) || (!pull && !item["pull_request"].is_null()) {
        return None;
    }
    let route = match (site, pull) {
        (GitLab, true) => "-/merge_requests",
        (GitLab, false) => "-/issues",
        (GitHub, true) => "pull",
        (Gitee | Gitea, true) => "pulls",
        _ => "issues",
    };
    let user = if lab { "username" } else { "login" };
    let mut value = json!({
        "number":number, "title":text(&item["title"]), "author":author(site, item), "state":state(item),
        "date":text(&item["updated_at"]), "web":format!("{web}/{route}/{number}")
    });
    if let Some(count) = item[if lab { "user_notes_count" } else { "comments" }].as_u64() {
        value["comments"] = count.into();
    }
    if detail {
        value["body"] = json!(text(&item[if lab { "description" } else { "body" }]));
    }
    if pull {
        let (source, target, sha) = if lab {
            (&item["source_branch"], &item["target_branch"], &item["sha"])
        } else {
            (
                &item["head"]["ref"],
                &item["base"]["ref"],
                &item["head"]["sha"],
            )
        };
        let reviewers = &item[match site {
            GitHub | Gitea => "requested_reviewers",
            GitLab => "reviewers",
            Gitee => "assignees",
        }];
        value["source"] = json!(text(source));
        value["target"] = json!(text(target));
        value["sha"] = json!(text(sha));
        value["draft"] = json!(item["draft"] == true || item["work_in_progress"] == true);
        value["reviewers"] = json!(array(reviewers)
            .iter()
            .filter_map(|r| r[user].as_str())
            .collect::<Vec<_>>());
        if let Some(status) = mergeable(item) {
            value["mergeable"] = status.into();
        }
    }
    Some(value)
}

fn text_field<'a>(
    request: &'a Request,
    key: &str,
    max: usize,
    required: bool,
) -> Result<&'a str, String> {
    let value = param(request, key);
    if (required && value.trim().is_empty()) || value.len() > max || value.contains('\0') {
        return Err("invalid".into());
    }
    Ok(value)
}

fn check_head(request: &Request, current: &Value) -> Result<(), String> {
    if current["sha"] != expected_sha(request, "sha")?
        || ["source", "target"]
            .iter()
            .any(|&field| current[field] != param(request, field))
    {
        return Err("stale".into());
    }
    Ok(())
}

impl<T: Transport> Project<'_, T> {
    fn ticket_kind(&self, pull: bool) -> &'static str {
        if !pull {
            "issues"
        } else if self.site == GitLab {
            "merge_requests"
        } else {
            "pulls"
        }
    }

    fn web(&self) -> String {
        format!("https://{}/{}", self.session.account().host, self.path)
    }

    fn open_state(&self) -> &'static str {
        if self.site == GitLab {
            "opened"
        } else {
            "open"
        }
    }

    pub(super) async fn issue_comments(&self, request: &Request) -> Output {
        let number = param(request, "number");
        if !valid_number(self.site, false, number) {
            return Err("invalid".into());
        }
        let (resource, query): (_, Query<'_>) = if self.site == GitLab {
            (
                "notes",
                &[("sort", "asc"), ("activity_filter", "only_comments")],
            )
        } else {
            ("comments", &[])
        };
        self.read_page(
            &["issues", number, resource],
            query,
            COMMENT_PAGE_SIZE,
            |entry| comment(self.site, entry),
        )
        .await
    }

    pub(super) async fn tickets(&self, request: &Request) -> Output {
        let pull = request.operation == "pulls";
        let filter = param(request, "filter");
        let mut query = vec![(
            "state",
            if filter == "closed" {
                "closed"
            } else {
                self.open_state()
            },
        )];
        let login = self.session.account().login.as_str();
        match (self.site, filter) {
            (GitLab, "mine") => query.push(("author_username", login)),
            (GitLab, "review") if pull => query.push(("reviewer_username", login)),
            (Gitee, "mine") => query.push((if pull { "author" } else { "creator" }, login)),
            (Gitee, "review") if pull => query.push(("assignee", login)),
            (Gitea, "mine") if !pull => query.push(("created_by", login)),
            (GitHub, "mine") if !pull => query.push(("creator", login)),
            _ => (),
        }
        if !pull && self.site == Gitea {
            query.push(("type", "issues"));
        }
        let web = self.web();
        let mut remaining = INLINE_ISSUE_BYTES;
        self.read_page(&[self.ticket_kind(pull)], &query, PAGE_SIZE, |entry| {
            let mut value = ticket(self.site, entry, pull, false, &web)?;
            // GitHub already supplies the complete body, including an explicit
            // null for a discussion with no description. Omit missing or large
            // bodies so selecting that row still loads the individual issue.
            if !pull && self.site == GitHub {
                match entry.get("body") {
                    Some(Value::Null) => value["body"] = "".into(),
                    Some(Value::String(body)) if body.len() <= remaining => {
                        remaining -= body.len();
                        value["body"] = body.as_str().into();
                    }
                    _ => (),
                }
            }
            // Some pulls endpoints have no author / reviewer filter. Keep their
            // original pagination and avoid a second, separately indexed search.
            if pull && matches!(self.site, GitHub | Gitea) {
                let matches = match filter {
                    "mine" => text(&value["author"]).eq_ignore_ascii_case(login),
                    "review" => array(&value["reviewers"])
                        .iter()
                        .any(|v| text(v).eq_ignore_ascii_case(login)),
                    _ => true,
                };
                if !matches {
                    return None;
                }
            }
            Some(value)
        })
        .await
    }

    pub(super) async fn ticket(&self, request: &Request) -> Output {
        let pull = request.operation != "issue";
        let number = param(request, "number");
        if !valid_number(self.site, pull, number) {
            return Err("invalid".into());
        }
        let kind = self.ticket_kind(pull);
        if request.operation != "changes" {
            let data = self.read(&[kind, number], &[]).await?;
            return ticket(self.site, &data, pull, true, &self.web())
                .filter(|item| item["number"] == number)
                .ok_or_else(|| "stale".into());
        }
        if self.site == Gitea {
            let diff = self.read(&[kind, &format!("{number}.diff")], &[]).await?;
            let (commits, headers) = self
                .session
                .send(
                    "GET",
                    &self.api(&[kind, number, "commits"]),
                    &[("limit", "100")],
                    Value::Null,
                )
                .await?;
            if request.params.contains_key("sha") {
                let data = self.read(&[kind, number], &[]).await?;
                let current = ticket(self.site, &data, true, false, &self.web()).ok_or("stale")?;
                if current["number"] != number {
                    return Err("stale".into());
                }
                check_head(request, &current)?;
            }
            return gitea::changes(
                &diff,
                &commits,
                has_next(&headers) || array(&commits).len() >= 100,
            );
        }
        let files_path = if self.site == GitLab {
            "diffs"
        } else {
            "files"
        };
        let query = if self.site == Gitee {
            &[][..]
        } else {
            &[("per_page", "100")][..]
        };
        let files = self.read(&[kind, number, files_path], query).await?;
        let commits = self.read(&[kind, number, "commits"], query).await?;
        let mut truncated = array(&files).len() >= 100 || array(&commits).len() >= 100;
        if request.params.contains_key("sha") {
            let data = self.read(&[kind, number], &[]).await?;
            let current = ticket(self.site, &data, true, false, &self.web()).ok_or("stale")?;
            check_head(request, &current)?;
            truncated |= data["changed_files"]
                .as_u64()
                .is_some_and(|n| n > array(&files).len() as u64)
                || data["commits"]
                    .as_u64()
                    .is_some_and(|n| n > array(&commits).len() as u64)
                || text(&data["changes_count"])
                    .parse::<usize>()
                    .is_ok_and(|n| n > array(&files).len());
        }
        history::changes(&files, &commits, truncated)
    }

    fn branch_filter(&self, source: bool, name: &str) -> (&'static str, String) {
        match (self.site, source) {
            (GitLab, true) => ("source_branch", name.into()),
            (GitLab, false) => ("target_branch", name.into()),
            (GitHub, true) => (
                "head",
                format!("{}:{name}", self.path.split('/').next().unwrap_or_default()),
            ),
            (Gitee | Gitea, true) => ("head", name.into()),
            (Gitea, false) => ("base_branch", name.into()),
            (_, false) => ("base", name.into()),
        }
    }

    pub(super) async fn ensure_no_open_pull(&self, name: &str) -> Result<(), String> {
        for source in [true, false] {
            let (key, value) = self.branch_filter(source, name);
            let size = if self.site == Gitea {
                ("limit", "50")
            } else {
                ("per_page", "1")
            };
            let (existing, headers) = self
                .session
                .send(
                    "GET",
                    &self.api(&[self.ticket_kind(true)]),
                    &[("state", self.open_state()), (key, &value), size],
                    Value::Null,
                )
                .await?;
            let pulls = existing.as_array().ok_or("denied")?;
            if self.site == Gitea {
                // Older instances ignore the head filter. Only a complete,
                // unrelated page can prove the branch is safe to remove.
                let side = if source { "head" } else { "base" };
                if pulls.len() >= PAGE_SIZE
                    || has_next(&headers)
                    || pulls
                        .iter()
                        .any(|p| p[side]["ref"].as_str().is_none_or(|r| r == name))
                {
                    return Err("denied".into());
                }
            } else if !pulls.is_empty() {
                return Err("denied".into());
            }
        }
        Ok(())
    }

    pub(super) async fn create_pull(&self, request: &Request) -> Output {
        let source = ref_param(request, "source")?;
        let target = ref_param(request, "target")?;
        let title = text_field(request, "title", 1024, true)?;
        let description = text_field(request, "body", 65536, false)?;
        if source == target || title.contains(['\r', '\n']) {
            return Err("invalid".into());
        }
        self.info(false).await?;
        let kind = self.ticket_kind(true);
        let (head, from) = self.branch_filter(true, source);
        let (base, to) = self.branch_filter(false, target);
        let existing = self
            .read(
                &[kind],
                &[("state", self.open_state()), (head, &from), (base, &to)],
            )
            .await?;
        let web = self.web();
        for data in existing.as_array().ok_or("failed")? {
            // Identically named branches in a fork are not the same request.
            let project = if self.site == Gitea && !data["head"]["repo_id"].is_null() {
                &data["head"]["repo_id"]
            } else if self.site == GitLab {
                &data["source_project_id"]
            } else {
                &data["head"]["repo"]["id"]
            };
            if identifier(project) != self.id {
                continue;
            }
            if let Some(found) = ticket(self.site, data, true, true, &web) {
                if found["source"] == source
                    && found["target"] == target
                    && found["state"] == "open"
                {
                    return Ok(found);
                }
            }
        }
        let body = if self.site == GitLab {
            json!({"source_branch":source, "target_branch":target, "title":title,
                  "description":description, "remove_source_branch":false})
        } else {
            json!({"head":source,"base":target,"title":title,"body":description})
        };
        let created = self.write("POST", &[kind], body).await?;
        ticket(self.site, &created, true, true, &web).ok_or_else(|| "unknown".into())
    }

    pub(super) async fn update_pull(&self, request: &Request) -> Output {
        let operation = request.operation.as_str();
        let number = param(request, "number");
        if !valid_number(self.site, true, number) {
            return Err("invalid".into());
        }
        if self.site == Gitee && matches!(operation, "merge" | "approve") {
            // The Gitee v5 endpoints cannot bind acceptance to the reviewed head.
            return Err("unsupported".into());
        }
        self.info(false).await?;
        let kind = self.ticket_kind(true);
        let data = self.read(&[kind, number], &[]).await?;
        let current = ticket(self.site, &data, true, false, &self.web()).ok_or("stale")?;
        if current["number"] != number {
            return Err("stale".into());
        }
        if operation != "comment" {
            check_head(request, &current)?;
            let before = if operation == "reopen" {
                "closed"
            } else {
                "open"
            };
            if current["state"] != before {
                return Err("stale".into());
            }
        }
        let sha = text(&current["sha"]);
        let lab = self.site == GitLab;
        match operation {
            "merge" => {
                if current["mergeable"] == false || current["draft"] == true {
                    return Err("denied".into());
                }
                let strategy = match param(request, "strategy") {
                    "" | "merge" => "merge",
                    "squash" => "squash",
                    "rebase" if !lab => "rebase",
                    _ => return Err("invalid".into()),
                };
                if self.site == Gitea {
                    self.write(
                        "POST",
                        &[kind, number, "merge"],
                        json!({
                            "do":strategy, "head_commit_id":sha, "delete_branch_after_merge":false
                        }),
                    )
                    .await?;
                    // A queued merge is not a completed merge. Never resubmit it.
                    let merged =
                        self.read(&[kind, number], &[]).await.map_err(|error| {
                            match error.as_str() {
                                "auth" | "denied" | "missing" => error,
                                _ => "unknown".into(),
                            }
                        })?;
                    if identifier(&merged["number"]) != number || merged["merged"] != true {
                        return Err("unknown".into());
                    }
                    return Ok(Value::Null);
                }
                let body = if lab {
                    json!({"sha":sha, "squash":strategy=="squash", "should_remove_source_branch":false})
                } else {
                    json!({"sha":sha,"merge_method":strategy})
                };
                let result = self.write("PUT", &[kind, number, "merge"], body).await?;
                if (lab && result["state"] != "merged") || (!lab && result["merged"] != true) {
                    return Err("unknown".into());
                }
            }
            "approve" => {
                let (route, body) = if lab {
                    ("approve", json!({"sha":sha}))
                } else {
                    (
                        "reviews",
                        json!({"commit_id":sha,"event":if self.site == Gitea {"APPROVED"} else {"APPROVE"}}),
                    )
                };
                self.write("POST", &[kind, number, route], body).await?;
            }
            "close" | "reopen" => {
                let (method, body) = if lab {
                    ("PUT", json!({"state_event":operation}))
                } else {
                    (
                        "PATCH",
                        json!({"state": if operation=="close" { "closed" } else { "open" }}),
                    )
                };
                self.write(method, &[kind, number], body).await?;
            }
            "comment" => {
                let body = text_field(request, "body", 65536, true)?;
                let route = match self.site {
                    GitLab => [kind, number, "notes"],
                    GitHub | Gitea => ["issues", number, "comments"],
                    Gitee => [kind, number, "comments"],
                };
                self.write("POST", &route, json!({"body":body})).await?;
            }
            _ => return Err("unsupported".into()),
        }
        Ok(Value::Null)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn issue_pages_never_expose_pull_requests_and_use_host_owned_links() {
        let web = "https://github.com/org/repo";
        let mut data = json!({"number":8,"title":"issue","user":{"login":"me"},"body":"details","state":"open",
            "html_url":"https://other.example/","pull_request":{"url":"..."}});
        assert!(ticket(GitHub, &data, false, false, web).is_none());
        data["pull_request"] = Value::Null;
        let row = ticket(GitHub, &data, false, false, web).unwrap();
        assert_eq!(row["web"], "https://github.com/org/repo/issues/8");
        assert!(row["body"].is_null());
        assert_eq!(
            ticket(GitHub, &data, false, true, web).unwrap()["body"],
            "details"
        );
        assert!(valid_number(Gitee, false, "IAB123"));
        assert!(!valid_number(Gitee, true, "IAB123"));
        assert!(!valid_number(Gitee, false, "IAB1/issues"));
    }

    #[test]
    fn pull_mapping_preserves_reviewed_head_and_distinguishes_merged_from_closed() {
        let web = "https://example.org/org/repo";
        for site in [GitHub, GitLab, Gitee, Gitea] {
            let mut data = json!({"iid":1,"number":1, "state":"closed","merged_at":"today",
                "head":{"ref":"feature","sha":"abc"},"base":{"ref":"main"},
                "sha":"abc","source_branch":"feature","target_branch":"main",
                "mergeable":true,"has_conflicts":true});
            let merged = ticket(site, &data, true, true, web).unwrap();
            assert_eq!(merged["state"], "merged");
            assert_eq!(merged["source"], "feature");
            assert_eq!(merged["target"], "main");
            assert_eq!(merged["sha"], "abc");
            assert_eq!(merged["mergeable"], false);
            data["merged_at"] = Value::Null;
            assert_eq!(
                ticket(site, &data, true, true, web).unwrap()["state"],
                "closed"
            );
        }
    }

    #[test]
    fn stale_heads_or_changed_targets_block_review_actions() {
        let sha = "a".repeat(40);
        let request: Request = serde_json::from_value(json!({
            "requestId":"test","operation":"merge","account":{"provider":"github","host":"github.com","login":"me"},
            "sha":sha, "source":"dev","target":"main"
        })).unwrap();
        let valid = json!({"sha":sha,"source":"dev","target":"main"});
        assert!(check_head(&request, &valid).is_ok());
        for key in ["sha", "source", "target"] {
            let mut changed = valid.clone();
            changed[key] = "b".repeat(40).into();
            assert_eq!(check_head(&request, &changed), Err("stale".into()));
        }
    }
}
