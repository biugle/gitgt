use super::{request_error, usage, AppError, AppResult, Route, Turn};
use serde_json::{json, Value};
use std::path::Path;

// ZCode Protocol uses strict NDJSON envelopes. A JSON-RPC "jsonrpc" field is invalid here.
fn request(turn: &mut Turn<'_>, id: u64, method: &str, params: Value) -> AppResult<Value> {
    turn.send(json!({"id":id, "method":method, "params":params}))?;
    loop {
        let mut frame = turn.next()?;
        if frame.get("id").is_none() {
            continue; // Startup status or session notification.
        }
        if frame["method"] == "session/requestRuntimePreferences" {
            // The server asks the host for these before it can return the draft and catalog.
            turn.send(json!({"id":frame["id"],"result":{
                "nativeSearchEnhancementsEnabled":false,"memoryEnabled":false,
                "askUserQuestionAutoResolutionEnabled":false,"agentAlwaysBackgroundEnabled":false
            }}))?;
            continue;
        }
        if frame["method"] == "interaction/requestProviderRuntimeHeaders" {
            // This account requires a ZCode host. Never proxy credentials from other routes.
            return Err(AppError::c("ai.credentialsMissing"));
        }
        if frame.get("method").is_some() || frame["id"] != id {
            return Err(AppError::new("Unexpected ZCode request or response."));
        }
        if let Some(error) = frame.get("error") {
            return Err(request_error(error, "ZCode request failed."));
        }
        return Ok(frame["result"].take());
    }
}

fn workspace(root: &Path) -> Value {
    json!({"workspacePath":root,"workspaceKey":root})
}

// Read local selections from a deferred draft without sending a prompt, opening a persisted
// conversation or using setModel/setThoughtLevel (which may change workspace defaults).
fn settings(turn: &mut Turn<'_>, root: &Path) -> AppResult<Value> {
    let mut state = request(
        turn,
        1,
        "session/create",
        json!({
            "workspace":workspace(root),"persistence":"deferred","mode":"plan",
            "titleGenerationEnabled":false,"mcpServers":[],"toolAllowlist":[]
        }),
    )?;
    if !state["settings"]["model"]["available"].is_array() {
        return Err(AppError::new("ZCode did not return its model catalog."));
    }
    Ok(state["settings"].take())
}

fn key(selection: &Value) -> Option<String> {
    let provider = selection["providerId"].as_str()?;
    let model = selection["modelId"].as_str()?;
    if provider.is_empty()
        || model.is_empty()
        || provider.contains('/')
        || provider.len() + model.len() + 1 > 200
        || provider.chars().chain(model.chars()).any(char::is_control)
    {
        return None;
    }
    Some(format!("{provider}/{model}"))
}

fn options(settings: &Value) -> impl Iterator<Item = (String, &Value)> {
    settings["model"]["available"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|model| {
            if model["disabledReason"]
                .as_str()
                .is_some_and(|reason| !reason.is_empty())
                || model["properties"]["inputFormat"]["supportsText"] == false
                || model["properties"]["outputFormat"]["supportsText"] == false
            {
                return None;
            }
            Some((key(&model["ref"])?, model))
        })
}

fn efforts<'a>(
    settings: &'a Value,
    model: &'a Value,
    current: bool,
) -> impl Iterator<Item = &'a str> {
    let levels = model["reasoning"]["levels"].as_array().or_else(|| {
        if current {
            settings["thoughtLevel"]["available"].as_array()
        } else {
            None
        }
    });
    levels
        .into_iter()
        .flatten()
        .filter_map(|level| level["value"].as_str())
        .filter(|s| !s.is_empty() && s.len() <= 64 && !s.chars().any(char::is_control))
}

