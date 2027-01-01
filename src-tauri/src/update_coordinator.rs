//! One updater owner per app process, with shared status and install coordination.
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, BTreeSet},
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};

const AUTOMATIC_CHECK_COOLDOWN: Duration = Duration::from_secs(5 * 60);
const AUTOMATIC_CHECK_RESERVATION_TIMEOUT: Duration = Duration::from_secs(30);

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateStatus {
    pub state: String,
    pub version: String,
    pub progress: String,
    pub date: String,
    pub notes: String,
}

impl Default for UpdateStatus {
    fn default() -> Self {
        Self {
            state: "idle".into(),
            version: String::new(),
            progress: String::new(),
            date: String::new(),
            notes: String::new(),
        }
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateSnapshot {
    pub is_owner: bool,
    pub owner: Option<String>,
    pub status: UpdateStatus,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum UpdateActionDecision {
    Execute,
    Routed,
    Skipped,
}

#[derive(Default)]
struct CoordinatorState {
    owner: Option<String>,
    ready_windows: BTreeSet<String>,
    status: UpdateStatus,
    last_successful_check: Option<Instant>,
    automatic_check_started: Option<Instant>,
    install: Option<InstallBarrier>,
    pending_window_creations: usize,
}

#[derive(Default)]
struct InstallBarrier {
    request_id: String,
    owner: String,
    expected: BTreeSet<String>,
    ready: BTreeMap<String, bool>,
    confirmed: bool,
}

#[derive(Default)]
pub struct UpdateCoordinator {
    state: Mutex<CoordinatorState>,
}

#[derive(Debug, Default)]
pub struct DestroyedWindow {
    pub owner_should_recheck: Option<bool>,
    pub install_owner: Option<String>,
    pub install_request_id: Option<String>,
}

impl UpdateCoordinator {
    fn snapshot(state: &CoordinatorState, requester: &str) -> UpdateSnapshot {
        UpdateSnapshot {
            is_owner: state.owner.as_deref() == Some(requester),
            owner: state.owner.clone(),
            status: state.status.clone(),
        }
    }

    fn reset_owner(state: &mut CoordinatorState) -> Option<bool> {
        state.owner.take()?;
        let should_recheck =
            state.status.state != "idle" || state.automatic_check_started.is_some();
        state.status = UpdateStatus::default();
        state.last_successful_check = None;
        state.automatic_check_started = None;
        state.install = None;
        Some(should_recheck)
    }

    /// Claim the updater and report whether a stale owner had state that needs recovery.
    pub fn claim_with_recovery(
        &self,
        requester: &str,
        owner_is_live: impl FnOnce(&str) -> bool,
    ) -> (UpdateSnapshot, Option<bool>) {
        let mut state = self.state.lock();
        state.ready_windows.insert(requester.to_owned());
        let mut owner_released = None;
        if let Some(owner) = state.owner.as_deref() {
            if owner == requester || owner_is_live(owner) {
                return (Self::snapshot(&state, requester), None);
            }
            let stale_owner = owner.to_owned();
            owner_released = Self::reset_owner(&mut state);
            state.ready_windows.remove(&stale_owner);
        }
        state.owner = Some(requester.to_owned());
        (Self::snapshot(&state, requester), owner_released)
    }

    #[cfg(test)]
    fn status(&self) -> UpdateStatus {
        self.state.lock().status.clone()
    }

    /// Build the event from the same snapshot without copying notes on progress updates.
    fn publish(&self, owner: &str, mut status: UpdateStatus) -> Option<UpdateStatusEvent> {
        let mut state = self.state.lock();
        if state.owner.as_deref() != Some(owner) || state.install.is_some() {
            return None;
        }
        let same_release =
            state.status.version == status.version && state.status.date == status.date;
        let include_notes =
            if same_release && status.state == "downloading" && status.notes.is_empty() {
                status.notes = std::mem::take(&mut state.status.notes);
                false
            } else {
                !same_release || state.status.notes != status.notes
            };
        match status.state.as_str() {
            "current" | "available" => {
                state.last_successful_check = Some(Instant::now());
                state.automatic_check_started = None;
            }
            "error" => {
                state.last_successful_check = None;
                state.automatic_check_started = None;
            }
            _ => {}
        }
        state.status = status;
        Some(UpdateStatusEvent::new(&state.status, include_notes))
    }

    /// Atomically reserve an automatic check so simultaneous startup/settings requests from
    /// multiple windows cannot duplicate the feed request or package download.
    pub fn begin_automatic_check(&self) -> bool {
        let now = Instant::now();
        let mut state = self.state.lock();
        if state.install.is_some()
            || matches!(
                state.status.state.as_str(),
                "checking" | "downloading" | "downloaded" | "installing"
            )
        {
            return false;
        }
        if state.automatic_check_started.is_some_and(|started| {
            now.duration_since(started) < AUTOMATIC_CHECK_RESERVATION_TIMEOUT
        }) {
            return false;
        }
        state.automatic_check_started = None;
        if state
            .last_successful_check
            .is_some_and(|checked| now.duration_since(checked) < AUTOMATIC_CHECK_COOLDOWN)
        {
            return false;
        }
        state.automatic_check_started = Some(now);
        true
    }

    pub fn fail_automatic_check_route(&self) {
        self.state.lock().automatic_check_started = None;
    }

    pub fn is_installing(&self) -> bool {
        self.state.lock().install.is_some()
    }

    pub fn reserve_window_creation(&self) -> Result<WindowCreationPermit<'_>, String> {
        let mut state = self.state.lock();
        if state.install.is_some() {
            return Err("An update is being installed".into());
        }
        state.pending_window_creations += 1;
        Ok(WindowCreationPermit { coordinator: self })
    }

    pub fn begin_install(
        &self,
        owner: &str,
        request_id: &str,
        participants: impl IntoIterator<Item = String>,
    ) -> Result<UpdateStatus, String> {
        if uuid::Uuid::parse_str(request_id).is_err() {
            return Err("Invalid update installation request".into());
        }
        let mut state = self.state.lock();
        if state.owner.as_deref() != Some(owner) {
            return Err("This window does not own the updater".into());
        }
        if state.status.state != "downloaded" {
            return Err("The update is not ready to install".into());
        }
        if state.pending_window_creations > 0 {
            return Err("A new window is opening. Try installing again shortly.".into());
        }
        if state.install.is_some() {
            return Err("An update installation is already in progress".into());
        }
        let expected: BTreeSet<_> = participants.into_iter().collect();
        if expected.is_empty() || !expected.contains(owner) {
            return Err("Could not prepare all application windows".into());
        }
        if expected
            .iter()
            .any(|window| !state.ready_windows.contains(window))
        {
            return Err(
                "An application window is still starting. Try installing again shortly.".into(),
            );
        }
        state.install = Some(InstallBarrier {
            request_id: request_id.to_owned(),
            owner: owner.to_owned(),
            expected,
            ready: BTreeMap::new(),
            confirmed: false,
        });
        state.status.state = "installing".into();
        Ok(state.status.clone())
    }

    pub fn acknowledge_install(
        &self,
        window: &str,
        request_id: &str,
        ready: bool,
    ) -> Result<String, String> {
        let mut state = self.state.lock();
        let barrier = state
            .install
            .as_mut()
            .filter(|barrier| barrier.request_id == request_id)
            .ok_or("Update installation is no longer preparing")?;
        if !barrier.expected.contains(window) || barrier.confirmed {
            return Err("This window is not part of the installation".into());
        }
        if barrier
            .ready
            .get(window)
            .is_some_and(|previous| *previous != ready)
        {
            return Err("Conflicting update preparation result".into());
        }
        barrier.ready.insert(window.to_owned(), ready);
        Ok(barrier.owner.clone())
    }

    pub fn confirm_install(&self, owner: &str, request_id: &str) -> Result<(), String> {
        let mut state = self.state.lock();
        let barrier = state
            .install
            .as_mut()
            .filter(|barrier| barrier.request_id == request_id)
            .ok_or("Update installation is no longer preparing")?;
        if barrier.owner != owner {
            return Err("This window does not own the updater".into());
        }
        if barrier
            .expected
            .iter()
            .any(|window| barrier.ready.get(window) != Some(&true))
        {
            return Err("Not all application windows are ready to install".into());
        }
        barrier.confirmed = true;
        Ok(())
    }

    pub fn cancel_install(&self, owner: &str, request_id: &str) -> Option<UpdateStatus> {
        let mut state = self.state.lock();
        let barrier = state.install.as_ref()?;
        if barrier.owner != owner || barrier.request_id != request_id || barrier.confirmed {
            return None;
        }
        state.install = None;
        state.status.state = "downloaded".into();
        Some(state.status.clone())
    }

    pub fn fail_install(&self, owner: &str, request_id: &str) -> Option<UpdateStatus> {
        let mut state = self.state.lock();
        let barrier = state.install.as_ref()?;
        if barrier.owner != owner || barrier.request_id != request_id || !barrier.confirmed {
            return None;
        }
        state.install = None;
        state.status.state = "error".into();
        state.status.progress.clear();
        state.last_successful_check = None;
        state.automatic_check_started = None;
        Some(state.status.clone())
    }

    pub fn window_destroyed(&self, label: &str) -> DestroyedWindow {
        let mut state = self.state.lock();
        if !state.ready_windows.remove(label) {
            return DestroyedWindow::default();
        }
        if state.owner.as_deref() == Some(label) {
            return DestroyedWindow {
                owner_should_recheck: Self::reset_owner(&mut state),
                ..DestroyedWindow::default()
            };
        }
        let Some(barrier) = state.install.as_mut() else {
            return DestroyedWindow::default();
        };
        // A closing/reloading window cannot prove it drained its work. Keep the original
        // participant set intact, even if an earlier positive acknowledgement is in flight.
        if !barrier.confirmed && barrier.expected.contains(label) {
            barrier.ready.insert(label.to_owned(), false);
            DestroyedWindow {
                install_owner: Some(barrier.owner.clone()),
                install_request_id: Some(barrier.request_id.clone()),
                ..DestroyedWindow::default()
            }
        } else {
            DestroyedWindow::default()
        }
    }
}

pub struct WindowCreationPermit<'a> {
    coordinator: &'a UpdateCoordinator,
}

impl Drop for WindowCreationPermit<'_> {
    fn drop(&mut self) {
        let mut state = self.coordinator.state.lock();
        state.pending_window_creations = state.pending_window_creations.saturating_sub(1);
    }
}

