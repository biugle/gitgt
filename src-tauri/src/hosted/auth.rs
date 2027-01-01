//! Only explicit reveal can return a saved GitGT platform token. Git and SSH
//! credentials never leave native code. Keep secrets out of logs, URLs and preferences.
use super::{
    jobs::Job,
    provider::{self, Transport},
    Account, Request, Session, Source,
};
use parking_lot::Mutex;
use reqwest::{header::HeaderValue, Url};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{
    collections::VecDeque,
    sync::{atomic::Ordering, Arc},
    time::{Duration, Instant},
};
use tauri::{async_runtime::spawn_blocking, Emitter, Manager, Window};

// Token replacement may leave the saved identity and group revision unchanged.
// Broadcast only the cache key, never a credential or a Git helper lookup path.
fn catalog_identity(account: &Account) -> Value {
    serde_json::json!({
        "provider": account.provider,
        "host": account.host,
        "login": account.login,
    })
}

fn credentials_changed(window: &Window, account: &Account) {
    let _ = window
        .app_handle()
        .emit("hosted-credential-changed", catalog_identity(account));
}

fn entry_name(account: &Account) -> String {
    format!(
        "{}:{}:{}",
        account.provider,
        account.host,
        account.login.to_ascii_lowercase()
    )
}

fn keychain(window: &Window, account: &Account) -> Result<keyring::Entry, String> {
    let service = format!("{}.hosted", window.config().identifier);
    keyring::Entry::new(&service, &entry_name(account)).map_err(|_| "auth".into())
}

pub(super) async fn disconnect(
    window: Window,
    request: Request,
    secret: Option<String>,
    job: Arc<Job>,
) -> Result<Value, String> {
    let id = saved_account_id(&request, secret.as_deref())?.to_owned();
    let account = request.account;
    spawn_blocking(move || {
        let app = window.app_handle();
        crate::preferences::change_hosted(app, || {
            let mut state = crate::preferences::load_hosted(app.clone())?;
            state.remove_token(
                &id,
                &account.provider,
                &account.host,
                &account.login,
                || {
                    let entry = keychain(&window, &account)?;
                    job.begin_effect()?;
                    match entry.delete_credential() {
                        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
                        Err(_) => Err("auth".to_string()),
                    }
                },
            )?;
            VERIFIED.lock().clear();
            credentials_changed(&window, &account);
            Ok(state)
        })
    })
    .await
    .map_err(|_| "failed")??;
    Ok(Value::Null)
}

fn helper_error(error: crate::error::AppError) -> String {
    match error.code {
        "git.readCancelled" => "cancelled",
        "git.credentialHelperMissing" => "credential",
        _ => "auth",
    }
    .into()
}

fn load(window: &Window, account: &Account, job: &Job) -> Result<String, String> {
    match account.source {
        Source::Git => crate::commands::git_environment::hosted_credential(
            &account.helper_url()?,
            account.helper_username(),
            account.provider == "gitea" && account.host.contains('/'),
            &job.cancelled,
        )
        .map_err(helper_error),
        Source::Keychain => keychain(window, account)?
            .get_password()
            .map_err(|_| "auth".into()),
    }
}

fn check_token(token: &str) -> Result<(), String> {
    if token.is_empty() || token.len() > 8192 || !token.bytes().all(|b| b.is_ascii_graphic()) {
        return Err("auth".into());
    }
    Ok(())
}

fn saved_account_id<'a>(request: &'a Request, secret: Option<&str>) -> Result<&'a str, String> {
    if secret.is_some()
        || request.account.source != Source::Keychain
        || request.account.login.is_empty()
        || request.params.len() != 1
    {
        return Err("invalid".into());
    }
    request
        .params
        .get("accountId")
        .and_then(Value::as_str)
        .filter(|id| !id.trim().is_empty() && id.chars().count() <= 64)
        .ok_or_else(|| "invalid".into())
}

pub(super) async fn reveal(
    window: Window,
    request: Request,
    secret: Option<String>,
    job: Arc<Job>,
) -> Result<Value, String> {
    let id = saved_account_id(&request, secret.as_deref())?.to_owned();
    let account = request.account;
    job.read_credential(Some(entry_name(&account)), move |job| {
        let check = || -> Result<(), String> {
            if job.cancelled.load(Ordering::Acquire) || !window.is_focused().unwrap_or(false) {
                return Err("cancelled".into());
            }
            let saved = crate::preferences::load_hosted(window.app_handle().clone())?;
            if !saved.has_saved_token(&id, &account.provider, &account.host, &account.login) {
                return Err("stale".into());
            }
            Ok(())
        };
        check()?;
        // Never use the transport credential loader here. A system keychain prompt can
        // outlive the initiating view or a concurrent change to its saved identity.
        let token = keychain(&window, &account)?
            .get_password()
            .map_err(|_| "credential")?;
        check_token(&token)?;
        check()?;
        Ok(Value::String(token))
    })
    .await
}

