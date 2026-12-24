use super::{
    process::Process,
    providers::{self, Provider, Route},
};
use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    path::Path,
    sync::atomic::AtomicBool,
    time::{Duration, Instant},
};
use tauri::{ipc::Channel, AppHandle};

const REPLY_LIMIT: usize = 256 * 1024;
const TIMEOUT: Duration = Duration::from_secs(300);

#[derive(Clone, Debug, Serialize, Deserialize, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Usage {
    pub input: u64,
    pub output: u64,
    pub cached: u64,
    #[serde(default)]
    pub cache_write: u64,
    #[serde(default)]
    pub reasoning: u64,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContextUsage {
    pub used: u64,
    pub window: Option<u64>,
    pub estimated: bool,
}

#[derive(Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Reply {
    pub text: String,
    pub session: String,
    pub usage: Option<Usage>,
    pub recovered: bool,
    pub context: Option<ContextUsage>,
    pub history_saved: bool,
    #[serde(skip_serializing)]
    pub session_usage: Option<Usage>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Event {
    pub text: String,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub reset: bool,
}

struct Turn<'a> {
    process: Process,
    cancel: &'a AtomicBool,
    deadline: Instant,
    events: Option<&'a Channel<Event>>,
    result: Reply,
}

impl Turn<'_> {
    fn send(&self, value: Value) -> AppResult<()> {
        self.process.send(&value)
    }
    fn next(&mut self) -> AppResult<Value> {
        self.process
            .next_json(self.cancel, self.deadline)?
            .ok_or_else(|| {
                let diagnostic = self.process.diagnostics();
                if diagnostic.is_empty() {
                    AppError::new("Agent exited before returning a result.")
                } else {
                    AppError::new(format!("Agent exited: {}", super::redact(&diagnostic)))
                }
            })
    }
    fn text(&mut self, text: &str) -> AppResult<()> {
        if self.result.text.len() + text.len() > REPLY_LIMIT {
            return Err(AppError::new("Agent response exceeded the result limit."));
        }
        self.result.text.push_str(text);
        if let Some(events) = self.events {
            events
                .send(Event {
                    text: text.to_owned(),
                    reset: false,
                })
                .map_err(|_| AppError::new("Agent view closed."))?;
        }
        Ok(())
    }
    fn snapshot(&mut self, text: &str) -> AppResult<()> {
        if text == self.result.text {
            return Ok(());
        }
        if let Some(suffix) = text.strip_prefix(&self.result.text) {
            return self.text(suffix);
        }
        if text.len() > REPLY_LIMIT {
            return Err(AppError::new("Agent response exceeded the result limit."));
        }
        self.result.text = text.to_owned();
        if let Some(events) = self.events {
            events
                .send(Event {
                    text: text.to_owned(),
                    reset: true,
                })
                .map_err(|_| AppError::new("Agent view closed."))?;
        }
        Ok(())
    }
    fn request(&mut self, id: u64, method: &str, params: Value) -> AppResult<Value> {
        self.send(json!({"jsonrpc":"2.0","id":id,"method":method,"params":params}))?;
        loop {
            let value = self.next()?;
            if value["id"].as_u64() == Some(id) && value.get("method").is_none() {
                if let Some(error) = value.get("error") {
                    return Err(AppError::new(super::redact(
                        error["message"]
                            .as_str()
                            .unwrap_or("Agent protocol request failed."),
                    )));
                }
                return Ok(value["result"].clone());
            }
            self.deny_request(&value)?;
        }
    }
    fn deny_request(&self, value: &Value) -> AppResult<()> {
        let Some(method) = value["method"].as_str() else {
            return Ok(());
        };
        let Some(id) = value.get("id") else {
            return Ok(());
        };
        let response = match method {
            "session/request_permission" => {
                json!({"jsonrpc":"2.0","id":id,"result":{"outcome":{"outcome":"cancelled"}}})
            }
            "item/commandExecution/requestApproval" | "item/fileChange/requestApproval" => {
                json!({"jsonrpc":"2.0","id":id,"result":{"decision":"decline"}})
            }
            _ => {
                json!({"jsonrpc":"2.0","id":id,"error":{"code":-32000,"message":"This GitGT task does not authorize this tool."}})
            }
        };
        self.send(response)
    }
}

