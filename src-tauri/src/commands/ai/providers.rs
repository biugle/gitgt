use super::process::capture;
#[cfg(windows)]
mod windows_path;
use crate::{
    error::{AppError, AppResult},
    proc,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    io::Read,
    path::{Path, PathBuf},
    process::Command,
    time::Duration,
};

pub const SPECS: &[(&str, &str, &[&str], bool)] = &[
    ("codex", "Codex", &["codex"], true),
    ("claude", "Claude Code", &["claude"], true),
    ("opencode", "OpenCode", &["opencode"], true),
    ("antigravity", "Antigravity CLI", &["agy"], true),
    ("gemini", "Gemini CLI", &["gemini"], true),
    ("copilot", "GitHub Copilot", &["copilot"], true),
    ("cursor", "Cursor Agent", &["cursor-agent", "agent"], true),
    ("deepseek", "DeepSeek Harness", &["dsh"], true),
    ("zcode", "ZCode", &["zcode"], true),
    ("pi", "Pi", &["pi"], true),
];

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentInfo {
    id: String,
    name: String,
    installed: bool,
    supported: bool,
    version: String,
}

#[derive(Clone, Debug, Default, Deserialize, Serialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Route {
    pub agent: String,
    pub model: String,
    pub effort: String,
    pub provider: String,
}

impl Route {
    pub(super) fn opencode_model_id(&self) -> &str {
        self.model
            .strip_prefix("gitgt-custom/")
            .unwrap_or(&self.model)
    }
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Provider {
    pub id: String,
    pub agent: String,
    pub base_url: String,
    #[serde(default)]
    pub agents: Vec<String>,
    #[serde(default)]
    pub api_key: String,
}

impl Provider {
    pub fn supports_agent(&self, agent: &str) -> bool {
        self.agent == agent || self.agents.iter().any(|candidate| candidate == agent)
    }
}

fn home() -> Option<PathBuf> {
    std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).map(PathBuf::from)
}
#[cfg(target_os = "macos")]
static LOGIN_ENV: parking_lot::Mutex<Option<std::collections::HashMap<String, String>>> =
    parking_lot::Mutex::new(None);

#[cfg(target_os = "macos")]
fn login_value(name: &str, provider_variable: bool) -> Option<String> {
    let mut cached = LOGIN_ENV.lock();
    let environment = cached.get_or_insert_with(|| {
        let mut names = [
            "PATH",
            "CODEX_CLI_PATH",
            "CLAUDE_CLI_PATH",
            "CODEX_HOME",
            "CLAUDE_CONFIG_DIR",
            "CODEX_API_KEY",
            "DASHSCOPE_API_KEY",
            "OPENAI_API_KEY",
            "OPENAI_BASE_URL",
            "ANTHROPIC_API_KEY",
            "ANTHROPIC_AUTH_TOKEN",
            "ANTHROPIC_BASE_URL",
            "CLAUDE_CODE_OAUTH_TOKEN",
            "ANTHROPIC_MODEL",
            "GEMINI_API_KEY",
            "GOOGLE_API_KEY",
            "GOOGLE_APPLICATION_CREDENTIALS",
            "GOOGLE_CLOUD_PROJECT",
            "GOOGLE_CLOUD_LOCATION",
            "OPENCODE_CONFIG",
            "OPENCODE_CONFIG_DIR",
            "DSH_HOME",
            "DEEPSEEK_API_KEY",
            "PI_CODING_AGENT_DIR",
            "ZCODE_DATA_BASE_DIR",
        ]
        .map(str::to_owned)
        .to_vec();
        names.extend(
            default_codex_home()
                .as_deref()
                .map(codex_env_names)
                .unwrap_or_default(),
        );
        let mut values = shell_environment(&names);
        // Remember absent keys as well. A missing optional header must not start
        // another login shell on every turn or model-list refresh.
        for key in names {
            values.entry(key).or_default();
        }
        values
    });
    cached_login_value(environment, name, provider_variable, shell_environment)
}

#[cfg(target_os = "macos")]
fn cached_login_value(
    environment: &mut std::collections::HashMap<String, String>,
    name: &str,
    provider_variable: bool,
    read: impl FnOnce(&[String]) -> std::collections::HashMap<String, String>,
) -> Option<String> {
    if provider_variable && !environment.contains_key(name) && environment.len() < 128 {
        let value = read(&[name.to_owned()]).remove(name).unwrap_or_default();
        environment.insert(name.to_owned(), value);
    }
    environment
        .get(name)
        .filter(|value| !value.is_empty())
        .cloned()
}

#[cfg(target_os = "macos")]
fn shell_environment(names: &[String]) -> std::collections::HashMap<String, String> {
    let mut environment = std::collections::HashMap::new();
    let shell = std::env::var_os("SHELL")
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "/bin/zsh".into());
    for mode in ["-ilc", "-lc"] {
        let mut command = proc::command(&shell);
        command
            .args([
                mode,
                r#"for name in "$@"; do
                    value=$(/usr/bin/printenv "$name") && printf '\n__GITGT_AGENT_ENV__%s=%s\n' "$name" "$value"
                done; true"#,
                "gitgt",
            ])
            .args(names);
        if let Ok(output) = capture(command, Duration::from_secs(3), 64 * 1024) {
            for line in output.lines() {
                if let Some((name, value)) = line
                    .strip_prefix("__GITGT_AGENT_ENV__")
                    .and_then(|line| line.split_once('='))
                {
                    if names.iter().any(|entry| entry == name)
                        && !value.is_empty()
                        && !value.chars().any(char::is_control)
                        && value.len() <= 8192
                    {
                        environment.insert(name.to_owned(), value.to_owned());
                    }
                }
            }
        }
        if !environment.is_empty() {
            break;
        }
    }
    environment
}

