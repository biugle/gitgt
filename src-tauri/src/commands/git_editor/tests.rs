use super::*;
use crate::commands::{git, git_test_repo::TestRepo};
use std::fs;

fn open(target: &Target) -> AppResult<EditorDocument> {
    target.read(&AtomicBool::new(false))
}

fn work(repo: &TestRepo, rel: &str) -> Target {
    Target::worktree(repo.root.clone(), rel).unwrap()
}

#[test]
fn preserves_utf8_bom_eol_endings_permissions_and_index() {
    let repo = TestRepo::new();
    let target = work(&repo, ".env");
    repo.write(".env", "original\n");
    repo.commit("original");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&target.path, fs::Permissions::from_mode(0o750)).unwrap();
    }
    for bom in ["", "\u{feff}"] {
        for eol in ["\n", "\r\n"] {
            for tail in ["", "\n", "\n\n"] {
                let original = format!("{bom}one{eol}two{}", tail.replace('\n', eol));
                repo.write(".env", &original);
                let initial = open(&target).unwrap();
                assert_eq!(initial.text, format!("one\ntwo{tail}"));
                assert_eq!(initial.info.encoding == "utf8-bom", !bom.is_empty());
                assert_eq!(initial.info.eol == "crlf", eol == "\r\n");
                let edited = format!("你好\n🧪{tail}");
                let saved = target.save(&initial.info.version, &edited).unwrap();
                assert_eq!(open(&target).unwrap().text, edited);
                assert_eq!(saved.version, open(&target).unwrap().info.version);
                assert_ne!(initial.info.version, saved.version);
                assert_eq!(
                    fs::read_to_string(&target.path).unwrap(),
                    format!("{bom}{}", edited.replace('\n', eol))
                );
                #[cfg(unix)]
                {
                    use std::os::unix::fs::PermissionsExt;
                    assert_eq!(
                        fs::metadata(&target.path).unwrap().permissions().mode() & 0o777,
                        0o750
                    );
                }
            }
        }
    }
    assert_eq!(repo.git(&["show", ":.env"]), "original\n");
    assert!(repo.git(&["diff", "--cached", "--name-only"]).is_empty());
}

#[test]
fn rejects_external_edits_deleted_and_unrelated_files_without_overwriting() {
    let repo = TestRepo::new();
    repo.write("file", "abc");
    repo.write("another", "abc");
    let target = work(&repo, "file");
    let original = open(&target).unwrap();
    assert_eq!(
        work(&repo, "another")
            .save(&original.info.version, "oops")
            .unwrap_err()
            .code,
        "git.graphChanged"
    );
    repo.write("file", "abc");
    assert_eq!(original.info.version, open(&target).unwrap().info.version);
    repo.write("file", "xyz");
    assert_eq!(
        target
            .save(&original.info.version, "oops")
            .unwrap_err()
            .code,
        "git.graphChanged"
    );
    assert_eq!(fs::read_to_string(&target.path).unwrap(), "xyz");
    fs::remove_file(&target.path).unwrap();
    assert_eq!(
        target
            .save(&original.info.version, "oops")
            .unwrap_err()
            .code,
        "editor.missing"
    );
    assert!(!target.path.exists());
}

#[test]
fn rejects_binary_unsupported_or_mixed_text_and_bounds_actual_bytes() {
    let repo = TestRepo::new();
    let target = work(&repo, "sample");
    for (bytes, code) in [
        (b"\xff\xfeX\0".as_slice(), "editor.encoding"),
        (b"x\0y", "editor.binary"),
        (b"\xfe\xff", "editor.encoding"),
        (b"bad\xfc", "editor.encoding"),
        (b"1\r\n2\n", "editor.mixedEol"),
        (b"\r", "editor.mixedEol"),
    ] {
        fs::write(&target.path, bytes).unwrap();
        assert_eq!(open(&target).unwrap_err().code, code);
    }
    let max = git::preview_defaults().editor_bytes;
    fs::File::create(&target.path)
        .unwrap()
        .set_len(max as u64 + 1)
        .unwrap();
    let error = open(&target).unwrap_err();
    assert_eq!(error.code, "editor.tooLarge");
    assert_eq!(error.params["maxBytes"], max.to_string());
    repo.write("sample", "\u{feff}\r\n");
    let initial = open(&target).unwrap();
    for text in ["a".repeat(max), format!("{}\n", "x".repeat(max - 4))] {
        assert_eq!(
            target.save(&initial.info.version, &text).unwrap_err().code,
            "editor.tooLarge"
        );
    }
    assert_eq!(
        target.save(&initial.info.version, "\0").unwrap_err().code,
        "editor.binary"
    );
    assert_eq!(
        target.save(&initial.info.version, "\r").unwrap_err().code,
        "editor.mixedEol"
    );
    assert_eq!(open(&target).unwrap().info.version, initial.info.version);
    assert_eq!(
        target.read(&AtomicBool::new(true)).unwrap_err().code,
        "git.readCancelled"
    );
}