pub fn recoverable_session_error(message: &str) -> bool {
    let message = message.to_ascii_lowercase();
    [
        "contextwindowexceeded",
        "context_window_exceeded",
        "context_length_exceeded",
        "maximum context length",
        "prompt is too long",
        "input is too long for",
        "context window exceeded",
        "context window is full",
        "session missing",
        "session not found",
        "no conversation found",
        "no session found",
        "session does not exist",
        "failed to load session",
        "thread not found",
        "thread does not exist",
        "no rollout found",
        "invalid session",
    ]
    .iter()
    .any(|pattern| message.contains(pattern))
}

fn usage(data: &Value) -> Option<Usage> {
    let number = |names: &[&str]| {
        names
            .iter()
            .find_map(|name| data.get(*name).and_then(Value::as_u64))
    };
    let input = number(&["inputTokens", "input_tokens", "input"]).map(|input| {
        if data.get("input_tokens").is_some() {
            input
                .saturating_add(number(&["cache_read_input_tokens"]).unwrap_or(0))
                .saturating_add(number(&["cache_creation_input_tokens"]).unwrap_or(0))
        } else {
            input
        }
    });
    let output = number(&["outputTokens", "output_tokens", "output"]);
    if input.is_none() && output.is_none() {
        return None;
    }
    Some(Usage {
        input: input.unwrap_or(0),
        output: output.unwrap_or(0),
        cached: number(&[
            "cachedInputTokens",
            "cached_input_tokens",
            "cache_read_input_tokens",
            "cached_tokens",
        ])
        .unwrap_or(0),
        cache_write: number(&["cache_creation_input_tokens", "cacheWriteInputTokens"]).unwrap_or(0),
        reasoning: number(&[
            "reasoningOutputTokens",
            "reasoning_output_tokens",
            "reasoning_tokens",
        ])
        .unwrap_or(0),
    })
}

fn add_usage(total: &mut Usage, delta: &Usage) {
    total.input = total.input.saturating_add(delta.input);
    total.output = total.output.saturating_add(delta.output);
    total.cached = total.cached.saturating_add(delta.cached);
    total.cache_write = total.cache_write.saturating_add(delta.cache_write);
    total.reasoning = total.reasoning.saturating_add(delta.reasoning);
}
fn usage_difference(total: &Usage, previous: &Usage) -> Usage {
    Usage {
        input: total.input.saturating_sub(previous.input),
        output: total.output.saturating_sub(previous.output),
        cached: total.cached.saturating_sub(previous.cached),
        cache_write: total.cache_write.saturating_sub(previous.cache_write),
        reasoning: total.reasoning.saturating_sub(previous.reasoning),
    }
}