fn default_codex_home() -> Option<PathBuf> {
    std::env::var_os("CODEX_HOME")
        .map(PathBuf::from)
        .or_else(|| home().map(|path| path.join(".codex")))
}

fn configured_env(name: &str) -> Option<std::ffi::OsString> {
    if let Some(value) = std::env::var_os(name).filter(|value| !value.is_empty()) {
        return Some(value);
    }
    #[cfg(target_os = "macos")]
    {
        login_value(name, false).map(std::ffi::OsString::from)
    }
    #[cfg(not(target_os = "macos"))]
    {
        None
    }
}

// Read only environment variables explicitly named by the installed CLI configuration.
fn provider_env(name: &str) -> Option<String> {
    if name.is_empty()
        || name.len() > 128
        || !name
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'_')
    {
        return None;
    }
    if let Some(value) = configured_env(name).and_then(|value| value.into_string().ok()) {
        return Some(value);
    }
    #[cfg(target_os = "macos")]
    {
        login_value(name, true)
    }
    #[cfg(not(target_os = "macos"))]
    {
        None
    }
}

// Resolve credentials before the first turn, independently of model discovery.
fn codex_env_names(directory: &Path) -> Vec<String> {
    const LIMIT: u64 = 512 * 1024;
    let path = directory.join("config.toml");
    if !path
        .metadata()
        .is_ok_and(|metadata| metadata.is_file() && metadata.len() <= LIMIT)
    {
        return Vec::new();
    }
    let Ok(config) = std::fs::File::open(path) else {
        return Vec::new();
    };
    let mut text = String::new();
    if config.take(LIMIT + 1).read_to_string(&mut text).is_err() || text.len() as u64 > LIMIT {
        return Vec::new();
    }
    let Ok(config) = toml::from_str::<Value>(&text) else {
        return Vec::new();
    };
    let Some(provider) = native_provider(&config) else {
        return Vec::new();
    };
    provider["env_key"]
        .as_str()
        .into_iter()
        .chain(
            provider["env_http_headers"]
                .as_object()
                .into_iter()
                .flat_map(|headers| headers.values().filter_map(Value::as_str)),
        )
        .filter(|name| {
            name.as_bytes()
                .first()
                .is_some_and(|byte| byte.is_ascii_alphabetic() || *byte == b'_')
                && !matches!(
                    *name,
                    "PATH" | "HOME" | "SHELL" | "NODE_OPTIONS" | "BASH_ENV" | "ENV" | "ZDOTDIR"
                )
                && !name.starts_with("DYLD_")
                && !name.starts_with("LD_")
                && name.len() <= 128
                && name
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || byte == b'_')
        })
        .take(16)
        .map(str::to_owned)
        .collect()
}

fn search_dirs() -> Vec<PathBuf> {
    let mut dirs: Vec<_> = std::env::var_os("PATH")
        .iter()
        .flat_map(|path| std::env::split_paths(path))
        .collect();
    #[cfg(windows)]
    windows_path::append_installed(&mut dirs);
    #[cfg(target_os = "macos")]
    {
        dirs.extend(["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"].map(PathBuf::from));
        if let Some(path) = login_value("PATH", false) {
            dirs.extend(std::env::split_paths(&path));
        }
    }
    if let Some(home) = home() {
        for dir in [
            ".local/bin",
            ".volta/bin",
            ".cargo/bin",
            ".bun/bin",
            ".opencode/bin",
            ".npm-global/bin",
            "AppData/Roaming/npm",
        ] {
            dirs.push(home.join(dir));
        }
    }
    if let Some(local) = std::env::var_os("LOCALAPPDATA") {
        #[cfg(windows)]
        dirs.push(PathBuf::from(&local).join("agy/bin"));
        dirs.push(PathBuf::from(local).join("Microsoft/WindowsApps"));
    }
    dirs.retain(|path| path.is_absolute());
    let mut unique: Vec<PathBuf> = Vec::new();
    for path in dirs {
        if unique.len() == 256 {
            break;
        }
        if !unique.iter().any(|seen| {
            seen == &path
                || (cfg!(windows) && seen.as_os_str().eq_ignore_ascii_case(path.as_os_str()))
        }) {
            unique.push(path);
        }
    }
    unique
}

fn executable(path: &Path) -> bool {
    if !path.is_file() {
        return false;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if !path
            .metadata()
            .is_ok_and(|metadata| metadata.permissions().mode() & 0o111 != 0)
        {
            return false;
        }
    }
    true
}