pub const UPDATE_STATUS_EVENT: &str = "shell-update-state";
pub const UPDATE_OWNER_RELEASED_EVENT: &str = "shell-update-owner-released";
pub const UPDATE_ACTION_EVENT: &str = "shell-update-action";
pub const UPDATE_INSTALL_PREPARE_EVENT: &str = "shell-update-install-prepare";
pub const UPDATE_INSTALL_READY_EVENT: &str = "shell-update-install-ready";

const VALID_STATES: [&str; 8] = [
    "idle",
    "checking",
    "current",
    "available",
    "downloading",
    "downloaded",
    "installing",
    "error",
];

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateStatusEvent {
    state: String,
    version: String,
    progress: String,
    date: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    notes: Option<String>,
}

impl UpdateStatusEvent {
    fn new(status: &UpdateStatus, include_notes: bool) -> Self {
        Self {
            state: status.state.clone(),
            version: status.version.clone(),
            progress: status.progress.clone(),
            date: status.date.clone(),
            notes: include_notes.then(|| status.notes.clone()),
        }
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct OwnerReleasedEvent {
    should_recheck: bool,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct InstallPrepareEvent {
    request_id: String,
    owner: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct InstallReadyEvent {
    request_id: String,
    window: String,
    ready: bool,
}

fn broadcast_status(
    app: &AppHandle,
    status: &UpdateStatus,
    except: Option<&str>,
    include_notes: bool,
) {
    broadcast_event(app, UpdateStatusEvent::new(status, include_notes), except);
}

fn broadcast_event(app: &AppHandle, event: UpdateStatusEvent, except: Option<&str>) {
    // Emitter::emit broadcasts to *all* webviews, even when called on a WebviewWindow.
    // Send each status once and avoid echoing potentially stale progress to its owner.
    if let Some(owner) = except {
        let _ = app.emit_filter(
            UPDATE_STATUS_EVENT,
            &event,
            |target| matches!(target, tauri::EventTarget::AnyLabel { label } if label != owner),
        );
    } else {
        let _ = app.emit(UPDATE_STATUS_EVENT, &event);
    }
}

fn claim_owner(
    app: &AppHandle,
    coordinator: &UpdateCoordinator,
    requester: &str,
) -> UpdateSnapshot {
    let (snapshot, owner_released) =
        coordinator.claim_with_recovery(requester, |owner| app.get_webview_window(owner).is_some());
    if let Some(should_recheck) = owner_released {
        broadcast_status(app, &snapshot.status, None, true);
        let _ = app.emit(
            UPDATE_OWNER_RELEASED_EVENT,
            OwnerReleasedEvent { should_recheck },
        );
    }
    snapshot
}

pub fn window_destroyed(app: &AppHandle, label: &str) {
    let closed = app
        .state::<crate::state::AppState>()
        .updates
        .window_destroyed(label);
    if let Some(should_recheck) = closed.owner_should_recheck {
        broadcast_status(app, &UpdateStatus::default(), None, true);
        let _ = app.emit(
            UPDATE_OWNER_RELEASED_EVENT,
            OwnerReleasedEvent { should_recheck },
        );
    }
    if let (Some(owner), Some(request_id)) = (closed.install_owner, closed.install_request_id) {
        let _ = app.emit_to(
            owner.as_str(),
            UPDATE_INSTALL_READY_EVENT,
            InstallReadyEvent {
                request_id,
                window: label.to_owned(),
                ready: false,
            },
        );
    }
}

#[tauri::command]
pub fn shell_update_claim(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, crate::state::AppState>,
) -> UpdateSnapshot {
    claim_owner(&app, &state.updates, window.label())
}

#[tauri::command]
pub fn shell_update_release(app: AppHandle, window: WebviewWindow) {
    window_destroyed(&app, window.label());
}

#[tauri::command]
pub fn shell_update_publish(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, crate::state::AppState>,
    status: UpdateStatus,
) -> Result<(), String> {
    if !VALID_STATES.contains(&status.state.as_str())
        || status.state == "installing"
        || status.version.len() > 128
        || status.progress.len() > 32
        || status.date.len() > 128
        || status.notes.len() > 131_072
    {
        return Err("Invalid updater status".into());
    }
    let Some(event) = state.updates.publish(window.label(), status) else {
        return Err("This window does not own the updater or installation is in progress".into());
    };
    broadcast_event(&app, event, Some(window.label()));
    Ok(())
}

#[tauri::command]
pub fn shell_update_route_action(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, crate::state::AppState>,
    action: String,
) -> Result<UpdateActionDecision, String> {
    if !matches!(
        action.as_str(),
        "automatic-check" | "check" | "download" | "install"
    ) {
        return Err("Invalid updater action".into());
    }
    let requester = window.label();
    let snapshot = claim_owner(&app, &state.updates, requester);
    if state.updates.is_installing() {
        return Ok(UpdateActionDecision::Skipped);
    }
    if action == "automatic-check" && !state.updates.begin_automatic_check() {
        return Ok(UpdateActionDecision::Skipped);
    }
    if snapshot.is_owner {
        return Ok(UpdateActionDecision::Execute);
    }
    let owner = snapshot.owner.ok_or("Updater owner is unavailable")?;
    let target = app.get_webview_window(&owner).ok_or_else(|| {
        if action == "automatic-check" {
            state.updates.fail_automatic_check_route();
        }
        "Updater owner window was closed".to_owned()
    })?;
    let routed_action = if action == "automatic-check" {
        "check"
    } else {
        action.as_str()
    };
    if let Err(error) = target.emit_to(owner.as_str(), UPDATE_ACTION_EVENT, routed_action) {
        if action == "automatic-check" {
            state.updates.fail_automatic_check_route();
        }
        return Err(error.to_string());
    }
    Ok(UpdateActionDecision::Routed)
}

#[tauri::command]
pub fn shell_update_begin_install(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, crate::state::AppState>,
    request_id: String,
) -> Result<Vec<String>, String> {
    let mut labels: Vec<_> = app.webview_windows().keys().cloned().collect();
    labels.sort();
    let status = state
        .updates
        .begin_install(window.label(), &request_id, labels.clone())?;
    // Covers an editor that claimed a window before its lazy dialog had mounted.
    if !crate::editor_session::ready_to_restart(&app) {
        state.updates.cancel_install(window.label(), &request_id);
        return Err("Close the text editor before installing the update".into());
    }
    // A creation may have completed between the first snapshot and the reservation.
    // Once the barrier is active no further window permits can be acquired.
    let windows = app.webview_windows();
    if labels.len() != windows.len() || labels.iter().any(|label| !windows.contains_key(label)) {
        state.updates.cancel_install(window.label(), &request_id);
        return Err("Application windows changed while preparing the update".into());
    }
    broadcast_status(&app, &status, None, false);
    let event = InstallPrepareEvent {
        request_id: request_id.clone(),
        owner: window.label().to_owned(),
    };
    if let Err(error) = app.emit(UPDATE_INSTALL_PREPARE_EVENT, &event) {
        if let Some(status) = state.updates.cancel_install(window.label(), &request_id) {
            broadcast_status(&app, &status, None, false);
        }
        return Err(error.to_string());
    }
    Ok(labels)
}

#[tauri::command]
pub fn shell_update_install_ready(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, crate::state::AppState>,
    request_id: String,
    ready: bool,
) -> Result<(), String> {
    let owner = state
        .updates
        .acknowledge_install(window.label(), &request_id, ready)?;
    let target = app
        .get_webview_window(&owner)
        .ok_or("Updater owner window was closed")?;
    target
        .emit_to(
            owner.as_str(),
            UPDATE_INSTALL_READY_EVENT,
            InstallReadyEvent {
                request_id,
                window: window.label().to_owned(),
                ready,
            },
        )
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn shell_update_confirm_install(
    window: WebviewWindow,
    state: State<'_, crate::state::AppState>,
    request_id: String,
) -> Result<(), String> {
    state.updates.confirm_install(window.label(), &request_id)
}

#[tauri::command]
pub fn shell_update_cancel_install(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, crate::state::AppState>,
    request_id: String,
) -> Result<(), String> {
    let status = state
        .updates
        .cancel_install(window.label(), &request_id)
        .ok_or("Update installation is no longer preparing")?;
    broadcast_status(&app, &status, None, false);
    Ok(())
}

#[tauri::command]
pub fn shell_update_fail_install(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, crate::state::AppState>,
    request_id: String,
) -> Result<(), String> {
    let status = state
        .updates
        .fail_install(window.label(), &request_id)
        .ok_or("Update installation is no longer active")?;
    broadcast_status(&app, &status, None, false);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const REQUEST_ID: &str = "7c1a0e39-982f-47b3-b62a-378216bddc93";

    fn status(state: &str) -> UpdateStatus {
        UpdateStatus {
            state: state.into(),
            version: "0.2.0".into(),
            progress: String::new(),
            date: "2026-12-18".into(),
            notes: "Update notes".into(),
        }
    }

    fn owner(coordinator: &UpdateCoordinator) {
        assert!(
            coordinator
                .claim_with_recovery("main", |_| false)
                .0
                .is_owner
        );
    }

    #[test]
    fn only_one_live_window_owns_update_checks_and_downloads() {
        let coordinator = UpdateCoordinator::default();
        owner(&coordinator);
        let secondary = coordinator.claim_with_recovery("repo-a", |_| true).0;
        assert!(!secondary.is_owner);
        assert_eq!(secondary.owner.as_deref(), Some("main"));
        assert!(coordinator.claim_with_recovery("main", |_| true).0.is_owner);
    }

    #[test]
    fn a_destroyed_owner_resets_stale_status_and_requires_rechecking() {
        let coordinator = UpdateCoordinator::default();
        owner(&coordinator);
        assert!(coordinator.publish("main", status("available")).is_some());
        assert_eq!(
            coordinator.window_destroyed("main").owner_should_recheck,
            Some(true)
        );
        let promoted = coordinator.claim_with_recovery("repo-a", |_| false).0;
        assert!(promoted.is_owner);
        assert_eq!(promoted.owner.as_deref(), Some("repo-a"));
        assert_eq!(promoted.status, UpdateStatus::default());
    }

    #[test]
    fn claiming_after_a_stale_owner_recovers_published_state_and_reserved_checks() {
        let coordinator = UpdateCoordinator::default();
        owner(&coordinator);
        coordinator.publish("main", status("available")).unwrap();

        let (promoted, recovery) = coordinator.claim_with_recovery("repo-a", |_| false);

        assert!(promoted.is_owner);
        assert_eq!(recovery, Some(true));
        assert_eq!(promoted.status, UpdateStatus::default());

        let pending_check = UpdateCoordinator::default();
        owner(&pending_check);
        assert!(pending_check.begin_automatic_check());
        let (promoted, recovery) = pending_check.claim_with_recovery("repo-a", |_| false);
        assert!(promoted.is_owner);
        assert_eq!(recovery, Some(true));
        assert!(pending_check.begin_automatic_check());
    }

    #[test]
    fn progress_keeps_notes_for_new_windows_without_rebroadcasting_them() {
        let coordinator = UpdateCoordinator::default();
        owner(&coordinator);
        coordinator.publish("main", status("available")).unwrap();
        let mut progress = status("downloading");
        progress.notes.clear();
        for _ in 0..3 {
            assert!(coordinator
                .publish("main", progress.clone())
                .unwrap()
                .notes
                .is_none());
            assert_eq!(coordinator.status().notes, "Update notes");
        }
        progress.version = "0.3.0".into();
        assert_eq!(
            coordinator
                .publish("main", progress)
                .unwrap()
                .notes
                .as_deref(),
            Some("")
        );
        assert!(coordinator.status().notes.is_empty());
    }

    #[test]
    fn automatic_checks_share_the_success_cooldown_and_retry_after_failure() {
        let coordinator = UpdateCoordinator::default();
        owner(&coordinator);
        assert!(coordinator.begin_automatic_check());
        assert!(!coordinator.begin_automatic_check());
        assert!(coordinator.publish("main", status("checking")).is_some());
        assert!(coordinator.publish("main", status("current")).is_some());
        assert!(!coordinator.begin_automatic_check());
        coordinator.state.lock().last_successful_check =
            Some(Instant::now() - AUTOMATIC_CHECK_COOLDOWN);
        assert!(coordinator.begin_automatic_check());
        assert!(coordinator.publish("main", status("error")).is_some());
        assert!(coordinator.begin_automatic_check());
    }

    #[test]
    fn install_waits_for_every_live_window_and_blocks_new_windows() {
        let coordinator = UpdateCoordinator::default();
        owner(&coordinator);
        coordinator.claim_with_recovery("repo-a", |_| true);
        assert!(coordinator.publish("main", status("downloaded")).is_some());
        let permit = coordinator.reserve_window_creation().unwrap();
        assert!(coordinator
            .begin_install("main", REQUEST_ID, ["main".into(), "repo-a".into()])
            .is_err());
        drop(permit);

        let installing = coordinator
            .begin_install("main", REQUEST_ID, ["main".into(), "repo-a".into()])
            .unwrap();
        assert_eq!(installing.state, "installing");
        assert!(coordinator.is_installing());
        assert!(coordinator.reserve_window_creation().is_err());
        assert!(coordinator.confirm_install("main", REQUEST_ID).is_err());
        assert_eq!(
            coordinator.acknowledge_install("repo-a", REQUEST_ID, true),
            Ok("main".into())
        );
        assert_eq!(
            coordinator.acknowledge_install("main", REQUEST_ID, true),
            Ok("main".into())
        );
        coordinator.confirm_install("main", REQUEST_ID).unwrap();
        assert_eq!(
            coordinator.fail_install("main", REQUEST_ID).unwrap().state,
            "error"
        );
        assert!(!coordinator.is_installing());
        assert!(coordinator.reserve_window_creation().is_ok());
    }

    #[test]
    fn a_closed_or_reloaded_peer_invalidates_preparation_until_explicit_retry() {
        for previous in [None, Some(false), Some(true)] {
            let coordinator = UpdateCoordinator::default();
            owner(&coordinator);
            coordinator.claim_with_recovery("repo-a", |_| true);
            coordinator.publish("main", status("downloaded")).unwrap();
            coordinator
                .begin_install("main", REQUEST_ID, ["main".into(), "repo-a".into()])
                .unwrap();
            coordinator
                .acknowledge_install("main", REQUEST_ID, true)
                .unwrap();
            if let Some(ready) = previous {
                coordinator
                    .acknowledge_install("repo-a", REQUEST_ID, ready)
                    .unwrap();
            }
            let closed = coordinator.window_destroyed("repo-a");
            assert_eq!(closed.install_owner.as_deref(), Some("main"));
            assert_eq!(closed.install_request_id.as_deref(), Some(REQUEST_ID));
            assert!(coordinator
                .window_destroyed("repo-a")
                .install_owner
                .is_none());
            assert!(coordinator
                .acknowledge_install("repo-a", REQUEST_ID, true)
                .is_err());
            assert!(coordinator.confirm_install("main", REQUEST_ID).is_err());
            assert_eq!(
                coordinator
                    .cancel_install("main", REQUEST_ID)
                    .unwrap()
                    .state,
                "downloaded"
            );
            assert!(coordinator
                .begin_install("main", REQUEST_ID, ["main".into(), "repo-a".into()])
                .is_err());
            coordinator
                .begin_install("main", REQUEST_ID, ["main".into()])
                .unwrap();
            coordinator
                .acknowledge_install("main", REQUEST_ID, true)
                .unwrap();
            coordinator.confirm_install("main", REQUEST_ID).unwrap();
        }
    }

    #[test]
    fn an_unready_window_prevents_confirmation_until_the_barrier_is_cancelled() {
        let coordinator = UpdateCoordinator::default();
        owner(&coordinator);
        coordinator.claim_with_recovery("repo-a", |_| true);
        coordinator.publish("main", status("downloaded")).unwrap();
        coordinator
            .begin_install("main", REQUEST_ID, ["main".into(), "repo-a".into()])
            .unwrap();
        coordinator
            .acknowledge_install("main", REQUEST_ID, true)
            .unwrap();
        coordinator
            .acknowledge_install("repo-a", REQUEST_ID, false)
            .unwrap();
        assert!(coordinator.confirm_install("main", REQUEST_ID).is_err());
        assert_eq!(
            coordinator
                .cancel_install("main", REQUEST_ID)
                .unwrap()
                .state,
            "downloaded"
        );
        assert!(!coordinator.is_installing());
    }

    #[test]
    fn install_waits_until_each_existing_window_has_registered_update_listeners() {
        let coordinator = UpdateCoordinator::default();
        owner(&coordinator);
        coordinator.publish("main", status("downloaded")).unwrap();

        let error = coordinator
            .begin_install("main", REQUEST_ID, ["main".into(), "repo-a".into()])
            .unwrap_err();
        assert!(error.contains("still starting"));
        assert!(!coordinator.is_installing());

        coordinator.claim_with_recovery("repo-a", |_| true);
        coordinator
            .begin_install("main", REQUEST_ID, ["main".into(), "repo-a".into()])
            .unwrap();
    }
}