fn codex(
    turn: &mut Turn<'_>,
    route: &Route,
    root: &Path,
    prompt: &str,
    session: &str,
    recovery: &str,
    interactive: bool,
    baseline: Option<&Usage>,
) -> AppResult<()> {
    let resuming = !session.is_empty();
    turn.request(
        1,
        "initialize",
        json!({"clientInfo":{"name":"gitgt","title":"GitGT","version":env!("CARGO_PKG_VERSION")}}),
    )?;
    turn.send(json!({"method":"initialized"}))?;
    let mut params = json!({"cwd":root,"sandbox":"read-only","approvalPolicy":"never"});
    if !interactive {
        params["ephemeral"] = json!(true);
    }
    if !route.model.is_empty() {
        params["model"] = json!(route.model);
    }
    let result = if session.is_empty() {
        turn.request(2, "thread/start", params.clone())?
    } else {
        params["threadId"] = json!(session);
        match turn.request(2, "thread/resume", params.clone()) {
            Ok(result) => result,
            Err(error) if recoverable_session_error(&error.to_string()) => {
                params
                    .as_object_mut()
                    .expect("thread params")
                    .remove("threadId");
                turn.result.recovered = true;
                turn.request(3, "thread/start", params)?
            }
            Err(error) => return Err(error),
        }
    };
    let session = result["thread"]["id"]
        .as_str()
        .ok_or_else(|| AppError::new("Codex did not return a thread."))?
        .to_owned();
    turn.result.session = session.clone();
    let prompt = if turn.result.recovered && !recovery.is_empty() {
        recovery
    } else {
        prompt
    };
    let mut params =
        json!({"threadId":session,"input":[{"type":"text","text":prompt,"text_elements":[]}]});
    if !route.effort.is_empty() {
        params["effort"] = json!(route.effort);
    }
    turn.send(json!({"id":4,"method":"turn/start","params":params}))?;
    let mut previous_usage = if turn.result.recovered || !resuming {
        None
    } else {
        baseline.cloned()
    };
    turn.result.session_usage = previous_usage.clone();
    let mut active_turn: Option<String> = None;
    let mut message_id = String::new();
    let mut completed = false;
    loop {
        let data = turn.next()?;
        if data.get("error").is_some() && data.get("method").is_none() {
            return Err(AppError::new(super::redact(
                data["error"]["message"]
                    .as_str()
                    .unwrap_or("Codex could not start the turn; check its model and account."),
            )));
        }
        if data["id"] == 4 && data.get("method").is_none() {
            if let Some(id) = data["result"]["turn"]["id"].as_str() {
                active_turn = Some(id.to_owned());
            }
        }
        match data["method"].as_str() {
            Some("turn/started") => {
                if let Some(id) = data["params"]["turn"]["id"]
                    .as_str()
                    .filter(|_| active_turn.is_none())
                {
                    active_turn = Some(id.to_owned());
                }
            }
            Some("item/agentMessage/delta") => {
                if let Some(text) = data["params"]["delta"].as_str() {
                    let id = data["params"]["itemId"].as_str().unwrap_or_default();
                    if id != message_id {
                        message_id = id.to_owned();
                        completed = false;
                        turn.snapshot("")?;
                    }
                    if completed {
                        continue;
                    }
                    turn.text(text)?;
                }
            }
            Some("item/completed") if data["params"]["item"]["type"] == "agentMessage" => {
                let item = &data["params"]["item"];
                if let Some(text) = item["text"].as_str().filter(|text| !text.is_empty()) {
                    message_id = item["id"].as_str().unwrap_or_default().to_owned();
                    completed = true;
                    // The completed item is authoritative, including when a relay omitted deltas.
                    turn.snapshot(text)?;
                }
            }
            Some("thread/tokenUsage/updated") => {
                let reported_turn = data["params"]["turnId"].as_str();
                let data = &data["params"]["tokenUsage"];
                // Resume can replay a previous turn's final cumulative usage before the
                // new turn starts. It establishes a baseline, never a new charge.
                if (reported_turn.is_some() && reported_turn != active_turn.as_deref())
                    || (resuming
                        && !turn.result.recovered
                        && active_turn.is_none()
                        && previous_usage.is_none())
                {
                    if turn.result.usage.is_none() {
                        if let Some(total) = usage(&data["total"]).filter(|total| {
                            previous_usage.as_ref().is_none_or(|previous| {
                                total.input >= previous.input && total.output >= previous.output
                            })
                        }) {
                            previous_usage = Some(total);
                            turn.result.session_usage = previous_usage.clone();
                        }
                    }
                    continue;
                }
                if let Some(used) = data["last"]["totalTokens"].as_u64() {
                    turn.result.context = Some(ContextUsage {
                        used,
                        window: data["modelContextWindow"].as_u64().filter(|size| *size > 0),
                        estimated: false,
                    });
                }
                if let Some(total) = usage(&data["total"]) {
                    if previous_usage.as_ref() != Some(&total) {
                        let delta = if let Some(previous) = &previous_usage {
                            if total.input < previous.input || total.output < previous.output {
                                usage(&data["last"]).unwrap_or_else(|| total.clone())
                            } else {
                                usage_difference(&total, previous)
                            }
                        } else {
                            usage(&data["last"]).unwrap_or_else(|| total.clone())
                        };
                        add_usage(turn.result.usage.get_or_insert_with(Usage::default), &delta);
                        previous_usage = Some(total);
                    }
                    turn.result.session_usage = previous_usage.clone();
                } else {
                    turn.result.usage = usage(&data["last"]);
                }
            }
            Some("turn/completed") => {
                if let Some(id) = data["params"]["turn"]["id"].as_str() {
                    if active_turn.as_deref().is_some_and(|active| active != id) {
                        continue;
                    }
                }
                if matches!(
                    data["params"]["turn"]["status"].as_str(),
                    Some("failed" | "interrupted" | "cancelled" | "incomplete")
                ) {
                    return Err(AppError::new(super::redact(
                        data["params"]["turn"]["error"]["message"]
                            .as_str()
                            .unwrap_or("Codex turn failed."),
                    )));
                }
                return Ok(());
            }
            _ => turn.deny_request(&data)?,
        }
    }
}