fn locate_in(id: &str, dirs: &[PathBuf], configured: Option<PathBuf>) -> Option<PathBuf> {
    let (_, _, names, _) = SPECS.iter().find(|spec| spec.0 == id)?;
    if let Some(path) = configured.filter(|path| path.is_absolute() && executable(path)) {
        return Some(path);
    }
    for name in *names {
        for directory in dirs {
            #[cfg(windows)]
            for suffix in [".exe", ".cmd", ".bat", ""] {
                let path = directory.join(format!("{name}{suffix}"));
                if executable(&path) {
                    return Some(path);
                }
            }
            #[cfg(not(windows))]
            {
                let path = directory.join(name);
                if executable(&path) {
                    return Some(path);
                }
            }
        }
    }
    #[cfg(target_os = "macos")]
    if id == "codex" {
        let relative = "Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex";
        for path in [Path::new("/").join(relative), home()?.join(relative)] {
            if executable(&path) {
                return Some(path);
            }
        }
    }
    None
}

// Detection and execution must resolve the same program and the same PATH for its helpers.
fn agent_command(id: &str, dirs: &[PathBuf]) -> Option<Command> {
    let configured = match id {
        "codex" => configured_env("CODEX_CLI_PATH"),
        "claude" => configured_env("CLAUDE_CLI_PATH"),
        _ => None,
    };
    let path = locate_in(id, dirs, configured.map(PathBuf::from))?;
    let mut command = proc::command(path);
    if let Ok(search) = std::env::join_paths(dirs) {
        command.env("PATH", search);
    }
    Some(command)
}

pub fn supported(id: &str) -> bool {
    SPECS.iter().any(|spec| spec.0 == id && spec.3)
}

// Common command names such as dsh, agent and pi also belong to unrelated tools.
// Only reuse a successful probe for the same executable. Explicit scans always probe anew.
#[derive(PartialEq)]
struct VerifiedCli {
    path: PathBuf,
    modified: std::time::SystemTime,
    size: u64,
}

static VERIFIED: parking_lot::Mutex<std::collections::BTreeMap<String, VerifiedCli>> =
    parking_lot::Mutex::new(std::collections::BTreeMap::new());

fn compatible_help(id: &str, help: &str) -> bool {
    match id {
        "deepseek" => help.contains("--profile") && help.contains("DeepSeek Harness"),
        "zcode" => {
            help.contains("app-server")
                && help.contains("--prompt")
                && help.to_ascii_lowercase().contains("zcode")
        }
        "pi" => {
            help.contains("--mode")
                && help.contains("rpc")
                && super::protocol::PI_ISOLATION_FLAGS
                    .iter()
                    .all(|flag| help.contains(flag))
        }
        "gemini" => help.contains("--acp") && help.to_ascii_lowercase().contains("gemini"),
        "cursor" => help.to_ascii_lowercase().contains("cursor") && help.contains("acp"),
        // A gemini alias may accept "acp --help" yet print its generic --acp flag.
        "antigravity" => !compatible_help("gemini", help),
        _ => false,
    }
}

fn supports_protocol(id: &str, dirs: &[PathBuf], refresh: bool) -> bool {
    if !matches!(
        id,
        "antigravity" | "gemini" | "cursor" | "deepseek" | "pi" | "zcode"
    ) {
        return true;
    }
    let Some(mut command) = agent_command(id, dirs) else {
        return false;
    };
    let path = Path::new(command.get_program());
    // The installed cursor-agent binary is unambiguous. Its shorter alias is not.
    if id == "cursor" && path.file_stem().is_some_and(|name| name == "cursor-agent") {
        return true;
    }
    let identity = path.metadata().ok().and_then(|metadata| {
        Some(VerifiedCli {
            path: path.to_owned(),
            modified: metadata.modified().ok()?,
            size: metadata.len(),
        })
    });
    if !refresh
        && identity
            .as_ref()
            .is_some_and(|cli| VERIFIED.lock().get(id) == Some(cli))
    {
        return true;
    }
    if id == "antigravity" {
        command.arg("acp");
    }
    command.arg("--help");
    let ok = capture(command, Duration::from_secs(4), 64 * 1024)
        .is_ok_and(|help| compatible_help(id, &help));
    let mut verified = VERIFIED.lock();
    verified.remove(id);
    if let Some(cli) = identity.filter(|_| ok) {
        verified.insert(id.to_owned(), cli);
    }
    ok
}

// Only executable discovery determines availability. The native menu reads this cached result on its UI thread.
#[cfg(target_os = "macos")]
static AVAILABLE: parking_lot::Mutex<Vec<String>> = parking_lot::Mutex::new(Vec::new());

#[cfg(target_os = "macos")]
pub fn available(id: &str) -> bool {
    AVAILABLE.lock().iter().any(|agent| agent == id)
}

