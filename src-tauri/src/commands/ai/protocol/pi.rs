use super::{request_error, AppError, AppResult, ContextUsage, Route, Turn, REPLY_LIMIT};
use serde_json::{json, Value};
use std::process::Command;

pub(in crate::commands::ai) const ISOLATION_FLAGS: &[&str] = &[
    "--no-session",
    "--no-tools",
    "--no-extensions",
    "--no-skills",
    "--no-prompt-templates",
    "--no-context-files",
    "--no-themes",
    "--no-mcp",
    "--no-approve",
];

pub(super) fn configure(command: &mut Command) {
    command.args(["--mode", "rpc"]).args(ISOLATION_FLAGS);
}

// Pi uses JSON lines, not JSON-RPC. Each command is issued once per process, so its
// name also identifies its response. Events can precede even the prompt acknowledgement.
fn next(turn: &mut Turn<'_>, command: &str) -> AppResult<Value> {
    let record = turn.next()?;
    let kind = record["type"].as_str().unwrap_or_default();
    if kind == "response" {
        if record["success"] != true {
            if command == "set_model"
                && record["error"]
                    .as_str()
                    .is_some_and(|s| s.starts_with("Model not found:"))
            {
                return Err(AppError::c("ai.modelUnavailable"));
            }
            return Err(request_error(&record["error"], "Pi RPC request failed."));
        }
        if record["id"] != command || record["command"] != command {
            return Err(AppError::new("Unexpected Pi RPC response."));
        }
    }
    if kind == "extension_ui_request" {
        turn.send(json!({"type":"extension_ui_response","id":record["id"],"cancelled":true}))?;
    }
    if kind == "extension_ui_request"
        || kind.starts_with("tool_execution_")
        || record["assistantMessageEvent"]["type"]
            .as_str()
            .is_some_and(|kind| kind.starts_with("toolcall_"))
    {
        return Err(AppError::new(
            "This task does not authorize Pi tools or extensions.",
        ));
    }
    Ok(record)
}

fn request(turn: &mut Turn<'_>, command: &str, mut data: Value) -> AppResult<Value> {
    data["id"] = json!(command);
    data["type"] = json!(command);
    turn.send(data)?;
    loop {
        let mut record = next(turn, command)?;
        if record["type"] == "response" {
            return Ok(record["data"].take());
        }
    }
}

fn model_key(model: &Value) -> Option<String> {
    let provider = model["provider"].as_str()?;
    let id = model["id"].as_str()?;
    if provider.is_empty()
        || provider.contains('/')
        || id.is_empty()
        || provider.len() + id.len() + 1 > 200
        || provider.chars().chain(id.chars()).any(char::is_control)
        || (!model["type"].is_null() && model["type"] != "chat")
    {
        return None;
    }
    Some(format!("{provider}/{id}"))
}

fn select_model(turn: &mut Turn<'_>, key: &str) -> AppResult<Value> {
    let (provider, id) = key
        .split_once('/')
        .filter(|(provider, id)| {
            !provider.is_empty()
                && !id.is_empty()
                && key.len() <= 200
                && !key.chars().any(char::is_control)
        })
        .ok_or_else(|| AppError::c("ai.modelUnavailable"))?;
    let model = request(turn, "set_model", json!({"provider":provider,"modelId":id}))?;
    if model_key(&model).as_deref() != Some(key) {
        return Err(AppError::c("ai.modelUnavailable"));
    }
    Ok(model)
}