fn claude(turn: &mut Turn<'_>, prompt: &str) -> AppResult<()> {
    turn.send(json!({"type":"user","message":{"role":"user","content":[{"type":"text","text":prompt}]},"parent_tool_use_id":null,"session_id":""}))?;
    loop {
        let data = turn.next()?;
        if let Some(session) = data["session_id"].as_str() {
            turn.result.session = session.to_owned();
        }
        match data["type"].as_str() {
            Some("stream_event") if data["event"]["type"] == "content_block_delta" => {
                if let Some(text) = data["event"]["delta"]["text"].as_str() {
                    turn.text(text)?;
                }
            }
            Some("assistant") if turn.result.text.is_empty() => {
                for block in data["message"]["content"].as_array().into_iter().flatten() {
                    if let Some(text) = block["text"].as_str() {
                        turn.text(text)?;
                    }
                }
            }
            Some("control_request") => {
                turn.send(json!({"type":"control_response","response":{"subtype":"success","request_id":data["request_id"],"response":{"behavior":"deny","message":"GitGT read-only task"}}}))?;
            }
            Some("result") => {
                if data["is_error"] == true {
                    return Err(AppError::new(super::redact(
                        data["result"]
                            .as_str()
                            .unwrap_or("Claude Code request failed."),
                    )));
                }
                if let Some(text) = data["result"].as_str().filter(|text| !text.is_empty()) {
                    turn.snapshot(text)?;
                }
                turn.result.usage = usage(&data["usage"]);
                return Ok(());
            }
            _ => {}
        }
    }
}

fn config_options(session: &Value) -> Vec<Value> {
    session["configOptions"]
        .as_array()
        .cloned()
        .unwrap_or_default()
}

fn option_values(option: &Value) -> Vec<Value> {
    option["options"]
        .as_array()
        .into_iter()
        .flatten()
        .flat_map(|value| {
            value["options"]
                .as_array()
                .cloned()
                .unwrap_or_else(|| vec![value.clone()])
        })
        .collect()
}

fn acp_setup(turn: &mut Turn<'_>, root: &Path, session: &str) -> AppResult<Value> {
    let capabilities = turn.request(1, "initialize", json!({"protocolVersion":1,"clientCapabilities":{"fs":{"readTextFile":false,"writeTextFile":false},"terminal":false},"clientInfo":{"name":"gitgt","version":env!("CARGO_PKG_VERSION")}}))?;
    if !session.is_empty() {
        if capabilities["agentCapabilities"]["loadSession"] != false {
            match turn.request(
                2,
                "session/load",
                json!({"sessionId":session,"cwd":root,"mcpServers":[]}),
            ) {
                Ok(result) => {
                    turn.result.session = session.to_owned();
                    return Ok(result);
                }
                Err(error) => {
                    let message = error.to_string().to_ascii_lowercase();
                    if !recoverable_session_error(&message)
                        && !message.contains("method not found")
                        && !message.contains("not supported")
                        && !message.contains("not implemented")
                    {
                        return Err(error);
                    }
                }
            }
        }
        turn.result.recovered = true;
    }
    let result = turn.request(3, "session/new", json!({"cwd":root,"mcpServers":[]}))?;
    turn.result.session = result["sessionId"]
        .as_str()
        .ok_or_else(|| AppError::new("ACP Agent did not return a session."))?
        .to_owned();
    Ok(result)
}