pub fn discover() -> Vec<AgentInfo> {
    #[cfg(target_os = "macos")]
    {
        LOGIN_ENV.lock().take();
    }
    let dirs = search_dirs();
    let agents: Vec<AgentInfo> = SPECS
        .iter()
        .map(|(id, name, _, supported)| {
            let command = agent_command(id, &dirs);
            let installed = command.is_some();
            let version = command
                .filter(|_| *supported)
                .and_then(|mut command| {
                    command.arg("--version");
                    capture(command, Duration::from_secs(3), 2048).ok()
                })
                .unwrap_or_default();
            AgentInfo {
                id: (*id).into(),
                name: (*name).into(),
                installed,
                supported: *supported && (!installed || supports_protocol(id, &dirs, true)),
                version: version.trim().chars().take(100).collect(),
            }
        })
        .collect();
    #[cfg(target_os = "macos")]
    {
        *AVAILABLE.lock() = agents
            .iter()
            .filter(|agent| agent.installed && agent.supported)
            .map(|agent| agent.id.clone())
            .collect();
    }
    agents
}

pub fn launch(route: &Route) -> AppResult<Command> {
    let dirs = search_dirs();
    if !supported(&route.agent) {
        return Err(AppError::new("This Agent is not supported."));
    }
    let mut command = agent_command(&route.agent, &dirs)
        .ok_or_else(|| AppError::new("Agent is not installed."))?;
    if !supports_protocol(&route.agent, &dirs, false) {
        return Err(AppError::c("ai.taskUnavailable"));
    }
    let names: &[&str] = match route.agent.as_str() {
        "deepseek" => &["DSH_HOME", "DEEPSEEK_API_KEY"],
        "zcode" => &["ZCODE_DATA_BASE_DIR"],
        "pi" => &[
            "PI_CODING_AGENT_DIR",
            "OPENAI_API_KEY",
            "ANTHROPIC_API_KEY",
            "GEMINI_API_KEY",
            "DEEPSEEK_API_KEY",
        ],
        "codex" => &[
            "CODEX_HOME",
            "CODEX_API_KEY",
            "DASHSCOPE_API_KEY",
            "OPENAI_API_KEY",
            "OPENAI_BASE_URL",
        ],
        "claude" => &[
            "CLAUDE_CONFIG_DIR",
            "ANTHROPIC_API_KEY",
            "ANTHROPIC_AUTH_TOKEN",
            "ANTHROPIC_BASE_URL",
            "CLAUDE_CODE_OAUTH_TOKEN",
            "ANTHROPIC_MODEL",
        ],
        "antigravity" => &[
            "GEMINI_API_KEY",
            "GOOGLE_APPLICATION_CREDENTIALS",
            "GOOGLE_CLOUD_PROJECT",
            "GOOGLE_CLOUD_LOCATION",
        ],
        "gemini" => &[
            "GEMINI_API_KEY",
            "GOOGLE_API_KEY",
            "GOOGLE_APPLICATION_CREDENTIALS",
        ],
        "opencode" => &[
            "OPENCODE_CONFIG",
            "OPENCODE_CONFIG_DIR",
            "OPENAI_API_KEY",
            "OPENAI_BASE_URL",
            "ANTHROPIC_API_KEY",
            "GEMINI_API_KEY",
            "GOOGLE_API_KEY",
        ],
        _ => &[],
    };
    if route.agent == "codex" && route.provider.is_empty() {
        let directory = configured_env("CODEX_HOME")
            .map(PathBuf::from)
            .or_else(default_codex_home);
        for name in directory
            .as_deref()
            .map(codex_env_names)
            .unwrap_or_default()
        {
            if let Some(value) = provider_env(&name) {
                command.env(name, value);
            }
        }
    }
    for name in names {
        if let Some(value) = configured_env(name) {
            command.env(name, value);
        }
    }
    Ok(command)
}

pub fn model_catalog(route: &Route) -> AppResult<Value> {
    let mut command = launch(route)?;
    if route.agent == "codex" {
        command.args(["debug", "models"]);
        let text = capture(command, Duration::from_secs(15), 2 * 1024 * 1024)?;
        let data: Value = text
            .match_indices('{')
            .take(8)
            .find_map(|(start, _)| {
                serde_json::Deserializer::from_str(&text[start..])
                    .into_iter::<Value>()
                    .next()
                    .and_then(Result::ok)
                    .filter(|data| data["models"].is_array())
            })
            .ok_or_else(|| AppError::new("Invalid Codex model catalog."))?;
        let models = data["models"].as_array().into_iter().flatten().filter(|model| !matches!(model["visibility"].as_str(), Some("hide" | "hidden" | "none"))).take(100).map(|model| {
            json!({"id":model["slug"],"label":model["display_name"].as_str().filter(|name| !name.is_empty()).unwrap_or_else(|| model["slug"].as_str().unwrap_or("")),"contextWindow":model["context_window"],"efforts":model["supported_reasoning_levels"].as_array().into_iter().flatten().filter_map(|level| level["effort"].as_str()).collect::<Vec<_>>()})
        }).collect::<Vec<_>>();
        return Ok(json!(models));
    }
    if route.agent == "claude" {
        let mut models = vec![
            json!({"id":"sonnet","label":"Claude Sonnet","efforts":["low","medium","high","xhigh","max"]}),
            json!({"id":"opus","label":"Claude Opus","efforts":["low","medium","high","xhigh","max"]}),
            json!({"id":"haiku","label":"Claude Haiku","efforts":["low","medium","high"]}),
        ];
        let configured =
            configured_env("ANTHROPIC_MODEL").and_then(|value| value.into_string().ok());
        if let Some(model) = configured.filter(|id| {
            !id.is_empty() && id.len() <= 200 && !models.iter().any(|entry| entry["id"] == *id)
        }) {
            models.push(json!({"id":model,"label":model,"efforts":["low","medium","high","xhigh","max"],"configured":true}));
        }
        return Ok(json!(models));
    }
    Ok(json!([]))
}