fn authorization(provider: &str, token: &str) -> Result<HeaderValue, String> {
    check_token(token)?;
    let scheme = if matches!(provider, "gitee" | "gitea") {
        "token"
    } else {
        "Bearer"
    };
    let mut header = HeaderValue::from_str(&format!("{scheme} {token}")).map_err(|_| "auth")?;
    header.set_sensitive(true);
    Ok(header)
}

fn check_identity(account: &mut Account, profile: &Value) -> Result<(), String> {
    let name = if account.provider == "gitlab" {
        "username"
    } else {
        "login"
    };
    let login = profile[name]
        .as_str()
        .filter(|s| !s.is_empty())
        .ok_or("auth")?;
    if account.login.is_empty() {
        account.login = login.to_owned();
        account.origin()?;
    } else if !account.login.eq_ignore_ascii_case(login) {
        return Err("auth".into());
    }
    Ok(())
}

// A draft can be tested without touching the keychain. Never accept a draft
// instead of the credential bound to a repository action.
enum Credential {
    Stored,
    Trial(String),
    Save(String),
}

fn credential(
    account: &Account,
    operation: &str,
    secret: Option<String>,
) -> Result<Credential, String> {
    if let Some(secret) = secret.filter(|value| !value.is_empty()) {
        return match operation {
            "test" => Ok(Credential::Trial(secret)),
            "connect" => Ok(Credential::Save(secret)),
            _ => Err("invalid".into()),
        };
    }
    if account.login.is_empty()
        && !(account.source == Source::Git
            && account.git_username.is_some()
            && matches!(operation, "test" | "connect" | "repositories"))
    {
        return Err("invalid".into());
    }
    Ok(Credential::Stored)
}

// Never cache tokens, API responses or permissions. Reuse only the identity
// check for an unchanged credential on a burst of reads. Every API request is
// still authenticated and writes and explicit tests always verify afresh.
type Fingerprint = [u8; 32];
static VERIFIED: Mutex<VecDeque<(Fingerprint, Instant)>> = Mutex::new(VecDeque::new());
fn fingerprint(account: &Account, token: &str) -> Fingerprint {
    let mut digest = Sha256::new();
    for field in [
        account.provider.as_str(),
        account.host.as_str(),
        &account.login.to_ascii_lowercase(),
        match account.source {
            Source::Git if account.git_http => "git-http",
            Source::Git => "git",
            Source::Keychain => "keychain",
        },
        account.git_username.as_deref().unwrap_or_default(),
        account.path.as_deref().unwrap_or_default(),
    ] {
        digest.update(field.as_bytes());
        digest.update([0]);
    }
    digest.update(token.as_bytes());
    digest.finalize().into()
}

fn verified(key: &Fingerprint) -> bool {
    let mut known = VERIFIED.lock();
    known.retain(|(_, time)| time.elapsed() < Duration::from_secs(30));
    known.iter().any(|(fingerprint, _)| fingerprint == key)
}

// GitHub may omit private counts for a restricted token. Compare only what the
// profile actually reports, and never retain the count in the identity cache.
fn github_owned(profile: &Value) -> Option<u64> {
    profile["public_repos"]
        .as_u64()?
        .checked_add(profile["owned_private_repos"].as_u64().unwrap_or_default())
}