pub(super) fn catalog(turn: &mut Turn<'_>, root: &Path) -> AppResult<Value> {
    let settings = settings(turn, root)?;
    let default = key(&settings["model"]["current"]).unwrap_or_default();
    let mut list = Vec::new();
    for (id, model) in options(&settings) {
        let current = id == default;
        if list.len() >= 100 && !current || list.iter().any(|item: &Value| item["id"] == id) {
            continue;
        }
        let label = model["label"]
            .as_str()
            .filter(|s| !s.is_empty() && s.len() <= 200 && !s.chars().any(char::is_control))
            .map(|label| {
                format!(
                    "{label} · {}",
                    model["ref"]["providerId"].as_str().unwrap_or_default()
                )
            })
            .unwrap_or_else(|| id.clone());
        let levels: Vec<_> = efforts(&settings, model, current).take(16).collect();
        if list.len() == 100 {
            list.pop();
        }
        list.push(
            json!({"id":id,"label":label,"efforts":levels,"isDefault":current,
            "contextWindow":model["contextWindow"].as_u64().filter(|n| *n>0)}),
        );
    }
    Ok(Value::Array(list))
}

fn selection(settings: &Value, route: &Route) -> AppResult<Value> {
    let current = &settings["model"]["current"];
    let default = key(current).unwrap_or_default();
    let wanted = if route.model.is_empty() {
        &default
    } else {
        &route.model
    };
    let (_, model) = options(settings)
        .find(|(id, _)| id == wanted)
        .ok_or_else(|| AppError::c("ai.modelUnavailable"))?;
    let active = *wanted == default;
    let mut selected = if active {
        current.clone()
    } else {
        model["ref"].clone()
    };
    let explicit = !route.effort.is_empty();
    let level = if explicit {
        Some(route.effort.as_str())
    } else {
        selected["options"]["reasoningLevel"]
            .as_str()
            .or_else(|| {
                if active {
                    settings["thoughtLevel"]["current"].as_str()
                } else {
                    None
                }
            })
            .or_else(|| model["reasoning"]["defaultLevel"].as_str())
    };
    if let Some(level) = level {
        if explicit && !efforts(settings, model, active).any(|value| value == level) {
            return Err(AppError::c("ai.modelUnavailable"));
        }
        selected["options"] = json!({"reasoningLevel":level});
    }
    Ok(selected)
}

pub(super) fn run(turn: &mut Turn<'_>, root: &Path, route: &Route, prompt: &str) -> AppResult<()> {
    let selected = selection(&settings(turn, root)?, route)?;
    // Text generation has no agent tool loop. Avoid the CLI's auto-approving --prompt mode.
    let result = request(
        turn,
        2,
        "workspace/generateText",
        json!({
            "workspace":workspace(root), "selection":selected, "querySource":"gitgt",
            "prompt":prompt,"tools":[]
        }),
    )?;
    if key(&result["selection"]) != key(&selected) {
        return Err(AppError::c("ai.modelUnavailable"));
    }
    if result["toolCalls"]
        .as_array()
        .is_some_and(|calls| !calls.is_empty())
        || !matches!(
            result["finishReason"].as_str(),
            None | Some("stop" | "end_turn")
        )
    {
        return Err(AppError::new(
            "ZCode stopped before completing the response.",
        ));
    }
    turn.result.usage = usage(&result["usage"]);
    turn.text(result["text"].as_str().unwrap_or_default())
}

#[cfg(all(test, unix))]
mod tests {
    use super::super::fixture;
    use super::*;

    fn local_settings() -> Value {
        json!({"model":{
            "current":{"providerId":"one","modelId":"same","options":{"reasoningLevel":"low"}},
            "available":[
                {"ref":{"providerId":"one","modelId":"same"},"label":"First"},
                {"ref":{"providerId":"two","modelId":"same"},"label":"Second","reasoning":{"levels":[{"value":"high"},{"value":"max"}],"defaultLevel":"high"}},
                {"ref":{"providerId":"old","modelId":"same"},"disabledReason":"removed"},
                {"ref":{"providerId":"one","modelId":"audio-in"},"properties":{"inputFormat":{"supportsText":false}}},
                {"ref":{"providerId":"two","modelId":"audio-out"},"properties":{"outputFormat":{"supportsText":false}}}
            ]
        }})
    }