fn native_provider(config: &Value) -> Option<&Value> {
    let id = config["model_provider"].as_str()?;
    config["model_providers"]
        .get(id)
        .filter(|provider| provider["base_url"].is_string())
}

fn provider_models(body: &Value, cli_models: &[Value]) -> Vec<Value> {
    let items = [
        body.as_array(),
        body["data"].as_array(),
        body["models"].as_array(),
        body.pointer("/data/models").and_then(Value::as_array),
        body.pointer("/output/models").and_then(Value::as_array),
    ];
    let mut result = Vec::new();
    for item in items.into_iter().flatten().flatten() {
        let Some(id) = ["id", "model", "model_name", "slug"]
            .iter()
            .find_map(|key| item[*key].as_str())
            .or_else(|| item.as_str())
        else {
            continue;
        };
        if id.is_empty()
            || id.len() > 200
            || id.chars().any(char::is_control)
            || id == "codex-auto-review"
            || result.iter().any(|entry: &Value| entry["id"] == id)
        {
            continue;
        }
        let cli = cli_models.iter().find(|entry| entry["id"] == id);
        let window = [
            "/context_window",
            "/context_length",
            "/max_input_tokens",
            "/max_context_length",
            "/model_info/context_length",
            "/limit/context",
        ]
        .iter()
        .find_map(|path| {
            item.pointer(path)
                .and_then(|value| value.as_u64().or_else(|| value.as_str()?.parse().ok()))
                .filter(|window| *window >= 1024 && *window <= 10_000_000)
        })
        .or_else(|| cli.and_then(|model| model["contextWindow"].as_u64()));
        let efforts = cli
            .map(|model| model["efforts"].clone())
            .unwrap_or_else(|| json!(["low", "medium", "high", "xhigh"]));
        let label = cli.and_then(|model| model["label"].as_str()).unwrap_or(id);
        result.push(json!({"id":id,"label":label,"efforts":efforts,"contextWindow":window,"configured":true}));
        if result.len() >= 256 {
            break;
        }
    }
    result
}

/// The active CLI endpoint is authoritative; never forward its authentication to another origin.
pub async fn codex_native_models(config: Value, mut catalog: Value) -> Value {
    let configured = config["model"]
        .as_str()
        .filter(|id| !id.is_empty() && id.len() <= 200 && *id != "codex-auto-review");
    let Some(provider) = native_provider(&config) else {
        return add_configured_model(catalog, configured);
    };
    // The blocking login-shell fallback is bounded and stays outside the async runtime.
    let provider = provider.clone();
    let credentials_provider = provider.clone();
    let headers = tauri::async_runtime::spawn_blocking(move || {
        let mut headers = reqwest::header::HeaderMap::new();
        let bearer = credentials_provider["experimental_bearer_token"]
            .as_str()
            .map(str::to_owned)
            .or_else(|| {
                credentials_provider["env_key"]
                    .as_str()
                    .and_then(provider_env)
            });
        if let Some(bearer) = bearer {
            if let Ok(value) = reqwest::header::HeaderValue::from_str(&format!("Bearer {bearer}")) {
                headers.insert(reqwest::header::AUTHORIZATION, value);
            }
        }
        for (map, environment) in [("http_headers", false), ("env_http_headers", true)] {
            for (name, value) in credentials_provider[map]
                .as_object()
                .into_iter()
                .flatten()
                .take(16)
            {
                let Some(value) = value.as_str().and_then(|value| {
                    if environment {
                        provider_env(value)
                    } else {
                        Some(value.to_owned())
                    }
                }) else {
                    continue;
                };
                if let (Ok(name), Ok(value)) = (
                    reqwest::header::HeaderName::from_bytes(name.as_bytes()),
                    reqwest::header::HeaderValue::from_str(&value),
                ) {
                    headers.insert(name, value);
                }
            }
        }
        headers
    })
    .await
    .unwrap_or_default();
    let base = provider["base_url"]
        .as_str()
        .and_then(|url| reqwest::Url::parse(url).ok());
    if let Some(base) = base.filter(|url| {
        matches!(url.scheme(), "http" | "https")
            && url.host_str().is_some()
            && url.username().is_empty()
            && url.password().is_none()
    }) {
        if let Some(models) = endpoint_catalog(
            base,
            headers,
            catalog.as_array().map(Vec::as_slice).unwrap_or_default(),
        )
        .await
        {
            catalog = models;
        }
    }
    add_configured_model(catalog, configured)
}