#[test]
fn limits_picker_and_ipc_to_plain_files_in_the_granted_worktree() {
    let repo = TestRepo::new();
    let other = TestRepo::new();
    fs::create_dir(repo.root.join("dir")).unwrap();
    repo.write("dir/file", "a");
    other.write("outside", "b");
    assert!(chosen_relative(repo.root.clone(), &other.root.join("outside")).is_err());
    assert_eq!(
        chosen_relative(repo.root.clone(), &repo.root.join("dir/file")).unwrap(),
        "dir/file"
    );
    for rel in [
        "",
        ".git/config",
        "dir/.Git/config",
        "/absolute",
        "dir//file",
        "./dir",
        "../other",
        "dir/../x",
        "..\\x",
    ] {
        assert!(Target::worktree(repo.root.clone(), rel).is_err(), "{rel}");
    }
    assert_eq!(
        open(&work(&repo, "dir")).unwrap_err().code,
        "editor.invalidPath"
    );
    let path = repo.root.join("dir/file");
    let original = fs::metadata(&path).unwrap().permissions();
    let mut readonly = original.clone();
    readonly.set_readonly(true);
    fs::set_permissions(&path, readonly).unwrap();
    assert_eq!(
        open(&work(&repo, "dir/file")).unwrap_err().code,
        "editor.readOnly"
    );
    fs::set_permissions(path, original).unwrap();
    repo.write("dir/.git", "gitdir: elsewhere\n");
    assert!(open(&work(&repo, "dir/file")).is_err());
    assert!(chosen_relative(repo.root.clone(), &repo.root.join("dir/file")).is_err());
}

#[cfg(unix)]
#[test]
fn refuses_symlinks_including_ancestors_and_links_swapped_since_open() {
    use std::os::unix::fs::symlink;
    let repo = TestRepo::new();
    let other = TestRepo::new();
    fs::create_dir(repo.root.join("dir")).unwrap();
    repo.write("dir/file", "one");
    other.write("file", "two");
    let target = work(&repo, "dir/file");
    let opened = open(&target).unwrap();
    symlink("dir", repo.root.join("alias")).unwrap();
    symlink("dir/file", repo.root.join("link")).unwrap();
    for rel in ["alias/file", "link"] {
        assert!(open(&work(&repo, rel)).is_err());
    }
    fs::remove_dir_all(repo.root.join("dir")).unwrap();
    symlink(&other.root, repo.root.join("dir")).unwrap();
    assert!(target.save(&opened.info.version, "oops").is_err());
    assert_eq!(fs::read_to_string(other.root.join("file")).unwrap(), "two");
}

#[test]
fn git_config_save_uses_git_lock_and_validates_before_replacement() {
    let repo = TestRepo::new();
    let target = Target {
        path: repo.root.join(".git/config"),
        config: Some(EditorConfig::Local),
        worktree: None,
    };
    let opened = open(&target).unwrap();
    let lock = repo.root.join(".git/config.lock");
    assert_eq!(
        target
            .save(&opened.info.version, "[incomplete")
            .unwrap_err()
            .code,
        "editor.invalidConfig"
    );
    assert!(!lock.exists());
    assert_eq!(open(&target).unwrap().info.version, opened.info.version);
    fs::write(&lock, "owned").unwrap();
    assert!(target.save(&opened.info.version, "").is_err());
    assert_eq!(fs::read_to_string(&lock).unwrap(), "owned");
    fs::remove_file(lock).unwrap();
    target
        .save(
            &opened.info.version,
            &format!("{}\n[example]\n key = ok\n", opened.text),
        )
        .unwrap();
    assert_eq!(repo.git(&["config", "--local", "example.key"]).trim(), "ok");
}