fn acp(
    turn: &mut Turn<'_>,
    route: &Route,
    root: &Path,
    prompt: &str,
    session: &str,
    recovery: &str,
) -> AppResult<()> {
    let mut result = acp_setup(turn, root, session)?;
    let model = if route.agent == "opencode" && !route.provider.is_empty() {
        format!("gitgt-custom/{}", route.model)
    } else {
        route.model.clone()
    };
    for (id, category, value) in [
        (4, "model", model.as_str()),
        (5, "thought_level", route.effort.as_str()),
    ] {
        if value.is_empty() {
            continue;
        }
        let options = config_options(&result);
        let option = options.iter().find(|option| {
            option["category"] == category
                || (category == "thought_level"
                    && matches!(
                        option["id"].as_str(),
                        Some("variant" | "reasoning" | "effort")
                    ))
        });
        if let Some(option) = option {
            let next = turn.request(
                id,
                "session/set_config_option",
                json!({"sessionId":turn.result.session,"configId":option["id"],"value":value}),
            )?;
            if next["configOptions"].is_array() {
                result = next;
            }
        } else if category == "model" && result["models"].is_object() {
            turn.request(
                id,
                "session/set_model",
                json!({"sessionId":turn.result.session,"modelId":value}),
            )?;
        } else {
            return Err(AppError::new(
                "The installed ACP Agent does not support this model setting.",
            ));
        }
    }
    let prompt = if turn.result.recovered && !recovery.is_empty() {
        recovery
    } else {
        prompt
    };
    turn.send(json!({"jsonrpc":"2.0","id":6,"method":"session/prompt","params":{"sessionId":turn.result.session,"prompt":[{"type":"text","text":prompt}]}}))?;
    loop {
        let data = turn.next()?;
        if data["id"] == 6 && data.get("method").is_none() {
            if let Some(error) = data.get("error") {
                return Err(AppError::new(super::redact(
                    error["message"].as_str().unwrap_or("ACP request failed."),
                )));
            }
            if matches!(
                data["result"]["stopReason"].as_str(),
                Some("cancelled" | "max_tokens" | "max_turn_requests")
            ) {
                return Err(AppError::new(
                    "Agent stopped before completing the response.",
                ));
            }
            turn.result.usage = usage(&data["result"]["usage"]).or(turn.result.usage.take());
            return Ok(());
        }
        if data["method"] == "session/update" {
            let update = &data["params"]["update"];
            if update["sessionUpdate"] == "agent_message_chunk" {
                if let Some(text) = update["content"]["text"].as_str() {
                    turn.text(text)?;
                }
            } else if update["sessionUpdate"] == "usage_update" {
                turn.result.usage = usage(update).or(turn.result.usage.take());
                if let Some(used) = update["used"].as_u64() {
                    turn.result.context = Some(ContextUsage {
                        used,
                        window: update["size"].as_u64().filter(|size| *size > 0),
                        estimated: false,
                    });
                }
            }
        } else {
            turn.deny_request(&data)?;
        }
    }
}

fn start(
    app: &AppHandle,
    route: &Route,
    provider: Option<&Provider>,
    root: &Path,
    session: &str,
    interactive: bool,
) -> AppResult<Process> {
    let mut command = providers::launch(route)?;
    command.current_dir(root);
    match route.agent.as_str() {
        "codex" => {
            command.args([
                "app-server",
                "--listen",
                "stdio://",
                "-c",
                "sandbox_mode=\"read-only\"",
                "-c",
                "approval_policy=\"never\"",
                "-c",
                "features.apps=false",
                "-c",
                "features.plugins=false",
                "-c",
                "features.hooks=false",
                "-c",
                "features.computer_use=false",
                "-c",
                "features.browser_use=false",
                "-c",
                "features.multi_agent=false",
                "-c",
                "mcp_servers={}",
                "-c",
                "web_search=\"disabled\"",
            ]);
            if !interactive {
                command.args([
                    "--disable",
                    "shell_tool",
                    "-c",
                    "features.unified_exec=false",
                ]);
            }
        }
        "claude" => {
            command.args([
                "-p",
                "--verbose",
                "--output-format",
                "stream-json",
                "--input-format",
                "stream-json",
                "--include-partial-messages",
                "--permission-mode",
                "plan",
                "--tools",
                "",
                "--strict-mcp-config",
                "--mcp-config",
                "{\"mcpServers\":{}}",
            ]);
            if !route.model.is_empty() {
                command.args(["--model", &route.model]);
            }
            if !route.effort.is_empty() {
                command.args(["--effort", &route.effort]);
            }
            if !session.is_empty() {
                command.args(["--resume", session]);
            }
            if !interactive {
                command.arg("--no-session-persistence");
            }
        }
        "opencode" => {
            command
                .arg("acp")
                .env("OPENCODE_PERMISSION", "{\"*\":\"deny\"}");
        }
        "gemini" | "copilot" => {
            command.arg("--acp");
        }
        "cursor" => {
            command.arg("acp");
        }
        _ => return Err(AppError::new("Agent protocol is unsupported.")),
    }
    providers::configure_provider(app, &mut command, route, provider)?;
    Process::spawn(command)
}