async fn endpoint_catalog(
    base: reqwest::Url,
    headers: reqwest::header::HeaderMap,
    cli_models: &[Value],
) -> Option<Value> {
    if let Ok(client) = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(5))
        .build()
    {
        let path = base.path().trim_end_matches('/');
        let mut candidates = vec![format!("{path}/models")];
        if !path.ends_with("/v1") {
            candidates.push(format!("{path}/v1/models"));
        }
        if base
            .host_str()
            .is_some_and(|host| host.ends_with(".maas.aliyuncs.com"))
        {
            candidates.push("/api/v1/models".into());
        }
        for candidate in candidates.into_iter().take(3) {
            let mut url = base.clone();
            url.set_path(&candidate);
            url.set_fragment(None);
            let Ok(mut response) = client.get(url).headers(headers.clone()).send().await else {
                break;
            };
            if !response.status().is_success() {
                continue;
            }
            let mut bytes = Vec::new();
            while let Ok(Some(chunk)) = response.chunk().await {
                if bytes.len() + chunk.len() > 1024 * 1024 {
                    bytes.clear();
                    break;
                }
                bytes.extend_from_slice(&chunk);
            }
            if let Ok(body) = serde_json::from_slice::<Value>(&bytes) {
                let models = provider_models(&body, cli_models);
                if !models.is_empty() {
                    return Some(json!(models));
                }
            }
        }
    }
    None
}

fn add_configured_model(mut catalog: Value, model: Option<&str>) -> Value {
    if let (Some(model), Some(models)) = (model, catalog.as_array_mut()) {
        if !models.iter().any(|entry| entry["id"] == model) {
            models.insert(0,json!({"id":model,"label":model,"efforts":["low","medium","high","xhigh"],"configured":true}));
        }
    }
    catalog
}

fn secret_entry(app: &tauri::AppHandle, id: &str) -> AppResult<keyring::Entry> {
    if id.is_empty() || id.len() > 80 || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
    {
        return Err(AppError::new("Invalid model provider identity."));
    }
    keyring::Entry::new(&format!("{}.ai", app.config().identifier), id)
        .map_err(|_| AppError::new("System credential storage is unavailable."))
}

pub fn set_secret(app: &tauri::AppHandle, id: &str, secret: &str) -> AppResult<()> {
    if secret.len() > 8192 {
        return Err(AppError::new("API key exceeds its limit."));
    }
    let entry = secret_entry(app, id)?;
    if secret.is_empty() {
        match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(_) => Err(AppError::new("Could not remove the provider key.")),
        }
    } else {
        entry
            .set_password(secret)
            .map_err(|_| AppError::new("Could not store the provider key."))
    }
}

fn provider_connection(
    app: &tauri::AppHandle,
    provider: &Provider,
) -> AppResult<(reqwest::Url, String)> {
    let base = reqwest::Url::parse(&provider.base_url)
        .map_err(|_| AppError::new("Invalid model provider URL."))?;
    if !matches!(base.scheme(), "http" | "https")
        || !base.username().is_empty()
        || base.password().is_some()
        || base.host_str().is_none()
    {
        return Err(AppError::new("Invalid model provider URL."));
    }
    let key = if !provider.api_key.is_empty() {
        provider.api_key.clone()
    } else {
        match secret_entry(app, &provider.id)?.get_password() {
            Ok(key) => key,
            Err(keyring::Error::NoEntry)
                if matches!(base.host_str(), Some("localhost" | "127.0.0.1" | "[::1]")) =>
            {
                String::new()
            }
            Err(_) => return Err(AppError::c("ai.credentialsMissing")),
        }
    };
    Ok((base, key))
}

/// A custom provider must never inherit model IDs from the local Agent's default account.
pub async fn custom_models(
    app: tauri::AppHandle,
    provider: Provider,
    agent: String,
) -> AppResult<Value> {
    let (base, key) =
        tauri::async_runtime::spawn_blocking(move || provider_connection(&app, &provider))
            .await
            .map_err(|_| AppError::new("Agent model discovery failed."))??;
    custom_catalog(base, &agent, key).await
}

async fn custom_catalog(base: reqwest::Url, agent: &str, key: String) -> AppResult<Value> {
    let mut headers = reqwest::header::HeaderMap::new();
    if !key.is_empty() {
        let (name, value) = if agent == "claude" {
            headers.insert(
                "anthropic-version",
                reqwest::header::HeaderValue::from_static("2023-06-01"),
            );
            ("x-api-key", key)
        } else {
            ("authorization", format!("Bearer {key}"))
        };
        let mut value = reqwest::header::HeaderValue::from_str(&value)
            .map_err(|_| AppError::c("ai.credentialsRejected"))?;
        value.set_sensitive(true);
        headers.insert(name, value);
    }
    Ok(endpoint_catalog(base, headers, &[])
        .await
        .unwrap_or_else(|| json!([])))
}