#[test]
fn config_creation_waits_for_save_and_preferences_must_be_bounded_objects() {
    let repo = TestRepo::new();
    for config in [
        EditorConfig::Ignore,
        EditorConfig::Ssh,
        EditorConfig::Global,
        EditorConfig::Preferences,
    ] {
        let target = Target {
            path: repo.root.join(format!("{config:?}/config")),
            config: Some(config),
            worktree: None,
        };
        let initial = open(&target).unwrap();
        assert!(!target.path.exists());
        let text = if config == EditorConfig::Preferences {
            "{}"
        } else {
            "# test\n"
        };
        let saved = target.save(&initial.info.version, text).unwrap();
        assert_eq!(open(&target).unwrap().text, text);
        assert_ne!(initial.info.version, saved.version);
        assert_eq!(
            target.save(&initial.info.version, "oops").unwrap_err().code,
            "git.graphChanged"
        );
    }
    for raw in ["[]", "null", "{"] {
        assert_eq!(
            preferences::editor_value(raw).unwrap_err().code,
            "editor.invalidConfig"
        );
    }
    assert!(preferences::editor_value(r#"{"newField":{"future":true}}"#).is_ok());
    assert_eq!(
        preferences::editor_value(&" ".repeat(preferences::max_bytes() as usize + 1))
            .unwrap_err()
            .code,
        "editor.tooLarge"
    );
}

// Run the real config resolvers and Git executable in a child process so HOME and
// GIT_CONFIG_GLOBAL stay isolated even under parallel test execution.
#[test]
fn config_resolvers_use_only_saved_scopes_in_an_isolated_home() {
    const CHILD: &str = "GITGT_EDITOR_TEST_HOME";
    if let Some(home) = std::env::var_os(CHILD) {
        let home = PathBuf::from(home);
        assert_eq!(home, std::env::current_dir().unwrap());
        assert_eq!(std::env::var_os("HOME").unwrap(), home);
        assert_eq!(
            std::env::var_os("GIT_CONFIG_GLOBAL").unwrap(),
            home.join(".gitconfig")
        );
        assert!(home
            .file_name()
            .unwrap()
            .to_string_lossy()
            .starts_with("gitgt-editor-test-"));
        test_saved_configs(&home);
        return;
    }
    let home = std::env::temp_dir().join(format!("gitgt-editor-test-{}", uuid::Uuid::new_v4()));
    fs::create_dir(&home).unwrap();
    let home = paths::canon(&home).unwrap();
    let mut command = std::process::Command::new(std::env::current_exe().unwrap());
    for (name, _) in std::env::vars_os() {
        if name.to_string_lossy().starts_with("GIT_") {
            command.env_remove(name);
        }
    }
    let result = command
        .current_dir(&home)
        .env(CHILD, &home)
        .env("HOME", &home)
        .env("USERPROFILE", &home)
        .env("XDG_CONFIG_HOME", home.join(".config"))
        .env("GIT_CONFIG_GLOBAL", home.join(".gitconfig"))
        .env("GIT_CONFIG_NOSYSTEM", "1")
        .args(["--exact", "commands::git_editor::tests::config_resolvers_use_only_saved_scopes_in_an_isolated_home"])
        .output();
    fs::remove_dir_all(&home).unwrap();
    let output = result.unwrap();
    let log = String::from_utf8_lossy(&output.stdout);
    assert!(
        output.status.success() && log.contains("1 passed"),
        "{log} {}",
        String::from_utf8_lossy(&output.stderr)
    );
}

fn test_saved_configs(home: &Path) {
    use EditorConfig::*;
    let app_dir = home.join("GitGT");
    let repo = TestRepo::new();
    let resolve = |scope| {
        Target::resolved_config(
            scope,
            Some(repo.root.clone()),
            &app_dir,
            &home.join("logs/error.log"),
            None,
        )
    };
    let set_global = |key: &str, value: &str| {
        repo.git(&["config", "--global", key, value]);
    };
    let command_path = |path: &Path| path.to_str().unwrap().replace('\\', "/");

    let global = resolve(Global).unwrap();
    assert_eq!(global.path, home.join(".gitconfig"));
    let initial = open(&global).unwrap();
    let saved = global
        .save(&initial.info.version, "[user]\n name = Test\n")
        .unwrap();
    assert_eq!(
        repo.git(&["config", "--global", "user.name"]).trim(),
        "Test"
    );
    let local = resolve(Local).unwrap();
    assert_eq!(local.path, repo.root.join(".git/config"));
    let ignore = resolve(Ignore).unwrap();
    assert_eq!(ignore.path, repo.root.join(".gitignore"));
    let global_ignore = home.join("my ignores");
    fs::write(&global_ignore, "\u{feff}foo\r\n").unwrap();
    set_global("core.excludesFile", &command_path(&global_ignore));
    assert_eq!(
        global.save(&saved.version, "").unwrap_err().code,
        "git.graphChanged"
    );
    let excludes = resolve(GlobalIgnore).unwrap();
    assert!(paths::same_path(&excludes.path, &global_ignore));
    excludes
        .save(&open(&excludes).unwrap().info.version, "foo\nbar\n")
        .unwrap();
    assert_eq!(
        fs::read_to_string(&global_ignore).unwrap(),
        "\u{feff}foo\r\nbar\r\n"
    );

    let default = resolve(Ssh).unwrap();
    assert_eq!(default.path, home.join(".ssh/config"));
    default
        .save(&open(&default).unwrap().info.version, "Host default\n")
        .unwrap();
    let key = home.join(".ssh/id_ed25519");
    fs::write(&key, "keep this key").unwrap();
    let custom = home.join(".ssh/team config");
    fs::write(&custom, "Host team\n").unwrap();
    let ssh = |path: &Path| format!("ssh -F '{}'", command_path(path));
    repo.git(&["config", "--local", "core.sshCommand", &ssh(&key)]);
    assert_eq!(resolve(Ssh).unwrap().path, default.path);
    set_global(
        "core.sshCommand",
        &format!(
            "ssh -i '{}' -F '{}'",
            command_path(&key),
            command_path(&custom)
        ),
    );
    let team = resolve(Ssh).unwrap();
    assert!(paths::same_path(&team.path, &custom));
    let opened = open(&team).unwrap();
    team.save(&opened.info.version, "Host team\n  User bob\n")
        .unwrap();
    for bad in [
        ssh(&key),
        format!(
            "ssh -i '{}' -F '{}'",
            command_path(&custom),
            command_path(&custom)
        ),
        "custom-ssh".into(),
        "ssh -F relative".into(),
    ] {
        set_global("core.sshCommand", &bad);
        assert!(resolve(Ssh).is_err(), "{bad}");
    }
    set_global("core.sshCommand", &ssh(&custom));
    for private in [
        "-----BEGIN OPENSSH PRIVATE KEY-----",
        "PuTTY-User-Key-File-3: ssh-ed25519",
    ] {
        fs::write(&custom, private).unwrap();
        assert!(open(&resolve(Ssh).unwrap()).is_err());
    }
    assert_eq!(fs::read_to_string(key).unwrap(), "keep this key");

    let prefs = resolve(Preferences).unwrap();
    fs::create_dir_all(&app_dir).unwrap();
    fs::write(&prefs.path, "\u{feff}{\"future\":true}\r\n").unwrap();
    let initial = open(&prefs).unwrap();
    let value = "{\"future\":true,\"editorSyntaxHighlight\":true}\n";
    assert_eq!(preferences::editor_value(value).unwrap()["future"], true);
    prefs.save(&initial.info.version, value).unwrap();
    let disk = fs::read_to_string(&prefs.path).unwrap();
    assert!(disk.starts_with('\u{feff}') && disk.ends_with("\r\n"));
    assert_eq!(preferences::editor_value(&disk).unwrap()["future"], true);
    set_global("core.excludesFile", &command_path(&prefs.path));
    assert!(resolve(GlobalIgnore).is_err());
    set_global("core.sshCommand", &ssh(&prefs.path));
    assert!(resolve(Ssh).is_err());
}

fn error_log_target(repo: &TestRepo) -> Target {
    let log = repo.root.join("logs").join(error_log::LOG_FILE);
    let target = Target::resolved_config(
        EditorConfig::ErrorLog,
        Some(repo.root.join("untrusted")),
        &repo.root.join("app"),
        &log,
        None,
    )
    .unwrap();
    assert_eq!(target.path, log);
    target
}

#[test]
fn app_log_handles_missing_empty_and_full_records_with_its_own_rotation_limit() {
    let repo = TestRepo::new();
    let target = error_log_target(&repo);
    let empty = open(&target).unwrap();
    assert!(empty.text.is_empty());
    assert!(!target.path.exists());
    let created = target.save(&empty.info.version, "").unwrap();
    assert_eq!(fs::metadata(&target.path).unwrap().len(), 0);
    let limit = error_log::MAX_LOG_BYTES as usize;
    assert_eq!(created.max_bytes, limit);
    let full = "x".repeat(limit);
    let saved = target.save(&created.version, &full).unwrap();
    assert_eq!(open(&target).unwrap().text.len(), limit);
    let project = open(&work(&repo, "logs/error.log")).unwrap();
    assert!(project.info.max_bytes > limit);
    assert_eq!(project.info.max_bytes, git::preview_defaults().editor_bytes);
    let oversized = format!("{full}x");
    assert_eq!(
        target.save(&saved.version, &oversized).unwrap_err().code,
        "editor.tooLarge"
    );
    assert_eq!(fs::metadata(&target.path).unwrap().len(), limit as u64);

    // Rotation changes the file between Open and Save, even if sizes match.
    error_log::append_fixture(&target.path, "recent");
    let rotated = open(&target).unwrap();
    assert!(rotated.text.contains("recent"));
    assert_eq!(
        target.save(&saved.version, "old").unwrap_err().code,
        "git.graphChanged"
    );
    assert_eq!(open(&target).unwrap().info.version, rotated.info.version);
    fs::write(&target.path, oversized).unwrap();
    assert_eq!(open(&target).unwrap_err().code, "editor.tooLarge");
}

#[test]
fn app_log_preserves_embedded_windows_stack_endings_and_bom_across_edits() {
    let repo = TestRepo::new();
    let target = error_log_target(&repo);
    error_log::append_fixture(&target.path, "frame 1\r\nframe 2");
    let original = fs::read_to_string(&target.path).unwrap();
    assert!(original.contains("1\r\nframe") && original.contains("Details:\n"));
    fs::write(&target.path, format!("\u{feff}{original}")).unwrap();
    let file = open(&target).unwrap();
    assert_eq!(file.info.eol, "raw");
    assert_eq!(file.text, original);
    let edited = file.text.replace("frame", "调用");
    let changed = target
        .save_document(&file.info.version, &edited, true)
        .unwrap();
    assert_eq!(
        fs::read_to_string(&target.path).unwrap(),
        format!("\u{feff}{edited}")
    );
    let crlf = target
        .save_document(&changed.version, "only\r\n", true)
        .unwrap();
    let reopened = open(&target).unwrap();
    assert_eq!(reopened.info.eol, "crlf");
    assert_eq!(reopened.text, "only\n");
    target.save_document(&crlf.version, &edited, true).unwrap();
    assert_eq!(open(&target).unwrap().text, edited);
    let ordinary = work(&repo, "logs/error.log");
    assert_eq!(open(&ordinary).unwrap_err().code, "editor.mixedEol");
    repo.write("logs/error.log", "plain\n");
    let file = open(&ordinary).unwrap();
    assert_eq!(
        ordinary
            .save_document(&file.info.version, &edited, true)
            .unwrap_err()
            .code,
        "editor.mixedEol"
    );
}

#[test]
fn appending_to_a_log_during_save_never_loses_the_new_record() {
    let repo = TestRepo::new();
    let target = error_log_target(&repo);
    error_log::append_fixture(&target.path, "before");
    for i in 0..6 {
        let snapshot = open(&target).unwrap();
        let content = format!("concurrent-{i}");
        std::thread::scope(|scope| {
            let handle = scope.spawn(|| error_log::append_fixture(&target.path, &content));
            if let Err(error) = target.save(&snapshot.info.version, "edited\n") {
                assert_eq!(error.code, "git.graphChanged");
            }
            handle.join().unwrap();
        });
        assert!(open(&target).unwrap().text.contains(&content));
    }
}

#[cfg(unix)]
#[test]
fn log_replacement_cannot_follow_a_link_to_an_unrelated_file() {
    let repo = TestRepo::new();
    let target = error_log_target(&repo);
    error_log::append_fixture(&target.path, "before");
    let opened = open(&target).unwrap();
    fs::remove_file(&target.path).unwrap();
    repo.write("other", "untouched");
    std::os::unix::fs::symlink(repo.root.join("other"), &target.path).unwrap();
    assert!(open(&target).is_err());
    assert!(target.save(&opened.info.version, "bad").is_err());
    assert_eq!(
        fs::read_to_string(repo.root.join("other")).unwrap(),
        "untouched"
    );
}

#[test]
fn menu_and_open_agree_on_late_errors_and_boundary_spanning_sequences() {
    let repo = TestRepo::new();
    let target = work(&repo, "sample");
    let cancel = AtomicBool::new(false);
    for offset in [text::CHUNK - 1, text::CHUNK, text::CHUNK + 1] {
        let prefix = "x".repeat(offset);
        for suffix in ["\r\n🧪", "🧪\n", "你好"] {
            repo.write("sample", &format!("{prefix}{suffix}"));
            target.inspect(&cancel).unwrap();
            let doc = open(&target).unwrap();
            assert_eq!(&doc.text[offset..], suffix.replace("\r\n", "\n"));
        }
        for (suffix, reason) in [
            (b"\r\n\n".as_slice(), "editor.mixedEol"),
            (b"\0", "editor.binary"),
            (b"\xf0\x9f", "editor.encoding"),
            (b"\n   -----BEGIN PRIVATE KEY-----", "editor.invalidPath"),
        ] {
            fs::write(&target.path, [prefix.as_bytes(), suffix].concat()).unwrap();
            assert_eq!(target.inspect(&cancel).unwrap_err().code, reason);
            assert_eq!(open(&target).unwrap_err().code, reason);
        }
    }
}

#[test]
fn bounded_reads_stop_between_chunks_and_reject_size_changes() {
    let source = vec![0; text::CHUNK * 3];
    let cancel = AtomicBool::new(false);
    let mut read = 0;
    let result = file::read_chunks(source.as_slice(), source.len(), &cancel, |_, chunk| {
        read += chunk.len();
        cancel.store(true, Ordering::Relaxed);
        Ok(())
    });
    assert_eq!(result.unwrap_err().code, "git.readCancelled");
    assert_eq!(read, text::CHUNK);
    for declared in [0, source.len() - 1, source.len() + 1] {
        let error = file::read_chunks(
            source.as_slice(),
            declared,
            &AtomicBool::new(false),
            |_, _| Ok(()),
        )
        .unwrap_err();
        assert_eq!(error.code, "git.graphChanged");
    }
}

#[test]
fn huge_single_line_fits_exactly_and_save_returns_only_verified_metadata() {
    let repo = TestRepo::new();
    let target = work(&repo, "minified");
    let max = git::preview_defaults().editor_bytes;
    let mut text = "🧪".repeat(max / 4);
    assert_eq!(text.len(), max);
    repo.write("minified", &text);
    let opened = open(&target).unwrap();
    assert!(opened.text == text);
    let initial = opened.info;
    text.replace_range(0..4, "abcd");
    let saved = target.save(&initial.version, &text).unwrap();
    assert_ne!(saved.version, initial.version);
    let receipt = serde_json::to_value(&saved).unwrap();
    assert!(receipt.get("text").is_none());
    assert_eq!(receipt["maxBytes"], max);
    assert_eq!(receipt["version"], saved.version);
    assert!(fs::read_to_string(&target.path).unwrap() == text);
}

#[test]
fn dense_lines_count_the_empty_last_line_before_open_and_save() {
    let repo = TestRepo::new();
    let target = work(&repo, "dense");
    let max = git::preview_defaults().editor_lines;
    let cancel = AtomicBool::new(false);
    for eol in ["\n", "\r\n"] {
        let allowed = eol.repeat(max - 1);
        repo.write("dense", &allowed);
        target.inspect(&cancel).unwrap();
        let opened = open(&target).unwrap();
        assert_eq!(opened.text.len(), max - 1);
        let err = target
            .save(&opened.info.version, &"\n".repeat(max))
            .unwrap_err();
        assert_eq!(err.code, "editor.tooManyLines");
        assert_eq!(err.params["maxLines"], max.to_string());
        assert!(fs::read_to_string(&target.path).unwrap() == allowed);
        repo.write("dense", &eol.repeat(max));
        assert_eq!(target.inspect(&cancel).unwrap_err().code, err.code);
        assert_eq!(open(&target).unwrap_err().code, err.code);
    }
}