pub(super) async fn session(
    window: Window,
    req: &Request,
    origin: Url,
    secret: Option<String>,
    job: Arc<Job>,
) -> Result<Session, String> {
    let mut account = req.account.clone();
    let selected = credential(&account, &req.operation, secret)?;
    let save = matches!(&selected, Credential::Save(_));
    let trial = matches!(&selected, Credential::Trial(_));
    let token = match selected {
        Credential::Trial(token) => token,
        Credential::Save(token) => {
            account.use_keychain();
            token
        }
        Credential::Stored => {
            let (owner, selected) = (window.clone(), account.clone());
            let entry = (account.source == Source::Keychain).then(|| entry_name(&account));
            job.read_credential(entry, move |job| load(&owner, &selected, job))
                .await?
        }
    };
    let base = match account.provider.as_str() {
        "github" => Url::parse("https://api.github.com/"),
        "gitee" => origin.join("/api/v5/"),
        "gitea" => origin.join("api/v1/"),
        "gitlab" => origin.join("/api/v4/"),
        _ => return Err("invalid".into()),
    }
    .map_err(|_| "invalid")?;
    let authorization = authorization(&account.provider, &token)?;
    let mut session = Session {
        account,
        github_owned: None,
        public_read: None,
        base,
        authorization,
        window,
        job,
    };
    let test = matches!(req.operation.as_str(), "connect" | "test");
    let check_count = session.account.provider == "github" && req.first_catalog_page();
    if test
        || check_count
        || session.account.login.is_empty()
        || !session.job.is_read()
        || !verified(&fingerprint(&session.account, &token))
    {
        let profile = session.get(&["user"], &[]).await?;
        check_identity(&mut session.account, &profile)?;
        if check_count {
            session.github_owned = github_owned(&profile);
        }
        if test {
            provider::test_catalog(&session).await?;
        }
        if !trial {
            let key = fingerprint(&session.account, &token);
            let mut known = VERIFIED.lock();
            if known.len() >= 16 {
                known.pop_front();
            }
            known.push_back((key, Instant::now()));
        }
    }
    if save {
        let (owner, selected, pending) = (
            session.window.clone(),
            session.account.clone(),
            session.job.clone(),
        );
        spawn_blocking(move || {
            let entry = keychain(&owner, &selected)?;
            pending.begin_effect()?;
            entry.set_password(&token).map_err(|_| "auth".to_string())
        })
        .await
        .map_err(|_| "failed")??;
        credentials_changed(&session.window, &session.account);
    }
    Ok(session)
}

#[cfg(test)]
mod tests {
    use super::{super::tests::account, *};
    use serde_json::json;

    #[test]
    fn gitea_authorization_and_accounts_remain_instance_scoped() {
        let token = authorization("gitea", "secret").unwrap();
        assert!(token.is_sensitive());
        assert_eq!(token.to_str().unwrap(), "token secret");
        for other in ["git.test", "git.test/B", "git.test:8443/A"] {
            let first = account("gitea", "git.test/A");
            let second = account("gitea", other);
            assert_ne!(entry_name(&first), entry_name(&second));
            assert_ne!(fingerprint(&first, "token"), fingerprint(&second, "token"));
        }
    }

    #[test]
    fn catalog_invalidation_excludes_transport_and_credential_details() {
        for provider in ["github", "gitlab", "gitee", "gitea"] {
            let mut identity = account(provider, "example.org");
            identity.git_username = Some("other-name".into());
            identity.git_http = true;
            identity.path = Some("team/private".into());
            assert_eq!(
                catalog_identity(&identity),
                json!({"provider":provider, "host":"example.org", "login":"example"})
            );
        }
    }

    #[test]
    fn saved_token_actions_require_an_account_id_without_transport_or_draft_parameters() {
        let mut request: Request = serde_json::from_value(json!({
            "operation":"revealToken", "requestId":"test", "accountId":"selected",
            "account":{"provider":"github", "host":"github.com", "login":"alice", "source":"keychain"}
        })).unwrap();
        assert_eq!(saved_account_id(&request, None).unwrap(), "selected");
        for secret in ["", "draft"] {
            assert!(saved_account_id(&request, Some(secret)).is_err());
        }
        request.account.source = Source::Git;
        assert!(saved_account_id(&request, None).is_err());
        request.account.source = Source::Keychain;
        request.account.login.clear();
        assert!(saved_account_id(&request, None).is_err());
        request.account.login = "alice".into();
        for params in [
            json!({}),
            json!({"accountId":42}),
            json!({"accountId":" "}),
            json!({"accountId":"a".repeat(65)}),
            json!({"accountId":"selected","repo":null}),
            json!({"accountId":"selected","service":"other"}),
            json!({"secret":"draft"}),
        ] {
            request.params = serde_json::from_value(params).unwrap();
            assert!(saved_account_id(&request, None).is_err());
        }
        assert!(check_token(&"x".repeat(8193)).is_err());
    }