pub fn configure_provider(
    app: &tauri::AppHandle,
    command: &mut Command,
    route: &Route,
    provider: Option<&Provider>,
) -> AppResult<()> {
    if route.provider.is_empty() {
        return Ok(());
    }
    let provider = provider
        .filter(|provider| provider.id == route.provider && provider.supports_agent(&route.agent))
        .ok_or_else(|| AppError::new("Selected model provider is unavailable."))?;
    let (base, key) = provider_connection(app, provider)?;
    match route.agent.as_str() {
        "codex" => {
            command.args([
                "-c",
                "model_provider=\"gitgt_custom\"",
                "-c",
                "model_providers.gitgt_custom.name=\"GitGT custom\"",
                "-c",
                "model_providers.gitgt_custom.wire_api=\"responses\"",
                "-c",
                "model_providers.gitgt_custom.requires_openai_auth=false",
                "-c",
                "model_providers.gitgt_custom.env_key=\"GITGT_AI_PROVIDER_KEY\"",
                "-c",
                &format!(
                    "model_providers.gitgt_custom.base_url={}",
                    json!(base.as_str())
                ),
            ]);
            command
                .env_remove("OPENAI_API_KEY")
                .env_remove("OPENAI_BASE_URL")
                .env("GITGT_AI_PROVIDER_KEY", key);
        }
        "claude" => {
            let base = base.as_str().trim_end_matches('/').trim_end_matches("/v1");
            command
                .env_remove("CLAUDE_CODE_OAUTH_TOKEN")
                .env("ANTHROPIC_BASE_URL", base)
                .env("ANTHROPIC_API_KEY", &key)
                .env("ANTHROPIC_AUTH_TOKEN", &key);
        }
        "opencode" => {
            let model = route.opencode_model_id();
            command.env("OPENCODE_CONFIG_CONTENT", json!({
                "provider":{"gitgt-custom":{"npm":"@ai-sdk/openai-compatible","name":"GitGT custom","options":{"baseURL":base.as_str(),"apiKey":"{env:GITGT_AI_PROVIDER_KEY}"},"models":{(model):{"name":model}}}}
            }).to_string()).env("GITGT_AI_PROVIDER_KEY", key);
        }
        _ => {
            return Err(AppError::new(
                "This Agent does not expose a compatible custom provider configuration.",
            ))
        }
    }
    Ok(())
}

#[cfg(test)]
mod catalog_tests {
    use super::*;

    #[test]
    fn similar_command_names_do_not_imply_interchangeable_protocols() {
        let pi = format!(
            "pi --mode rpc {}",
            super::super::protocol::PI_ISOLATION_FLAGS.join(" ")
        );
        let helps = [
            ("gemini", "gemini cli --acp"),
            ("deepseek", "DeepSeek Harness --profile <name>"),
            ("zcode", "ZCode app-server --prompt"),
            ("pi", pi.as_str()),
            ("cursor", "Cursor Agent acp"),
        ];
        for (agent, _) in helps {
            for (expected, help) in helps {
                assert_eq!(compatible_help(agent, help), agent == expected);
            }
            assert!(!compatible_help(agent, "π 3.14 or distributed shell"));
        }
        for flag in super::super::protocol::PI_ISOLATION_FLAGS {
            assert!(!compatible_help("pi", &pi.replace(flag, "")));
        }
    }

