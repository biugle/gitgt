use super::*;
use std::{cell::RefCell, collections::VecDeque};

struct Fixture {
    account: Account,
    github_owned: Option<u64>,
    headers: HeaderMap,
    public: bool,
    responses: RefCell<VecDeque<Output>>,
    calls: RefCell<Vec<Value>>,
}

impl Transport for Fixture {
    fn public_read(&self) -> bool {
        self.public
    }
    fn account(&self) -> &Account {
        &self.account
    }
    fn github_owned(&self) -> Option<u64> {
        self.github_owned
    }

    async fn send(
        &self,
        method: &str,
        path: &[&str],
        query: Query<'_>,
        body: Value,
    ) -> ApiResponse {
        self.calls
            .borrow_mut()
            .push(json!([method, path.join("/"), query, body]));
        self.responses
            .borrow_mut()
            .pop_front()
            .expect("unexpected API request")
            .map(|value| (value, self.headers.clone()))
    }

    async fn archive(&self, path: &[&str], query: Query<'_>, file: &str) -> Output {
        self.send("ZIP", path, query, json!(file))
            .await
            .map(|(value, _)| value)
    }
}

fn run(site: Site, operation: &str, params: Value, replies: Vec<Value>) -> (Output, Vec<Value>) {
    let (provider, host) = match site {
        GitHub => ("github", "github.com"),
        GitLab => ("gitlab", "gitlab.com"),
        Gitee => ("gitee", "gitee.com"),
        Gitea => ("gitea", "code.test:8443/team-git"),
    };
    let mut request: Request = serde_json::from_value(json!({
        "requestId":"test","operation":operation,"account":{"provider":provider,"host":host,"login":"me"},
        "repo":{"id":"11","path":"team/app"}
    })).unwrap();
    request.params.extend(params.as_object().unwrap().clone());
    let fixture = Fixture {
        public: false,
        account: request.account.clone(),
        github_owned: None,
        headers: HeaderMap::new(),
        responses: RefCell::new(replies.into_iter().map(Ok).collect()),
        calls: RefCell::default(),
    };
    let result = tauri::async_runtime::block_on(dispatch(&fixture, &request));
    (result, fixture.calls.into_inner())
}

fn project() -> Value {
    json!({"id":11,"full_name":"team/app","path_with_namespace":"team/app","default_branch":"main",
        "permissions":{"push":true,"project_access":{"access_level":30}}})
}

#[test]
fn issue_source_comes_only_from_valid_distinct_fork_metadata() {
    for site in [GitHub, GitLab, Gitee] {
        let key = if site == GitLab {
            "forked_from_project"
        } else {
            "parent"
        };
        for (flag, count, prefer) in [(true, 1, false), (false, 1, true), (true, 0, true)] {
            let mut item = project();
            item["has_issues"] = json!(flag);
            item["open_issues_count"] = json!(count);
            item[key] = json!({"id":12,"full_name":"org/app","path_with_namespace":"org/app","html_url":"https://foreign.test/path"});
            let (result, calls) = run(site, "repo", json!({}), vec![item]);
            let repo = result.unwrap();
            assert_eq!(calls.len(), 1);
            assert_eq!(repo["parent"], json!({"id":"12","path":"org/app"}));
            assert_eq!(repo["path"], "team/app");
            assert_eq!(repo["preferParentIssues"], prefer);
        }
        for path in ["../other", "team/app", "https://foreign.example/repo"] {
            let mut item = project();
            item[key] = json!({"id":12,"full_name":path,"path_with_namespace":path});
            assert!(run(site, "repo", json!({}), vec![item]).0.unwrap()["parent"].is_null());
        }
    }
}

#[test]
fn only_an_enabled_public_github_parent_can_offer_anonymous_issue_reads() {
    for site in [GitHub, GitLab, Gitee] {
        let key = if site == GitLab {
            "forked_from_project"
        } else {
            "parent"
        };
        for (metadata, public) in [
            (json!({"visibility":"public"}), true),
            (json!({"private":false}), true),
            (json!({"visibility":"public","private":false}), true),
            (json!({"visibility":"public","private":true}), false),
            (json!({"visibility":"internal","private":false}), false),
            (json!({"visibility":"private"}), false),
            (json!({"private":true}), false),
            (json!({"visibility":"public","has_issues":false}), false),
            (json!({"visibility":"public","id":11}), false),
            (json!({"visibility":"public","full_name":"team/app"}), false),
            (json!({}), false),
        ] {
            let mut fork = project();
            // Neither the fork's own visibility nor a renderer-supplied flag
            // establishes whether the upstream is publicly readable.
            fork["visibility"] = if public { "private" } else { "public" }.into();
            fork["open_issues_count"] = json!(0);
            fork[key] = json!({"id":12,"full_name":"org/app","path_with_namespace":"org/app"});
            fork[key]
                .as_object_mut()
                .unwrap()
                .extend(metadata.as_object().unwrap().clone());
            let (result, calls) = run(site, "repo", json!({"publicIssues":true}), vec![fork]);
            let repo = result.unwrap();
            assert_eq!(calls.len(), 1);
            assert_eq!(
                repo.get("publicParentIssues").and_then(Value::as_bool),
                (site == GitHub && public).then_some(true),
                "{metadata}"
            );
        }
    }
}

#[test]
fn history_pins_following_pages_and_honors_actual_server_continuation() {
    for (site, path, key, more) in [
        (GitHub, "repos/team/app/commits", "sha", false),
        (GitLab, "projects/11/repository/commits", "ref_name", true),
        (Gitee, "repos/team/app/commits", "sha", true),
    ] {
        let head = "a".repeat(40);
        let data = json!(vec![
            json!({"id":head,"parent_ids":[],"author_name":"dev"});
            PAGE_SIZE
        ]);
        let (result, calls) = run(site, "history", json!({"ref":head,"page":2}), vec![data]);
        assert_eq!(result.unwrap()["more"], more);
        assert_eq!(calls[0][1], path);
        assert_eq!(
            calls[0][2],
            json!([["page", "2"], ["per_page", "50"], [key, head]])
        );
    }
}