    #[test]
    fn github_profile_counts_only_repositories_owned_by_this_account() {
        assert_eq!(github_owned(&json!({})), None);
        assert_eq!(
            github_owned(&json!({"public_repos": 3, "total_private_repos": 8})),
            Some(3)
        );
        assert_eq!(
            github_owned(&json!({"public_repos": 3, "owned_private_repos": 5})),
            Some(8)
        );
        assert_eq!(
            github_owned(&json!({"public_repos": u64::MAX, "owned_private_repos": 1})),
            None
        );
    }

    #[test]
    fn missing_credentials_are_distinct_from_cancelled_or_rejected_logins() {
        for (code, result) in [
            ("git.readCancelled", "cancelled"),
            ("git.credentialHelperMissing", "credential"),
            ("git.invalidIdentity", "auth"),
        ] {
            assert_eq!(helper_error(crate::error::AppError::c(code)), result);
        }
    }

    #[test]
    fn a_connection_test_uses_the_draft_only_when_supplied_and_never_saves_it() {
        for source in [Source::Git, Source::Keychain] {
            let mut identity = account("github", "github.com");
            identity.source = source;
            for empty in [None, Some(String::new())] {
                assert!(matches!(
                    credential(&identity, "test", empty),
                    Ok(Credential::Stored)
                ));
            }
            let draft = || Some("temporary".into());
            assert!(
                matches!(credential(&identity, "test", draft()), Ok(Credential::Trial(value)) if value == "temporary")
            );
            assert!(
                matches!(credential(&identity, "connect", draft()), Ok(Credential::Save(value)) if value == "temporary")
            );
            for action in ["repo", "repositories", "merge", "createTag"] {
                assert!(credential(&identity, action, draft()).is_err());
            }
        }
    }

    #[test]
    fn git_helper_aliases_resolve_once_and_cannot_change_a_bound_identity() {
        for (provider, host) in [
            ("github", "github.com"),
            ("gitlab", "lab.local:8443"),
            ("gitea", "tea.local:8443/Instance"),
            ("gitee", "gitee.com"),
        ] {
            for alias in ["oauth2", "x-access-token", "alice@example.org"] {
                let mut identity = account(provider, host);
                assert_eq!(identity.helper_username(), "example");
                identity.login.clear();
                assert!(credential(&identity, "test", None).is_err());
                identity.git_username = Some(alias.into());
                for action in ["test", "connect", "repositories"] {
                    assert!(matches!(
                        credential(&identity, action, None),
                        Ok(Credential::Stored)
                    ));
                }
                for action in ["repo", "history", "createBranch", "merge", "zip"] {
                    assert!(credential(&identity, action, None).is_err());
                }
                let name = if provider == "gitlab" {
                    "username"
                } else {
                    "login"
                };
                check_identity(&mut identity, &json!({(name):"alice"})).unwrap();
                assert_eq!(identity.login, "alice");
                assert_eq!(identity.helper_username(), alias);
                assert!(matches!(
                    credential(&identity, "merge", None),
                    Ok(Credential::Stored)
                ));
                assert!(check_identity(&mut identity, &json!({(name):"bob"})).is_err());
                assert_eq!(identity.login, "alice");
                let baseline = fingerprint(&identity, "one");
                identity.git_username = None;
                assert_ne!(baseline, fingerprint(&identity, "one"));
                identity.git_username = Some(alias.into());
                identity.path = Some("/group/repo.git".into());
                assert_ne!(baseline, fingerprint(&identity, "one"));
            }
        }
    }

    #[test]
    fn identity_is_bound_to_platform_host_account_and_credential() {
        let mut github = account("github", "github.com");
        let mut local = account("gitlab", "git.example.com");
        let profile = json!({"login":"Example","username":"other"});
        assert!(check_identity(&mut github, &profile).is_ok());
        assert!(check_identity(&mut local, &profile).is_err());
        assert!(check_identity(&mut github, &json!({})).is_err());
        let baseline = fingerprint(&local, "one");
        local.git_http = true;
        assert_ne!(baseline, fingerprint(&local, "one"));
        local.git_http = false;
        for different in [
            fingerprint(&github, "one"),
            fingerprint(&local, "two"),
            fingerprint(&account("gitlab", "other.example.com"), "one"),
        ] {
            assert_ne!(baseline, different);
        }
        for provider in ["github", "gitlab", "gitee", "gitea"] {
            let header = authorization(provider, "opaque").unwrap();
            assert!(header.is_sensitive());
            for malformed in ["", "a b", "a\rb", "a\nb", "x\0y"] {
                assert!(authorization(provider, malformed).is_err());
            }
        }
    }
}