pub fn execute(
    app: &AppHandle,
    route: &Route,
    provider: Option<&Provider>,
    root: &Path,
    prompt: &str,
    session: &str,
    recovery: &str,
    cancel: &AtomicBool,
    events: Option<&Channel<Event>>,
    interactive: bool,
    baseline: Option<&Usage>,
) -> AppResult<Reply> {
    let mut turn = Turn {
        process: start(app, route, provider, root, session, interactive)?,
        cancel,
        deadline: Instant::now() + TIMEOUT,
        events,
        result: Reply::default(),
    };
    let outcome = match route.agent.as_str() {
        "codex" => codex(
            &mut turn,
            route,
            root,
            prompt,
            session,
            recovery,
            interactive,
            baseline,
        ),
        "claude" => claude(&mut turn, prompt),
        _ => acp(&mut turn, route, root, prompt, session, recovery),
    };
    if let Err(mut error) = outcome {
        if turn.result.recovered {
            error.params.insert("aiRecoveryAttempted", "true".into());
        }
        return Err(error);
    }
    if turn.result.text.trim().is_empty() {
        return Err(AppError::new("Agent returned an empty response."));
    }
    Ok(turn.result)
}

pub fn codex_config(app: &AppHandle, route: &Route, root: &Path) -> AppResult<Value> {
    let cancel = AtomicBool::new(false);
    let mut turn = Turn {
        process: start(app, route, None, root, "", false)?,
        cancel: &cancel,
        deadline: Instant::now() + Duration::from_secs(8),
        events: None,
        result: Reply::default(),
    };
    turn.request(
        1,
        "initialize",
        json!({"clientInfo":{"name":"gitgt","version":env!("CARGO_PKG_VERSION")}}),
    )?;
    turn.send(json!({"method":"initialized"}))?;
    let result = turn.request(2, "config/read", json!({"includeLayers":false}))?;
    Ok(result["config"].clone())
}