    #[test]
    fn host_credentials_and_unrecognized_tool_requests_are_not_forwarded() {
        for method in [
            "interaction/requestProviderRuntimeHeaders",
            "interaction/requestPermission",
        ] {
            let frame = json!({"id":"server-1","method":method,"params":{"token":"secret"}});
            let mut turn = fixture(&format!("read -r line\nprintf '%s\\n' '{frame}'"));
            let err = catalog(&mut turn, Path::new("/scratch")).unwrap_err();
            assert!(!err.to_string().contains("secret"));
            if method == "interaction/requestProviderRuntimeHeaders" {
                assert_eq!(err.code, "ai.credentialsMissing");
            }
        }
    }

    #[test]
    fn model_selection_preserves_native_preferences_and_rejects_incompatible_routes() {
        let settings = local_settings();
        let mut route = Route::default();
        assert_eq!(
            selection(&settings, &route).unwrap(),
            settings["model"]["current"]
        );
        route.model = "two/same".into();
        assert_eq!(
            selection(&settings, &route).unwrap()["options"]["reasoningLevel"],
            "high"
        );
        for (model, level) in [
            ("old/same", ""),
            ("missing/same", ""),
            ("two/same", "low"),
            ("same", ""),
        ] {
            route.model = model.into();
            route.effort = level.into();
            assert!(selection(&settings, &route).is_err());
        }
    }

    #[test]
    fn deferred_catalog_and_tool_free_text_generation_only_use_zcode_frames() {
        let start = r#"
read -r line
case "$line" in *jsonrpc*|*prompt*) exit 1 ;; esac
case "$line" in *'"session/create"'*'"persistence":"deferred"'*'"toolAllowlist":[]'*) ;; *) exit 2 ;; esac
printf '%s\n' '{"method":"state.updated"}' '{"id":"server-1","method":"session/requestRuntimePreferences","params":{"scope":"runtime-materialization"}}'
read -r line
case "$line" in *'"id":"server-1"'*'"memoryEnabled":false'*) ;; *) exit 4 ;; esac
printf '%s\n' '{"id":1,"result":{"settings":SETTINGS}}'
"#.replace("SETTINGS",&local_settings().to_string());
        let root = Path::new("/scratch");
        let catalog = catalog(&mut fixture(&start), root).unwrap();
        assert_eq!(catalog.as_array().unwrap().len(), 2);
        assert_eq!(catalog[0]["isDefault"], true);
        assert_eq!(catalog[1]["efforts"], json!(["high", "max"]));
        let route = Route {
            model: "two/same".into(),
            effort: "max".into(),
            ..Default::default()
        };
        for (finish, ok) in [("stop", true), ("length", false), ("tool-calls", false)] {
            let mut turn = fixture(&(start.clone()+&r#"
read -r line
case "$line" in *'"workspace/generateText"'*'"prompt":"test"'*'"max"'*'"providerId":"two"'*'"tools":[]'*) ;; *) exit 3 ;; esac
printf '%s\n' '{"id":2,"result":{"finishReason":"FINISH","text":"yes","selection":{"providerId":"two","modelId":"same","options":{"reasoningLevel":"max"}},"usage":{"inputTokens":11,"outputTokens":3,"cacheReadTokens":2,"reasoningTokens":1}}}'
"#.replace("FINISH",finish)));
            assert_eq!(run(&mut turn, root, &route, "test").is_ok(), ok);
            if ok {
                assert_eq!(turn.result.text, "yes");
                assert_eq!(turn.result.usage.unwrap().cached, 2);
                assert!(turn.result.session.is_empty());
            } else {
                assert!(turn.result.text.is_empty());
            }
        }
    }
}