pub(super) fn catalog(turn: &mut Turn<'_>, route: &Route) -> AppResult<Value> {
    let default = model_key(&request(turn, "get_state", json!({}))?["model"]).unwrap_or_default();
    let selected = if route.model.is_empty() {
        &default
    } else {
        &route.model
    };
    let available = request(turn, "get_available_models", json!({}))?;
    let mut models = Vec::new();
    for model in available["models"].as_array().into_iter().flatten() {
        let Some(key) = model_key(model) else {
            continue;
        };
        // Retain the selected and default models even in a large catalog.
        if models.len() >= 100 && key != default && &key != selected {
            continue;
        }
        if models.iter().any(|item: &Value| item["id"] == key) {
            continue;
        }
        let label = model["name"]
            .as_str()
            .filter(|s| !s.is_empty() && s.len() <= 200 && !s.chars().any(char::is_control))
            .map(|name| {
                format!(
                    "{name} · {}",
                    model["provider"].as_str().unwrap_or_default()
                )
            })
            .unwrap_or_else(|| key.clone());
        let window = model["contextWindow"].as_u64().filter(|size| *size > 0);
        models.push(json!({"id":key,"label":label,"contextWindow":window,"efforts":[],"isDefault":key == default}));
    }
    models.sort_by_key(|model| model["id"] != *selected && model["id"] != default);
    models.truncate(100);
    if let Some(model) = models.iter_mut().find(|m| m["id"] == *selected) {
        if *selected != default {
            select_model(turn, selected)?;
        }
        let levels = request(turn, "get_available_thinking_levels", json!({}))?;
        let efforts: Vec<_> = levels["levels"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
            .filter(|s| !s.is_empty() && s.len() <= 64 && !s.chars().any(char::is_control))
            .take(16)
            .collect();
        if efforts != ["off"] {
            model["efforts"] = json!(efforts);
        }
    }
    Ok(Value::Array(models))
}

fn finish(turn: &mut Turn<'_>, message: &Value, window: Option<u64>) -> AppResult<()> {
    match message["stopReason"].as_str() {
        Some("stop") => {}
        Some("length") => return Err(AppError::new("Pi reached its response limit.")),
        _ => {
            return Err(request_error(
                &message["errorMessage"],
                "Pi did not complete its reply.",
            ))
        }
    }
    let mut text = String::new();
    for block in message["content"].as_array().into_iter().flatten() {
        if block["type"] == "toolCall" {
            return Err(AppError::new("This task does not authorize Pi tools."));
        }
        if block["type"] == "text" {
            let part = block["text"].as_str().unwrap_or_default();
            if text.len() + part.len() > REPLY_LIMIT {
                return Err(AppError::new("Agent response exceeded the result limit."));
            }
            text.push_str(part);
        }
    }
    turn.snapshot(&text)?;
    let data = &message["usage"];
    if let Some(mut usage) = super::usage(data) {
        // Pi reports uncached input separately. GitGT includes cache hits and writes in input.
        usage.cached = data["cacheRead"].as_u64().unwrap_or(0);
        usage.cache_write = data["cacheWrite"].as_u64().unwrap_or(0);
        usage.input = usage
            .input
            .saturating_add(usage.cached)
            .saturating_add(usage.cache_write);
        turn.result.context = Some(ContextUsage {
            used: usage.input.saturating_add(usage.output),
            window,
            estimated: false,
        });
        turn.result.usage = Some(usage);
    }
    Ok(())
}

pub(super) fn run(turn: &mut Turn<'_>, route: &Route, prompt: &str) -> AppResult<()> {
    let mut model = if route.model.is_empty() {
        Value::Null
    } else {
        select_model(turn, &route.model)?
    };
    if !route.effort.is_empty() {
        request(turn, "set_thinking_level", json!({"level":route.effort}))?;
    }
    if route.model.is_empty() || !route.effort.is_empty() {
        let mut state = request(turn, "get_state", json!({}))?;
        model = state.get_mut("model").map(Value::take).unwrap_or_default();
        if model_key(&model).is_none_or(|key| !route.model.is_empty() && key != route.model) {
            return Err(AppError::c("ai.modelUnavailable"));
        }
        // Pi silently clamps unsupported levels. Never prompt with an unintended setting.
        if !route.effort.is_empty() && state["thinkingLevel"] != route.effort {
            return Err(AppError::new(
                "Pi does not support the selected thinking level.",
            ));
        }
    }
    let window = model["contextWindow"].as_u64().filter(|size| *size > 0);
    turn.send(json!({"id":"prompt","type":"prompt","message":prompt}))?;
    let mut accepted = false;
    let mut settled = false;
    let mut completed = None;
    while !accepted || !settled {
        let record = next(turn, "prompt")?;
        let update = &record["assistantMessageEvent"];
        match record["type"].as_str() {
            Some("response") => {
                if record["data"]["disposition"] == "handled" {
                    return Err(AppError::new("Pi did not start a model request."));
                }
                accepted = true;
            }
            Some("message_start") if record["message"]["role"] == "assistant" => {
                if completed.take().is_some() {
                    turn.snapshot("")?;
                    turn.result.usage = None;
                    turn.result.context = None;
                }
            }
            Some("message_update") if update["type"] == "text_delta" => {
                if let Some(delta) = update["delta"].as_str() {
                    turn.text(delta)?;
                }
            }
            Some("message_end") if record["message"]["role"] == "assistant" => {
                let message = &record["message"];
                completed = Some(if message["stopReason"] == "error" {
                    Err(request_error(
                        &message["errorMessage"],
                        "Pi request failed.",
                    ))
                } else {
                    finish(turn, message, window)?;
                    Ok(())
                });
            }
            // agent_end can be followed by retries or compaction. Only agent_settled is final.
            Some("agent_settled") => {
                if record["aborted"] == true {
                    return Err(AppError::new("Pi request aborted."));
                }
                settled = true;
            }
            Some("auto_retry_end") if record["success"] == false => {
                return Err(request_error(&record["finalError"], "Pi request failed."));
            }
            Some("extension_error" | "error") => {
                return Err(request_error(&record["error"], "Pi request failed."));
            }
            _ => {}
        }
    }
    completed.ok_or_else(|| AppError::new("Pi did not complete its reply."))?
}

#[cfg(all(test, unix))]
mod tests {
    use super::super::{fixture, Usage};
    use super::*;

    const SELECT: &str = r#"
read -r line
case "$line" in *'"type":"set_model"'*) ;; *) exit 1;; esac
case "$line" in *'"provider":"second"'*) ;; *) exit 2;; esac
case "$line" in *'"modelId":"vendor/model"'*) ;; *) exit 3;; esac
printf '%s\n' '{"id":"set_model","type":"response","command":"set_model","success":true,"data":{"provider":"second","id":"vendor/model"}}'
"#;

    #[test]
    fn catalog_scopes_thinking_to_the_selected_provider_and_drops_private_metadata() {
        let script = [r#"
read -r line
printf '%s\n' '{"id":"get_state","type":"response","command":"get_state","success":true,"data":{"model":{"provider":"first","id":"vendor/model"}}}'
read -r line
printf '%s\n' '{"id":"get_available_models","type":"response","command":"get_available_models","success":true,"data":{"models":[{"id":"vendor/model","provider":"first","name":"Model"},{"id":"vendor/model","provider":"second","name":"Model","headers":{"private":"hidden"},"contextWindow":64000},{"provider":"second","id":"vendor/model"},{"provider":"invalid/name","id":"model"}]}}'
"#, SELECT, r#"
read -r line
case "$line" in *'"type":"get_available_thinking_levels"'*) ;; *) exit 4;; esac
printf '%s\n' '{"id":"get_available_thinking_levels","type":"response","command":"get_available_thinking_levels","success":true,"data":{"levels":["off","low","high"]}}'
"#].concat();
        let route = Route {
            model: "second/vendor/model".into(),
            ..Default::default()
        };
        let models = catalog(&mut fixture(&script), &route).unwrap();
        assert_eq!(models.as_array().unwrap().len(), 2);
        assert_eq!(models[0]["isDefault"], true);
        assert_eq!(models[0]["efforts"], json!([]));
        assert_eq!(models[1]["id"], route.model);
        assert_eq!(models[1]["isDefault"], false);
        assert_eq!(models[1]["efforts"], json!(["off", "low", "high"]));
        assert_eq!(models[1]["contextWindow"], 64000);
        assert!(!models.to_string().contains("hidden"));
    }

    #[test]
    fn prompt_waits_for_settlement_and_replaces_retried_deltas_without_recounting_usage() {
        let script = [SELECT, r#"
read -r line
case "$line" in *'"level":"high"'*) ;; *) exit 4;; esac
printf '%s\n' '{"id":"set_thinking_level","type":"response","command":"set_thinking_level","success":true}'
read -r line
printf '%s\n' '{"id":"get_state","type":"response","command":"get_state","success":true,"data":{"model":{"provider":"second","id":"vendor/model","contextWindow":64000},"thinkingLevel":"high","sessionId":"ephemeral"}}'
read -r line
case "$line" in *'"message":"hello\nworld"'*) ;; *) exit 5;; esac
printf '%s\n' '{"type":"message_update","assistantMessageEvent":{"type":"text_delta","delta":"stale"}}' \
 '{"id":"prompt","type":"response","command":"prompt","success":true,"data":{"disposition":"started"}}' \
 '{"type":"message_end","message":{"role":"assistant","stopReason":"error","errorMessage":"busy"}}' \
 '{"type":"agent_end","willRetry":true}' '{"type":"message_start","message":{"role":"assistant"}}' \
 '{"type":"message_update","assistantMessageEvent":{"type":"thinking_delta","delta":"hidden"}}' \
 '{"type":"message_update","assistantMessageEvent":{"type":"text_delta","delta":"ok"}}' \
 '{"type":"message_end","message":{"role":"assistant","stopReason":"stop","content":[{"type":"thinking","thinking":"hidden"},{"type":"text","text":"ok"},{"type":"text","text":"!"}],"usage":{"input":2,"cacheRead":3,"cacheWrite":4,"output":5,"reasoning":2}}}' \
 '{"type":"agent_end","willRetry":false}' '{"type":"agent_settled","aborted":false}'