#[test]
fn github_issue_lists_keep_complete_small_descriptions_and_comment_only_threads() {
    let full = "文".repeat(24_000);
    let rows = json!([
        {"number":15,"pull_request":{"url":"foreign"},"body":full},
        {"number":14,"body":"first\nsecond","comments":1,"user":{"login":"owner"}},
        {"number":13,"body":null,"comments":2},
        {"number":"12","body":full},
        {"number":11},
        {"number":10,"body":"last","comments":0}
    ]);
    let (result, calls) = run(GitHub, "issues", json!({"filter":"open"}), vec![rows]);
    let result = result.unwrap();
    assert_eq!(calls.len(), 1);
    assert_eq!(calls[0][1], "repos/team/app/issues");
    assert!(array(&calls[0][2]).contains(&json!(["state", "open"])));
    let list = array(&result["items"]);
    assert_eq!(list.len(), 5);
    assert_eq!(list[0]["number"], "14");
    assert_eq!(list[0]["author"], "owner");
    assert_eq!(list[0]["body"], "first\nsecond");
    assert_eq!(list[1]["body"], "");
    assert_eq!(list[1]["comments"], 2);
    assert!(list[2].get("body").is_none());
    assert!(list[3].get("body").is_none());
    assert_eq!(list[4]["body"], "last");
    let (detail, calls) = run(
        GitHub,
        "issue",
        json!({"number":"12"}),
        vec![json!({"number":12,"body":full})],
    );
    assert_eq!(detail.unwrap()["body"], full);
    assert_eq!(calls[0][1], "repos/team/app/issues/12");

    // The limit applies to the whole page and counts UTF-8 bytes. A skipped
    // description must not consume the remaining room for a smaller one.
    let first = "字".repeat(21_845);
    let rows = json!([
        {"number":3,"body":first},
        {"number":2,"body":"字"},
        {"number":1,"body":"a"}
    ]);
    let result = run(GitHub, "issues", json!({}), vec![rows]).0.unwrap();
    assert_eq!(result["items"][0]["body"], first);
    assert!(result["items"][1].get("body").is_none());
    assert_eq!(result["items"][2]["body"], "a");
}

#[test]
fn issue_discussions_only_request_the_selected_page_of_user_comments() {
    for (site, number, route) in [
        (GitHub, "13", "repos/team/app/issues/13/comments"),
        (GitLab, "13", "projects/11/issues/13/notes"),
        (Gitee, "I1AB", "repos/team/app/issues/I1AB/comments"),
    ] {
        let rows = json!([
            {"id":1, "body":"system event","system":true},
            {"id":2, "body":"<script>text</script>","body_html":"not used",
                "user":{"login":"alice"},"author":{"username":"alice"},"created_at":"today"},
            {"id":9007199254740993u64,"user":null,"body":"note","updated_at":"now"}
        ]);
        let (result, calls) = run(
            site,
            "issueComments",
            json!({"number":number,"page":2}),
            vec![rows],
        );
        assert_eq!(calls.len(), 1);
        assert_eq!(calls[0][0], "GET");
        assert_eq!(calls[0][1], route);
        assert!(array(&calls[0][2]).contains(&json!(["page", "2"])));
        assert!(array(&calls[0][2]).contains(&json!(["per_page", "10"])));
        if site == GitLab {
            assert!(array(&calls[0][2]).contains(&json!(["activity_filter", "only_comments"])));
        }
        assert_eq!(
            result.unwrap(),
            json!({"more":false,"items":[
                {"id":"2","author":"alice","body":"<script>text</script>","date":"today"},
                {"id":"9007199254740993","author":"","body":"note","date":"now"}
            ]})
        );
        for op in ["issue", "issueComments"] {
            for invalid in ["", "../12", "13/comments", "13?query"] {
                let (result, calls) = run(site, op, json!({"number":invalid}), vec![]);
                assert_eq!(result, Err("invalid".into()));
                assert!(calls.is_empty());
            }
        }
        let (result, _) = run(
            site,
            "issue",
            json!({"number":number}),
            vec![json!({"number":99,"iid":99})],
        );
        assert_eq!(result, Err("stale".into()));
    }
}

#[test]
fn github_discussion_pagination_survives_a_pr_only_page_and_reports_denials() {
    let mut headers = HeaderMap::new();
    headers.insert(LINK, "<https://other.example/>; rel=next".parse().unwrap());
    let fixture = Fixture {
        public: false,
        account: super::super::tests::account("github", "github.com"),
        github_owned: None,
        headers,
        responses: RefCell::new(
            [
                Ok(json!([{"number":14,"pull_request":{}}])),
                Ok(json!([{"id":3,"body":"hello"}])),
                Err("denied".into()),
            ]
            .into(),
        ),
        calls: RefCell::default(),
    };
    let mut request: Request = serde_json::from_value(json!({
        "requestId":"test","operation":"issues","account":fixture.account,
        "repo":{"id":"11","path":"team/app"},"number":"13"
    }))
    .unwrap();
    let read = |req: &Request| tauri::async_runtime::block_on(dispatch(&fixture, req));
    assert_eq!(read(&request).unwrap(), json!({"more":true,"items":[]}));
    request.operation = "issueComments".into();
    assert_eq!(read(&request).unwrap()["more"], true);
    assert_eq!(read(&request), Err("denied".into()));
    assert_eq!(fixture.calls.borrow().len(), 3);
    assert!(!fixture
        .calls
        .borrow()
        .iter()
        .any(|call| call.to_string().contains("other.example")));
}

#[test]
fn repository_details_are_bounded_and_use_only_verified_clone_addresses() {
    for (site, host, visibility, private, expected) in [
        (GitHub, "github.com", "public", Some(false), Some("public")),
        (
            GitLab,
            "gitlab.com",
            "internal",
            Some(true),
            Some("internal"),
        ),
        (Gitee, "gitee.com", "", Some(true), Some("private")),
        (Gitee, "gitee.com", "", Some(false), Some("public")),
        (GitHub, "github.com", "unknown", None, None),
    ] {
        let mut entry = project();
        entry["visibility"] = json!(visibility);
        entry["private"] = json!(private);
        entry["archived"] = true.into();
        entry["description"] = "云".repeat(1025).into();
        for key in ["html_url", "web_url", "ssh_url_to_repo", "clone_url"] {
            entry[key] = "https://user:password@foreign.example/other.git".into();
        }
        let (result, calls) = run(site, "repo", json!({}), vec![entry]);
        let result = result.unwrap();
        assert_eq!(calls.len(), 1);
        assert_eq!(result["visibility"], json!(expected));
        assert_eq!(result["description"], format!("{}…", "云".repeat(1024)));
        assert_eq!(result["defaultBranch"], "main");
        assert_eq!(result["archived"], true);
        assert_eq!(result["writable"], false);
        assert_eq!(result["web"], format!("https://{host}/team/app"));
        assert_eq!(result["https"], format!("https://{host}/team/app.git"));
        assert_eq!(result["ssh"], format!("git@{host}:team/app.git"));
        assert!(!result.to_string().contains("password"));
    }
}