    #[cfg(unix)]
    #[test]
    fn antigravity_requires_its_cli_and_acp_capability() {
        use std::os::unix::fs::PermissionsExt;
        let root = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        std::fs::create_dir(&root).unwrap();
        let dirs = std::slice::from_ref(&root);
        for name in ["antigravity", "agy-ide", "gemini", "agy"] {
            let path = root.join(name);
            std::fs::write(&path, "#!/bin/sh\nexit 0\n").unwrap();
            std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o700)).unwrap();
            assert_eq!(agent_command("antigravity", dirs).is_some(), name == "agy");
        }
        std::fs::write(root.join("gemini"), "#!/bin/sh\necho 'Gemini CLI --acp'\n").unwrap();
        std::fs::write(root.join("agy"), "#!/bin/sh\necho 'Gemini CLI --acp'\n").unwrap();
        assert!(supports_protocol("gemini", dirs, true));
        assert!(!supports_protocol("antigravity", dirs, true));
        for status in [1, 0] {
            std::fs::write(
                root.join("agy"),
                format!("#!/bin/sh\n[ \"$*\" = \"acp --help\" ] || exit 2\nexit {status}\n"),
            )
            .unwrap();
            assert_eq!(supports_protocol("antigravity", dirs, true), status == 0);
            assert!(supports_protocol("gemini", dirs, false));
        }
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn executable_selection_follows_valid_overrides_then_search_order() {
        let root = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let mut dirs = [root.join("one"), root.join("two")];
        for directory in &dirs {
            std::fs::create_dir_all(directory).unwrap();
            for name in ["codex", "claude", "gemini"] {
                let file = directory.join(format!("{name}{}", std::env::consts::EXE_SUFFIX));
                std::fs::write(&file, []).unwrap();
                #[cfg(unix)]
                {
                    use std::os::unix::fs::PermissionsExt;
                    std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o700))
                        .unwrap();
                }
            }
        }
        for _ in 0..2 {
            for id in ["codex", "claude"] {
                let name = format!("{id}{}", std::env::consts::EXE_SUFFIX);
                let first = dirs[0].join(&name);
                let second = dirs[1].join(&name);
                for configured in [None, Some(root.join("missing")), Some(dirs[1].clone())] {
                    assert_eq!(locate_in(id, &dirs, configured).unwrap(), first);
                }
                assert_eq!(locate_in(id, &dirs, Some(second.clone())).unwrap(), second);
            }
            let command = agent_command("gemini", &dirs).unwrap();
            assert_eq!(
                Path::new(command.get_program()).parent(),
                Some(dirs[0].as_path())
            );
            let path = command
                .get_envs()
                .find(|(name, _)| *name == "PATH")
                .unwrap()
                .1;
            assert_eq!(path, Some(std::env::join_paths(&dirs).unwrap().as_os_str()));
            dirs.reverse();
        }
        std::fs::remove_dir_all(root).unwrap();
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn login_cache_remembers_missing_provider_keys_until_refresh() {
        let mut values = std::collections::HashMap::new();
        let key = "CUSTOM_HEADER";
        assert_eq!(
            cached_login_value(&mut values, key, false, |_| unreachable!()),
            None
        );
        for _ in 0..3 {
            assert_eq!(
                cached_login_value(&mut values, key, true, |_| Default::default()),
                None
            );
        }
        assert_eq!(
            cached_login_value(&mut values, key, true, |_| unreachable!()),
            None
        );
        values.clear();
        let read = |names: &[String]| {
            assert_eq!(names, [key]);
            [(key.into(), "configured".into())].into()
        };
        assert_eq!(
            cached_login_value(&mut values, key, true, read).as_deref(),
            Some("configured")
        );
        assert_eq!(
            cached_login_value(&mut values, key, true, |_| unreachable!()).as_deref(),
            Some("configured")
        );
    }

    #[test]
    fn codex_uses_only_active_provider_environment_before_discovery() {
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        std::fs::create_dir(&dir).unwrap();
        let path = dir.join("config.toml");
        std::fs::write(
            &path,
            r#"
model_provider = "active"
[model_providers.old]
base_url = "https://example.test"
env_key = "OLD_KEY"
[model_providers.active]
base_url = "https://example.test"
env_key = "CUSTOM_KEY"
[model_providers.active.env_http_headers]
"X-Key" = "SECOND_KEY"
"X-Bad" = "bad;name"
"X-Path" = "PATH"
"#,
        )
        .unwrap();
        assert_eq!(codex_env_names(&dir), ["CUSTOM_KEY", "SECOND_KEY"]);
        std::fs::write(&path, "invalid = [").unwrap();
        assert!(codex_env_names(&dir).is_empty());
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn custom_catalog_reads_only_the_tested_endpoint_and_adapter() {
        use std::io::{BufRead, BufReader, Write};
        crate::initialize_tls();
        for agent in ["codex", "opencode", "claude"] {
            let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
            let base = format!("http://{}/relay/v1", listener.local_addr().unwrap());
            let server = std::thread::spawn(move || {
                let (mut socket, _) = listener.accept().unwrap();
                socket
                    .set_read_timeout(Some(Duration::from_secs(3)))
                    .unwrap();
                let request = BufReader::new(&socket)
                    .lines()
                    .map(Result::unwrap)
                    .take_while(|line| !line.is_empty())
                    .collect::<Vec<_>>()
                    .join("\n")
                    .to_lowercase();
                let body = r#"{"data":[{"id":"relay-only"},{"id":"relay-only"}]}"#;
                write!(
                    socket,
                    "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                    body.len()
                )
                .unwrap();
                request
            });
            let models = tauri::async_runtime::block_on(custom_catalog(
                base.parse().unwrap(),
                agent,
                "fixture".into(),
            ))
            .unwrap();
            assert_eq!(models[0]["id"], "relay-only");
            assert_eq!(models.as_array().unwrap().len(), 1);
            let request = server.join().unwrap();
            assert!(request.starts_with("get /relay/v1/models "));
            assert_eq!(request.contains("x-api-key: fixture"), agent == "claude");
            assert_eq!(
                request.contains("authorization: bearer fixture"),
                agent != "claude"
            );
        }
    }

    #[test]
    fn unavailable_endpoint_keeps_cli_and_configured_models() {
        crate::initialize_tls();
        let address = std::net::TcpListener::bind("127.0.0.1:0")
            .unwrap()
            .local_addr()
            .unwrap();
        let config = json!({"model":"local","model_provider":"endpoint","model_providers":{"endpoint":{"base_url":format!("http://{address}/v1")}}});
        let catalog = json!([{"id":"known","label":"Known","efforts":["high"]}]);
        let result = tauri::async_runtime::block_on(codex_native_models(config, catalog));
        assert_eq!(result[0]["id"], "local");
        assert_eq!(result[1]["id"], "known");
    }
    #[test]
    fn endpoint_catalog_is_authoritative_and_preserves_known_reasoning_metadata() {
        let cli = vec![
            json!({"id":"known","label":"Known","efforts":["high"],"contextWindow":128000}),
            json!({"id":"omitted","label":"Omitted","efforts":[]}),
        ];
        let body = json!({"data":[{"id":"known"},{"id":"custom","context_length":200000},{"id":"custom"},{"id":"codex-auto-review"},{"id":"bad\nvalue"}]});
        let models = provider_models(&body, &cli);
        assert_eq!(models.len(), 2);
        assert_eq!(models[0]["efforts"], json!(["high"]));
        assert_eq!(models[0]["contextWindow"], 128000);
        assert_eq!(models[1]["contextWindow"], 200000);
        assert_eq!(models[1]["id"], "custom");
        assert_eq!(
            add_configured_model(json!(models), Some("local"))[0]["id"],
            "local"
        );
    }
}
