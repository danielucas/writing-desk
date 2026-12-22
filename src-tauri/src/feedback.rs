//! Files bugs and ideas as GitHub issues through the `gh` CLI, so the app uses
//! the login already on this Mac and never stores a token itself.

use std::io::Write;
use std::path::PathBuf;
use std::process::{Command, Stdio};

const REPO: &str = "danielucas/writing-desk";

/// Apps opened from the Dock don't get the shell's PATH.
fn gh() -> Option<PathBuf> {
    let home = std::env::var("HOME").unwrap_or_default();
    ["/opt/homebrew/bin/gh".into(), "/usr/local/bin/gh".into(), format!("{home}/.local/bin/gh")]
        .into_iter()
        .map(PathBuf::from)
        .find(|p| p.exists())
}

fn macos_version() -> String {
    Command::new("/usr/bin/sw_vers")
        .arg("-productVersion")
        .output()
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_default()
}

/// Returns the URL of the new issue.
#[tauri::command(async)]
pub fn file_feedback(app: tauri::AppHandle, kind: String, title: String, details: String, place: String) -> Result<String, String> {
    let label = match kind.as_str() {
        "bug" => "bug",
        "feature" => "feature",
        _ => return Err("Unknown kind of feedback".into()),
    };
    let gh = gh().ok_or("The GitHub CLI (gh) isn't installed, so this can't be filed.")?;
    let body = format!(
        "{}\n\n---\n<sub>Logged from Writing Desk {} · {} · macOS {}</sub>\n",
        details.trim(),
        app.package_info().version,
        place,
        macos_version()
    );
    let mut child = Command::new(gh)
        .args(["issue", "create", "--repo", REPO, "--label", label, "--body-file", "-"])
        .arg(format!("--title={}", title.trim()))
        .env("GH_PROMPT_DISABLED", "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| e.to_string())?;
    if let Some(mut stdin) = child.stdin.take() {
        stdin.write_all(body.as_bytes()).map_err(|e| e.to_string())?;
    }
    let out = child.wait_with_output().map_err(|e| e.to_string())?;
    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).trim().to_string())
    }
}