#[test]
fn direct_merges_require_both_live_heads_and_send_the_selected_source_sha() {
    let sha = "a".repeat(40);
    let base = "b".repeat(40);
    let args = json!({"source":"feature/x","target":"main","sha":sha,"targetSha":base});
    let head = json!({"name":"feature/x","commit":{"sha":sha},"protected":false});
    let target = json!({"name":"main","commit":{"sha":base},"protected":false});
    for key in ["sha", "targetSha"] {
        let mut stale = args.clone();
        stale[key] = "c".repeat(40).into();
        let (result, calls) = run(
            GitHub,
            "mergeBranch",
            stale,
            vec![project(), head.clone(), target.clone()],
        );
        assert_eq!(result, Err("stale".into()));
        assert!(calls.iter().all(|request| request[0] == "GET"));
    }
    let (result, calls) = run(
        GitHub,
        "mergeBranch",
        args,
        vec![project(), head, target, json!({})],
    );
    assert!(result.is_ok());
    assert_eq!(
        calls[3],
        json!(["POST","repos/team/app/merges",[],{"head":sha,"base":"main"}])
    );
}

#[test]
fn creating_refs_never_rewrites_an_existing_name_or_adds_annotation_data() {
    let sha = "a".repeat(40);
    let name = "release/v1";
    for site in [GitHub, GitLab, Gitee, Gitea] {
        for (operation, tag) in [("createTag", true), ("createBranch", false)] {
            let (result, calls) = run(
                site,
                operation,
                json!({"name":name,"sha":sha}),
                vec![project(), json!({})],
            );
            assert!(result.is_ok());
            assert_eq!(calls[1][0], "POST");
            let expected = match site {
                GitHub => {
                    json!({"ref":if tag {"refs/tags/release/v1"} else {"refs/heads/release/v1"},"sha":sha})
                }
                GitLab if tag => json!({"tag_name":name,"ref":sha}),
                GitLab => json!({"branch":name,"ref":sha}),
                Gitea if tag => json!({"tag_name":name,"target":sha}),
                Gitea => json!({"new_branch_name":name,"old_ref_name":sha}),
                Gitee if tag => json!({"tag_name":name,"refs":sha}),
                Gitee => json!({"branch_name":name,"refs":sha}),
            };
            assert_eq!(calls[1][3], expected);
        }
    }
}

#[test]
fn tag_deletion_never_confuses_an_annotation_or_moved_tag_with_the_commit() {
    let sha = "a".repeat(40);
    let changed = "b".repeat(40);
    for site in [GitHub, GitLab] {
        for (target, current, kind, result) in [
            (&changed, &sha, "tag", Err("unsupported".to_string())),
            (&changed, &changed, "commit", Err("stale".to_string())),
            (&sha, &sha, "commit", Ok(Value::Null)),
        ] {
            let tag = json!({"ref":"refs/tags/release/1","object":{"type":kind,"sha":target},
                "name":"release/1","protected":false,"commit":{"id":current},"target":target});
            let (actual, calls) = run(
                site,
                "deleteTag",
                json!({"name":"release/1","sha":sha}),
                vec![project(), tag, Value::Null],
            );
            assert_eq!(actual, result);
            assert_eq!(calls.iter().any(|c| c[0] == "DELETE"), result.is_ok());
        }
    }
}

#[test]
fn delete_checks_the_live_default_and_allows_only_a_verified_other_branch() {
    for site in [GitHub, GitLab] {
        for default in ["", "topic", "main", "release/next"] {
            let mut repo = project();
            repo["default_branch"] = default.into();
            let sha = "c".repeat(40);
            let branch = json!({"name":"topic","protected":false,"default":false,
                "commit":{"id":sha,"sha":sha}});
            let (out, calls) = run(
                site,
                "deleteBranch",
                json!({"name":"topic","sha":sha}),
                vec![repo, json!([]), json!([]), branch, Value::Null],
            );
            if matches!(default, "" | "topic") {
                assert_eq!(out, Err("denied".into()));
                assert_eq!(calls.len(), 1);
            } else {
                assert_eq!(out, Ok(Value::Null));
                assert_eq!(calls.last().unwrap()[0], "DELETE");
            }
        }
    }
}

#[test]
fn writes_require_live_repository_identity_and_never_unprotect_a_ref() {
    let sha = "a".repeat(40);
    for site in [GitHub, GitLab, Gitee, Gitea] {
        let mut changed = project();
        changed["id"] = 12.into();
        let args = json!({"name":"topic","sha":sha});
        for op in ["createBranch", "deleteBranch", "createTag", "deleteTag"] {
            let (result, calls) = run(site, op, args.clone(), vec![changed.clone()]);
            assert_eq!(result, Err("stale".into()));
            assert_eq!(calls[0][0], "GET");
        }
        if site == Gitee {
            for op in ["deleteBranch", "deleteTag"] {
                let (result, _) = run(site, op, args.clone(), vec![project()]);
                assert_eq!(result, Err("unsupported".into()));
            }
            continue;
        }
        let (result, _) = run(
            site,
            "deleteBranch",
            json!({"name":"main","sha":sha}),
            vec![project()],
        );
        assert_eq!(result, Err("denied".into()));
        let (result, _) = run(
            site,
            "deleteBranch",
            args.clone(),
            vec![project(), json!([]), json!([{"number":1}])],
        );
        assert_eq!(result, Err("denied".into()));
        for (tip, protected, code) in [
            ("b".repeat(40), false, "stale"),
            (sha.clone(), true, "denied"),
        ] {
            let branch =
                json!({"name":"topic","protected":protected,"commit":{"id":tip,"sha":tip}});
            let (result, _) = run(
                site,
                "deleteBranch",
                args.clone(),
                vec![project(), json!([]), json!([]), branch],
            );
            assert_eq!(result, Err(code.into()));
        }
    }
}

#[test]
fn duplicate_requests_reuse_the_existing_same_project_pull_only() {
    for site in [GitHub, GitLab, Gitee, Gitea] {
        let args = json!({"source":"topic","target":"main","title":"changes"});
        let pull = |repo: i32, number: i32| {
            json!({"state":"open","number":number,"iid":number,
            "head":{"ref":"topic","repo":{"id":repo}},"base":{"ref":"main"},
            "source_project_id":repo,"source_branch":"topic","target_branch":"main"})
        };
        let (result, calls) = run(
            site,
            "createPull",
            args,
            vec![project(), json!([pull(12, 2), pull(11, 3)])],
        );
        assert_eq!(result.unwrap()["number"], "3");
        assert!(calls.iter().all(|c| c[0] == "GET"));
    }
}

