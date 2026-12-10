//! Folder mode: list the markdown files under a directory.

use std::path::{Path, PathBuf};

/// Directories that never contain documents worth browsing and can be huge.
const SKIP_DIRS: &[&str] = &["node_modules", "target", "dist", "build", "out", "vendor", "__pycache__", "venv"];
pub const MAX_FILES: usize = 5000;
const MAX_DEPTH: usize = 12;

pub fn is_markdown(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| crate::paths::MARKDOWN_EXTENSIONS.iter().any(|m| m.eq_ignore_ascii_case(e)))
        .unwrap_or(false)
}

/// Markdown files under `root`, sorted, depth-first. Hidden entries (`.git`,
/// `.venv`, …), build/dependency folders and symlinked directories are skipped.
pub fn list_markdown(root: &Path) -> Vec<PathBuf> {
    let mut out = Vec::new();
    walk(root, 0, &mut out);
    out
}

fn walk(dir: &Path, depth: usize, out: &mut Vec<PathBuf>) {
    if depth > MAX_DEPTH || out.len() >= MAX_FILES {
        return;
    }
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    let mut entries: Vec<_> = entries.filter_map(Result::ok).collect();
    entries.sort_by_key(|e| e.file_name().to_string_lossy().to_lowercase());
    let (mut dirs, mut files) = (Vec::new(), Vec::new());
    for e in entries {
        let name = e.file_name();
        let name = name.to_string_lossy();
        if name.starts_with('.') {
            continue;
        }
        let Ok(ft) = e.file_type() else { continue };
        if ft.is_dir() {
            if !SKIP_DIRS.contains(&name.as_ref()) {
                dirs.push(e.path());
            }
        } else if ft.is_file() && is_markdown(&e.path()) {
            files.push(e.path());
        }
    }
    for f in files {
        if out.len() >= MAX_FILES {
            return;
        }
        out.push(f);
    }
    for d in dirs {
        walk(&d, depth + 1, out);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn lists_markdown_files_skipping_noise() {
        let t = tempfile::tempdir().unwrap();
        let p = t.path();
        for f in ["README.md", "b.markdown", "notes.txt", "docs/guide.md", "docs/api/ref.MD", "node_modules/x/README.md", ".git/a.md", ".hidden.md", "target/doc.md"] {
            let f = p.join(f);
            fs::create_dir_all(f.parent().unwrap()).unwrap();
            fs::write(f, "#").unwrap();
        }
        let got: Vec<String> = list_markdown(p)
            .iter()
            .map(|f| f.strip_prefix(p).unwrap().to_string_lossy().replace('\\', "/"))
            .collect();
        assert_eq!(got, ["b.markdown", "README.md", "docs/guide.md", "docs/api/ref.MD"]);
    }
}