pub fn acp_models(app: &AppHandle, route: &Route, root: &Path) -> AppResult<Value> {
    let cancelled = AtomicBool::new(false);
    let mut turn = Turn {
        process: start(app, route, None, root, "", false)?,
        cancel: &cancelled,
        deadline: Instant::now() + Duration::from_secs(15),
        events: None,
        result: Reply::default(),
    };
    let result = acp_setup(&mut turn, root, "")?;
    let options = config_options(&result);
    if let Some(option) = options.iter().find(|option| option["category"] == "model") {
        let efforts: Vec<_> = options
            .iter()
            .filter(|option| {
                matches!(option["category"].as_str(), Some("thought_level"))
                    || option["id"] == "variant"
            })
            .flat_map(option_values)
            .filter_map(|value| value["value"].as_str().map(str::to_owned))
            .collect();
        return Ok(json!(option_values(option)
            .iter()
            .take(100)
            .map(|model| json!({"id":model["value"],"label":model["name"],"efforts":efforts}))
            .collect::<Vec<_>>()));
    }
    Ok(json!(result["models"]["availableModels"]
        .as_array()
        .into_iter()
        .flatten()
        .take(100)
        .map(|model| json!({"id":model["modelId"],"label":model["name"],"efforts":[]}))
        .collect::<Vec<_>>()))
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    #[test]
    fn recovery_is_specific_to_session_and_context_errors() {
        for error in [
            "session not found",
            "maximum context length exceeded",
            "contextWindowExceeded",
        ] {
            assert!(recoverable_session_error(error));
        }
        for error in [
            "403 authentication failed",
            "429 rate limited",
            "network timeout",
            "session authentication failed",
        ] {
            assert!(!recoverable_session_error(error));
        }
    }

    #[test]
    fn resumed_codex_usage_excludes_replayed_previous_turn_totals() {
        let script = r#"read -r line
printf '%s\n' '{"id":1,"result":{}}'
read -r line
read -r line
printf '%s\n' '{"id":2,"result":{"thread":{"id":"existing"}}}'
printf '%s\n' '{"method":"thread/tokenUsage/updated","params":{"turnId":"old","tokenUsage":{"last":{"inputTokens":14021,"outputTokens":145,"reasoningOutputTokens":85},"total":{"inputTokens":14021,"outputTokens":145,"reasoningOutputTokens":85}}}}'
read -r line
printf '%s\n' '{"id":4,"result":{"turn":{"id":"current"}}}' '{"method":"turn/started","params":{"turn":{"id":"current"}}}' '{"method":"item/agentMessage/delta","params":{"delta":"2"}}' '{"method":"thread/tokenUsage/updated","params":{"turnId":"current","tokenUsage":{"last":{"inputTokens":14234,"cachedInputTokens":14018,"outputTokens":5,"totalTokens":14239},"total":{"inputTokens":28255,"cachedInputTokens":14018,"outputTokens":150,"reasoningOutputTokens":85},"modelContextWindow":258400}}}' '{"method":"thread/tokenUsage/updated","params":{"turnId":"current","tokenUsage":{"last":{"inputTokens":14234,"cachedInputTokens":14018,"outputTokens":5,"totalTokens":14239},"total":{"inputTokens":28255,"cachedInputTokens":14018,"outputTokens":150,"reasoningOutputTokens":85},"modelContextWindow":258400}}}' '{"method":"turn/completed","params":{"turn":{"id":"current","status":"completed"}}}'"#;
        let previous = Usage {
            input: 14021,
            output: 145,
            reasoning: 85,
            ..Usage::default()
        };
        for baseline in [None, Some(&previous)] {
            let mut command = crate::proc::command("/bin/sh");
            command.args(["-c", script]);
            let cancel = AtomicBool::new(false);
            let mut turn = Turn {
                process: Process::spawn(command).unwrap(),
                cancel: &cancel,
                deadline: Instant::now() + Duration::from_secs(3),
                events: None,
                result: Reply::default(),
            };
            codex(
                &mut turn,
                &Route::default(),
                Path::new("/"),
                "prompt",
                "existing",
                "fresh context",
                true,
                baseline,
            )
            .unwrap();
            assert_eq!(
                turn.result.usage.unwrap(),
                Usage {
                    input: 14234,
                    cached: 14018,
                    output: 5,
                    ..Usage::default()
                }
            );
            assert_eq!(turn.result.session_usage.unwrap().input, 28255);
            assert_eq!(turn.result.context.unwrap().used, 14239);
        }
    }

    #[test]
    fn codex_final_snapshot_replaces_intermediate_text_and_missing_deltas() {
        let script = r#"read -r line
printf '%s\n' '{"id":1,"result":{}}'
read -r line
read -r line
printf '%s\n' '{"id":2,"result":{"thread":{"id":"new"}}}'
read -r line
printf '%s\n' '{"method":"item/agentMessage/delta","params":{"itemId":"progress","delta":"Working"}}' '{"method":"item/completed","params":{"item":{"id":"progress","type":"agentMessage","text":"Working"}}}' '{"method":"item/agentMessage/delta","params":{"itemId":"final","delta":"par"}}' '{"method":"item/completed","params":{"item":{"id":"final","type":"agentMessage","text":"complete script"}}}' '{"method":"item/agentMessage/delta","params":{"itemId":"final","delta":"duplicate"}}' '{"method":"turn/completed","params":{"turn":{"status":"completed"}}}'"#;
        let mut command = crate::proc::command("/bin/sh");
        command.args(["-c", script]);
        let cancel = AtomicBool::new(false);
        let mut turn = Turn {
            process: Process::spawn(command).unwrap(),
            cancel: &cancel,
            deadline: Instant::now() + Duration::from_secs(3),
            events: None,
            result: Reply::default(),
        };
        codex(
            &mut turn,
            &Route::default(),
            Path::new("/"),
            "prompt",
            "",
            "",
            false,
            None,
        )
        .unwrap();
        assert_eq!(turn.result.text, "complete script");
    }
    #[test]
    fn codex_turn_recovers_session_and_deduplicates_usage_notifications() {
        let script = r#"read -r line
printf '%s\n' '{"id":1,"result":{}}'
read -r line
read -r line
printf '%s\n' '{"id":2,"error":{"message":"session missing"}}'
read -r line
printf '%s\n' '{"id":3,"result":{"thread":{"id":"new"}}}'
read -r line
printf '%s\n' '{"method":"item/agentMessage/delta","params":{"delta":"hello"}}' '{"method":"thread/tokenUsage/updated","params":{"tokenUsage":{"last":{"inputTokens":3,"outputTokens":2},"total":{"inputTokens":10,"outputTokens":5}}}}' '{"method":"thread/tokenUsage/updated","params":{"tokenUsage":{"last":{"inputTokens":3,"outputTokens":2},"total":{"inputTokens":10,"outputTokens":5}}}}' '{"method":"thread/tokenUsage/updated","params":{"tokenUsage":{"last":{"inputTokens":4,"outputTokens":1,"totalTokens":5},"modelContextWindow":200000,"total":{"inputTokens":14,"outputTokens":6}}}}' '{"method":"turn/completed","params":{"turn":{"status":"completed"}}}'"#;
        let mut command = crate::proc::command("/bin/sh");
        command.args(["-c", script]);
        let cancel = AtomicBool::new(false);
        let mut turn = Turn {
            process: Process::spawn(command).unwrap(),
            cancel: &cancel,
            deadline: Instant::now() + Duration::from_secs(3),
            events: None,
            result: Reply::default(),
        };
        codex(
            &mut turn,
            &Route::default(),
            Path::new("/"),
            "prompt",
            "old",
            "previous context",
            true,
            None,
        )
        .unwrap();
        assert!(turn.result.recovered);
        assert_eq!(turn.result.session, "new");
        assert_eq!(turn.result.text, "hello");
        let context = turn.result.context.unwrap();
        assert_eq!(context.used, 5);
        assert_eq!(context.window, Some(200000));
        assert!(!context.estimated);
        assert_eq!(
            turn.result.usage.unwrap(),
            Usage {
                input: 7,
                output: 3,
                cached: 0,
                ..Usage::default()
            }
        );
    }

    #[test]
    fn acp_session_rejects_external_tools_and_returns_text() {
        let script = r#"read -r line
printf '%s\n' '{"id":1,"result":{"protocolVersion":1}}'
read -r line
printf '%s\n' '{"id":3,"result":{"sessionId":"test"}}'
read -r line
printf '%s\n' '{"method":"session/request_permission","id":9,"params":{}}'
read -r response
case "$response" in *cancelled*) ;; *) exit 1 ;; esac
printf '%s\n' '{"method":"session/update","params":{"update":{"sessionUpdate":"agent_message_chunk","content":{"type":"text","text":"ok"}}}}' '{"id":6,"result":{"stopReason":"end_turn"}}'"#;
        let mut command = crate::proc::command("/bin/sh");
        command.args(["-c", script]);
        let cancel = AtomicBool::new(false);
        let mut turn = Turn {
            process: Process::spawn(command).unwrap(),
            cancel: &cancel,
            deadline: Instant::now() + Duration::from_secs(3),
            events: None,
            result: Reply::default(),
        };
        acp(
            &mut turn,
            &Route::default(),
            Path::new("/"),
            "prompt",
            "",
            "",
        )
        .unwrap();
        assert_eq!(turn.result.session, "test");
        assert_eq!(turn.result.text, "ok");
    }
}