#[test]
fn merge_and_approval_requests_are_bound_to_the_reviewed_head() {
    let sha = "a".repeat(40);
    let args = json!({"number":"1","sha":sha,"source":"topic","target":"main"});
    let pull = json!({"number":1,"iid":1,"state":"open","head":{"ref":"topic","sha":sha},
        "base":{"ref":"main"},"source_branch":"topic","target_branch":"main","sha":sha});
    for operation in ["merge", "approve"] {
        assert_eq!(
            run(Gitee, operation, args.clone(), vec![]).0,
            Err("unsupported".into())
        );
        for site in [GitHub, GitLab] {
            let mut stale = args.clone();
            stale["sha"] = "c".repeat(40).into();
            let (result, _) = run(site, operation, stale, vec![project(), pull.clone()]);
            assert_eq!(result, Err("stale".into()));
            let (result, calls) = run(
                site,
                operation,
                args.clone(),
                vec![
                    project(),
                    pull.clone(),
                    json!({"merged":true,"state":"merged"}),
                ],
            );
            assert!(result.is_ok());
            let expected = if site == GitHub && operation == "approve" {
                "commit_id"
            } else {
                "sha"
            };
            assert_eq!(calls[2][3][expected], sha);
            if site == GitLab && operation == "merge" {
                assert_eq!(calls[2][3]["should_remove_source_branch"], false);
            }
        }
    }
}

#[test]
fn archive_routes_include_the_selected_commit_on_every_host() {
    let sha = "a".repeat(40);
    for (site, suffix, query) in [
        (GitHub, format!("repos/team/app/zipball/{sha}"), json!([])),
        (
            GitLab,
            "projects/11/repository/archive.zip".into(),
            json!([["sha", sha]]),
        ),
        (
            Gitee,
            "repos/team/app/zipball".into(),
            json!([["ref", sha]]),
        ),
    ] {
        let (result, calls) = run(
            site,
            "zip",
            json!({"sha":sha}),
            vec![project(), json!(true)],
        );
        assert_eq!(result, Ok(json!(true)));
        assert_eq!(
            calls[1],
            json!(["ZIP", suffix, query, "app-aaaaaaaaaaaa.zip"])
        );
        assert!(run(site, "zip", json!({"sha":"main"}), vec![]).0.is_err());
    }
}

#[test]
fn catalog_returns_verified_account_and_does_not_repeat_api_calls() {
    for (provider, host) in [
        ("github", "github.com"),
        ("gitlab", "lab.example.org:8443"),
        ("gitee", "gitee.com"),
    ] {
        let request: Request = serde_json::from_value(json!({
            "requestId":"test","operation":"repositories",
            "account":{"provider":provider,"host":host,"source":"git","gitUsername":"oauth2","login":""},
        })).unwrap();
        let mut verified = request.account.clone();
        verified.login = "alice".into();
        assert!(request.first_catalog_page());
        let fixture = Fixture {
            public: false,
            account: verified,
            github_owned: None,
            headers: HeaderMap::new(),
            responses: RefCell::new(
                [Ok(json!([{
                    "id":11,"full_name":"org/app","path_with_namespace":"org/app","extra":"ignored"
                }]))]
                .into(),
            ),
            calls: RefCell::default(),
        };
        let result = tauri::async_runtime::block_on(dispatch(&fixture, &request)).unwrap();
        assert_eq!(
            result["account"],
            json!({
                "provider":provider,"host":host,"source":"git","gitUsername":"oauth2","login":"alice",
            })
        );
        assert_eq!(result["items"], json!([{"id":"11","path":"org/app"}]));
        assert_eq!(result.get("github").is_some(), provider == "github");
        if provider == "github" {
            assert_eq!(result["github"], json!({"organizations":[]}));
        }
        assert_eq!(result["more"], false);
        assert_eq!(fixture.calls.borrow().len(), 1);
        assert_eq!(fixture.calls.borrow()[0][0], "GET");
    }
}

#[test]
fn catalog_and_connection_test_select_the_same_accessible_projects() {
    for (provider, host, path, scope) in [
        (
            "github",
            "github.com",
            "user/repos",
            json!(["affiliation", "owner,collaborator,organization_member"]),
        ),
        (
            "gitee",
            "gitee.com",
            "user/repos",
            json!([
                "affiliation",
                "owner,collaborator,organization_member,enterprise_member,admin"
            ]),
        ),
        (
            "gitlab",
            "lab.example.org",
            "projects",
            json!(["min_access_level", "10"]),
        ),
    ] {
        let fixture = Fixture {
            public: false,
            account: super::super::tests::account(provider, host),
            github_owned: None,
            headers: HeaderMap::new(),
            responses: RefCell::new([Ok(json!([])), Ok(json!([]))].into()),
            calls: RefCell::default(),
        };
        tauri::async_runtime::block_on(test_catalog(&fixture)).unwrap();
        tauri::async_runtime::block_on(repositories(
            &fixture,
            site(&fixture).unwrap(),
            "2",
            "",
            None,
        ))
        .unwrap();
        let calls = fixture.calls.borrow();
        for (call, number, size) in [(&calls[0], "1", "1"), (&calls[1], "2", "50")] {
            assert_eq!(call[1], path);
            let query = array(&call[2]);
            assert!(query.contains(&scope));
            assert!(query.contains(&json!(["per_page", size])));
            assert!(query.contains(&json!(["page", number])));
            assert!(!query
                .iter()
                .any(|pair| pair[0] == "type" || pair[0] == "search"));
        }
    }
}

#[test]
fn catalog_deduplicates_ids_without_losing_next_page_or_counting_collaborations_as_owned() {
    let own = json!({"id":"1","full_name":"EXAMPLE/a"});
    let short = json!([own, own, {"id":2,"full_name":"org/b"}]);
    for (expected, result, restricted, more) in [
        (None, short.clone(), false, false),
        (Some(1), short.clone(), false, false),
        (Some(2), short, true, false),
        (Some(99), Value::Array(vec![own; PAGE_SIZE]), false, true),
    ] {
        let mut headers = HeaderMap::new();
        if more {
            headers.insert(
                LINK,
                r#"<https://api.github.com/user/repos?page=2>; rel="next""#
                    .parse()
                    .unwrap(),
            );
        }
        let fixture = Fixture {
            public: false,
            account: super::super::tests::account("github", "github.com"),
            github_owned: expected,
            headers,
            responses: RefCell::new([Ok(result)].into()),
            calls: RefCell::default(),
        };
        let out =
            tauri::async_runtime::block_on(repositories(&fixture, GitHub, "1", "", None)).unwrap();
        assert_eq!(out.get("restricted").is_some(), restricted);
        assert_eq!(out["more"], more);
        assert_eq!(out["github"]["ownedTotal"], json!(expected));
        assert_eq!(array(&out["items"]).len(), if more { 1 } else { 2 });
    }
}