"#].concat();
        let route = Route {
            model: "second/vendor/model".into(),
            effort: "high".into(),
            ..Default::default()
        };
        let mut turn = fixture(&script);
        run(&mut turn, &route, "hello\nworld").unwrap();
        assert_eq!(turn.result.text, "ok!");
        assert!(turn.result.session.is_empty());
        assert_eq!(
            turn.result.usage.unwrap(),
            Usage {
                input: 9,
                cached: 3,
                cache_write: 4,
                output: 5,
                reasoning: 2
            }
        );
        let context = turn.result.context.unwrap();
        assert_eq!(context.used, 14);
        assert_eq!(context.window, Some(64000));
    }

    #[test]
    fn rejects_a_substituted_model_or_clamped_level_before_prompting() {
        for (provider, level) in [("other", "high"), ("second", "low")] {
            let script = [SELECT, r#"
read -r line
printf '%s\n' '{"id":"set_thinking_level","type":"response","command":"set_thinking_level","success":true}'
read -r line
printf '%s\n' '{"id":"get_state","type":"response","command":"get_state","success":true,"data":{"model":{"provider":"PROVIDER","id":"vendor/model"},"thinkingLevel":"LEVEL"}}'
"#].concat().replace("PROVIDER",provider).replace("LEVEL",level);
            let route = Route {
                model: "second/vendor/model".into(),
                effort: "high".into(),
                ..Default::default()
            };
            let error = run(&mut fixture(&script), &route, "secret").unwrap_err();
            assert!(
                error.code == "ai.modelUnavailable" || error.to_string().contains("thinking level")
            );
        }
    }

    #[test]
    fn rejects_tool_requests_truncation_abort_and_missing_final_response() {
        for (event, reason) in [
            (
                r#"{"type":"tool_execution_start","toolName":"bash"}"#,
                "authorize",
            ),
            (
                r#"{"type":"extension_ui_request","id":"ask","method":"confirm"}"#,
                "authorize",
            ),
            (
                r#"{"type":"message_end","message":{"role":"assistant","stopReason":"length"}}"#,
                "limit",
            ),
            (r#"{"type":"agent_settled","aborted":true}"#, "aborted"),
            (
                r#"{"type":"message_end","message":{"role":"assistant","stopReason":"error","errorMessage":"busy"}}"#,
                "busy",
            ),
            (r#"{"type":"agent_end"}"#, "did not complete"),
        ] {
            let script = r#"
read -r line
printf '%s\n' '{"id":"get_state","type":"response","command":"get_state","success":true,"data":{"model":{"provider":"first","id":"model"}}}'
read -r line
printf '%s\n' '{"id":"prompt","type":"response","command":"prompt","success":true}' \
 '{"type":"message_update","assistantMessageEvent":{"type":"text_delta","delta":"partial"}}' \
 'EVENT' '{"type":"agent_settled"}'
"#.replace("EVENT", event);
            let error = run(&mut fixture(&script), &Route::default(), "hi").unwrap_err();
            assert!(error.to_string().contains(reason), "{error}");
        }
    }
}