#[test]
fn github_catalog_continuation_uses_links_even_for_short_or_exactly_full_pages() {
    for (link, more) in [
        (None, false),
        (
            Some(r#"<https://api.github.com/?rel=next>; rel="prev""#),
            false,
        ),
        (
            Some(
                r#"<https://api.github.com/?page=1>; rel="prev", <https://other.example/?a=1,2>; rel="next""#,
            ),
            true,
        ),
        (Some("<https://api.github.com/?page=2>; rel=next"), true),
        (
            Some(r#"<https://api.github.com/>; title="next"; rel="last""#),
            false,
        ),
    ] {
        for count in [2, PAGE_SIZE] {
            let mut headers = HeaderMap::new();
            if let Some(value) = link {
                headers.append(
                    LINK,
                    "<https://api.github.com/>; rel=first".parse().unwrap(),
                );
                headers.append(LINK, value.parse().unwrap());
            }
            let rows = (1..=count)
                .map(|id| json!({"id":id,"full_name":format!("org/project-{id}")}))
                .collect::<Vec<_>>();
            let fixture = Fixture {
                public: false,
                account: super::super::tests::account("github", "github.com"),
                github_owned: None,
                headers,
                responses: RefCell::new([Ok(Value::Array(rows))].into()),
                calls: RefCell::default(),
            };
            let out = tauri::async_runtime::block_on(repositories(&fixture, GitHub, "2", "", None))
                .unwrap();
            assert_eq!(out["more"], more, "{link:?} {count}");
            assert_eq!(array(&out["items"]).len(), count);
            assert_eq!(fixture.calls.borrow().len(), 1);
            assert!(!out.to_string().contains("https://"));
        }
    }
}

#[test]
fn github_catalog_only_exposes_accepted_organization_ids_and_partial_sso_status() {
    let org = json!({"id":45,"full_name":"team/repo","owner":{"type":"Organization"}});
    let rows = json!([
        {"id":42,"full_name":"Example/app","owner":{"type":"User"}},
        {"id":43,"full_name":"another/lib","owner":{"type":"User"}},
        {"id":44,"full_name":"invalid","owner":{"type":"Organization"}},
        org, org,
    ]);
    for (status, partial) in [
        ("partial-results; organizations=987,654", true),
        ("required; url=https://example.org/partial-results", false),
    ] {
        let mut headers = HeaderMap::new();
        headers.insert("x-github-sso", status.parse().unwrap());
        let fixture = Fixture {
            public: false,
            account: super::super::tests::account("github", "github.com"),
            github_owned: Some(1),
            headers,
            responses: RefCell::new([Ok(rows.clone()), Ok(org.clone())].into()),
            calls: RefCell::default(),
        };
        let out =
            tauri::async_runtime::block_on(repositories(&fixture, GitHub, "1", "", None)).unwrap();
        let mut expected = json!({"organizations":["45"],"ownedTotal":1});
        if partial {
            expected["sso"] = true.into();
        }
        assert_eq!(out["github"], expected);
        assert_eq!(array(&out["items"]).len(), 3);
        assert!(out.get("restricted").is_none());
        let exact =
            tauri::async_runtime::block_on(repositories(&fixture, GitHub, "1", "team/repo", None))
                .unwrap();
        assert!(exact.get("github").is_none());
        assert!(exact.get("restricted").is_none());
    }
}

#[test]
fn github_organization_pages_are_bounded_and_never_mix_membership_sources() {
    let mut request: Request = serde_json::from_value(json!({
        "requestId":"org-list", "operation":"organizations",
        "account":{"provider":"github","host":"github.com","login":"me"},
    }))
    .unwrap();
    let fixture = Fixture {
        public: false,
        account: request.account.clone(),
        github_owned: None,
        headers: HeaderMap::from_iter([(
            LINK,
            "<https://foreign.invalid/>; rel=next".parse().unwrap(),
        )]),
        responses: RefCell::new(
            [
                Ok(json!([
                    {"state":"active","organization":{"login":"Demo-Org","email":"ignored"}},
                    {"state":"active","organization":{"login":"demo-org"}},
                    {"state":"pending","organization":{"login":"not-active"}},
                    {"state":"active","organization":{"login":"../wrong"}},
                ])),
                Ok(json!([])),
                Err("denied".into()),
                Ok(json!([{"login":"Open-Org"}])),
            ]
            .into(),
        ),
        calls: RefCell::default(),
    };
    let read = |req: &Request| tauri::async_runtime::block_on(dispatch(&fixture, req));
    assert_eq!(
        read(&request).unwrap(),
        json!({"items":["Demo-Org"],"more":true})
    );
    assert_eq!(
        fixture.calls.borrow()[0],
        json!([
            "GET",
            "user/memberships/orgs",
            [["page", "1"], ["per_page", "50"], ["state", "active"]],
            null
        ])
    );
    // An empty page with a continuation is not a reason to switch endpoints.
    assert_eq!(read(&request).unwrap(), json!({"items":[],"more":true}));
    request.params.insert("page".into(), json!(2));
    assert_eq!(read(&request), Err("denied".into()));
    request.params.insert("publicOnly".into(), json!(true));
    assert_eq!(
        read(&request).unwrap(),
        json!({"items":["Open-Org"],"more":true,"publicOnly":true})
    );
    assert_eq!(
        fixture.calls.borrow()[3],
        json!([
            "GET",
            "users/me/orgs",
            [["page", "2"], ["per_page", "50"]],
            null
        ])
    );
}

#[test]
fn github_organization_discovery_falls_back_only_on_empty_or_denied_first_page() {
    for response in [
        Ok(json!([])),
        Err("denied".into()),
        Err("auth".into()),
        Err("limited".into()),
        Err("network".into()),
        Err("cancelled".into()),
    ] {
        let request: Request = serde_json::from_value(json!({
            "requestId":"org-list","operation":"organizations",
            "account":{"provider":"github","host":"github.com","login":"me"},
            "login":"ignored",
        }))
        .unwrap();
        let fixture = Fixture {
            public: false,
            account: request.account.clone(),
            github_owned: None,
            headers: HeaderMap::new(),
            responses: RefCell::new(
                [
                    response.clone(),
                    Ok(json!([{"login":"Demo"},{"login":"demo"},{"login":"bad/org"}])),
                ]
                .into(),
            ),
            calls: RefCell::default(),
        };
        let out = tauri::async_runtime::block_on(dispatch(&fixture, &request));
        if response.is_ok() || response == Err("denied".into()) {
            assert_eq!(
                out.unwrap(),
                json!({"items":["Demo"],"more":false,"publicOnly":true})
            );
            assert_eq!(fixture.calls.borrow()[1][1], "users/me/orgs");
        } else {
            assert_eq!(out, response);
            assert_eq!(fixture.calls.borrow().len(), 1);
        }
    }
}

#[test]
fn organization_repository_picker_enforces_the_selected_namespace_and_access_scope() {
    for org in [
        "a",
        "Git-Org",
        "123",
        "abcdefghijklmnopqrstuvwxyz1234567890123",
    ] {
        let request: Request = serde_json::from_value(json!({
            "requestId":"org","operation":"repositories",
            "account":{"provider":"github","host":"github.com","login":"me"},
            "organization":org,
        }))
        .unwrap();
        assert!(!request.first_catalog_page());
        let path = format!("{}/project", org.to_ascii_lowercase());
        let fixture = Fixture {
            public: false,
            account: request.account.clone(),
            github_owned: Some(10),
            headers: HeaderMap::new(),
            responses: RefCell::new(
                [Ok(json!([
                    {"id":12,"full_name":"another/repo"},
                    {"id":12,"full_name":path},
                    {"id":12,"full_name":path},
                    {"id":13,"full_name":format!("{org}/team/project")},
                ]))]
                .into(),
            ),
            calls: RefCell::default(),
        };
        let out = tauri::async_runtime::block_on(dispatch(&fixture, &request)).unwrap();
        assert_eq!(out["items"], json!([{"id":"12","path":path}]));
        assert_eq!(out["github"], json!({"organizations":["12"]}));
        assert_eq!(out["more"], false);
        assert!(out.get("restricted").is_none());
        assert_eq!(
            fixture.calls.borrow()[0],
            json!([
                "GET",
                format!("orgs/{org}/repos"),
                [
                    ["page", "1"],
                    ["per_page", "50"],
                    ["type", "all"],
                    ["sort", "full_name"]
                ],
                null
            ])
        );
    }
    for value in [
        json!(false),
        json!(null),
        json!(""),
        json!("a".repeat(40)),
        json!("-one"),
        json!("one-"),
        json!("a--b"),
        json!("org/sub"),
        json!("a?b"),
        json!("a.b"),
    ] {
        assert_eq!(
            run(
                GitHub,
                "repositories",
                json!({"organization":value}),
                vec![]
            )
            .0,
            Err("invalid".into())
        );
    }
    for site in [GitLab, Gitee] {
        assert_eq!(
            run(site, "organizations", json!({}), vec![]).0,
            Err("invalid".into())
        );
        assert_eq!(
            run(site, "repositories", json!({"organization":"abc"}), vec![]).0,
            Err("invalid".into())
        );
    }
    assert_eq!(
        run(
            GitHub,
            "repositories",
            json!({"organization":"abc","search":"abc/app"}),
            vec![]
        )
        .0,
        Err("invalid".into())
    );
    assert_eq!(
        run(
            GitHub,
            "organizations",
            json!({"publicOnly":"true"}),
            vec![]
        )
        .0,
        Err("invalid".into())
    );
}

#[test]
fn catalog_search_includes_namespaces_on_gitlab_and_uses_exact_paths_elsewhere() {
    let (out, calls) = run(
        GitLab,
        "repositories",
        json!({"page":2, "search":" design & ops "}),
        vec![json!([project()])],
    );
    assert_eq!(out.unwrap()["items"][0]["path"], "team/app");
    let query = array(&calls[0][2]);
    assert!(query.contains(&json!(["search", "design & ops"])));
    assert!(query.contains(&json!(["search_namespaces", "true"])));
    assert!(!query
        .iter()
        .any(|pair| pair[0] == "min_access_level" || pair[0] == "membership"));
    for site in [GitHub, Gitee] {
        let (out, calls) = run(
            site,
            "repositories",
            json!({"search":" Team/App "}),
            vec![project()],
        );
        assert_eq!(
            out.unwrap()["items"],
            json!([{"id":"11","path":"team/app"}])
        );
        assert_eq!(calls, [json!(["GET", "repos/Team/App", [], null])]);
        for path in [
            "team",
            "team/../app",
            "../app",
            "user/app?token=bad",
            "//host",
        ] {
            assert!(run(site, "repositories", json!({"search":path}), vec![])
                .0
                .is_err());
        }
        assert!(run(
            site,
            "repositories",
            json!({"search":"other/app"}),
            vec![project()]
        )
        .0
        .is_err());
    }
    for value in [json!(false), json!("a\nb"), json!("界".repeat(257))] {
        assert!(run(GitLab, "repositories", json!({"search":value}), vec![])
            .0
            .is_err());
    }
}

#[test]
fn exact_search_only_turns_a_not_found_response_into_an_empty_list() {
    for reason in ["missing", "gone", "auth", "denied", "limited", "network"] {
        let fixture = Fixture {
            public: false,
            account: super::super::tests::account("github", "github.com"),
            github_owned: None,
            headers: HeaderMap::new(),
            responses: RefCell::new([Err(reason.into())].into()),
            calls: RefCell::default(),
        };
        let result =
            tauri::async_runtime::block_on(repositories(&fixture, GitHub, "1", "team/app", None));
        if reason == "missing" {
            let catalog = result.unwrap();
            assert_eq!(catalog["items"], json!([]));
            assert_eq!(catalog["more"], false);
        } else {
            assert_eq!(result.unwrap_err(), reason);
        }
    }
}

#[test]
fn catalog_only_retains_numeric_ids_and_valid_namespaces() {
    for site in [GitHub, GitLab, Gitee] {
        let path = if site == GitLab {
            "org/研发/repo"
        } else {
            "group-1/example.repo"
        };
        for id in [json!(42), json!("42")] {
            let entry = json!({"id":id,"full_name":path,"path_with_namespace":path,
                "clone_url":"https://token@other.example/repo","owner":{"login":"unknown"}});
            assert_eq!(repo_identity(site, &entry), Some(("42".into(), path)));
        }
        for path in [
            "org",
            "org/./test",
            "../repo",
            "org/../repo",
            "org/",
            "https://host/owner/repo",
            "org%2Frepo/test",
            "org/test?token=x",
            "org/test#bad",
            "owner/x\n",
            "owner/repo\\other",
        ] {
            assert!(!valid_repository(site, "1", path), "{path}");
        }
        assert_eq!(
            valid_repository(site, "1", "team/group/repository"),
            site == GitLab
        );
    }
    for id in [
        "-1",
        "0001",
        "0",
        "01",
        "9999999999999999999999",
        "1/2",
        "..",
    ] {
        assert!(!numeric_id(id));
    }
}

#[test]
fn ssh_clone_addresses_ignore_alternate_origins_credentials_and_paths() {
    let account = "git.example.com:8080";
    for url in [
        "ssh://user:password@git.example.com:123/org/name.git",
        "ssh://git@elsewhere:123/org/name.git",
        "ssh://git@git.example.com:123/org/other.git",
        "https://token@elsewhere.org",
    ] {
        assert_eq!(
            ssh_address(account, "org/name", &json!({"ssh_url_to_repo":url})),
            "git@git.example.com:org/name.git"
        );
    }
    let expected = "ssh://git@git.example.com:123/org/name.git";
    assert_eq!(
        ssh_address(account, "org/name", &json!({"ssh_url_to_repo":expected})),
        expected
    );
}

#[test]
fn ref_validation_rejects_revision_syntax_and_unsafe_path_components() {
    for valid in [
        "main",
        "release/v1.2.3",
        "feature/工单#42",
        "a/one/two",
        "releases/preview+1",
    ] {
        assert!(valid_ref(valid), "{valid}");
    }
    for bad in [
        "",
        "@",
        "@{1}",
        "HEAD",
        "-delete",
        "a..b",
        "x^",
        "a~1",
        "a?",
        "a\\b",
        "a b",
        "foo:bar",
        ".git/x",
        "a/.b",
        "invalid.lock/a",
        "a.",
        "a//b",
        "/x",
        "x/",
        "a\n",
        "a*",
        "a[",
    ] {
        assert!(!valid_ref(bad), "{bad}");
    }
}

#[test]
fn membership_is_derived_from_access_to_this_project_and_archived_is_read_only() {
    for site in [GitHub, GitLab, Gitee, Gitea] {
        let mut entry = match site {
            GitHub | Gitea => json!({"permissions":{"push": true}}),
            GitLab => json!({"permissions":{"group_access":{"access_level":30}}}),
            Gitee => json!({"permission":{"admin":true}}),
        };
        assert!(can_push(site, &entry));
        entry["archived"] = true.into();
        assert!(!can_push(site, &entry));
        assert!(!can_push(
            site,
            &json!({"permissions":{"project_access":{"access_level":20}}})
        ));
    }
}

#[test]
fn filtered_pages_can_be_empty_without_ending_navigation() {
    for n in [0, 1, 49, 50, 120] {
        let entries = json!(vec![true; n]);
        let filtered = page(&entries, |_| None).unwrap();
        assert_eq!(filtered["items"], json!([]));
        assert_eq!(filtered["more"], n >= PAGE_SIZE);
        assert_eq!(
            array(&page(&entries, |item| Some(item.clone())).unwrap()["items"]).len(),
            n.min(PAGE_SIZE)
        );
    }
    assert!(page(&json!({"error":"access denied"}), |_| None).is_err());
}

#[test]
fn public_org_catalog_filters_visibility_and_preserves_project_identity() {
    let mut req: Request = serde_json::from_value(json!({
        "requestId":"test", "operation":"repositories", "organization":"team",
        "account":{"host":"github.com","provider":"github","login":"dev"}
    }))
    .unwrap();
    let public = json!({"id":11,"full_name":"team/app","owner":{"type":"Organization"},"private":false,"visibility":"public","permissions":{"admin":true}});
    let private = json!({"id":12,"full_name":"team/private","visibility":"public","private":true});
    let fixture=Fixture{
        public:true,account:req.account.clone(),github_owned:None,headers:HeaderMap::new(),
        responses:RefCell::new([
            Ok(json!([public,private,{"id":13,"full_name":"other/tool","private":false},{"id":14,"full_name":"team/unknown"}])),
            Err("denied".into()), Ok(json!([public])), Err("limited".into()),
            Ok(public.clone()), Ok(private),Ok(public),Ok(json!({"id":12,"private":false,"full_name":"team/moved"}))
        ].into()),calls:RefCell::default()
    };
    let read = |request: &Request| tauri::async_runtime::block_on(dispatch(&fixture, request));
    let catalog = read(&req).unwrap();
    assert_eq!(catalog["items"], json!([{"id":"11","path":"team/app"}]));
    assert_eq!(fixture.calls.borrow()[0][1], "users/team/repos");
    assert_eq!(fixture.calls.borrow()[0][2][2], json!(["type", "owner"]));
    assert_eq!(read(&req).unwrap()["items"], catalog["items"]);
    assert_eq!(fixture.calls.borrow()[2][1], "orgs/team/repos");
    assert_eq!(fixture.calls.borrow()[2][2][2], json!(["type", "public"]));
    assert_eq!(read(&req).unwrap_err(), "limited");
    assert_eq!(fixture.calls.borrow().len(), 4);
    req.params.remove("organization");
    req.params.insert("search".into(), "team/app".into());
    assert_eq!(read(&req).unwrap()["items"], catalog["items"]);
    req.params.remove("search");
    req.operation = "repo".into();
    req.params
        .insert("repo".into(), catalog["items"][0].clone());
    assert_eq!(read(&req).unwrap_err(), "denied");
    assert_eq!(read(&req).unwrap()["writable"], false);
    assert_eq!(read(&req).unwrap_err(), "stale");
}

#[test]
fn gitea_directory_and_metadata_keep_the_instance_prefix_and_ssh_port_separate() {
    let (result, calls) = run(
        Gitea,
        "repositories",
        json!({"page":3}),
        vec![json!([project(), project()])],
    );
    let data = result.unwrap();
    assert_eq!(data["items"], json!([{"id":"11","path":"team/app"}]));
    assert_eq!(
        calls[0],
        json!(["GET", "user/repos", [["page", "3"], ["limit", "50"]], null])
    );
    let mut info = project();
    info["ssh_url"] = "ssh://git@code.test:2222/team/app.git".into();
    let (result, calls) = run(Gitea, "repo", json!({}), vec![info]);
    let data = result.unwrap();
    assert_eq!(calls[0][1], "repositories/11");
    assert_eq!(data["web"], "https://code.test:8443/team-git/team/app");
    assert_eq!(
        data["https"],
        "https://code.test:8443/team-git/team/app.git"
    );
    assert_eq!(data["ssh"], "ssh://git@code.test:2222/team/app.git");
    let sha = "1".repeat(40);
    let (_, calls) = run(
        Gitea,
        "zip",
        json!({"sha":sha}),
        vec![project(), Value::Null],
    );
    assert_eq!(calls[1][1], format!("repos/team/app/archive/{sha}.zip"));
    let (result, calls) = run(Gitea, "blame", json!({"sha":sha,"path":"file"}), vec![]);
    assert_eq!(result, Err("unsupported".into()));
    assert!(calls.is_empty());
}

#[test]
fn gitea_raw_commit_compare_and_pull_patches_share_the_same_bounded_diff() {
    let sha = "f".repeat(40);
    let diff = concat!(
        "diff --git a/a b/a\n--- a/a\n+++ b/a\n@@ -1 +1 @@\n-abc\n+abc!\n",
        "diff --git a/old b/new name\nsimilarity index 100%\nrename from old\nrename to new name\n",
        "diff --git a/new b/new\nnew file mode 100644\n--- /dev/null\n+++ b/new\n@@ -0,0 +1 @@\n+new\n",
        "diff --git a/bin b/bin\ndeleted file mode 100644\nBinary files a/bin and /dev/null differ\n",
        "diff --git \"a/\\344\\270\\255\" \"b/\\344\\270\\255\"\n--- \"a/\\344\\270\\255\"\n+++ \"b/\\344\\270\\255\"\n@@ -1 +1 @@\n-x\n+y\n",
    );
    for (kind, route, replies) in [
        (
            "commit",
            format!("git/commits/{sha}.diff"),
            vec![json!(diff)],
        ),
        (
            "compare",
            "compare/main...dev".into(),
            vec![json!(diff), json!({"commits":[]})],
        ),
        (
            "changes",
            "pulls/3.diff".into(),
            vec![
                json!(diff),
                json!([]),
                json!({
                    "number":3, "head":{"ref":"dev","sha":sha},"base":{"ref":"main"}
                }),
            ],
        ),
    ] {
        let (result, calls) = run(
            Gitea,
            kind,
            json!({"sha":sha,"source":"dev","target":"main","number":"3"}),
            replies,
        );
        let data = result.unwrap();
        assert_eq!(calls[0][1], format!("repos/team/app/{route}"));
        let files = &data["files"];
        assert_eq!(files[0]["patch"], "@@ -1 +1 @@\n-abc\n+abc!\n");
        assert_eq!(files[0]["additions"], 1);
        assert_eq!(files[1]["oldPath"], "old");
        assert_eq!(files[1]["path"], "new name");
        assert_eq!(files[1]["status"], "R");
        assert_eq!(files[2]["status"], "A");
        assert_eq!(files[3]["status"], "D");
        assert_eq!(files[4]["path"], "中");
        assert_eq!(data["truncated"], true);
    }
    let huge = format!(
        "diff --git a/file b/file\n--- a/file\n+++ b/file\n@@ -1 +1 @@\n-1\n+{}\n",
        "a".repeat(256 * 1024)
    );
    for patch in [huge, diff.repeat(25)] {
        let data = gitea::changes(&Value::String(patch), &Value::Null, false).unwrap();
        assert!(array(&data["files"]).len() <= 100);
        assert_eq!(data["truncated"], true);
        if array(&data["files"]).len() == 1 {
            assert!(data["files"][0]["patch"].is_null());
        }
    }
    let metadata = json!({"commits":[{"sha":sha,"commit":{"message":"commit goal"}}]});
    let (older, calls) = run(
        Gitea,
        "compare",
        json!({"source":"dev","target":"main"}),
        vec![metadata],
    );
    let older = older.unwrap();
    assert_eq!(calls.len(), 1);
    assert_eq!(older["commits"][0]["sha"], sha);
    assert_eq!(older["truncated"], true);
}

#[test]
fn gitea_review_merge_and_delete_revalidate_before_writing() {
    let sha = "1".repeat(40);
    let params =
        json!({"sha":sha, "source":"dev","target":"main","number":"3","strategy":"squash"});
    let pr =
        json!({"number":3,"state":"open","head":{"ref":"dev","sha":sha},"base":{"ref":"main"}});
    for action in ["approve", "merge", "reopen", "close"] {
        for key in ["source", "target", "sha"] {
            let mut changed = params.clone();
            changed[key] = "a".repeat(40).into();
            let (result, calls) = run(Gitea, action, changed, vec![project(), pr.clone()]);
            assert_eq!(result, Err("stale".into()));
            assert!(calls.iter().all(|call| call[0] == "GET"));
        }
    }
    let (result, calls) = run(
        Gitea,
        "approve",
        params.clone(),
        vec![project(), pr.clone(), Value::Null],
    );
    assert!(result.is_ok());
    assert_eq!(
        calls[2],
        json!(["POST","repos/team/app/pulls/3/reviews",[],{"event":"APPROVED","commit_id":sha}])
    );
    for merged in [true, false] {
        let (result, calls) = run(
            Gitea,
            "merge",
            params.clone(),
            vec![
                project(),
                pr.clone(),
                Value::Null,
                json!({"number":3,"merged":merged}),
            ],
        );
        assert_eq!(result.is_ok(), merged);
        assert_eq!(
            calls[2],
            json!(["POST","repos/team/app/pulls/3/merge",[],{"do":"squash","head_commit_id":sha,"delete_branch_after_merge":false}])
        );
        assert_eq!(calls.iter().filter(|call| call[0] == "POST").count(), 1);
    }
    for protected in [true, false] {
        let (result, calls) = run(
            Gitea,
            "deleteBranch",
            json!({"name":"dev","sha":sha}),
            vec![
                project(),
                json!([{"head":{"ref":"other"}}]),
                json!([]),
                json!({"name":"dev","commit":{"id":sha},"protected":protected}),
                Value::Null,
            ],
        );
        assert_eq!(result.is_ok(), !protected);
        assert_eq!(calls.iter().any(|call| call[0] == "DELETE"), !protected);
    }
}
